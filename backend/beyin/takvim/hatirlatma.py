"""Görev ve etkinlik hatırlatmaları için saf hesap ve yardımcı fonksiyonlar."""

import re
from datetime import date, datetime

from beyin.icerik.taslaklar import tarih_oku

from . import zaman

ANAHTAR_DESENI = re.compile(
    r"^(gorev|etkinlik):([0-9a-f]{6}):(\d{4}-\d{2}-\d{2})T((?:[01][0-9]|2[0-3]):[0-5][0-9])$"
)
_ONLUK_EKLER = {10: "'da", 20: "'de", 30: "'da", 40: "'ta", 50: "'de"}


def anahtar_olustur(tur: str, oge_id: str, gun: str, saat: str) -> str:
    return f"{tur}:{oge_id}:{gun}T{saat}"


def anahtar_coz(anahtar: str) -> tuple[str, str, str, str] | None:
    eslesme = ANAHTAR_DESENI.fullmatch(anahtar)
    if not eslesme:
        return None
    tur, oge_id, gun, saat = eslesme.groups()
    if not tarih_oku(gun):
        return None
    return tur, oge_id, gun, saat


def hatirlat_dk(oge: dict, ayar: dict) -> int | None:
    deger = oge.get("hatirlat")
    if deger == "kapali":
        return None
    if isinstance(deger, int) and not isinstance(deger, bool):
        return deger
    return ayar["etkinlik_hatirlat_dk"]


def ornegi_bul(takvim, tur: str, oge_id: str, gun: str, saat: str) -> dict | None:
    if tur == "gorev":
        oge = takvim.depo.belge("gorev").ogeler.get(oge_id)
        if oge is None or oge["durum"] != "acik" or oge["oneri"]:
            return None
        if oge["gun"] != gun or oge["saat"] != saat:
            return None
        return dict(oge, tekrarli=False)
    if tur == "etkinlik":
        oge = takvim.depo.belge("etkinlik").ogeler.get(oge_id)
        if oge is None or oge["oneri"] or oge["baslangic"] != saat:
            return None
        if not zaman.tekrar_var(oge, date.fromisoformat(gun)):
            return None
        return dict(oge, tekrarli=bool(oge["tekrar"]))
    return None


def saat_eki(saat: str) -> str:
    hh, mm = int(saat[:2]), int(saat[3:])
    sayi = hh if mm == 0 else mm
    if sayi == 0:
        return "'da"
    if sayi % 10 == 0:
        return _ONLUK_EKLER[sayi]
    birler = sayi % 10
    if birler in (3, 4, 5):
        return "'te"
    if birler in (6, 9):
        return "'da"
    return "'de"


def bildirim_metni(saat: str, dk: int, *, ertelendi: bool = False) -> str:
    if ertelendi:
        return f"{saat} · ertelenen hatırlatma"
    if dk == 0:
        return f"Şimdi başlıyor · {saat}"
    return f"{saat}{saat_eki(saat)} başlıyor · {dk} dk sonra"


def hedef_adresi(tur: str, oge_id: str, gun: str, *, tekrarli: bool = False) -> str:
    ac = f"etkinlik:{oge_id}:{gun}" if tur == "etkinlik" and tekrarli else f"{tur}:{oge_id}"
    return f"/takvim?gorunum=hafta&tarih={gun}&ac={ac}"


def bildirim_verisi(anahtar: str, baslik: str, bildirim_zamani: int) -> dict:
    return {
        "baslik": baslik,
        "etiket": f"takvim:{anahtar}",
        "anahtar": anahtar,
        "eylemler": ["ertele", "ac"],
        "zaman": bildirim_zamani,
    }


def sessiz_an_mi(zaman_sn: int, ayar: dict) -> bool:
    saat = datetime.fromtimestamp(zaman_sn, zaman.ISTANBUL).strftime("%H:%M")
    return zaman.sessiz_mi(saat, ayar["sessiz_baslangic"], ayar["sessiz_bitis"])


def adaylar(takvim, ayar: dict, baslangic_sn: int, bitis_sn: int) -> list[dict]:
    if bitis_sn < baslangic_sn:
        return []
    ilk_gun = zaman.yerel_gun(baslangic_sn)
    son_gun = zaman.yerel_gun(bitis_sn) + zaman.GUN
    ilk_str, son_str = ilk_gun.isoformat(), son_gun.isoformat()
    sonuc = []

    for g in takvim.gorevler:
        if g["durum"] != "acik" or g["oneri"] or not g["gun"] or not g["saat"]:
            continue
        if not (ilk_str <= g["gun"] <= son_str):
            continue
        dk = hatirlat_dk(g, ayar)
        if dk is None:
            continue
        bas_sn = int(zaman.an(date.fromisoformat(g["gun"]), g["saat"]).timestamp())
        hat_sn = bas_sn - dk * 60
        if baslangic_sn <= hat_sn <= bitis_sn:
            sonuc.append({
                "anahtar": anahtar_olustur("gorev", g["id"], g["gun"], g["saat"]),
                "tur": "gorev",
                "id": g["id"],
                "baslik": g["baslik"],
                "proje": g["proje"],
                "gun": g["gun"],
                "saat": g["saat"],
                "dk": dk,
                "zaman": hat_sn,
                "baslangic": bas_sn,
                "tekrarli": False,
            })

    for e in takvim.etkinlikler(ilk_gun, son_gun):
        if e["oneri"] or not e["baslangic"] or e["tekrar_gunu"] < ilk_str:
            continue
        dk = hatirlat_dk(e, ayar)
        if dk is None:
            continue
        gun_str, saat_str = e["tekrar_gunu"], e["baslangic"]
        bas_sn = int(zaman.an(date.fromisoformat(gun_str), saat_str).timestamp())
        hat_sn = bas_sn - dk * 60
        if baslangic_sn <= hat_sn <= bitis_sn:
            sonuc.append({
                "anahtar": anahtar_olustur("etkinlik", e["id"], gun_str, saat_str),
                "tur": "etkinlik",
                "id": e["id"],
                "baslik": e["baslik"],
                "proje": e["proje"],
                "gun": gun_str,
                "saat": saat_str,
                "dk": dk,
                "zaman": hat_sn,
                "baslangic": bas_sn,
                "tekrarli": bool(e["tekrar"]),
            })

    sonuc.sort(key=lambda k: (k["zaman"], k["anahtar"]))
    return sonuc


def yaklasanlar(takvim, ayar: dict, db, simdi, gun_sayisi: int = 7) -> list[dict]:
    simdi_sn = int(simdi.timestamp()) if isinstance(simdi, datetime) else int(simdi)
    bitis_sn = simdi_sn + gun_sayisi * 86400
    kayitlar = {}

    for aday in adaylar(takvim, ayar, simdi_sn, bitis_sn):
        kayitlar[aday["anahtar"]] = {
            "anahtar": aday["anahtar"],
            "tur": aday["tur"],
            "id": aday["id"],
            "baslik": aday["baslik"],
            "proje": aday["proje"],
            "gun": aday["gun"],
            "saat": aday["saat"],
            "dk": aday["dk"],
            "zaman": aday["zaman"],
            "ertelendi": False,
            "sessiz": sessiz_an_mi(aday["zaman"], ayar),
        }

    ertelenenler = db.execute(
        "SELECT anahtar, tur, oge_id, gun, saat, zaman FROM takvim_erteleme WHERE zaman >= ? AND zaman <= ?",
        (simdi_sn, bitis_sn),
    ).fetchall()
    for satir in ertelenenler:
        oge = ornegi_bul(takvim, satir["tur"], satir["oge_id"], satir["gun"], satir["saat"])
        if oge is None:
            continue
        bas_sn = int(zaman.an(date.fromisoformat(satir["gun"]), satir["saat"]).timestamp())
        dk = max(0, (bas_sn - satir["zaman"]) // 60)
        kayitlar[satir["anahtar"]] = {
            "anahtar": satir["anahtar"],
            "tur": satir["tur"],
            "id": satir["oge_id"],
            "baslik": oge["baslik"],
            "proje": oge["proje"],
            "gun": satir["gun"],
            "saat": satir["saat"],
            "dk": dk,
            "zaman": satir["zaman"],
            "ertelendi": True,
            "sessiz": sessiz_an_mi(satir["zaman"], ayar),
        }

    return sorted(kayitlar.values(), key=lambda k: (k["zaman"], k["anahtar"]))
