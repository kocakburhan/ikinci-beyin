import json
import logging
import re
from collections import defaultdict
from time import time

from pydantic import BaseModel

from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.kaynak.depo import json_yaz
from beyin.wiki import zaman
from beyin.wiki.api import ORTAK_SUZME, _suzme
from beyin.wiki.metin import OZET_BAGLANTI, ozet_basliklarini_coz

from .indeks import Koordinat


def arastirma_hedefi_ekle(db, anahtar, veri):
    from .arastirma import is_ekle
    if db.execute("SELECT 1 FROM wiki_sayfa WHERE id = ?", (anahtar,)).fetchone():
        raise Hata(409, "hedef_gecersiz", "Bu sınır kaydı bir sayfayla çakışıyor.")
    if "sayfa" in veri and db.execute(
        "SELECT 1 FROM atlas_arastirma WHERE sayfa_id=? AND durum='taban'", (veri["sayfa"],)
    ).fetchone():
        raise Hata(409, "hedef_gecersiz", "Bu sayfa henüz araştırmaya açılmadı.")
    if "soru" not in veri:
        # Aynı noktaya gelen bildirim, henüz işlenmeyen yanıtı düşürmesin.
        bekleyen = db.execute("""
            SELECT degisen_alanlar FROM atlas_arastirma
            WHERE sayfa_id=? AND durum IN ('bekliyor','sahiplenildi')
        """, (anahtar,)).fetchone()
        if bekleyen:
            for hedef in json.loads(bekleyen[0]):
                if isinstance(hedef, dict) and "soru" in hedef:
                    veri = {**veri, **hedef}
    satir = db.execute("""
        INSERT INTO atlas_arastirma (sayfa_id, durum, degisen_alanlar, guncellendi)
        VALUES (?, 'bekliyor', ?, ?)
        ON CONFLICT(sayfa_id) DO UPDATE SET durum='bekliyor', parti_id=NULL,
            degisen_alanlar=excluded.degisen_alanlar, guncellendi=excluded.guncellendi
        WHERE atlas_arastirma.durum <> 'taban'
    """, (anahtar, json_yaz([veri]), int(time())))
    if not satir.rowcount:
        raise Hata(409, "hedef_gecersiz", "Bu sınır kaydı bir sayfayla çakışıyor.")
    is_ekle(db)


def _projeler(db):
    sonuc = defaultdict(set)
    for id, proje in db.execute("""
        SELECT s.id, a.value FROM wiki_sayfa s, json_each(s.citekeyler) c
        JOIN kaynak k ON k.citekey = c.value
        JOIN json_each(k.kunye, '$.alanlar') a WHERE a.type = 'text'
    """):
        sonuc[id].add(proje)
    return sonuc


def _tarih(t, *, sayfa=False):
    if not t:
        return None
    uclar = zaman._aralik(t["tarih"])
    return {
        "edtf": t["tarih"], "gosterim": "–".join(uc.metin() for uc in uclar),
        "baslangic": t["baslangic_sayi"], "bitis": t["bitis_sayi"],
        "yaklasik": t["yaklasik"] if sayfa else any(u.yaklasik for u in uclar),
        "belirsiz": t["belirsiz"] if sayfa else any(u.belirsiz for u in uclar),
        "ozgun": t["tarih_ozgun"] if sayfa else None,
    }


class Yer(BaseModel):
    koordinat: Koordinat


def _yer(ust, yol):
    if "koordinat" in ust:
        try:
            return Yer.model_validate(ust).koordinat
        except ValueError:
            kaydet(logging.WARNING, "atlas_koordinat_gecersiz", yol=yol)
    return None


def _devletler(ust, yol):
    liste = ust.get("devletler", [])
    sonuc = []
    if isinstance(liste, list):
        sonuc = [d for d in liste if isinstance(d, str) and re.fullmatch(r"Q[1-9][0-9]*", d)]
    if liste != sonuc:
        kaydet(logging.WARNING, "atlas_devlet_gecersiz", yol=yol)
    return sonuc


def kayitlar(db, proje_id):
    projeler = _projeler(db)
    sonuc = {}
    baglar = defaultdict(set)
    for s in db.execute(f"""
        SELECT s.* FROM wiki_sayfa s WHERE s.tip IN ('olay','kisi','kurum','yer','donem')
        AND {ORTAK_SUZME} ORDER BY s.sira, s.id
    """, _suzme(None, None, proje_id)):
        id = s["id"]
        # Tekil koordinat ve devletler wiki_sayfa.frontmatter içinde zaten dizinlenmiş.
        ust = json.loads(s["frontmatter"]) if s["tip"] in ("yer", "donem") else {}
        sonuc[id] = {
            **{k: s[k] for k in ("id", "tip", "baslik", "ozet", "yol")},
            "tarih": _tarih(json.loads(s["zaman"]), sayfa=True) if s["zaman"] else None,
            "koordinat": _yer(ust, s["yol"]) if s["tip"] == "yer" else None,
            "devletler": _devletler(ust, s["yol"]) if s["tip"] == "donem" else [],
            "konumlar": [], "guzergah": [], "projeler": sorted(projeler[id]), "nufus": None,
        }
        for hedef in json.loads(s["baglantilar"]):
            if hedef != id:
                baglar[id].add(hedef)
                baglar[hedef].add(id)

    for tablo, alan in (("atlas_konum", "konumlar"), ("atlas_guzergah", "guzergah")):
        for r in db.execute(f"SELECT * FROM {tablo} ORDER BY sayfa_id, sira"):
            id = r["sayfa_id"]
            if id not in sonuc:
                continue
            nokta = {
                "sira": r["sira"], "ad": r["ad"], "koordinat": [r["enlem"], r["boylam"]],
                "tarih": _tarih(r),
                "dayanak": json.loads(r["dayanak"]),
            }
            if alan == "konumlar":
                yer = r["yer_id"] if r["yer_id"] in sonuc else None
                nokta.update(yer=yer, tur=r["tur"], kesinlik=r["kesinlik"], yaricap_km=r["yaricap_km"])
                if yer and yer != id:
                    baglar[id].add(yer)
                    baglar[yer].add(id)
            sonuc[id][alan].append(nokta)
    for id, k in sonuc.items():
        k["baglantilar"] = sorted(hedef for hedef in baglar[id] if hedef in sonuc)
    en_cok = max((len(k["baglantilar"]) for k in sonuc.values()), default=0)
    for k in sonuc.values():
        k["onem"] = len(k["baglantilar"]) / en_cok if en_cok else 0
        if proje_id is not None and k["ozet"]:
            k["ozet"] = OZET_BAGLANTI.sub(
                lambda m: m[0] if proje_id in projeler[m[1]] else "…", k["ozet"])
    return ozet_basliklarini_coz(db, list(sonuc.values()))


def anlatilar(db, proje_id=None, id=None):
    projeler = _projeler(db)
    sonuc = []
    for a in db.execute("""
        SELECT * FROM atlas_anlati WHERE (? IS NULL OR id = ?) ORDER BY baslangic_sayi, id
    """, (id, id)):
        uyeler = json.loads(a["uyeler"])
        alanlar = sorted({p for uye in uyeler for p in projeler[uye]})
        if proje_id is not None and proje_id not in alanlar:
            continue
        duraklar = json.loads(a["duraklar"])
        veri = {"id": a["id"], "baslik": a["baslik"], "baslangic": a["baslangic_sayi"],
                "bitis": a["bitis_sayi"], "durak_sayisi": len(duraklar), "projeler": alanlar}
        if id is not None:
            veri.update(uyeler=uyeler, duraklar=duraklar)
        sonuc.append(veri)
    return sonuc
