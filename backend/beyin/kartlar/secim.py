"""Dinamik kart seçimi, puanlama, dinlenen kartlar ve süre hesabı (saf mantık).

Sözleşme: docs/OGRENME-SOZLESMESI.md §3.
"""

from __future__ import annotations

import random
import statistics
from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from beyin.ogrenme.haftalar import kart_haftaya_ait

from .ayristir import Kart
from .zamanlama import ISTANBUL, yerel_gun

GUN_SN = 24 * 60 * 60
GOZLEM_ARALIGI_SN = 8 * 3600
DINLENME_ARALIK_SN = 21 * GUN_SN
GOSTERIM_CEZA_PENCERE_SN = 6 * 3600
VARSAYILAN_SURE_SN = 20.0
EN_COK_KART_SURESI_SN = 180.0  # Açık unutulan kart süre hesabını bozmasın.
SINAV_YAKIN_GUN = 30
YENI_ARALIGI = 4


@dataclass(frozen=True)
class ZamanlamaBilgisi:
    vade: int
    durum: str
    son_tekrar: int | None


@dataclass(frozen=True)
class GecmisKaydi:
    id: int
    proje_id: str
    kart_id: str
    zaman: int
    derece: int
    yerel_gun: str
    sure_ms: int | None = None


@dataclass(frozen=True)
class SecilenKart:
    kart: Kart
    sebep: str
    gosterilen_soru: str
    cesit: int
    alistirma: bool
    puan: float
    tahmini_sn: float


@dataclass(frozen=True)
class SecimSonucu:
    kartlar: tuple[SecilenKart, ...]
    kalan_vade: int
    kalan_yeni: int
    dinlenen: int
    tahmini_dk: int


@dataclass(frozen=True)
class DersOzetSayilari:
    vade: int
    yeni_ham: int
    dinlenen: int
    sonraki_vade: int | None


def _gecmisi_grupla(
    gecmis: Sequence[GecmisKaydi],
) -> dict[tuple[str, str], list[GecmisKaydi]]:
    gruplar: dict[tuple[str, str], list[GecmisKaydi]] = defaultdict(list)
    for kayit in gecmis:
        gruplar[(kayit.proje_id, kayit.kart_id)].append(kayit)
    for liste in gruplar.values():
        liste.sort(key=lambda k: (k.zaman, k.id))
    return dict(gruplar)


def tekrarlanan_unutmalar(
    gecmis: Sequence[GecmisKaydi],
) -> dict[tuple[str, str], int]:
    """Tekrarlanan unutması olan kartları ve toplam unutma günü sayılarını döner.

    TEKRAR-SOZLESME §4: son 5 gecikmeli gözlemde, farklı günlerde en az 2 kez derece 1.
    `unutma_gunu`: bütün geçmişteki derece-1 gecikmeli gözlem günü sayısı.
    """
    gruplar = _gecmisi_grupla(gecmis)
    sonuc: dict[tuple[str, str], int] = {}
    for anahtar, liste in gruplar.items():
        if not liste:
            continue
        ilk_gun = liste[0].yerel_gun
        onceki = liste[0]
        gozlemler: list[tuple[int, int]] = []
        i = 1
        while i < len(liste):
            gun = liste[i].yerel_gun
            gunun_ilk = liste[i]
            gunun_son = liste[i]
            j = i + 1
            while j < len(liste) and liste[j].yerel_gun == gun:
                gunun_son = liste[j]
                j += 1
            if gun != ilk_gun and (gunun_ilk.zaman - onceki.zaman) >= GOZLEM_ARALIGI_SN:
                gozlemler.append((gunun_ilk.zaman, gunun_ilk.derece))
            onceki = gunun_son
            i = j
        if not gozlemler:
            continue
        son_bes = gozlemler[-5:]
        tekrarli_gunler = {
            yerel_gun(datetime.fromtimestamp(zaman, ISTANBUL))
            for zaman, derece in son_bes
            if derece == 1
        }
        if len(tekrarli_gunler) >= 2:
            tum_gunler = {
                yerel_gun(datetime.fromtimestamp(zaman, ISTANBUL))
                for zaman, derece in gozlemler
                if derece == 1
            }
            sonuc[anahtar] = len(tum_gunler)
    return sonuc


def kart_sinav_kapsaminda_mi(
    kart: Kart,
    sinav: Mapping[str, Any] | None,
    ders_haftalari: Sequence[Mapping[str, Any]] = (),
) -> bool:
    if sinav is None:
        return False
    kapsam_h = sinav.get("haftalar")
    if kapsam_h is None:
        return True
    if not kapsam_h:
        # "Tümü" kapsamı haftalar boşken boş küme dönebilir -> dersin tamamı.
        return not ders_haftalari
    for hafta in ders_haftalari:
        if hafta.get("hafta") in kapsam_h and kart_haftaya_ait(kart, hafta):
            return True
    return False


def _son_aralik_sn(zaman: ZamanlamaBilgisi | None) -> int:
    if zaman is None or zaman.son_tekrar is None:
        return 0
    return max(0, zaman.vade - zaman.son_tekrar)


def bugun_cevaplandi_mi(kayitlar: Sequence[GecmisKaydi], bugun: str) -> bool:
    return any(k.yerel_gun == bugun and k.derece in (3, 4) for k in kayitlar)


def basit_kart_mi(
    kayitlar: Sequence[GecmisKaydi],
    zaman: ZamanlamaBilgisi | None,
) -> bool:
    """Son iki planlı derecesi 4 ya da son üçü >=3 ve son aralığı >=21 gün."""
    if _son_aralik_sn(zaman) < DINLENME_ARALIK_SN:
        return False
    dereceler = [k.derece for k in kayitlar]
    if len(dereceler) >= 2 and dereceler[-1] == 4 and dereceler[-2] == 4:
        return True
    if len(dereceler) >= 3 and all(d >= 3 for d in dereceler[-3:]):
        return True
    return False


def dinleniyor_mu(
    kayitlar: Sequence[GecmisKaydi],
    zaman: ZamanlamaBilgisi | None,
    simdi_ts: int,
    *,
    sinav: Mapping[str, Any] | None,
    sinav_kapsamda: bool,
) -> bool:
    """Vadesi gelmiş basit kart dinleniyor mu?

    Gecikme son aralığın %50'sini aşarsa ya da kapsamındaki sınava <=14 gün kalırsa uyanır.
    """
    if zaman is None or zaman.vade > simdi_ts:
        return False
    if not basit_kart_mi(kayitlar, zaman):
        return False
    if sinav_kapsamda and sinav is not None and sinav["kalan_gun"] <= 14:
        return False
    aralik = _son_aralik_sn(zaman)
    gecikme = max(0, simdi_ts - zaman.vade)
    return gecikme <= aralik * 0.5


def _dinlenen_uyanma_ts(zaman: ZamanlamaBilgisi) -> int:
    aralik = _son_aralik_sn(zaman)
    return zaman.vade + int(aralik * 0.5) + 1


def _kart_sureleri(
    gecmis_gruplari: Mapping[tuple[str, str], Sequence[GecmisKaydi]],
) -> tuple[dict[tuple[str, str], float], float]:
    tum_sureler: list[float] = []
    kart_ortancalari: dict[tuple[str, str], float] = {}
    for anahtar, liste in gecmis_gruplari.items():
        sureler = [min(k.sure_ms / 1000.0, EN_COK_KART_SURESI_SN) for k in liste if k.sure_ms]
        if sureler:
            kart_ortancalari[anahtar] = float(statistics.median(sureler))
            tum_sureler.extend(sureler)
    genel = float(statistics.median(tum_sureler)) if tum_sureler else VARSAYILAN_SURE_SN
    return kart_ortancalari, genel


def _cesit_sec(
    kart: Kart,
    kayit_sayisi: int,
    cesitler: Sequence[tuple[int, str]],
    onceki_cesit: int | None = None,
) -> tuple[int, str]:
    adaylar: list[tuple[int, str]] = [(0, kart.soru), *cesitler]
    if len(adaylar) == 1:
        return 0, kart.soru
    idx = kayit_sayisi % len(adaylar)
    if onceki_cesit is not None and adaylar[idx][0] == onceki_cesit:
        idx = (idx + 1) % len(adaylar)
    return adaylar[idx]


def _puanla(
    *,
    zaman: ZamanlamaBilgisi,
    simdi_ts: int,
    sinav: Mapping[str, Any] | None,
    sinav_kapsamda: bool,
    konu_durumu: str | None,
    tekrarlanan: bool,
    gosterim_ts: int | None,
    rng: random.Random,
) -> tuple[float, str]:
    puan = 0.0
    sinav_aktif = False
    if sinav_kapsamda and sinav is not None and 0 <= sinav["kalan_gun"] <= 30:
        puan += 20.0 + 40.0 * (1.0 - sinav["kalan_gun"] / 30.0)
        sinav_aktif = True

    gecikme = max(0, simdi_ts - zaman.vade)
    aralik = _son_aralik_sn(zaman) or GUN_SN
    unutma_orani = min(1.0, gecikme / aralik)
    puan += 30.0 * unutma_orani

    if konu_durumu == "zayif":
        puan += 20.0
    elif konu_durumu == "orta":
        puan += 8.0

    if tekrarlanan:
        puan += 10.0

    if (
        gosterim_ts is not None
        and 0 <= (simdi_ts - gosterim_ts) <= GOSTERIM_CEZA_PENCERE_SN
        and (zaman.son_tekrar is None or zaman.son_tekrar < gosterim_ts)
    ):
        puan -= 50.0

    puan += rng.uniform(0.0, 8.0)

    if sinav_aktif:
        sebep = "sinav"
    elif konu_durumu == "zayif" or tekrarlanan:
        sebep = "zayif"
    elif unutma_orani >= 0.5:
        sebep = "unutulmak_uzere"
    else:
        sebep = "tekrar"
    return puan, sebep


def _yeni_kartlari_dagit(
    ders_sirasi: Sequence[str],
    ders_yenileri: Mapping[str, Sequence[Kart]],
    sinavlar: Mapping[str, Mapping[str, Any]],
    kalan_gunluk: int,
) -> list[Kart]:
    if kalan_gunluk <= 0:
        return []
    def yakin(pid: str) -> bool:
        return pid in sinavlar and sinavlar[pid]["kalan_gun"] <= SINAV_YAKIN_GUN

    sinavli = sorted(
        (pid for pid in ders_sirasi if yakin(pid) and ders_yenileri.get(pid)),
        key=lambda pid: (sinavlar[pid]["kalan_gun"], ders_sirasi.index(pid)),
    )
    sinavsiz = [pid for pid in ders_sirasi if not yakin(pid) and ders_yenileri.get(pid)]

    secilen: list[Kart] = []
    for pid in sinavli:
        for kart in ders_yenileri[pid]:
            if len(secilen) >= kalan_gunluk:
                return secilen
            secilen.append(kart)

    if sinavsiz and len(secilen) < kalan_gunluk:
        indeksler = {pid: 0 for pid in sinavsiz}
        while len(secilen) < kalan_gunluk:
            eklendi = False
            for pid in sinavsiz:
                i = indeksler[pid]
                liste = ders_yenileri[pid]
                if i < len(liste):
                    secilen.append(liste[i])
                    indeksler[pid] = i + 1
                    eklendi = True
                    if len(secilen) >= kalan_gunluk:
                        break
            if not eklendi:
                break
    return secilen


def _harmanla(
    vadeli: Sequence[SecilenKart],
    yeniler: Sequence[SecilenKart],
) -> list[SecilenKart]:
    sonuc: list[SecilenKart] = []
    vi = 0
    yi = 0
    while vi < len(vadeli) or yi < len(yeniler):
        for _ in range(YENI_ARALIGI):
            if vi < len(vadeli):
                sonuc.append(vadeli[vi])
                vi += 1
        if yi < len(yeniler):
            sonuc.append(yeniler[yi])
            yi += 1
    return sonuc


def _ayni_konuyu_ayir(kartlar: Sequence[SecilenKart]) -> list[SecilenKart]:
    kalan = list(kartlar)
    sonuc: list[SecilenKart] = []
    while kalan:
        son_konu = sonuc[-1].kart.konu_id if sonuc else None
        secilen_idx = 0
        if son_konu is not None:
            for i, aday in enumerate(kalan):
                if aday.kart.konu_id != son_konu:
                    secilen_idx = i
                    break
        sonuc.append(kalan.pop(secilen_idx))
    return sonuc


def ozet_sayilari(
    *,
    ders_kartlari: Mapping[str, Sequence[Kart]],
    zamanlamalar: Mapping[tuple[str, str], ZamanlamaBilgisi],
    gecmis: Sequence[GecmisKaydi],
    sinavlar: Mapping[str, Mapping[str, Any]],
    haftalar: Mapping[str, Sequence[Mapping[str, Any]]],
    simdi: datetime,
) -> dict[str, DersOzetSayilari]:
    """Her ders için gösterilebilir vade, ham yeni, dinlenen ve sonraki vade sayıları."""
    simdi_ts = int(simdi.timestamp())
    bugun = yerel_gun(simdi)
    gece = simdi.astimezone(ISTANBUL).replace(hour=0, minute=0, second=0, microsecond=0)
    yarin_ts = int((gece + timedelta(days=1)).timestamp())
    gecmis_gruplari = _gecmisi_grupla(gecmis)

    sonuc: dict[str, DersOzetSayilari] = {}
    for pid, kartlar in ders_kartlari.items():
        vade = 0
        yeni_ham = 0
        dinlenen = 0
        sonraki_vade: int | None = None
        sinav = sinavlar.get(pid)
        ders_h = haftalar.get(pid, ())

        for kart in kartlar:
            anahtar = (pid, kart.kart_id)
            kayitlar = gecmis_gruplari.get(anahtar, ())
            zaman = zamanlamalar.get(anahtar)
            if bugun_cevaplandi_mi(kayitlar, bugun):
                # Bugün bilinen kart en erken yarın gelir.
                if zaman is not None:
                    gelis = max(zaman.vade, yarin_ts)
                    if sonraki_vade is None or gelis < sonraki_vade:
                        sonraki_vade = gelis
                continue
            if zaman is None:
                yeni_ham += 1
            elif zaman.vade <= simdi_ts:
                kapsamda = kart_sinav_kapsaminda_mi(kart, sinav, ders_h)
                if dinleniyor_mu(kayitlar, zaman, simdi_ts, sinav=sinav, sinav_kapsamda=kapsamda):
                    dinlenen += 1
                    uyanma = _dinlenen_uyanma_ts(zaman)
                    if sonraki_vade is None or uyanma < sonraki_vade:
                        sonraki_vade = uyanma
                else:
                    vade += 1
            else:
                if sonraki_vade is None or zaman.vade < sonraki_vade:
                    sonraki_vade = zaman.vade

        sonuc[pid] = DersOzetSayilari(
            vade=vade,
            yeni_ham=yeni_ham,
            dinlenen=dinlenen,
            sonraki_vade=sonraki_vade,
        )
    return sonuc


def kart_sirasi_sec(
    *,
    ders_sirasi: Sequence[str],
    ders_kartlari: Mapping[str, Sequence[Kart]],
    zamanlamalar: Mapping[tuple[str, str], ZamanlamaBilgisi],
    gecmis: Sequence[GecmisKaydi],
    sinavlar: Mapping[str, Mapping[str, Any]],
    konu_durumlari: Mapping[str, str],
    haftalar: Mapping[str, Sequence[Mapping[str, Any]]] = (),  # type: ignore[assignment]
    gosterimler: Mapping[tuple[str, str], int] = (),  # type: ignore[assignment]
    cesitler: Mapping[tuple[str, str], Sequence[tuple[int, str]]] = (),  # type: ignore[assignment]
    onceki_cesitler: Mapping[tuple[str, str], int] = (),  # type: ignore[assignment]
    kalan_gunluk_yeni: int = 20,
    simdi: datetime,
    rng: random.Random | None = None,
    konu_id: str | None = None,
    hafta: int | None = None,
    sure_dk: int | None = None,
    limit: int = 50,
) -> SecimSonucu:
    """Gösterilecek kart sırasını saf fonksiyon olarak hesaplar."""
    if rng is None:
        rng = random.Random()
    haftalar_harita: Mapping[str, Sequence[Mapping[str, Any]]] = haftalar or {}
    gosterim_harita: Mapping[tuple[str, str], int] = gosterimler or {}
    cesit_harita: Mapping[tuple[str, str], Sequence[tuple[int, str]]] = cesitler or {}
    onceki_cesit_harita: Mapping[tuple[str, str], int] = onceki_cesitler or {}

    simdi_ts = int(simdi.timestamp())
    bugun = yerel_gun(simdi)
    gecmis_gruplari = _gecmisi_grupla(gecmis)
    tekrarlanan_harita = tekrarlanan_unutmalar(gecmis)
    kart_sure_harita, genel_sure = _kart_sureleri(gecmis_gruplari)
    suzgecli = konu_id is not None or hafta is not None

    vadeli_adaylar: list[tuple[float, int, int, SecilenKart]] = []
    ders_yenileri: dict[str, list[Kart]] = {pid: [] for pid in ders_sirasi}
    alistirma_adaylar: list[tuple[float, int, int, SecilenKart]] = []
    dinlenen_sayisi = 0

    for ders_idx, pid in enumerate(ders_sirasi):
        sinav = sinavlar.get(pid)
        ders_h = haftalar_harita.get(pid, ())
        hedef_hafta = (
            next((h for h in ders_h if h.get("hafta") == hafta), None)
            if hafta is not None
            else None
        )
        for kart_idx, kart in enumerate(ders_kartlari.get(pid, ())):
            if konu_id is not None and kart.konu_id != konu_id:
                continue
            if hafta is not None:
                if hedef_hafta is None or not kart_haftaya_ait(kart, hedef_hafta):
                    continue

            anahtar = (pid, kart.kart_id)
            kayitlar = gecmis_gruplari.get(anahtar, ())
            if bugun_cevaplandi_mi(kayitlar, bugun):
                continue

            zaman = zamanlamalar.get(anahtar)
            kapsamda = kart_sinav_kapsaminda_mi(kart, sinav, ders_h)
            k_durum = konu_durumlari.get(kart.konu_id) if kart.konu_id else None
            tekrarlanan = anahtar in tekrarlanan_harita
            gosterim_ts = gosterim_harita.get(anahtar)
            tahmini_sn = kart_sure_harita.get(anahtar, genel_sure)
            cesit_no, gosterilen_soru = _cesit_sec(
                kart, len(kayitlar), cesit_harita.get(anahtar, ()), onceki_cesit_harita.get(anahtar)
            )

            if zaman is None:
                ders_yenileri[pid].append(kart)
            elif zaman.vade <= simdi_ts:
                if dinleniyor_mu(kayitlar, zaman, simdi_ts, sinav=sinav, sinav_kapsamda=kapsamda):
                    dinlenen_sayisi += 1
                    continue
                puan, sebep = _puanla(
                    zaman=zaman,
                    simdi_ts=simdi_ts,
                    sinav=sinav,
                    sinav_kapsamda=kapsamda,
                    konu_durumu=k_durum,
                    tekrarlanan=tekrarlanan,
                    gosterim_ts=gosterim_ts,
                    rng=rng,
                )
                vadeli_adaylar.append((
                    puan,
                    ders_idx,
                    kart_idx,
                    SecilenKart(
                        kart=kart,
                        sebep=sebep,
                        gosterilen_soru=gosterilen_soru,
                        cesit=cesit_no,
                        alistirma=False,
                        puan=puan,
                        tahmini_sn=tahmini_sn,
                    ),
                ))
            elif suzgecli:
                son_derece = kayitlar[-1].derece if kayitlar else None
                zayif_kart = k_durum == "zayif" or tekrarlanan or (son_derece is not None and son_derece <= 2)
                if zayif_kart:
                    puan, sebep = _puanla(
                        zaman=zaman,
                        simdi_ts=simdi_ts,
                        sinav=sinav,
                        sinav_kapsamda=kapsamda,
                        konu_durumu=k_durum,
                        tekrarlanan=tekrarlanan,
                        gosterim_ts=gosterim_ts,
                        rng=rng,
                    )
                    alistirma_adaylar.append((
                        puan,
                        ders_idx,
                        kart_idx,
                        SecilenKart(
                            kart=kart,
                            sebep=sebep,
                            gosterilen_soru=gosterilen_soru,
                            cesit=cesit_no,
                            alistirma=True,
                            puan=puan,
                            tahmini_sn=tahmini_sn,
                        ),
                    ))

    vadeli_adaylar.sort(key=lambda oge: (-oge[0], oge[1], oge[2]))
    vadeli_sirali = [oge[3] for oge in vadeli_adaylar]

    # Ders içindeki yeni kartlar: son 6 saatte gösterilip cevaplanmayanlar arkaya düşer.
    sirali_ders_yenileri: dict[str, list[Kart]] = {}
    for pid, liste in ders_yenileri.items():
        if not liste:
            sirali_ders_yenileri[pid] = []
            continue
        sinav = sinavlar.get(pid)
        ders_h = haftalar_harita.get(pid, ())
        sirali_ders_yenileri[pid] = sorted(
            liste,
            key=lambda k: (
                1
                if (
                    (gt := gosterim_harita.get((pid, k.kart_id))) is not None
                    and 0 <= (simdi_ts - gt) <= GOSTERIM_CEZA_PENCERE_SN
                )
                else 0,
                0 if (sinav is not None and sinav["kalan_gun"] <= 30 and kart_sinav_kapsaminda_mi(k, sinav, ders_h)) else 1,
            ),
        )

    secilen_yeni_kartlar = _yeni_kartlari_dagit(
        ders_sirasi, sirali_ders_yenileri, sinavlar, kalan_gunluk_yeni
    )
    yeni_sirali = [
        SecilenKart(
            kart=kart,
            sebep="yeni",
            gosterilen_soru=kart.soru,
            cesit=0,
            alistirma=False,
            puan=0.0,
            tahmini_sn=kart_sure_harita.get((kart.proje_id, kart.kart_id), genel_sure),
        )
        for kart in secilen_yeni_kartlar
    ]

    harmanli = _harmanla(vadeli_sirali, yeni_sirali)
    if alistirma_adaylar:
        alistirma_adaylar.sort(key=lambda oge: (-oge[0], oge[1], oge[2]))
        harmanli.extend(oge[3] for oge in alistirma_adaylar)

    sirali = _ayni_konuyu_ayir(harmanli)

    butce_sn = sure_dk * 60.0 if sure_dk is not None else None
    son_liste: list[SecilenKart] = []
    toplam_sn = 0.0
    for oge in sirali:
        if len(son_liste) >= limit:
            break
        if butce_sn is not None and son_liste and toplam_sn + oge.tahmini_sn > butce_sn:
            break
        son_liste.append(oge)
        toplam_sn += oge.tahmini_sn

    vade_donen = sum(1 for k in son_liste if not k.alistirma and k.sebep != "yeni")
    yeni_donen = sum(1 for k in son_liste if not k.alistirma and k.sebep == "yeni")
    tahmini_dk = max(1, round(toplam_sn / 60.0)) if son_liste else 0

    return SecimSonucu(
        kartlar=tuple(son_liste),
        kalan_vade=max(0, len(vadeli_sirali) - vade_donen),
        kalan_yeni=max(0, len(yeni_sirali) - yeni_donen),
        dinlenen=dinlenen_sayisi,
        tahmini_dk=tahmini_dk,
    )
