"""Otomatik FSRS kişiselleştirme: parametre eğitimi, doğrulama, yükleme ve geri dönüş.

Yöntem
------
Kullanıcının gerçek planlı tekrar geçmişinden `fsrs-rs-python` (`FSRS.compute_parameters`)
ile 21 parametreli FSRS-6 aday modeli üretilir. Zamanlama her zamanki gibi `fsrs` 6.3.4
`Scheduler` ile ve sabit `%90` hedef hatırlamayla yapılır; hedef hatırlama değiştirilmez,
en iyi hatırlama aranmaz ve dış hizmete veri gönderilmez.

Veri seçimi
-----------
- Yalnızca `kart_tekrar_gunlugu` (planlı değerlendirmeler) okunur ve var olan `proje`
  satırlarına bağlı kayıtlar alınır (silinmiş projelerin kayıtları dışlanır).
- Geri alınan kayıtlar günlükten silinmiştir; `kart_geri_alma` tablosu hiçbir zaman okunmaz.
- Alıştırma ve kaydetme işlemleri günlüğe yazılmadığı için eğitime girmez.
- Kayıtlar kart bazında `(proje_id, kart_id)` için `(zaman, id)` sırasıyla okunur.
- `delta_t`, `Europe/Istanbul` yerel gün farkıdır (aynı gün `0`). Aynı gün içindeki eski
  öğrenme/yeniden öğrenme adımları bağlam olarak `FSRSItem` geçmişinde korunur; yalnızca
  `delta_t > 0` olan gecikmeli tekrarlar hedef gözlem olur.
- Derecesi `1–4` dışında, zamanı geçersiz veya gün sırası bozuk kayıtlar ayıklanır ve
  `bozuk_kayit` sayacında raporlanır.

Zaman ayrımı (geleceğe sızıntı yok)
-----------------------------------
Hedef gözlemler `(zaman, gunluk_id)` sırasıyla dizilir. Ayrım zamanı `T`, ayrılmış
değerlendirme kümesinde en az `ASGARI_AYRILMIS_GOZLEM` gözlem kalacak biçimde son `%20`
diliminin başlangıç zamanı seçilir (`idx = min(int(N * 0.80), N - ASGARI_AYRILMIS_GOZLEM)`).
- Eğitim öğeleri: hedef zamanı `< T` olan gözlemler (geçmişleri de `< T`).
- Değerlendirme öğeleri: hedef zamanı `>= T` olan gözlemler (öncesindeki geçmiş bağlam
  olarak kullanılır, ancak hedef geleceği eğitime sızmaz).

Ölçütler (ayrılmış sonraki dönemde, aday vs mevcut aktif/varsayılan model)
--------------------------------------------------------------------------
1. Logaritmik kayıp:
   - `fsrs-rs-python` `evaluate()` çıktısı (`log_kayip`, kronolojik sıra korunarak).
   - Ağırlıksız gözlem başına logaritmik kayıp (`ortalama_log_kayip`) ve kart bazında
     eşli bootstrap (`BOOTSTRAP_TEKRAR = 2000`, sabit tohum `BOOTSTRAP_TOHUM`) ile
     `aday - mevcut` farkının `%95` güven aralığı (`[guven_araligi_alt, guven_araligi_ust]`).
2. Kalibrasyon uyumu: `fsrs-rs-python` `evaluate().rmse_bins` (`rmse_bins`).
3. Tekrar yükü: `fsrs_rs_python.simulate()` ile aynı kart kümesi büyüklüğü ve `%90` hedef
   hatırlamada simüle edilen ortalama günlük tekrar sayısı (`tekrar_yuku`).

Kabul sınırları ve gerekçeleri
------------------------------
Aday model yalnızca aşağıdaki 4 koşulun tamamı sağlanırsa aktif edilir:
1. Parametre sınır denetimi: 21 sonlu sayı ve `fsrs` `LOWER_BOUNDS_PARAMETERS`..
   `UPPER_BOUNDS_PARAMETERS` aralığında olmalı (`zamanlama.zamanlayici("v2", ...)` ile
   doğrulanır). Yalnızca `1e-5` içindeki float32 yuvarlama taşmaları sınıra kırpılır ve
   kaydedilir; gerçek sınır dışı adaylar reddedilir.
2. Anlamlı logaritmik kayıp iyileşmesi: kart bazında eşli bootstrap `%95` güven
   aralığının üst sınırı `< 0` ve `aday.log_kayip < mevcut.log_kayip`.
3. Kalibrasyonun bozulmaması: `aday.rmse_bins <= mevcut.rmse_bins + 0.01`.
   Küçük örneklemde kutulama (binning) gürültüsüne `+0.01` pay tanınır; daha büyük
   kötüleşme reddedilir.
4. Makul tekrar yükü: `0.25 <= aday_yuk / mevcut_yuk <= 3.5`.
   Gerçek hızlı unutan bir kullanıcı `%90` hatırlama için varsayılanın ~2–2.5 katı tekrar
   gerektirebilir; yavaş unutan bir kullanıcı ~0.4–0.5 katına düşebilir. `0.25–3.5` aralığı
   bu gerçekçi kişiselleştirmelere izin verirken, aralıkları sıfırlayan veya patlatan
   bozuk parametreleri engeller.

Asgari veri gereği ve sentetik güç analizi
------------------------------------------
Eşikler rastgele seçilmemiş, `python -m beyin.kartlar.kisisellestirme guc-analizi`
komutuyla yürütülen sentetik güç analiziyle doğrulanmıştır:
- `ASGARI_TOPLAM_GOZLEM = 500` (eğitim ~400+, ayrılmış değerlendirme >= 100):
  Daha küçük geçmişlerde (N < 400, ayrılmış < 80) varsayılanla aynı kullanıcıda yanlış
  kabul oranı %15–20'ye çıkarken, N >= 500 ve ayrılmış >= 100 eşiğinde yanlış kabul
  ~%5 düzeyine iner ve farklı kullanıcıda güç belirgin biçimde yükselir.
- `ASGARI_AYRILMIS_GOZLEM = 100` ve `ASGARI_AYRILMIS_KART = 25`:
  Kart bazında küme bootstrap'ının kararlı güven aralığı üretmesi için gerekir.
- `ASGARI_KART_SAYISI = 60`: tekil kartlara aşırı uyumu engeller.
- `ASGARI_BASARI_ORNEGI = 120` ve `ASGARI_UNUTMA_ORNEGI = 40`:
  Hem hatırlama eğrisinin hem unutma sonrası kararlılık parametrelerinin tahmin
  edilebilmesi için iki sınıfın da yeterince gözlenmesi gerekir.
- `ASGARI_ZAMAN_KAPSAMI_GUN = 30`: birkaç günlük yoğun çalışmadan uzun vadeli unutma
  parametreleri öğrenilmesini engeller.
- `YENIDEN_EGITIM_YENI_GOZLEM = 200`: son denemeden sonra en az 200 yeni gecikmeli
  gözlem birikmeden yeniden eğitim tetiklenmez (işçi yükünü sınırlı tutar).
"""

from __future__ import annotations

import argparse
import json
import logging
import math
import random
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from sqlite3 import Connection
from time import time

import fsrs
import fsrs_rs_python as frp
import numpy as np
from fsrs.scheduler import LOWER_BOUNDS_PARAMETERS, UPPER_BOUNDS_PARAMETERS

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.gunluk import kaydet

from . import model, zamanlama

KUTUPHANE = "fsrs-rs-python 0.9.3 / fsrs 6.3.4"

# Sentetik güç analiziyle belirlenen asgari veri eşikleri.
ASGARI_TOPLAM_GOZLEM = 500
ASGARI_AYRILMIS_GOZLEM = 100
ASGARI_AYRILMIS_KART = 25
ASGARI_BASARI_ORNEGI = 120
ASGARI_UNUTMA_ORNEGI = 40
ASGARI_KART_SAYISI = 60
ASGARI_ZAMAN_KAPSAMI_GUN = 30
YENIDEN_EGITIM_YENI_GOZLEM = 200

EGITIM_ORANI = 0.80
RMSE_ARTIS_SINIRI = 0.01
YUK_ALT_ORAN = 0.25
YUK_UST_ORAN = 3.5

BOOTSTRAP_TEKRAR = 2000
BOOTSTRAP_TOHUM = 20261215
SIMULASYON_TOHUM = 20261215
EGITIM_TOHUM = 20261215
KIRPMA_TOLERANSI = 1e-5
PARAMETRE_SAYISI = len(zamanlama.VARSAYILAN_PARAMETRELER)


@dataclass(frozen=True)
class Gozlem:
    gunluk_id: int
    kart_anahtari: tuple[str, str]
    zaman: int
    gun: date
    derece: int
    delta_t: int
    gecmis: frp.FSRSItem
    oge: frp.FSRSItem


@dataclass(frozen=True)
class VeriOzeti:
    gozlemler: list[Gozlem]
    bozuk_kayit: int
    son_gunluk_id: int | None
    veri_baslangic: int | None
    veri_bitis: int | None
    kart_sayisi: int
    basari_sayisi: int
    unutma_sayisi: int
    zaman_kapsami_gun: int


@dataclass(frozen=True)
class EgitimSonucu:
    durum: str
    model_id: int | None
    neden: str | None = None
    degerlendirme: dict | None = None


@dataclass(frozen=True)
class GeriDonusSonucu:
    emekli_edilen_id: int | None
    yeni_aktif_id: int | None
    aciklama: str


def _simdi() -> int:
    return int(time())


def _yerel_tarih(zaman: int) -> date:
    return datetime.fromtimestamp(zaman, UTC).astimezone(zamanlama.ISTANBUL).date()


def veriyi_hazirla(db: Connection) -> VeriOzeti:
    """Planlı günlük kayıtlarından kronolojik FSRS gözlemleri üretir.

    Yalnızca var olan projelere bağlı `kart_tekrar_gunlugu` satırları okunur.
    `kart_geri_alma` tablosu okunmaz. Bozuk kayıtlar atlanır ve sayılır.
    """
    satirlar = db.execute("""
        SELECT g.id, g.proje_id, g.kart_id, g.zaman, g.derece
        FROM kart_tekrar_gunlugu g
        INNER JOIN proje p ON p.id = g.proje_id
        ORDER BY g.proje_id, g.kart_id, g.zaman, g.id
    """).fetchall()

    gozlemler: list[Gozlem] = []
    bozuk_kayit = 0
    son_gunluk_id: int | None = None
    kart_kumesi: set[tuple[str, str]] = set()
    basari_sayisi = 0
    unutma_sayisi = 0

    aktif_kart: tuple[str, str] | None = None
    onceki_gun: date | None = None
    onceki_zaman: int | None = None
    kart_gecmisi: list[frp.FSRSReview] = []

    for satir in satirlar:
        kayit_id = satir["id"]
        derece = satir["derece"]
        zaman = satir["zaman"]
        if (
            not isinstance(zaman, int)
            or isinstance(zaman, bool)
            or zaman <= 0
            or not isinstance(derece, int)
            or isinstance(derece, bool)
            or derece not in (1, 2, 3, 4)
        ):
            bozuk_kayit += 1
            continue

        try:
            gun = _yerel_tarih(zaman)
        except (OverflowError, OSError, ValueError):
            bozuk_kayit += 1
            continue

        anahtar = (str(satir["proje_id"]), str(satir["kart_id"]))
        if anahtar != aktif_kart:
            aktif_kart = anahtar
            onceki_gun = gun
            onceki_zaman = zaman
            kart_gecmisi = [frp.FSRSReview(derece, 0)]
            if son_gunluk_id is None or kayit_id > son_gunluk_id:
                son_gunluk_id = int(kayit_id)
            continue

        assert onceki_gun is not None and onceki_zaman is not None
        delta_t = (gun - onceki_gun).days
        if zaman < onceki_zaman or delta_t < 0:
            bozuk_kayit += 1
            continue

        gecmis_kopya = list(kart_gecmisi)
        yeni_tekrar = frp.FSRSReview(derece, delta_t)
        kart_gecmisi.append(yeni_tekrar)
        onceki_gun = gun
        onceki_zaman = zaman
        if son_gunluk_id is None or kayit_id > son_gunluk_id:
            son_gunluk_id = int(kayit_id)

        if delta_t > 0:
            gozlemler.append(
                Gozlem(
                    gunluk_id=int(kayit_id),
                    kart_anahtari=anahtar,
                    zaman=int(zaman),
                    gun=gun,
                    derece=int(derece),
                    delta_t=int(delta_t),
                    gecmis=frp.FSRSItem(gecmis_kopya),
                    oge=frp.FSRSItem(list(kart_gecmisi)),
                )
            )
            kart_kumesi.add(anahtar)
            if derece == 1:
                unutma_sayisi += 1
            else:
                basari_sayisi += 1

    gozlemler.sort(key=lambda g: (g.zaman, g.gunluk_id))
    if gozlemler:
        veri_baslangic = gozlemler[0].zaman
        veri_bitis = gozlemler[-1].zaman
        zaman_kapsami_gun = (gozlemler[-1].gun - gozlemler[0].gun).days
    else:
        veri_baslangic = None
        veri_bitis = None
        zaman_kapsami_gun = 0

    return VeriOzeti(
        gozlemler=gozlemler,
        bozuk_kayit=bozuk_kayit,
        son_gunluk_id=son_gunluk_id,
        veri_baslangic=veri_baslangic,
        veri_bitis=veri_bitis,
        kart_sayisi=len(kart_kumesi),
        basari_sayisi=basari_sayisi,
        unutma_sayisi=unutma_sayisi,
        zaman_kapsami_gun=zaman_kapsami_gun,
    )


def zaman_ayir(gozlemler: Sequence[Gozlem]) -> tuple[list[Gozlem], list[Gozlem], int] | None:
    """Gözlemleri hedef zamanı T'ye göre kronolojik eğitim (< T) ve değerlendirme (>= T) diye ayırır."""
    toplam = len(gozlemler)
    if toplam < 2:
        return None
    bolme_indeksi = min(int(toplam * EGITIM_ORANI), toplam - ASGARI_AYRILMIS_GOZLEM)
    if bolme_indeksi <= 0:
        bolme_indeksi = int(toplam * EGITIM_ORANI)
    if bolme_indeksi <= 0 or bolme_indeksi >= toplam:
        return None
    ayrim_zamani = gozlemler[bolme_indeksi].zaman
    egitim = [g for g in gozlemler if g.zaman < ayrim_zamani]
    degerlendirme = [g for g in gozlemler if g.zaman >= ayrim_zamani]
    if not egitim or not degerlendirme:
        return None
    return egitim, degerlendirme, ayrim_zamani


def yeterlilik_kontrolu(
    ozet: VeriOzeti,
    egitim: Sequence[Gozlem],
    degerlendirme: Sequence[Gozlem],
) -> str | None:
    """Asgari veri koşulları sağlanıyorsa None, aksi hâlde kısa ret nedeni döndürür."""
    if len(ozet.gozlemler) < ASGARI_TOPLAM_GOZLEM:
        return "yetersiz_gozlem"
    if ozet.kart_sayisi < ASGARI_KART_SAYISI:
        return "yetersiz_kart"
    if ozet.basari_sayisi < ASGARI_BASARI_ORNEGI:
        return "yetersiz_basari"
    if ozet.unutma_sayisi < ASGARI_UNUTMA_ORNEGI:
        return "yetersiz_unutma"
    if ozet.zaman_kapsami_gun < ASGARI_ZAMAN_KAPSAMI_GUN:
        return "yetersiz_zaman_kapsami"
    if not egitim:
        return "yetersiz_egitim_gozlemi"
    if len(degerlendirme) < ASGARI_AYRILMIS_GOZLEM:
        return "yetersiz_ayrilmis_gozlem"
    ayrilmis_kartlar = {g.kart_anahtari for g in degerlendirme}
    if len(ayrilmis_kartlar) < ASGARI_AYRILMIS_KART:
        return "yetersiz_ayrilmis_kart"
    return None


def egitim_gerekli_mi(db: Connection) -> bool:
    """Ucuz SQL sorgusuyla otomatik kişiselleştirme için yeterli yeni veri olup olmadığını denetler."""
    son_deneme = db.execute(
        "SELECT COALESCE(MAX(son_gunluk_id), 0) AS son_id FROM kart_modeli"
    ).fetchone()
    son_deneme_id = int(son_deneme["son_id"]) if son_deneme is not None else 0

    ozet = db.execute("""
        WITH sirali AS (
            SELECT
                g.id,
                g.proje_id,
                g.kart_id,
                g.zaman,
                g.derece,
                g.yerel_gun,
                LAG(g.yerel_gun) OVER (
                    PARTITION BY g.proje_id, g.kart_id
                    ORDER BY g.zaman, g.id
                ) AS onceki_gun
            FROM kart_tekrar_gunlugu g
            INNER JOIN proje p ON p.id = g.proje_id
            WHERE g.zaman > 0 AND g.derece IN (1, 2, 3, 4)
        ),
        gecikmeli AS (
            SELECT id, proje_id, kart_id, derece, yerel_gun
            FROM sirali
            WHERE onceki_gun IS NOT NULL AND yerel_gun > onceki_gun
        )
        SELECT
            COUNT(*) AS toplam_gozlem,
            COUNT(DISTINCT proje_id || ':' || kart_id) AS kart_sayisi,
            COALESCE(SUM(CASE WHEN derece = 1 THEN 1 ELSE 0 END), 0) AS unutma_sayisi,
            COALESCE(SUM(CASE WHEN derece IN (2, 3, 4) THEN 1 ELSE 0 END), 0) AS basari_sayisi,
            MIN(yerel_gun) AS min_gun,
            MAX(yerel_gun) AS max_gun,
            COALESCE(SUM(CASE WHEN id > ? THEN 1 ELSE 0 END), 0) AS yeni_gozlem
        FROM gecikmeli
    """, (son_deneme_id,)).fetchone()

    if ozet is None:
        return False
    if int(ozet["toplam_gozlem"]) < ASGARI_TOPLAM_GOZLEM:
        return False
    if int(ozet["kart_sayisi"]) < ASGARI_KART_SAYISI:
        return False
    if int(ozet["basari_sayisi"]) < ASGARI_BASARI_ORNEGI:
        return False
    if int(ozet["unutma_sayisi"]) < ASGARI_UNUTMA_ORNEGI:
        return False
    if not ozet["min_gun"] or not ozet["max_gun"]:
        return False
    try:
        kapsam_gun = (
            date.fromisoformat(ozet["max_gun"]) - date.fromisoformat(ozet["min_gun"])
        ).days
    except ValueError:
        return False
    if kapsam_gun < ASGARI_ZAMAN_KAPSAMI_GUN:
        return False
    if son_deneme_id > 0 and int(ozet["yeni_gozlem"]) < YENIDEN_EGITIM_YENI_GOZLEM:
        return False
    return True


def parametreleri_dogrula(parametreler: Sequence[float]) -> tuple[tuple[float, ...], bool]:
    """Parametreleri `fsrs` sınırlarına karşı doğrular; yalnızca float32 yuvarlama taşmasını kırpar."""
    if len(parametreler) != PARAMETRE_SAYISI:
        raise ValueError(f"Beklenen parametre sayısı {PARAMETRE_SAYISI}, gelen {len(parametreler)}.")
    temiz: list[float] = []
    kirpildi = False
    for idx, ham in enumerate(parametreler):
        deger = float(ham)
        if not math.isfinite(deger):
            raise ValueError(f"Parametre sonlu değil: indeks {idx}.")
        alt = LOWER_BOUNDS_PARAMETERS[idx]
        ust = UPPER_BOUNDS_PARAMETERS[idx]
        if deger < alt:
            if alt - deger <= KIRPMA_TOLERANSI:
                deger = alt
                kirpildi = True
            else:
                raise ValueError(f"Parametre alt sınırın altında: indeks {idx} ({deger} < {alt}).")
        elif deger > ust:
            if deger - ust <= KIRPMA_TOLERANSI:
                deger = ust
                kirpildi = True
            else:
                raise ValueError(f"Parametre üst sınırın üstünde: indeks {idx} ({deger} > {ust}).")
        temiz.append(deger)
    sonuc = tuple(temiz)
    # `fsrs` Scheduler sınır denetiminden geçebilirliğini kesinleştir.
    zamanlama.zamanlayici("v2", sonuc)
    return sonuc, kirpildi


def oge_log_kayiplari(parametreler: Sequence[float], gozlemler: Sequence[Gozlem]) -> np.ndarray:
    """Her gecikmeli gözlem için FSRS-6 güç unutma eğrisinden ağırlıksız logaritmik kayıp hesaplar."""
    fsrs_modeli = frp.FSRS(parametreler)
    durumlar = fsrs_modeli.memory_state_batch([g.gecmis for g in gozlemler])
    w20 = float(parametreler[20])
    carpan = 0.9 ** (-1.0 / w20) - 1.0
    eps = 1e-12
    kayiplar = np.empty(len(gozlemler), dtype=np.float64)
    for i, (durum, gozlem) in enumerate(zip(durumlar, gozlemler)):
        kararlilik = max(float(durum.stability), eps)
        olasilik = (1.0 + carpan * gozlem.delta_t / kararlilik) ** (-w20)
        olasilik = min(max(olasilik, eps), 1.0 - eps)
        gercek = 0.0 if gozlem.derece == 1 else 1.0
        kayiplar[i] = -(gercek * math.log(olasilik) + (1.0 - gercek) * math.log(1.0 - olasilik))
    return kayiplar


def kart_bootstrap_fark(
    aday_kayip: np.ndarray,
    mevcut_kayip: np.ndarray,
    kart_anahtarlari: Sequence[tuple[str, str]],
    *,
    tohum: int = BOOTSTRAP_TOHUM,
    tekrar: int = BOOTSTRAP_TEKRAR,
) -> dict[str, float | int]:
    """Kart bazında eşli bootstrap ile (aday - mevcut) log-kayıp farkının %95 güven aralığını hesaplar."""
    fark = aday_kayip - mevcut_kayip
    kart_toplam: dict[tuple[str, str], tuple[float, int]] = {}
    for anahtar, deger in zip(kart_anahtarlari, fark):
        toplam, adet = kart_toplam.get(anahtar, (0.0, 0))
        kart_toplam[anahtar] = (toplam + float(deger), adet + 1)

    toplamlar = np.array([v[0] for v in kart_toplam.values()], dtype=np.float64)
    adetler = np.array([v[1] for v in kart_toplam.values()], dtype=np.float64)
    kart_sayisi = len(toplamlar)
    rng = np.random.default_rng(tohum)
    indeksler = rng.integers(0, kart_sayisi, size=(tekrar, kart_sayisi))
    ortalamalar = toplamlar[indeksler].sum(axis=1) / adetler[indeksler].sum(axis=1)
    alt, ust = np.percentile(ortalamalar, [2.5, 97.5])
    return {
        "fark_ortalama": float(fark.mean()),
        "guven_araligi_alt": float(alt),
        "guven_araligi_ust": float(ust),
        "kart_sayisi": int(kart_sayisi),
        "tekrar_sayisi": int(tekrar),
        "tohum": int(tohum),
    }


def tekrar_yuku_simule_et(
    parametreler: Sequence[float],
    kart_sayisi: int,
    *,
    tohum: int = SIMULASYON_TOHUM,
) -> float:
    """Aynı kart kümesi büyüklüğü ve %90 hedef hatırlamada ortalama günlük tekrar sayısını simüle eder."""
    ayar = frp.default_simulator_config()
    ayar.deck_size = max(200, min(int(kart_sayisi), 2000))
    ayar.learn_span = 180
    ayar.learn_limit = 20
    ayar.review_limit = 500
    sonuc = frp.simulate(list(parametreler), zamanlama.HEDEF_HATIRLAMA, ayar, seed=tohum)
    gunler = sonuc.review_cnt_per_day
    return float(sum(gunler) / max(1, len(gunler)))


def _parametre_egit(
    egitim_ogeleri: Sequence[frp.FSRSItem],
    egitim_ayari: frp.TrainingConfig | None = None,
) -> list[float]:
    ayar = egitim_ayari or frp.TrainingConfig(num_epochs=5, batch_size=512, seed=EGITIM_TOHUM)
    return frp.FSRS(list(zamanlama.VARSAYILAN_PARAMETRELER)).compute_parameters(
        list(egitim_ogeleri),
        enable_short_term=True,
        training_config=ayar,
    )


def _degerlendir_ve_karar_ver(
    aday_parametreler: tuple[float, ...],
    mevcut_parametreler: tuple[float, ...],
    mevcut_model_id: int | None,
    degerlendirme_gozlemleri: Sequence[Gozlem],
    ozet: VeriOzeti,
    egitim_sayisi: int,
    ayrim_zamani: int,
    kirpildi: bool,
) -> tuple[bool, str | None, dict]:
    ogeler = [g.oge for g in degerlendirme_gozlemleri]
    kartlar = [g.kart_anahtari for g in degerlendirme_gozlemleri]

    mevcut_ev = frp.FSRS(list(mevcut_parametreler)).evaluate(ogeler)
    aday_ev = frp.FSRS(list(aday_parametreler)).evaluate(ogeler)

    mevcut_ll = oge_log_kayiplari(mevcut_parametreler, degerlendirme_gozlemleri)
    aday_ll = oge_log_kayiplari(aday_parametreler, degerlendirme_gozlemleri)
    bootstrap = kart_bootstrap_fark(aday_ll, mevcut_ll, kartlar)

    mevcut_yuk = tekrar_yuku_simule_et(mevcut_parametreler, ozet.kart_sayisi)
    aday_yuk = tekrar_yuku_simule_et(aday_parametreler, ozet.kart_sayisi)
    yuk_orani = aday_yuk / max(mevcut_yuk, 1e-6)

    rapor = {
        "mevcut_model_id": mevcut_model_id,
        "ayrim_zamani": ayrim_zamani,
        "kirpildi": kirpildi,
        "veri": {
            "toplam_gozlem": len(ozet.gozlemler),
            "egitim_gozlem": egitim_sayisi,
            "degerlendirme_gozlem": len(degerlendirme_gozlemleri),
            "kart_sayisi": ozet.kart_sayisi,
            "degerlendirme_kart_sayisi": int(bootstrap["kart_sayisi"]),
            "basari_sayisi": ozet.basari_sayisi,
            "unutma_sayisi": ozet.unutma_sayisi,
            "zaman_kapsami_gun": ozet.zaman_kapsami_gun,
            "bozuk_kayit": ozet.bozuk_kayit,
        },
        "mevcut": {
            "log_kayip": float(mevcut_ev.log_loss),
            "ortalama_log_kayip": float(mevcut_ll.mean()),
            "rmse_bins": float(mevcut_ev.rmse_bins),
            "tekrar_yuku": float(mevcut_yuk),
        },
        "aday": {
            "log_kayip": float(aday_ev.log_loss),
            "ortalama_log_kayip": float(aday_ll.mean()),
            "rmse_bins": float(aday_ev.rmse_bins),
            "tekrar_yuku": float(aday_yuk),
        },
        "bootstrap": bootstrap,
        "yuk_orani": float(yuk_orani),
    }

    if bootstrap["guven_araligi_ust"] >= 0.0 or float(aday_ev.log_loss) >= float(mevcut_ev.log_loss):
        return False, "log_kayip_iyilesmedi", rapor
    if float(aday_ev.rmse_bins) > float(mevcut_ev.rmse_bins) + RMSE_ARTIS_SINIRI:
        return False, "rmse_kotulesti", rapor
    if not (YUK_ALT_ORAN <= yuk_orani <= YUK_UST_ORAN):
        return False, "tekrar_yuku_sinir_disi", rapor
    return True, None, rapor


def egit_ve_degerlendir(
    vt: Veritabani,
    *,
    egitim_ayari: frp.TrainingConfig | None = None,
) -> EgitimSonucu:
    """Veritabanındaki planlı geçmişten aday model eğitir, ayrılmış dönemde sınar ve uygunsa etkinleştirir."""
    with vt.baglan() as db:
        ozet = veriyi_hazirla(db)
        mevcut_id, mevcut_parametreler = model.aktif_model(db)

    ayrim = zaman_ayir(ozet.gozlemler)
    if ayrim is None:
        return EgitimSonucu(durum="reddedildi", model_id=None, neden="yetersiz_gozlem")
    egitim_gozlemleri, degerlendirme_gozlemleri, ayrim_zamani = ayrim
    eksik = yeterlilik_kontrolu(ozet, egitim_gozlemleri, degerlendirme_gozlemleri)
    if eksik is not None:
        return EgitimSonucu(durum="reddedildi", model_id=None, neden=eksik)

    simdi = _simdi()
    with vt.baglan(yaz=True) as db:
        aday_id = int(
            db.execute("""
                INSERT INTO kart_modeli (
                    durum, kutuphane, veri_baslangic, egitim_bitis, veri_bitis,
                    son_gunluk_id, gozlem_sayisi, kart_sayisi, olusturuldu
                ) VALUES ('aday', ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                KUTUPHANE,
                ozet.veri_baslangic,
                ayrim_zamani,
                ozet.veri_bitis,
                ozet.son_gunluk_id,
                len(ozet.gozlemler),
                ozet.kart_sayisi,
                simdi,
            )).lastrowid
        )

    try:
        ham_parametreler = _parametre_egit([g.oge for g in egitim_gozlemleri], egitim_ayari)
        try:
            aday_parametreler, kirpildi = parametreleri_dogrula(ham_parametreler)
        except ValueError as hata:
            with vt.baglan(yaz=True) as db:
                db.execute("""
                    UPDATE kart_modeli
                    SET durum = 'reddedildi', neden = ?
                    WHERE id = ?
                """, (f"parametre_sinir_disi: {hata}", aday_id))
            return EgitimSonucu(durum="reddedildi", model_id=aday_id, neden="parametre_sinir_disi")

        kabul, red_nedeni, rapor = _degerlendir_ve_karar_ver(
            aday_parametreler=aday_parametreler,
            mevcut_parametreler=mevcut_parametreler,
            mevcut_model_id=mevcut_id,
            degerlendirme_gozlemleri=degerlendirme_gozlemleri,
            ozet=ozet,
            egitim_sayisi=len(egitim_gozlemleri),
            ayrim_zamani=ayrim_zamani,
            kirpildi=kirpildi,
        )
        parametre_json = json.dumps(list(aday_parametreler), allow_nan=False)
        rapor_json = json.dumps(rapor, ensure_ascii=False, allow_nan=False)

        if kabul:
            etkin_zamani = _simdi()
            with vt.baglan(yaz=True) as db:
                db.execute("""
                    UPDATE kart_modeli
                    SET durum = 'emekli', birakildi = ?
                    WHERE durum = 'aktif'
                """, (etkin_zamani,))
                db.execute("""
                    UPDATE kart_modeli
                    SET durum = 'aktif', parametreler = ?, degerlendirme = ?, etkinlesti = ?
                    WHERE id = ?
                """, (parametre_json, rapor_json, etkin_zamani, aday_id))
            kaydet(logging.INFO, "kart_modeli_aktif", model_id=aday_id, onceki_model_id=mevcut_id)
            return EgitimSonucu(durum="aktif", model_id=aday_id, degerlendirme=rapor)

        with vt.baglan(yaz=True) as db:
            db.execute("""
                UPDATE kart_modeli
                SET durum = 'reddedildi', parametreler = ?, degerlendirme = ?, neden = ?
                WHERE id = ?
            """, (parametre_json, rapor_json, red_nedeni, aday_id))
        kaydet(logging.INFO, "kart_modeli_reddedildi", model_id=aday_id, neden=red_nedeni)
        return EgitimSonucu(durum="reddedildi", model_id=aday_id, neden=red_nedeni, degerlendirme=rapor)
    except Exception as hata:
        neden = f"{type(hata).__name__}: {hata}"
        with vt.baglan(yaz=True) as db:
            db.execute("""
                UPDATE kart_modeli
                SET durum = 'hata', neden = ?
                WHERE id = ?
            """, (neden, aday_id))
        kaydet(logging.ERROR, "kart_modeli_egitim_hatasi", model_id=aday_id, hata=neden)
        return EgitimSonucu(durum="hata", model_id=aday_id, neden=neden)


def geri_don(vt: Veritabani) -> GeriDonusSonucu:
    """Aktif modeli emekliye ayırır; varsa en son emekli modeli yeniden aktif eder, yoksa varsayılana döner."""
    simdi = _simdi()
    with vt.baglan(yaz=True) as db:
        aktif = db.execute(
            "SELECT id FROM kart_modeli WHERE durum = 'aktif' ORDER BY id DESC LIMIT 1"
        ).fetchone()
        if aktif is None:
            return GeriDonusSonucu(
                emekli_edilen_id=None,
                yeni_aktif_id=None,
                aciklama="Aktif kişisel model yok; varsayılan parametreler kullanılıyor.",
            )
        aktif_id = int(aktif["id"])
        db.execute(
            "UPDATE kart_modeli SET durum = 'emekli', birakildi = ? WHERE id = ?",
            (simdi, aktif_id),
        )
        onceki = db.execute("""
            SELECT id, parametreler
            FROM kart_modeli
            WHERE durum = 'emekli' AND id != ? AND parametreler IS NOT NULL
            ORDER BY COALESCE(etkinlesti, olusturuldu) DESC, id DESC
            LIMIT 1
        """, (aktif_id,)).fetchone()
        if onceki is not None:
            try:
                parametreleri_dogrula(json.loads(onceki["parametreler"]))
            except (ValueError, TypeError):
                onceki = None
        if onceki is not None:
            yeni_aktif_id = int(onceki["id"])
            db.execute("""
                UPDATE kart_modeli
                SET durum = 'aktif', birakildi = NULL, etkinlesti = ?
                WHERE id = ?
            """, (simdi, yeni_aktif_id))
            aciklama = f"Model #{aktif_id} emekliye ayrıldı; önceki model #{yeni_aktif_id} yeniden aktif edildi."
            return GeriDonusSonucu(
                emekli_edilen_id=aktif_id,
                yeni_aktif_id=yeni_aktif_id,
                aciklama=aciklama,
            )
        aciklama = f"Model #{aktif_id} emekliye ayrıldı; önceki model olmadığı için varsayılan parametrelere dönüldü."
        return GeriDonusSonucu(
            emekli_edilen_id=aktif_id,
            yeni_aktif_id=None,
            aciklama=aciklama,
        )


def durum_ozeti(vt: Veritabani) -> dict:
    """Aktif model, veri yeterliliği ve son denemelerin özetini döndürür."""
    with vt.baglan() as db:
        aktif_id, _ = model.aktif_model(db)
        gerekli = egitim_gerekli_mi(db)
        ozet = veriyi_hazirla(db)
        son_modeller = [
            dict(satir)
            for satir in db.execute("""
                SELECT id, durum, gozlem_sayisi, kart_sayisi, neden, olusturuldu, etkinlesti, birakildi
                FROM kart_modeli
                ORDER BY id DESC
                LIMIT 10
            """).fetchall()
        ]
    return {
        "aktif_model_id": aktif_id,
        "egitim_gerekli": gerekli,
        "gozlem_sayisi": len(ozet.gozlemler),
        "kart_sayisi": ozet.kart_sayisi,
        "basari_sayisi": ozet.basari_sayisi,
        "unutma_sayisi": ozet.unutma_sayisi,
        "zaman_kapsami_gun": ozet.zaman_kapsami_gun,
        "bozuk_kayit": ozet.bozuk_kayit,
        "son_modeller": son_modeller,
    }


def sentetik_gecmis_uret(
    gercek_parametreler: Sequence[float],
    *,
    kart_sayisi: int,
    gun_sayisi: int,
    tohum: int,
    baslangic_utc: datetime | None = None,
) -> list[tuple[str, str, int, int, str]]:
    """`fsrs` v2 zamanlayıcısı ve gerçek FSRS-6 hatırlama olasılığıyla sentetik planlı geçmiş üretir.

    Dönüş: `(proje_id, kart_id, zaman, derece, yerel_gun)` kayıt listesi.
    """
    rng = random.Random(tohum)
    # `fsrs` fuzzing global `random` üretecini kullandığından tohumu yerel olarak sabitleyip geri yükle.
    onceki_durum = random.getstate()
    random.seed(tohum)
    try:
        zamanlayici_ = zamanlama.zamanlayici("v2", zamanlama.VARSAYILAN_PARAMETRELER)
        gercek_model = frp.FSRS(list(gercek_parametreler))
        w20 = float(gercek_parametreler[20])
        carpan = 0.9 ** (-1.0 / w20) - 1.0
        baslangic = baslangic_utc or datetime(2025, 1, 1, 9, 0, 0, tzinfo=UTC)
        tanitim_gunu = max(1, int(gun_sayisi * 0.6))

        kartlar = []
        for idx in range(kart_sayisi):
            giris_gunu = (idx * tanitim_gunu) // kart_sayisi
            kart_id = f"{idx + 1:08x}"
            kartlar.append({
                "kart_id": kart_id,
                "kart": fsrs.Card(card_id=idx + 1, due=baslangic + timedelta(days=giris_gunu)),
                "vade_gunu": giris_gunu,
                "son_gun": None,
                "gecmis": [],
                "durum": None,
            })

        kayitlar: list[tuple[str, str, int, int, str]] = []
        for gun_indeksi in range(gun_sayisi):
            an = baslangic + timedelta(days=gun_indeksi)
            yerel = zamanlama.yerel_gun(an)
            for sira, k in enumerate(kartlar):
                if k["vade_gunu"] > gun_indeksi:
                    continue
                if k["son_gun"] is None:
                    derece = rng.choices([1, 2, 3, 4], weights=[0.15, 0.20, 0.50, 0.15])[0]
                    dt = 0
                else:
                    dt = gun_indeksi - k["son_gun"]
                    if dt <= 0:
                        continue
                    kararlilik = max(float(k["durum"].stability), 1e-6)
                    olasilik = (1.0 + carpan * dt / kararlilik) ** (-w20)
                    if rng.random() < olasilik:
                        derece = rng.choices([2, 3, 4], weights=[0.15, 0.70, 0.15])[0]
                    else:
                        derece = 1
                k["gecmis"].append(frp.FSRSReview(derece, dt))
                k["durum"] = gercek_model.memory_state(frp.FSRSItem(k["gecmis"]))
                kayit_zamani = an + timedelta(seconds=sira * 15)
                yeni_kart, _ = zamanlayici_.review_card(k["kart"], fsrs.Rating(derece), review_datetime=kayit_zamani)
                k["kart"] = yeni_kart
                k["son_gun"] = gun_indeksi
                k["vade_gunu"] = max(gun_indeksi + 1, (yeni_kart.due.date() - baslangic.date()).days)
                kayitlar.append(("p1", k["kart_id"], int(kayit_zamani.timestamp()), derece, yerel))
        return kayitlar
    finally:
        random.setstate(onceki_durum)


def _sentetik_gozlemler(
    gercek_parametreler: Sequence[float],
    kart_sayisi: int,
    gun_sayisi: int,
    tohum: int,
) -> VeriOzeti:
    kayitlar = sentetik_gecmis_uret(
        gercek_parametreler,
        kart_sayisi=kart_sayisi,
        gun_sayisi=gun_sayisi,
        tohum=tohum,
    )
    kart_bazli: dict[tuple[str, str], list[tuple[int, int, int]]] = {}
    for sira, (proje_id, kart_id, zaman, derece, _) in enumerate(kayitlar, 1):
        kart_bazli.setdefault((proje_id, kart_id), []).append((sira, zaman, derece))

    gozlemler: list[Gozlem] = []
    kart_kumesi: set[tuple[str, str]] = set()
    basari = 0
    unutma = 0
    for anahtar, liste in kart_bazli.items():
        liste.sort(key=lambda x: (x[1], x[0]))
        onceki_gun = _yerel_tarih(liste[0][1])
        gecmis = [frp.FSRSReview(liste[0][2], 0)]
        for kayit_id, zaman, derece in liste[1:]:
            gun = _yerel_tarih(zaman)
            dt = (gun - onceki_gun).days
            onceki_gun = gun
            gecmis_kopya = list(gecmis)
            gecmis.append(frp.FSRSReview(derece, dt))
            if dt > 0:
                gozlemler.append(
                    Gozlem(
                        gunluk_id=kayit_id,
                        kart_anahtari=anahtar,
                        zaman=zaman,
                        gun=gun,
                        derece=derece,
                        delta_t=dt,
                        gecmis=frp.FSRSItem(gecmis_kopya),
                        oge=frp.FSRSItem(list(gecmis)),
                    )
                )
                kart_kumesi.add(anahtar)
                if derece == 1:
                    unutma += 1
                else:
                    basari += 1
    gozlemler.sort(key=lambda g: (g.zaman, g.gunluk_id))
    return VeriOzeti(
        gozlemler=gozlemler,
        bozuk_kayit=0,
        son_gunluk_id=len(kayitlar) if kayitlar else None,
        veri_baslangic=gozlemler[0].zaman if gozlemler else None,
        veri_bitis=gozlemler[-1].zaman if gozlemler else None,
        kart_sayisi=len(kart_kumesi),
        basari_sayisi=basari,
        unutma_sayisi=unutma,
        zaman_kapsami_gun=(gozlemler[-1].gun - gozlemler[0].gun).days if gozlemler else 0,
    )


def guc_analizi(deneme_sayisi: int = 20) -> list[dict]:
    """Farklı geçmiş büyüklüklerinde kabul ve yanlış kabul oranlarını ölçen sentetik güç analizi."""
    hizli_unutan = list(zamanlama.VARSAYILAN_PARAMETRELER)
    hizli_unutan[0], hizli_unutan[1], hizli_unutan[2], hizli_unutan[3] = 0.15, 0.5, 1.0, 3.0
    hizli_unutan[8], hizli_unutan[11] = 0.9, 1.0

    yavas_unutan = list(zamanlama.VARSAYILAN_PARAMETRELER)
    yavas_unutan[0], yavas_unutan[1], yavas_unutan[2], yavas_unutan[3] = 0.6, 2.5, 5.5, 15.0
    yavas_unutan[8], yavas_unutan[11] = 2.1, 2.5

    profiller = [
        ("hizli_unutan", tuple(hizli_unutan)),
        ("yavas_unutan", tuple(yavas_unutan)),
        ("varsayilan", zamanlama.VARSAYILAN_PARAMETRELER),
    ]
    senaryolar = [
        (40, 45),
        (70, 60),
        (100, 90),
        (150, 120),
        (220, 150),
    ]

    satirlar: list[dict] = []
    for kart_sayisi, gun_sayisi in senaryolar:
        satir: dict = {"kart_sayisi": kart_sayisi, "gun_sayisi": gun_sayisi, "profiller": {}}
        for ad, gercek_param in profiller:
            kabul_sayisi = 0
            esik_gecen = 0
            toplam_gozlem = 0
            toplam_ayrilmis = 0
            for d in range(deneme_sayisi):
                ozet = _sentetik_gozlemler(gercek_param, kart_sayisi, gun_sayisi, tohum=3000 + d)
                toplam_gozlem += len(ozet.gozlemler)
                ayrim = zaman_ayir(ozet.gozlemler)
                if ayrim is None:
                    continue
                egitim, degerlendirme, ayrim_zamani = ayrim
                toplam_ayrilmis += len(degerlendirme)
                # Üründe olduğu gibi: asgari veri eşiğini geçmeyen geçmişte eğitim denenmez.
                if yeterlilik_kontrolu(ozet, egitim, degerlendirme) is not None:
                    continue
                esik_gecen += 1
                ham = _parametre_egit([g.oge for g in egitim])
                try:
                    aday_param, kirpildi = parametreleri_dogrula(ham)
                except ValueError:
                    continue
                kabul, _, _ = _degerlendir_ve_karar_ver(
                    aday_parametreler=aday_param,
                    mevcut_parametreler=zamanlama.VARSAYILAN_PARAMETRELER,
                    mevcut_model_id=None,
                    degerlendirme_gozlemleri=degerlendirme,
                    ozet=ozet,
                    egitim_sayisi=len(egitim),
                    ayrim_zamani=ayrim_zamani,
                    kirpildi=kirpildi,
                )
                if kabul:
                    kabul_sayisi += 1
            satir["profiller"][ad] = {
                "kabul": kabul_sayisi,
                "deneme": deneme_sayisi,
                "kabul_orani": round(kabul_sayisi / deneme_sayisi, 3),
                "esik_gecen": esik_gecen,
                "ort_gozlem": round(toplam_gozlem / deneme_sayisi, 1),
                "ort_ayrilmis": round(toplam_ayrilmis / deneme_sayisi, 1),
            }
        satirlar.append(satir)
    return satirlar


def _veritabani_ac() -> Veritabani:
    ayarlar = Ayarlar()
    vt = Veritabani(ayarlar.db_yolu)
    vt.gocleri_uygula()
    return vt


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="python -m beyin.kartlar.kisisellestirme",
        description="Otomatik FSRS kişiselleştirme yönetimi.",
    )
    komutlar = parser.add_subparsers(dest="komut", required=True)
    komutlar.add_parser("durum", help="Aktif model ve veri yeterliliği durumunu gösterir.")
    komutlar.add_parser("egit", help="Aday model eğitir, sınar ve uygunsa etkinleştirir.")
    komutlar.add_parser("geri-don", help="Aktif modeli emekliye ayırır ve önceki modele/varsayılana döner.")
    guc = komutlar.add_parser("guc-analizi", help="Sentetik güç analizini çalıştırır.")
    guc.add_argument("--deneme", type=int, default=20, help="Her senaryo için tohum sayısı (varsayılan: 20).")

    args = parser.parse_args(argv)
    if args.komut == "guc-analizi":
        if args.deneme <= 0:
            parser.error("Deneme sayısı pozitif olmalı.")
        sonuclar = guc_analizi(deneme_sayisi=args.deneme)
        print(
            f"Asgari eşikler: toplam>={ASGARI_TOPLAM_GOZLEM}, ayrılmış>={ASGARI_AYRILMIS_GOZLEM}, "
            f"kart>={ASGARI_KART_SAYISI}, başarı>={ASGARI_BASARI_ORNEGI}, "
            f"unutma>={ASGARI_UNUTMA_ORNEGI}, gün>={ASGARI_ZAMAN_KAPSAMI_GUN}"
        )
        print(
            "Kart | Gün | "
            "Hızlı unutan (kabul, eşik, ort N/E) | "
            "Yavaş unutan (kabul, eşik, ort N/E) | "
            "Varsayılan (yanlış kabul, eşik, ort N/E)"
        )
        print("-" * 125)
        for s in sonuclar:
            h = s["profiller"]["hizli_unutan"]
            y = s["profiller"]["yavas_unutan"]
            v = s["profiller"]["varsayilan"]
            print(
                f"{s['kart_sayisi']:4d} | {s['gun_sayisi']:3d} | "
                f"{h['kabul']:2d}/{h['deneme']} ({h['kabul_orani']*100:4.0f}%, eşik:{h['esik_gecen']:2d}, N~{h['ort_gozlem']:5.0f}/E~{h['ort_ayrilmis']:3.0f}) | "
                f"{y['kabul']:2d}/{y['deneme']} ({y['kabul_orani']*100:4.0f}%, eşik:{y['esik_gecen']:2d}, N~{y['ort_gozlem']:5.0f}/E~{y['ort_ayrilmis']:3.0f}) | "
                f"{v['kabul']:2d}/{v['deneme']} ({v['kabul_orani']*100:4.0f}%, eşik:{v['esik_gecen']:2d}, N~{v['ort_gozlem']:5.0f}/E~{v['ort_ayrilmis']:3.0f})"
            )
        return

    vt = _veritabani_ac()
    if args.komut == "durum":
        print(json.dumps(durum_ozeti(vt), ensure_ascii=False, indent=2))
        return
    if args.komut == "egit":
        sonuc = egit_ve_degerlendir(vt)
        print(
            json.dumps(
                {
                    "durum": sonuc.durum,
                    "model_id": sonuc.model_id,
                    "neden": sonuc.neden,
                    "degerlendirme": sonuc.degerlendirme,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return
    if args.komut == "geri-don":
        sonuc = geri_don(vt)
        print(sonuc.aciklama)
        return


if __name__ == "__main__":
    main()
