"""Atlas kuyruğu, alan izleri ve kalıcı parti günlüğü."""

import json
import logging
from pathlib import PurePosixPath
from uuid import uuid4

from beyin.gunluk import kaydet
from beyin.isler import simdi
from beyin.isler.oncelik import oncelik
from beyin.kaynak.depo import json_yaz, oku
from beyin.wiki.metin import (
    BAGLANTI,
    KIMLIK,
    KLASOR_TIPLERI,
    baglanti_metni,
    dizin_metin,
)

from . import anlati, dogrula, indeks

BOYUT = 20
RED_SINIRI = 3


def is_ekle(db):
    db.execute("""
        INSERT INTO is_kuyrugu (tur,yuk,en_fazla_deneme,sonraki_deneme,olusturuldu,guncellendi,oncelik)
        SELECT 'atlas_arastir','{}',3,unixepoch(),unixepoch(),unixepoch(),?
        WHERE EXISTS (SELECT 1 FROM atlas_arastirma WHERE durum='bekliyor')
        ON CONFLICT DO NOTHING
    """, (oncelik("atlas_arastir"),))


def sayfalar(vault, yollar=None):
    if yollar is None:
        yollar = (p.relative_to(vault.dizin).as_posix() for p in vault.yol("wiki").glob("*/*.md"))
    sonuc = {}
    for yol in yollar:
        p = PurePosixPath(yol)
        if (len(p.parts) != 3 or p.parts[0] != "wiki" or p.suffix != ".md"
                or not KIMLIK.fullmatch(p.stem)):
            continue
        try:
            ust, govde = dogrula.belge(oku(vault.yol(yol)))
            if (ust["id"] == p.stem and ust["tip"] == KLASOR_TIPLERI[p.parts[1]]
                    and dogrula.alanlar(ust["tip"]) and ust["baslik"].strip()):
                json_yaz(ust)
                sonuc[yol] = ust, govde
        except (OSError, AttributeError, *indeks.HATALAR):
            kaydet(logging.WARNING, "atlas_sayfa_okunamadi", yol=yol)
    return sonuc


def alan_izleri(ust, govde):
    izler = {}
    for alan in dogrula.alanlar(ust["tip"]):
        if alan in ("konumlar", "guzergah") and isinstance(ust.get(alan), list) and ust[alan]:
            for i, oge in enumerate(ust[alan]):
                izler[f"{alan}:{i}"] = anlati.iz(oge)
        else:
            izler[alan] = anlati.iz([ust.get(alan+ek) for ek in ("", "_ozgun", "_cevrim")])
    for alan in ("koordinat", "yerler", "konum"):
        if alan in ust:
            izler[alan] = anlati.iz(ust[alan])
    baglar = {m[1] for m in BAGLANTI.finditer(baglanti_metni(dizin_metin(govde)))}
    izler["baglantilar"] = anlati.iz(sorted(baglar))
    return izler


def fark(eski, yeni, ust):
    degisen = {k.split(":")[0] for k in eski.keys() | yeni.keys() if eski.get(k) != yeni.get(k)}
    if degisen & {"yerler", "koordinat", "konum"}:
        degisen.add("konumlar")
    if not eski:
        # Dolu tarihler ilk taramada eksik alan gibi sunulmaz.
        degisen -= {ad for ad in ("tarih", "dogum", "olum", "baslangic", "bitis", "devletler")
                    if ust.get(ad)}
        if ust["tip"] == "yer" and ust.get("koordinat") and not ust.get("konumlar"):
            degisen.discard("konumlar")
    return sorted(degisen.intersection(dogrula.alanlar(ust["tip"])))


def listeye_ekle(db, belgeler, *, tam_tarama=False):
    if tam_tarama:
        # Son üye silindiğinde değişmiş bir komşu bulunmayabilir.
        mevcut = {ust["id"] for ust, _ in belgeler.values()}
        for r in db.execute("""
            SELECT sayfa_id FROM atlas_arastirma
            WHERE durum='tamam' AND alan_izleri<>'{}'
        """).fetchall():
            if r[0] not in mevcut:
                db.execute("""
                    UPDATE atlas_arastirma SET durum='bekliyor',guncellendi=?
                    WHERE sayfa_id=?
                """, (simdi(), r[0]))
    for ust, govde in belgeler.values():
        id = ust["id"]
        r = db.execute("SELECT * FROM atlas_arastirma WHERE sayfa_id=?", (id,)).fetchone()
        if r and r["durum"] in ("taban", "sahiplenildi"):
            continue
        eski = json.loads(r["alan_izleri"]) if r else {}
        yeni = alan_izleri(ust, govde)
        if eski != yeni:
            db.execute("""
                INSERT INTO atlas_arastirma (sayfa_id,durum,degisen_alanlar,guncellendi)
                VALUES (?,'bekliyor',?,?)
                ON CONFLICT(sayfa_id) DO UPDATE SET durum='bekliyor', parti_id=NULL,
                    degisen_alanlar=excluded.degisen_alanlar,guncellendi=excluded.guncellendi
            """, (id, json_yaz(fark(eski, yeni, ust)), simdi()))
    is_ekle(db)


def doldur(vt, deneme=None):
    from .sorgu import kayitlar

    with vt.baglan(yaz=True) as db:
        liste = sorted(kayitlar(db, None),
                       key=lambda s: (-s["onem"], s["id"]))
        adet = 0
        for s in liste:
            if adet == deneme:
                break
            adet += db.execute("""
                UPDATE atlas_arastirma SET durum='bekliyor',guncellendi=?,degisen_alanlar=?
                WHERE sayfa_id=? AND durum='taban'
            """, (simdi(), json_yaz(dogrula.alanlar(s["tip"])), s["id"])).rowcount
        is_ekle(db)
        return adet


def sinir_kontrolu(ust):
    try:
        from .sinir import sinir_kontrolu as kontrol
    except ModuleNotFoundError as hata:
        if hata.name != "beyin.atlas.sinir":
            raise
        return []
    return kontrol(ust)


def sahiplen(db, is_id):
    satirlar = db.execute("""
        SELECT * FROM atlas_arastirma WHERE durum='bekliyor'
        ORDER BY guncellendi, rowid LIMIT ?
    """, (BOYUT,)).fetchall()
    if not satirlar:
        return None
    parti = "p-" + uuid4().hex
    for r in satirlar:
        db.execute("""
            UPDATE atlas_arastirma SET durum='sahiplenildi', parti_id=?,guncellendi=? WHERE sayfa_id=?
        """, (parti, simdi(), r["sayfa_id"]))
    db.execute("""
        INSERT INTO atlas_parti (id,is_id,durum,sayfalar,olusturuldu)
        VALUES (?,?,'calisiyor',?,?)
    """, (parti, is_id, json_yaz({"idler": [r["sayfa_id"] for r in satirlar]}), simdi()))
    return parti, satirlar


def girdi(parti, satirlar, belgeler):
    yollar = {ust["id"]: yol for yol, (ust, _) in belgeler.items()}
    sayfa, hedefler, cevaplar = {}, [], []
    for r in satirlar:
        id = r["sayfa_id"]
        veri = json.loads(r["degisen_alanlar"])
        if veri and isinstance(veri[0], dict):
            h = veri[0]
            if "soru" in h:
                cevaplar.append({"soru": h["soru"], "cevap": h["cevap"]})
            if "sayfa" not in h:
                hedefler.append(h)
                continue
            id, alanlar = h["sayfa"], [h["alan"]]
        elif id in yollar:
            alanlar = fark(json.loads(r["alan_izleri"]), alan_izleri(*belgeler[yollar[id]]), belgeler[yollar[id]][0])
        else:
            continue
        if id in yollar and alanlar:
            sayfa.setdefault(yollar[id], set()).update(alanlar)
    return {"parti": parti, "adim": "arastir", "hedefler": hedefler, "cevaplar": cevaplar,
            "sayfalar": [{"yol": yol, "alanlar": sorted(alanlar),
                          "sinir_kontrolu": sinir_kontrolu(belgeler[yol][0])}
                         for yol, alanlar in sayfa.items()]}


def izler(belgeler):
    return {ust["id"]: alan_izleri(ust, govde) for ust, govde in belgeler.values()}


def bitir(db, parti, veri, commit):
    for id in veri["idler"]:
        db.execute("""
            UPDATE atlas_arastirma SET durum='tamam',alan_izleri=?,degisen_alanlar='[]',
                guncellendi=?,parti_id=NULL WHERE sayfa_id=? AND parti_id=?
        """, (json_yaz(veri["izler"].get(id, {})), simdi(), id, parti))
    # Soru cevabı ayrı hedef satırında sahiplenilir. Aynı sayfa bakımda
    # yeniden açılmasın, başka bir partinin sahipliğine de dokunulmasın.
    for id in veri.get("cevap_sayfalari", []):
        if id in veri["izler"]:
            db.execute("""
                UPDATE atlas_arastirma SET alan_izleri=?,guncellendi=?
                WHERE sayfa_id=? AND durum='tamam'
            """, (json_yaz(veri["izler"][id]), simdi(), id))
    db.execute("UPDATE atlas_parti SET durum='tamam',commit_=?,bitti=? WHERE id=?",
               (commit, simdi(), parti))


def birak(db, parti, neden, ozetler=None):
    # Yalnızca gerçek doğrulama redleri sayılır. Kota ve çakışma sayacı etkilemez.
    veri = json.loads(db.execute("SELECT sayfalar FROM atlas_parti WHERE id=?", (parti,)).fetchone()[0])
    veri["not"] = neden
    for id in veri["idler"]:
        dur = False
        if ozetler is not None:
            son = db.execute("""
                SELECT durum,json_extract(sayfalar,'$.red') FROM atlas_parti
                WHERE durum IN ('tamam','reddedildi')
                  AND EXISTS (SELECT 1 FROM json_each(sayfalar,'$.idler') WHERE value=?)
                  AND (durum='tamam' OR json_extract(sayfalar,'$.red')=1)
                ORDER BY rowid DESC LIMIT ?
            """, (id, RED_SINIRI-1)).fetchall()
            dur = len(son) == RED_SINIRI-1 and all(r[1] for r in son)
            veri["red"] = True
        if dur:
            kaydet(logging.WARNING, "atlas_red_siniri", sayfa=id)
        db.execute("""
            UPDATE atlas_arastirma SET durum=?,parti_id=NULL,guncellendi=?,
                alan_izleri=coalesce(?,alan_izleri) WHERE sayfa_id=? AND parti_id=?
        """, ("tamam" if dur else "bekliyor", simdi(),
              json_yaz(ozetler.get(id, {})) if dur else None, id, parti))
    db.execute("UPDATE atlas_parti SET durum='reddedildi',sayfalar=?,bitti=? WHERE id=?",
               (json_yaz(veri), simdi(), parti))
