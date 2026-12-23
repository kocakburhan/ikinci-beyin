"""Tekrar istatistikleri: öğrenme eğrisi, günlük özetler, ders ilerlemesi.

Hesap tanımları docs/TEKRAR-SOZLESME.md §4 birebir uygulanır. Bütün günler
Europe/Istanbul yerel günüdür; kayıt sırası (zaman, id)'dir.
"""

import json
import statistics
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Path, Request

from beyin.giris import Oturum
from beyin.http import Hata
from beyin.projeler import GORUNUR_PROJE

from . import zamanlama
from .api import (
    _aktif_dersler,
    _bugun_yeni_sayisi,
    _onbellek,
    _wiki_konular,
    ders_sayilari,
)
from .ayristir import BOS_DERS, Kart

router = APIRouter()

GunKimligi = Annotated[str, Path(pattern=r"^\d{4}-\d{2}-\d{2}$")]

# Gece yarısının iki yanındaki eski dakika adımlarını (v1: 1 dk / 10 dk) ayıklamak için:
# bir günün ilk planlı kaydı ancak önceki planlı kayıttan en az 8 saat sonraysa gözlem
# sayılır. Böylece gözlemler arasında en az bir uyku aralığı bulunur (§4).
GOZLEM_ARALIGI_SN = 8 * 3600

Kayit = tuple[int, str, str, int, int, str]


def _bugun_tarihi(bugun: str | date) -> date:
    return bugun if isinstance(bugun, date) else date.fromisoformat(bugun)


def _bugun_metni(bugun: str | date) -> str:
    return bugun.isoformat() if isinstance(bugun, date) else bugun


def _zaman_gun(zaman: int) -> str:
    return datetime.fromtimestamp(zaman, UTC).astimezone(zamanlama.ISTANBUL).date().isoformat()


def _kart_kayitlari(kayitlar: list[Kayit] | tuple[Kayit, ...]) -> dict[tuple[str, str], list[Kayit]]:
    gruplar: dict[tuple[str, str], list[Kayit]] = defaultdict(list)
    for kayit in kayitlar:
        gruplar[(kayit[1], kayit[2])].append(kayit)
    for liste in gruplar.values():
        liste.sort(key=lambda k: (k[3], k[0]))
    return dict(gruplar)


def _ogrenme_gunleri(kayitlar: list[Kayit] | tuple[Kayit, ...]) -> dict[tuple[str, str], str]:
    gruplar = _kart_kayitlari(kayitlar)
    return {anahtar: liste[0][5] for anahtar, liste in gruplar.items()}


def gecikmeli_gozlemler(
    kayitlar: list[Kayit] | tuple[Kayit, ...],
) -> dict[tuple[str, str], list[tuple[int, int, int, float]]]:
    """Kart başına gecikmeli gözlemler: (tur, zaman, derece, gecikme_gun)."""
    gruplar = _kart_kayitlari(kayitlar)
    sonuc: dict[tuple[str, str], list[tuple[int, int, int, float]]] = {}
    for anahtar in sorted(gruplar):
        liste = gruplar[anahtar]
        if not liste:
            sonuc[anahtar] = []
            continue
        ilk_gun = liste[0][5]
        onceki = liste[0]
        gozlemler: list[tuple[int, int, int, float]] = []
        tur = 0
        i = 1
        while i < len(liste):
            gun = liste[i][5]
            gunun_ilk = liste[i]
            gunun_son = liste[i]
            j = i + 1
            while j < len(liste) and liste[j][5] == gun:
                gunun_son = liste[j]
                j += 1
            if gun != ilk_gun:
                fark = gunun_ilk[3] - onceki[3]
                if fark >= GOZLEM_ARALIGI_SN:
                    tur += 1
                    gozlemler.append((tur, gunun_ilk[3], gunun_ilk[4], fark / 86400))
            onceki = gunun_son
            i = j
        sonuc[anahtar] = gozlemler
    return sonuc


def ogrenme_egrisi(
    gozlemler: dict[tuple[str, str], list[tuple[int, int, int, float]]],
    ogrenme_gunleri: dict[tuple[str, str], str],
    bugun: str | date,
) -> dict:
    bugun_str = _bugun_metni(bugun)
    kart_sayisi = len(ogrenme_gunleri)
    gozlem_sayisi = sum(len(liste) for liste in gozlemler.values())
    if gozlem_sayisi == 0:
        return {"noktalar": [], "kart_sayisi": kart_sayisi, "gozlem_sayisi": 0}

    en_buyuk_tur = max(
        gozlem[0] for liste in gozlemler.values() for gozlem in liste
    )
    beklenen_ilk = sum(1 for gun in ogrenme_gunleri.values() if gun < bugun_str)
    noktalar = []
    onceki_payda: int | None = None
    for tur in range(1, en_buyuk_tur + 1):
        tur_gozlemleri: list[tuple[int, int, int, float]] = []
        for liste in gozlemler.values():
            for gozlem in liste:
                if gozlem[0] == tur:
                    tur_gozlemleri.append(gozlem)
                    break
        payda = len(tur_gozlemleri)
        pay = sum(1 for gozlem in tur_gozlemleri if gozlem[2] in (2, 3, 4))
        if tur == 1:
            tamam = payda == beklenen_ilk
        else:
            tamam = payda == onceki_payda
        ortanca = round(float(statistics.median([g[3] for g in tur_gozlemleri])), 1)
        noktalar.append({
            "tur": tur,
            "pay": pay,
            "payda": payda,
            "tamam": tamam,
            "ortanca_gun": ortanca,
        })
        onceki_payda = payda

    return {
        "noktalar": noktalar,
        "kart_sayisi": kart_sayisi,
        "gozlem_sayisi": gozlem_sayisi,
    }


def son_yedi_gun(kayitlar: list[Kayit] | tuple[Kayit, ...], bugun: str | date) -> list[dict]:
    bugun_t = _bugun_tarihi(bugun)
    gunler = [(bugun_t - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    sayilar = {gun: 0 for gun in gunler}
    kartlar: dict[str, set[tuple[str, str]]] = {gun: set() for gun in gunler}
    for kayit in kayitlar:
        gun = kayit[5]
        if gun in sayilar:
            sayilar[gun] += 1
            kartlar[gun].add((kayit[1], kayit[2]))
    return [
        {"gun": gun, "kart": len(kartlar[gun]), "degerlendirme": sayilar[gun]}
        for gun in gunler
    ]


def seri(kayitlar: list[Kayit] | tuple[Kayit, ...], bugun: str | date) -> dict:
    bugun_t = _bugun_tarihi(bugun)
    bugun_str = bugun_t.isoformat()
    gunler = {kayit[5] for kayit in kayitlar}
    bugun_calisildi = bugun_str in gunler
    sayac = 0
    baslangic = bugun_t if bugun_calisildi else bugun_t - timedelta(days=1)
    while baslangic.isoformat() in gunler:
        sayac += 1
        baslangic -= timedelta(days=1)
    return {"gun": sayac, "bugun_calisildi": bugun_calisildi}


def bugun_dereceleri(kayitlar: list[Kayit] | tuple[Kayit, ...], bugun: str | date) -> dict[str, int]:
    bugun_str = _bugun_metni(bugun)
    sonuc = {"1": 0, "2": 0, "3": 0, "4": 0}
    for kayit in kayitlar:
        if kayit[5] == bugun_str:
            anahtar = str(kayit[4])
            if anahtar in sonuc:
                sonuc[anahtar] += 1
    return sonuc


def zorlanilanlar(kayitlar: list[Kayit] | tuple[Kayit, ...], bugun: str | date) -> list[dict]:
    bugun_str = _bugun_metni(bugun)
    gruplar = _kart_kayitlari(kayitlar)
    gozlemler = gecikmeli_gozlemler(kayitlar)
    sonuc = []
    for anahtar in sorted(gruplar):
        liste = gruplar[anahtar]
        bugunku = [kayit for kayit in liste if kayit[5] == bugun_str]
        if not bugunku:
            continue
        son_kayit = max(bugunku, key=lambda k: (k[3], k[0]))
        derece = son_kayit[4]
        if derece not in (1, 2):
            continue
        kart_gozlemleri = gozlemler.get(anahtar, [])
        unutma_gunleri = {
            _zaman_gun(gozlem[1]) for gozlem in kart_gozlemleri if gozlem[2] == 1
        }
        son_bes = kart_gozlemleri[-5:]
        tekrarli_gunler = {
            _zaman_gun(gozlem[1]) for gozlem in son_bes if gozlem[2] == 1
        }
        sonuc.append({
            "proje_id": anahtar[0],
            "kart_id": anahtar[1],
            "son_derece": derece,
            "unutma_gunu": len(unutma_gunleri),
            "tekrarlanan": len(tekrarli_gunler) >= 2,
        })
    return sonuc


def _kapsam_dersleri(db, proje_id: str | None):
    if proje_id is None:
        return _aktif_dersler(db)
    satir = db.execute(
        GORUNUR_PROJE + " AND p.id = ? AND p.tur = 'ders' AND p.arsivli = 0",
        (proje_id,),
    ).fetchone()
    if satir is None:
        raise Hata(404, "proje_bulunamadi", "Ders projesi bulunamadı.")
    return [satir]


def _kayitlari_yukle(db, proje_idleri: list[str], gun: str | None = None) -> list[Kayit]:
    if not proje_idleri:
        return []
    if gun is None:
        satirlar = db.execute(
            """
            SELECT id, proje_id, kart_id, zaman, derece, yerel_gun
            FROM kart_tekrar_gunlugu
            WHERE proje_id IN (SELECT value FROM json_each(?))
            ORDER BY zaman, id
            """,
            (json.dumps(proje_idleri),),
        ).fetchall()
    else:
        satirlar = db.execute(
            """
            SELECT id, proje_id, kart_id, zaman, derece, yerel_gun
            FROM kart_tekrar_gunlugu
            WHERE yerel_gun = ? AND proje_id IN (SELECT value FROM json_each(?))
            ORDER BY zaman, id
            """,
            (gun, json.dumps(proje_idleri)),
        ).fetchall()
    return [tuple(satir) for satir in satirlar]


def _konu_gorunumu(konu_id: str | None, konular: dict[str, tuple[str, str]]) -> dict | None:
    if konu_id is None:
        return None
    bulunan = konular.get(konu_id)
    if bulunan is None:
        return {"id": konu_id, "baslik": None, "yol": None}
    return {"id": konu_id, "baslik": bulunan[0], "yol": bulunan[1]}


@router.get("/kartlar/istatistik")
def kartlar_istatistik(
    request: Request,
    oturum: Oturum,
    proje_id: str | None = None,
    konu_id: str | None = None,
):
    simdi = zamanlama.simdi_utc()
    bugun = zamanlama.yerel_gun(simdi)
    gunluk_sinir = request.app.state.ayarlar.gunluk_yeni_kart
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)

    with request.app.state.vt.baglan() as db:
        projeler = _kapsam_dersleri(db, proje_id)
        proje_idleri = [proje["id"] for proje in projeler]
        butun_kayitlar = _kayitlari_yukle(db, proje_idleri)
        kalan_gunluk = max(0, gunluk_sinir - _bugun_yeni_sayisi(db, bugun))
        sayilar = ders_sayilari(db, request.app.state.vault, projeler, vault_dersleri, simdi)
        model_satiri = db.execute(
            "SELECT etkinlesti, gozlem_sayisi FROM kart_modeli"
            " WHERE durum = 'aktif' ORDER BY id DESC LIMIT 1"
        ).fetchone()

        kartlar: dict[tuple[str, str], Kart] = {}
        for proje in projeler:
            pid = proje["id"]
            dk = vault_dersleri.get(pid, BOS_DERS)
            for kart in dk.kartlar:
                kartlar[(pid, kart.kart_id)] = kart

        if konu_id is None:
            egri_kartlar = kartlar
        else:
            egri_kartlar = {
                anahtar: kart
                for anahtar, kart in kartlar.items()
                if kart.konu_id == konu_id
            }
        egri_kayitlari = [
            kayit for kayit in butun_kayitlar
            if (kayit[1], kayit[2]) in egri_kartlar
        ]
        gozlemler = gecikmeli_gozlemler(egri_kayitlari)
        ogrenme_gunleri = _ogrenme_gunleri(egri_kayitlari)
        egri = ogrenme_egrisi(gozlemler, ogrenme_gunleri, bugun)

        konu_idleri = {
            kart.konu_id for kart in kartlar.values() if kart.konu_id is not None
        }
        konular_sozlugu = _wiki_konular(db, konu_idleri)

    ders_adlari = {proje["id"]: proje["ad"] for proje in projeler}
    dersler = []
    for proje in projeler:
        pid = proje["id"]
        dk = vault_dersleri.get(pid, BOS_DERS)
        bugunku_kartlar = {
            kayit[2] for kayit in butun_kayitlar
            if kayit[1] == pid and kayit[5] == bugun
        }
        dersler.append({
            "proje_id": pid,
            "baslik": proje["ad"],
            "bugun": len(bugunku_kartlar),
            "kalan": sayilar[pid].vade + min(sayilar[pid].yeni_ham, kalan_gunluk),
            "toplam": len(dk.kartlar),
        })

    konu_sayilari: dict[str, int] = {}
    for kart in kartlar.values():
        if kart.konu_id is not None:
            konu_sayilari[kart.konu_id] = konu_sayilari.get(kart.konu_id, 0) + 1
    konular = [
        {
            "id": kid,
            "baslik": konular_sozlugu[kid][0] if kid in konular_sozlugu else None,
            "kart_sayisi": sayi,
        }
        for kid, sayi in sorted(konu_sayilari.items())
    ]

    zorlanilan = []
    for temel in zorlanilanlar(egri_kayitlari, bugun):
        anahtar = (temel["proje_id"], temel["kart_id"])
        kart = egri_kartlar[anahtar]
        zorlanilan.append({
            "proje_id": temel["proje_id"],
            "kart_id": temel["kart_id"],
            "ders": ders_adlari[temel["proje_id"]],
            "soru": kart.soru,
            "son_derece": temel["son_derece"],
            "unutma_gunu": temel["unutma_gunu"],
            "tekrarlanan": temel["tekrarlanan"],
            "konu": _konu_gorunumu(kart.konu_id, konular_sozlugu),
            "kaynak": kart.kaynak,
        })

    if model_satiri is not None:
        model = {
            "kisisel": True,
            "etkinlesti": model_satiri["etkinlesti"],
            "gozlem_sayisi": model_satiri["gozlem_sayisi"],
        }
    else:
        model = {"kisisel": False, "etkinlesti": None, "gozlem_sayisi": None}

    return {
        "kapsam": {"proje_id": proje_id, "konu_id": konu_id},
        "bugun": bugun,
        "egri": egri,
        "son7": son_yedi_gun(butun_kayitlar, bugun),
        "seri": seri(butun_kayitlar, bugun),
        "bugun_dereceler": bugun_dereceleri(butun_kayitlar, bugun),
        "dersler": dersler,
        "zorlanilan": zorlanilan,
        "konular": konular,
        "model": model,
    }


@router.get("/kartlar/gun/{gun}")
def kartlar_gun(
    gun: GunKimligi,
    request: Request,
    oturum: Oturum,
    proje_id: str | None = None,
):
    try:
        date.fromisoformat(gun)
    except ValueError:
        raise Hata(422, "gecersiz_istek", "Gönderilen bilgiler eksik veya geçersiz.") from None

    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    with request.app.state.vt.baglan() as db:
        projeler = _kapsam_dersleri(db, proje_id)
        proje_idleri = [proje["id"] for proje in projeler]
        kayitlar = _kayitlari_yukle(db, proje_idleri, gun=gun)

    ders_adlari = {proje["id"]: proje["ad"] for proje in projeler}
    kayitlar_yanit = []
    for kayit_id, pid, kart_id, zaman, derece, _ in kayitlar:
        dk = vault_dersleri.get(pid, BOS_DERS)
        kart = dk.harita.get(kart_id)
        kayitlar_yanit.append({
            "kayit_id": kayit_id,
            "zaman": zaman,
            "proje_id": pid,
            "kart_id": kart_id,
            "ders": ders_adlari[pid],
            "soru": kart.soru if kart is not None else None,
            "derece": derece,
        })
    return {"gun": gun, "kayitlar": kayitlar_yanit}
