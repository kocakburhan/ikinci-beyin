"""Konu durumu: deneme, kart ve kendini-test kaynaklarının birleşik sonucu."""

import threading
from collections import defaultdict
from decimal import Decimal
from typing import Any

import yaml

from beyin.http import Hata
from beyin.kartlar.ayristir import KartOnbellegi
from beyin.kartlar.zamanlama import simdi_utc
from beyin.kaynak.depo import ayir
from beyin.sinav import zayif
from beyin.sinav.depo import git_bas, wiki_konulari, wiki_konusu
from beyin.yazim.depo import Goruntu

KonuDurumu = dict[str, Any]

GUN_SN = 24 * 60 * 60
PENCERE_SN = 60 * GUN_SN
KART_DEGERLERI = {1: 0.0, 2: 0.5, 3: 0.85, 4: 1.0}

_KART_ONBELLEKLERI: dict[str, KartOnbellegi] = {}
_KART_ONBELLEK_KILIDI = threading.Lock()
_HAFTA_KONULARI: dict[tuple[str, str], tuple[str, tuple[str, ...]]] = {}
_HAFTA_KONULARI_KILIDI = threading.Lock()


def kart_onbellegi_getir(vault, mevcut=None):
    """Aynı kasa için tek kart önbelleği; önbellek Git başına bağlıdır."""
    if mevcut is not None:
        return mevcut
    anahtar = str(vault.dizin)
    with _KART_ONBELLEK_KILIDI:
        return _KART_ONBELLEKLERI.setdefault(anahtar, KartOnbellegi())


def _hafta_konulari(vault, bas, proje_idleri):
    """Haftaların `konular` alanlarındaki konular; proje başına Git başına önbellekli."""
    sonuc: dict[str, set[str]] = defaultdict(set)
    eksik = []
    for proje_id in proje_idleri:
        anahtar = (str(vault.dizin), proje_id)
        with _HAFTA_KONULARI_KILIDI:
            kayit = _HAFTA_KONULARI.get(anahtar)
        if kayit is not None and kayit[0] == bas:
            for konu in kayit[1]:
                sonuc[konu].add(proje_id)
        else:
            eksik.append(proje_id)
    if eksik:
        goruntu = Goruntu(vault, bas)
        for proje_id in eksik:
            yol = f"dersler/{proje_id}/ders.md"
            nesne = dict(goruntu.dosyalar(yol)).get(yol)
            konular: tuple[str, ...] = ()
            if nesne is not None:
                try:
                    ust, _ = ayir(goruntu.metin(nesne))
                except (Hata, ValueError, OverflowError, RecursionError, yaml.YAMLError):
                    ust = {}
                bulunan = []
                haftalar = ust.get("haftalar")
                if isinstance(haftalar, list):
                    for hafta in haftalar:
                        if not isinstance(hafta, dict):
                            continue
                        ham = hafta.get("konular")
                        if isinstance(ham, list):
                            for konu in ham:
                                if isinstance(konu, str) and konu.strip():
                                    bulunan.append(konu.strip())
                konular = tuple(bulunan)
            with _HAFTA_KONULARI_KILIDI:
                _HAFTA_KONULARI[(str(vault.dizin), proje_id)] = (bas, konular)
            for konu in konular:
                sonuc[konu].add(proje_id)
    return sonuc


def durum_adi(oran):
    if oran is None:
        return "bilinmiyor"
    if oran < 0.7:
        return "zayif"
    if oran < 0.85:
        return "orta"
    return "iyi"


def konu_durumlari(vt, vault, proje_id=None, *, kart_onbellegi=None, deneme_satirlari=None,
                   simdi_ts=None):
    simdi_ts = int(simdi_utc().timestamp()) if simdi_ts is None else int(simdi_ts)
    kesim = simdi_ts - PENCERE_SN
    bas = git_bas(vault)
    onbellek = kart_onbellegi_getir(vault, kart_onbellegi)

    # Kartlar: konuya ait güncel kartlar (Git başı önbellekli okunur).
    konu_kartlari: dict[str, list] = defaultdict(list)
    kart_konusu: dict[tuple[str, str], str] = {}
    kart_projeleri: dict[str, set[str]] = defaultdict(set)
    for pid, ders in onbellek.dersler(vault).items():
        if proje_id is not None and pid != proje_id:
            continue
        for kart in ders.kartlar:
            if kart.konu_id is None:
                continue
            konu = kart.konu_id.strip()
            if not konu:
                continue
            konu_kartlari[konu].append(kart)
            kart_konusu[(pid, kart.kart_id)] = konu
            kart_projeleri[konu].add(pid)

    # Deneme: tarih ağırlıklı oran, Git başına önbelleklenmiş satırlardan.
    satirlar = deneme_satirlari
    if satirlar is None:
        satirlar = zayif.deneme_satirlari(vt, vault, proje_id)
    denemeler = zayif.deneme_oranlari(satirlar)

    with vt.baglan() as db:
        wiki = wiki_konulari(db)
        if proje_id is None:
            proje_idleri = [satir[0] for satir in db.execute(
                "SELECT id FROM proje WHERE tur = 'ders' ORDER BY id"
            )]
        else:
            proje_idleri = [proje_id]
        kart_kayitlari = db.execute("""
            SELECT proje_id, kart_id, derece FROM kart_tekrar_gunlugu
            WHERE zaman >= ? ORDER BY zaman, id
        """, (kesim,)).fetchall()
        calisilan_kartlar = {
            (satir[0], satir[1]) for satir in db.execute(
                "SELECT DISTINCT proje_id, kart_id FROM kart_tekrar_gunlugu"
            )
        }
        test_kayitlari = db.execute("""
            SELECT id, proje_id, konu_id, soru_ozeti, dogru FROM kendini_test
            WHERE zaman >= ? ORDER BY zaman, id
        """, (kesim,)).fetchall()

    hafta_konulari = _hafta_konulari(vault, bas, proje_idleri)

    # Kart kayıtları: kart başına penceredeki son 3 planlı kayıt.
    karta_gore_kayitlar: dict[tuple[str, str], list[float]] = defaultdict(list)
    for satir in kart_kayitlari:
        kart_key = (satir["proje_id"], satir["kart_id"])
        if kart_key in kart_konusu:
            karta_gore_kayitlar[kart_key].append(KART_DEGERLERI[satir["derece"]])
    konu_kart_degerleri: dict[str, list[float]] = defaultdict(list)
    for kart_key, degerler in karta_gore_kayitlar.items():
        konu_kart_degerleri[kart_konusu[kart_key]].extend(degerler[-3:])

    # Kendini test: aynı soru için yalnızca son cevap; proje süzgeci null kayıtları dışlar.
    test_son: dict[tuple[str, str], Any] = {}
    test_projeleri: dict[str, set[str]] = defaultdict(set)
    for satir in test_kayitlari:
        if proje_id is not None and satir["proje_id"] != proje_id:
            continue
        test_son[(satir["konu_id"], satir["soru_ozeti"])] = satir
        if satir["proje_id"]:
            test_projeleri[satir["konu_id"]].add(satir["proje_id"])
    test_sayilari: dict[str, tuple[int, int]] = {}
    for (konu, _), satir in test_son.items():
        dogru, toplam = test_sayilari.get(konu, (0, 0))
        test_sayilari[konu] = (dogru + int(satir["dogru"]), toplam + 1)

    konular = set(konu_kartlari) | set(denemeler) | set(test_sayilari) | set(hafta_konulari)
    sonuc = []
    for konu in konular:
        kartlar = konu_kartlari.get(konu, [])
        degerler = konu_kart_degerleri.get(konu, [])
        kart_oran_decimal = (
            sum(Decimal(str(deger)) for deger in degerler) / len(degerler)
            if len(degerler) >= 3 else None
        )
        kart_oran = float(kart_oran_decimal) if kart_oran_decimal is not None else None
        kart_cal = sum(
            1 for kart in kartlar if (kart.proje_id, kart.kart_id) in calisilan_kartlar
        )
        ozet = denemeler.get(konu)
        deneme_oran = ozet["oran"] if ozet else None
        test_dogru, test_toplam = test_sayilari.get(konu, (0, 0))
        test_oran = (
            Decimal(test_dogru) / Decimal(test_toplam) if test_toplam >= 2 else None
        )

        agirlikli = []
        if deneme_oran is not None:
            agirlikli.append((3, Decimal(str(deneme_oran))))
        if kart_oran_decimal is not None:
            agirlikli.append((2, kart_oran_decimal))
        if test_oran is not None:
            agirlikli.append((1, test_oran))
        oran_decimal = (
            sum(agirlik * deger for agirlik, deger in agirlikli) / sum(
                agirlik for agirlik, _ in agirlikli
            ) if agirlikli else None
        )
        oran = float(oran_decimal) if oran_decimal is not None else None
        bilgi = wiki_konusu(wiki, konu)
        projeler = set(kart_projeleri.get(konu, set()))
        if ozet:
            projeler.update(ozet["projeler"])
        projeler.update(test_projeleri.get(konu, set()))
        projeler.update(hafta_konulari.get(konu, set()))
        sonuc.append({
            "konu": konu,
            "baslik": bilgi["baslik"],
            "yol": bilgi["yol"],
            "oran": oran,
            "durum": durum_adi(oran),
            "kart": {"toplam": len(kartlar), "calisilan": kart_cal, "oran": kart_oran},
            "deneme": {
                "oran": deneme_oran,
                "sayi": ozet["sayi"] if ozet else 0,
                "son_tarih": ozet["son_tarih"] if ozet else None,
            },
            "test": {"dogru": test_dogru, "toplam": test_toplam},
            "projeler": sorted(projeler),
        })
    return sorted(sonuc, key=lambda k: (k["oran"] is None, k["oran"] or 0.0, k["konu"]))


def kendini_test_kaydet(vt, oturum, *, istek_id, konu_id, proje_id, soru, dogru):
    """Aynı `istek_id` ikinci kez yazılmaz."""
    from hashlib import sha256

    from beyin.giris import oturum_kontrol
    from beyin.projeler import proje_bul

    ozet = sha256(soru.encode("utf-8")).hexdigest()[:16]
    zaman = int(simdi_utc().timestamp())
    with vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        if proje_id is not None:
            proje_bul(db, proje_id)
        db.execute("""
            INSERT INTO kendini_test (istek_id, proje_id, konu_id, soru_ozeti, dogru, zaman)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(istek_id) DO NOTHING
        """, (istek_id, proje_id, konu_id, ozet, int(bool(dogru)), zaman))
