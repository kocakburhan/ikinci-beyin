"""Ders haftaları: `ders.md` içindeki haftalar ve sınavlar."""

import json
import re
from collections.abc import Mapping
from datetime import date, datetime

import yaml

from beyin.http import Hata
from beyin.kaynak.depo import CITEKEY, ayir, markdown
from beyin.sinav.depo import ders_bul, wiki_konusu, wiki_konulari
from beyin.yazim.depo import Goruntu

from .konu import kart_onbellegi_getir, konu_durumlari

DERS_YOLU = "dersler/{}/ders.md"
DURUM_SIRASI = {"zayif": 0, "orta": 1, "iyi": 2}
ARALIK = re.compile(r"(\d+)\s*[-–—]\s*(\d+)")
SAYI = re.compile(r"\d+")
EN_COK_HAFTA = 60  # Kapsamdaki yıl ve dönemler (1300-1453) hafta sanılmasın.
ATIF = re.compile(r"@([a-z0-9][a-z0-9-]*)")
GOVDE_VARSAYILAN = "\n## Değerlendirme\n\n## Hocanın vurguları\n\n## Notlar\n"


def _hafta_nosu(oge):
    deger = oge.get("hafta") if isinstance(oge, Mapping) else oge
    if isinstance(deger, str) and re.fullmatch(r"[0-9]{1,3}", deger.strip()):
        deger = int(deger)
    return deger if type(deger) is int and deger > 0 else None


def _hafta_nolari(haftalar):
    nolar = set()
    if isinstance(haftalar, (list, tuple, set)):
        for oge in haftalar:
            if (no := _hafta_nosu(oge)) is not None:
                nolar.add(no)
    return nolar


def kapsam_haftalari(kapsam, haftalar):
    if not isinstance(kapsam, str) or not kapsam.strip():
        return None
    metin = kapsam.strip().casefold()
    if "tümü" in metin or "tumu" in metin:
        return _hafta_nolari(haftalar)
    sonuc = set()
    for bas, son in ARALIK.findall(metin):
        bas, son = sorted((int(bas), int(son)))
        if son <= EN_COK_HAFTA:
            sonuc.update(range(bas, son + 1))
    kalan = ARALIK.sub(" ", metin)
    sonuc.update(int(sayi) for sayi in SAYI.findall(kalan) if int(sayi) <= EN_COK_HAFTA)
    return sonuc - {0} or None


def _tarih(deger):
    if isinstance(deger, datetime):
        return deger.date()
    if isinstance(deger, date):
        return deger
    if isinstance(deger, str):
        try:
            return date.fromisoformat(deger.strip())
        except ValueError:
            return None
    return None


def _metin(deger):
    return deger.strip() if isinstance(deger, str) and deger.strip() else None


def _sinavlar(ust):
    sonuc = []
    ham = ust.get("sinavlar") if isinstance(ust, Mapping) else None
    if isinstance(ham, list):
        for sinav in ham:
            if not isinstance(sinav, Mapping):
                continue
            tarih = _tarih(sinav.get("tarih"))
            sonuc.append({
                "tur": _metin(sinav.get("tur")),
                "tarih": tarih.isoformat() if tarih else None,
                "bicim": _metin(sinav.get("bicim")),
                "kapsam": _metin(sinav.get("kapsam")),
            })
    return sonuc


def _ders_ust(goruntu, proje_id):
    yol = DERS_YOLU.format(proje_id)
    nesne = dict(goruntu.dosyalar(yol)).get(yol)
    if nesne is None:
        return None, {}, ""
    try:
        ust, govde = ayir(goruntu.metin(nesne))
    except Hata:
        raise
    except (ValueError, OverflowError, RecursionError, yaml.YAMLError) as hata:
        raise Hata(422, "ders_gecersiz", "Ders dosyası okunamadı.") from hata
    return nesne, ust, govde


def _proje_id(oge):
    if isinstance(oge, str):
        return oge
    if isinstance(oge, Mapping):
        deger = oge.get("id") or oge.get("proje_id")
        return deger if isinstance(deger, str) else None
    deger = getattr(oge, "id", None) or getattr(oge, "proje_id", None)
    # sqlite3.Row bir Mapping değildir; sütun erişimiyle de dene.
    if deger is None:
        try:
            deger = oge["id"]
        except Exception:
            return None
    return deger if isinstance(deger, str) else None


def yaklasan_sinavlar(vault, projeler, bugun):
    bugun_tarih = _tarih(bugun)
    if bugun_tarih is None:
        raise ValueError("Bugün geçersiz.")
    goruntu = Goruntu(vault)
    sonuc = {}
    gorulen = set()
    for oge in projeler or []:
        proje_id = _proje_id(oge)
        if not proje_id or proje_id in gorulen:
            continue
        gorulen.add(proje_id)
        try:
            _, ust, _ = _ders_ust(goruntu, proje_id)
        except Hata as hata:
            if hata.durum in (413, 422):
                continue
            raise
        haftalar = ust.get("haftalar") if isinstance(ust.get("haftalar"), list) else []
        en_yakin = None
        for sinav in ust.get("sinavlar") or []:
            if not isinstance(sinav, Mapping):
                continue
            tarih = _tarih(sinav.get("tarih"))
            tur = _metin(sinav.get("tur"))
            if tarih is None or tarih < bugun_tarih or tur is None:
                continue
            kalan = (tarih - bugun_tarih).days
            if en_yakin is None or kalan < en_yakin["kalan_gun"]:
                kapsam = _metin(sinav.get("kapsam"))
                en_yakin = {
                    "tur": tur,
                    "tarih": tarih.isoformat(),
                    "kalan_gun": kalan,
                    "kapsam": kapsam,
                    "haftalar": kapsam_haftalari(kapsam, haftalar),
                }
        if en_yakin is not None:
            sonuc[proje_id] = en_yakin
    return sonuc


def _citekeyler(kaynak):
    if not isinstance(kaynak, str) or not kaynak.strip():
        return set()
    bulunan = set(ATIF.findall(kaynak))
    temiz = kaynak.strip()
    if CITEKEY.fullmatch(temiz):
        bulunan.add(temiz)
    return bulunan


def kart_haftaya_ait(kart, hafta):
    konular = hafta.get("konular") or []
    if kart.konu_id is not None and kart.konu_id in konular:
        return True
    kaynaklar = set(hafta.get("kaynaklar") or [])
    return bool(kaynaklar) and bool(_citekeyler(kart.kaynak) & kaynaklar)


def _hafta_girdileri(ust):
    sonuc = []
    ham = ust.get("haftalar") if isinstance(ust, Mapping) else None
    if isinstance(ham, list):
        for oge in ham:
            if not isinstance(oge, Mapping):
                continue
            no = _hafta_nosu(oge)
            if no is None:
                continue
            kaynaklar = oge.get("kaynaklar")
            konular = oge.get("konular")
            sonuc.append({
                "hafta": no,
                "konu": oge.get("konu").strip() if isinstance(oge.get("konu"), str) else "",
                "kaynaklar": [k.strip() for k in kaynaklar if isinstance(k, str) and k.strip()]
                if isinstance(kaynaklar, list) else [],
                "konular": [k.strip() for k in konular if isinstance(k, str) and k.strip()]
                if isinstance(konular, list) else [],
            })
    return sorted(sonuc, key=lambda h: h["hafta"])


def _kaynak_basliklari(db, goruntu, citekeyler):
    sonuc = {}
    try:
        dosyalar = {
            yol: nesne for yol, nesne in goruntu.dosyalar("kaynaklar")
            if yol.endswith("/kaynak.md")
        }
    except Hata:
        dosyalar = {}
    eksik = []
    for citekey in citekeyler:
        yol = f"kaynaklar/{citekey}/kaynak.md"
        nesne = dosyalar.get(yol)
        baslik = None
        if nesne is not None:
            try:
                ust, _ = ayir(goruntu.metin(nesne))
                baslik = _metin(ust.get("baslik"))
            except (Hata, ValueError, OverflowError, RecursionError, yaml.YAMLError):
                baslik = None
        sonuc[citekey] = baslik
        if baslik is None:
            eksik.append(citekey)
    if eksik:
        for satir in db.execute("SELECT citekey, kunye FROM kaynak"):
            if satir["citekey"] in eksik and sonuc[satir["citekey"]] is None:
                try:
                    kunye = json.loads(satir["kunye"])
                except (TypeError, ValueError):
                    continue
                if isinstance(kunye, Mapping):
                    sonuc[satir["citekey"]] = _metin(kunye.get("baslik"))
    return sonuc


def getir(vt, vault, proje_id, *, kart_onbellegi=None):
    with vt.baglan() as db:
        ders_bul(db, proje_id)
    goruntu = Goruntu(vault)
    nesne, ust, _ = _ders_ust(goruntu, proje_id)
    haftalar = _hafta_girdileri(ust)
    if not haftalar:
        return {"surum": nesne, "sinavlar": _sinavlar(ust), "bu_hafta": None, "haftalar": []}
    onbellek = kart_onbellegi_getir(vault, kart_onbellegi)

    with vt.baglan() as db:
        wiki = wiki_konulari(db)
        citekeyler = {k for hafta in haftalar for k in hafta["kaynaklar"]}
        kaynak_basliklari = _kaynak_basliklari(db, goruntu, citekeyler)
        calisilan = {
            (satir[0], satir[1]) for satir in db.execute(
                "SELECT DISTINCT proje_id, kart_id FROM kart_tekrar_gunlugu WHERE proje_id = ?",
                (proje_id,),
            )
        }
    durumlar = {
        satir["konu"]: satir["durum"]
        for satir in konu_durumlari(vt, vault, proje_id, kart_onbellegi=onbellek)
    }
    kartlar = onbellek.dersler(vault).get(proje_id)
    proje_kartlari = list(kartlar.kartlar) if kartlar is not None else []

    sonuc_haftalar = []
    for hafta in haftalar:
        ait = [kart for kart in proje_kartlari if kart_haftaya_ait(kart, hafta)]
        konular = []
        bilinen = []
        for konu in hafta["konular"]:
            bilgi = wiki_konusu(wiki, konu)
            durum = durumlar.get(konu, "bilinmiyor")
            if durum in DURUM_SIRASI:
                bilinen.append(durum)
            konular.append({
                "id": konu, "baslik": bilgi["baslik"], "yol": bilgi["yol"], "durum": durum,
            })
        sonuc_haftalar.append({
            "hafta": hafta["hafta"],
            "konu": hafta["konu"],
            "kaynaklar": [
                {"citekey": k, "baslik": kaynak_basliklari.get(k)} for k in hafta["kaynaklar"]
            ],
            "konular": konular,
            "kart": {
                "toplam": len(ait),
                "calisilan": sum(
                    1 for kart in ait if (kart.proje_id, kart.kart_id) in calisilan
                ),
            },
            "durum": min(bilinen, key=lambda d: DURUM_SIRASI[d]) if bilinen else "bilinmiyor",
        })
    return {
        "surum": nesne,
        "sinavlar": _sinavlar(ust),
        "bu_hafta": None,
        "haftalar": sonuc_haftalar,
    }


def _sinav_kaydi(sinav):
    tarih = _tarih(sinav.get("tarih"))
    kayit = {}
    if _metin(sinav.get("tur")) is not None:
        kayit["tur"] = _metin(sinav.get("tur"))
    if tarih is not None:
        kayit["tarih"] = tarih.isoformat()
    if _metin(sinav.get("bicim")) is not None:
        kayit["bicim"] = _metin(sinav.get("bicim"))
    if _metin(sinav.get("kapsam")) is not None:
        kayit["kapsam"] = _metin(sinav.get("kapsam"))
    return kayit


def _sinavlari_birlestir(eskiler, yeniler):
    """Ekranda olmayan alanlar ve okunamayan tarihler kaybolmaz."""
    ham = eskiler if isinstance(eskiler, list) else []
    adaylar = {i: s for i, s in enumerate(ham) if isinstance(s, Mapping)}

    def anahtar(sinav):
        tarih = _tarih(sinav.get("tarih"))
        return _metin(sinav.get("tur")), tarih.isoformat() if tarih else None

    eslesen = {}
    for sira, sinav in enumerate(yeniler):
        bulunan = next((i for i, s in adaylar.items() if anahtar(s) == anahtar(sinav)), None)
        if bulunan is not None:
            eslesen[sira] = adaylar.pop(bulunan)
    if len(ham) == len(yeniler):
        # Türü ya da tarihi değiştirilen sınav aynı sıradadır.
        for sira in range(len(yeniler)):
            if sira not in eslesen and sira in adaylar:
                eslesen[sira] = adaylar.pop(sira)
    sonuc = []
    for sira, sinav in enumerate(yeniler):
        eski = dict(eslesen.get(sira) or {})
        kayit = _sinav_kaydi(sinav)
        for ad in ("tur", "tarih", "bicim", "kapsam"):
            okunamayan_tarih = ad == "tarih" and _metin(eski.get(ad)) and not _tarih(eski.get(ad))
            if ad not in kayit and not okunamayan_tarih:
                eski.pop(ad, None)
        sonuc.append({**eski, **kayit})
    return sonuc


def _haftalari_birlestir(eskiler, yeniler):
    ham = eskiler if isinstance(eskiler, list) else []
    eski = {no: h for h in ham if isinstance(h, Mapping) and (no := _hafta_nosu(h)) is not None}
    # Numarası okunamayan girdiler ekranda görünmez; kullanıcı silmiş sayılmaz.
    gorunmeyen = [h for h in ham if not isinstance(h, Mapping) or _hafta_nosu(h) is None]
    return [{**eski.get(h["hafta"], {}), **h} for h in yeniler] + gorunmeyen


def guncelle(vt, vault, proje_id, oturum, surum, haftalar, sinavlar=None, *, kart_onbellegi=None):
    from beyin.giris import oturum_kontrol

    with vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        proje = ders_bul(db, proje_id)
        if proje["arsivli"]:
            raise Hata(409, "proje_arsivli", "Arşivli dersin haftaları değiştirilemez.")
    yol = DERS_YOLU.format(proje_id)
    yeni_haftalar = []
    for hafta in haftalar:
        yeni_haftalar.append({
            "hafta": hafta["hafta"],
            "konu": hafta["konu"],
            "kaynaklar": list(hafta.get("kaynaklar") or []),
            "konular": list(hafta.get("konular") or []),
        })
    yeni_haftalar.sort(key=lambda h: h["hafta"])

    with vault.kilit():
        goruntu = Goruntu(vault)
        nesne, ust, govde = _ders_ust(goruntu, proje_id)
        if nesne != surum:
            raise Hata(409, "ders_degismis", "Ders dosyası değişti. Yeniden açıp tekrar deneyin.")
        if nesne is None:
            yeni_ust = {"id": proje_id, "tip": "ders"}
            if sinavlar is not None:
                yeni_ust["sinavlar"] = [_sinav_kaydi(sinav) for sinav in sinavlar]
            yeni_ust["haftalar"] = yeni_haftalar
            eski = None
            yeni = markdown(yeni_ust, GOVDE_VARSAYILAN)
        else:
            yeni_ust = dict(ust)
            if sinavlar is not None:
                yeni_ust["sinavlar"] = _sinavlari_birlestir(ust.get("sinavlar"), sinavlar)
            yeni_ust["haftalar"] = _haftalari_birlestir(ust.get("haftalar"), yeni_haftalar)
            eski = goruntu.metin(nesne)
            yeni = markdown(yeni_ust, govde)
        if yeni != eski:
            try:
                goruntu.degisiklikleri_kaydet({yol: (eski, yeni)}, "Ders haftaları güncellendi")
            except Hata as hata:
                if hata.kod == "yazim_dosyasi_degismis":
                    raise Hata(409, "ders_degismis",
                               "Ders dosyası değişti. Yeniden açıp tekrar deneyin.") from hata
                raise
    return getir(vt, vault, proje_id, kart_onbellegi=kart_onbellegi)
