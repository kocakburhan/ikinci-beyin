"""Osmanlı Rumî (malî) takvim → Miladî takvim çevirisi.

Ay numaralandırması:
    Bu modülde ``ay`` parametresi standart güneş ayı numarasını kullanır:
    1 = Kânunusani (Ocak), 2 = Şubat, 3 = Mart, 4 = Nisan, 5 = Mayıs,
    6 = Haziran, 7 = Temmuz, 8 = Ağustos, 9 = Eylül, 10 = Teşrinievvel (Ekim),
    11 = Teşrinisani (Kasım), 12 = Kânunuevvel (Aralık).

Dönemlere göre kurallar:
    1. **1256 öncesi (< 1 Mart 1840 M):**
       Tanzimat öncesi malî takvimde Hicrî yıl ile farkı kapatmak için zaman
       zaman "sıvış yılı" atlamaları yapılmıştır. Sabit +584/+585 kuralı bu
       dönem için kesin doğrulanamadığından sonuç ``belirsiz=True`` ile
       işaretlenir.
    2. **1256–1332 Rumî (1 Mart 1840 – 15/16 Şubat 1332 R):**
       Yıl 1 Mart'ta başlar; ay ve günler Julian takvimini izler.
       - Mart–Kânunuevvel (3–12): Julian yılı = ``rumi_yil + 584``
       - Kânunusani–Şubat (1–2): Julian yılı = ``rumi_yil + 585``
       Julian → JDN → Gregoryen dönüşümü 1 Mart 1900 öncesi 12 günlük,
       1 Mart 1900 (17 Şubat 1315 R) ve sonrası 13 günlük farkı kendiliğinden
       doğru uygular.
       1917 takvim reformu uyarınca 16 Şubat 1332 R, 1 Mart 1333 R (= 1 Mart
       1917 M) sayılmış; 17–28 Şubat 1332 R günleri atlanmıştır.
    3. **1333 Rumî (1 Mart 1917 – 31 Aralık 1917 M):**
       1 Mart 1333 R = 1 Mart 1917 M; bu tarihten sonra gün ve ay Gregoryen
       ile aynıdır. Resmî Rumî 1333 yılı 10 ay sürmüş ve 31 Kânunuevvel 1333'te
       (31 Aralık 1917) sona ermiştir. 1333'ün Kânunusani/Şubat ayları için
       girdi gelirse (bazı malî bütçe belgeleri) ``belirsiz=True`` ile 1918'e
       çevrilir ve not düşülür.
    4. **1334–1341 Rumî (1 Ocak 1918 – 31 Aralık 1925 M):**
       Resmî Rumî yıl 1 Kânunusani'de (1 Ocak) başlar ve gün/ay Gregoryen ile
       aynıdır; tüm aylar için ``miladi_yil = rumi_yil + 584`` (ör. 20
       Kânunusani 1337 = 20 Ocak 1921, 29 Teşrinievvel 1339 = 29 Ekim 1923).
    5. **1341 sonrası (> 1925):**
       698 sayılı kanunla 1 Ocak 1926'dan itibaren Rumî yıl kullanımı
       kaldırılmıştır; 1341 sonrası girdiler ``belirsiz=True`` ile işaretlenir.
"""

from __future__ import annotations

from .jdn import (
    gregoryen_ay_gun_sayisi,
    jdn_to_miladi,
    julian_ay_gun_sayisi,
    julian_to_jdn,
)
from .modeller import CevrimSonucu, GecersizTarihHatasi, MiladiTarih

RUMI_DUZENLI_BASLANGIC_YIL = 1256  # 1 Mart 1840 (Tanzimat sonrası sabit dönem)
RUMI_REFORM_YIL = 1333  # 1 Mart 1917 (Gregoryen gün/ay uyumu)
RUMI_SON_YIL = 1341  # 31 Aralık 1925 (Miladî takvime geçiş)

_NOT_1840_ONCESI = (
    "1256 Rumî (1840) öncesinde sıvış yılı düzeltmeleri nedeniyle +584/+585 "
    "kuralı kesin değildir; birincil kaynakla doğrulanmalıdır."
)
_NOT_1332_SUBAT_16 = (
    "1917 takvim reformunda 16 Şubat 1332 Rumî günü 1 Mart 1333 Rumî "
    "(1 Mart 1917 Miladî) olarak kabul edilmiştir."
)
_NOT_1333_OCAK_SUBAT = (
    "Resmî Rumî 1333 yılı 31 Kânunuevvel 1333'te (31 Aralık 1917) sona ermiştir; "
    "Kânunusani/Şubat 1333 yalnızca malî yıl (bütçe) kullanımında 1918'e karşılık gelebilir."
)
_NOT_1341_SONRASI = (
    "Rumî takvim 1 Ocak 1926 (1341 sonu) itibarıyla yürürlükten kaldırılmıştır."
)


def _julian_rumi_yil_farki(ay: int) -> int:
    """1917 öncesi Rumî takvimde Mart–Aralık +584, Ocak–Şubat +585."""
    return 584 if ay >= 3 else 585


def _rumi_gun_cevir_julian(
    yil: int,
    ay: int,
    gun: int,
    notlar: list[str],
) -> MiladiTarih:
    """1332 ve öncesi Rumî günü Julian üzerinden Miladî'ye çevirir."""
    if yil == 1332 and ay == 2:
        if gun > 16:
            raise GecersizTarihHatasi(
                f"1917 takvim reformu nedeniyle {gun} Şubat 1332 Rumî tarihi "
                "mevcut değildir (16 Şubat 1332'yi 1 Mart 1333 izlemiştir)."
            )
        if gun == 16:
            notlar.append(_NOT_1332_SUBAT_16)

    julian_yil = yil + _julian_rumi_yil_farki(ay)
    jdn = julian_to_jdn(julian_yil, ay, gun)
    return jdn_to_miladi(jdn)


def _rumi_gun_cevir_gregoryen(
    yil: int,
    ay: int,
    gun: int,
) -> MiladiTarih:
    """1333 ve sonrası Rumî günü Gregoryen olarak doğrular ve döndürür."""
    miladi_yil = yil + 585 if (yil == 1333 and ay in (1, 2)) else yil + 584
    max_gun = gregoryen_ay_gun_sayisi(miladi_yil, ay)
    if not 1 <= gun <= max_gun:
        raise GecersizTarihHatasi(
            f"Rumî {yil}-{ay:02d} için geçersiz gün: {gun} (1-{max_gun})"
        )
    return MiladiTarih(yil=miladi_yil, ay=ay, gun=gun, takvim="gregoryen")


def rumi_to_miladi(
    yil: int,
    ay: int | None = None,
    gun: int | None = None,
    *,
    belirsiz: bool = False,
) -> CevrimSonucu:
    """Rumî (malî) yılı, yıl+ayı veya tam günü Miladî karşılığına çevirir."""
    if yil < 1:
        raise GecersizTarihHatasi(f"Rumî yıl 1 veya daha büyük olmalıdır: {yil}")
    if gun is not None and ay is None:
        raise GecersizTarihHatasi("Gün belirtildiğinde ay da belirtilmelidir.")
    if ay is not None and not 1 <= ay <= 12:
        raise GecersizTarihHatasi(f"Geçersiz Rumî ay: {ay} (1-12 aralığında olmalı)")

    notlar: list[str] = []
    sonuc_belirsiz = belirsiz

    if yil < RUMI_DUZENLI_BASLANGIC_YIL:
        sonuc_belirsiz = True
        notlar.append(_NOT_1840_ONCESI)
    elif yil > RUMI_SON_YIL:
        sonuc_belirsiz = True
        notlar.append(_NOT_1341_SONRASI)

    # 1. Yalnız yıl
    if ay is None:
        if yil < RUMI_REFORM_YIL:
            baslangic = _rumi_gun_cevir_julian(yil, 3, 1, notlar)
            if yil == 1332:
                # 1332 yılı 15 Şubat 1332'de (28 Şubat 1917) sona erdi.
                bitis = _rumi_gun_cevir_julian(1332, 2, 15, notlar)
            else:
                subat_son = julian_ay_gun_sayisi(yil + 585, 2)
                bitis = _rumi_gun_cevir_julian(yil, 2, subat_son, notlar)
        elif yil == RUMI_REFORM_YIL:
            # 1333: 1 Mart 1917 – 31 Aralık 1917 (10 aylık geçiş yılı)
            baslangic = MiladiTarih(yil=1917, ay=3, gun=1, takvim="gregoryen")
            bitis = MiladiTarih(yil=1917, ay=12, gun=31, takvim="gregoryen")
        else:
            # 1334 ve sonrası: 1 Ocak – 31 Aralık (miladi_yil = yil + 584)
            miladi_yil = yil + 584
            baslangic = MiladiTarih(yil=miladi_yil, ay=1, gun=1, takvim="gregoryen")
            bitis = MiladiTarih(yil=miladi_yil, ay=12, gun=31, takvim="gregoryen")

        return CevrimSonucu(
            baslangic=baslangic,
            bitis=bitis,
            duzey="yil",
            yaklasik_gun=False,
            belirsiz=sonuc_belirsiz,
            notlar=tuple(notlar),
        )

    # 2. Yıl + ay
    if gun is None:
        if yil < RUMI_REFORM_YIL:
            baslangic = _rumi_gun_cevir_julian(yil, ay, 1, notlar)
            if yil == 1332 and ay == 2:
                bitis = _rumi_gun_cevir_julian(1332, 2, 15, notlar)
            else:
                julian_yil = yil + _julian_rumi_yil_farki(ay)
                son_gun = julian_ay_gun_sayisi(julian_yil, ay)
                bitis = _rumi_gun_cevir_julian(yil, ay, son_gun, notlar)
        else:
            if yil == RUMI_REFORM_YIL and ay in (1, 2):
                sonuc_belirsiz = True
                notlar.append(_NOT_1333_OCAK_SUBAT)
                miladi_yil = 1918
            else:
                miladi_yil = yil + 584
            son_gun = gregoryen_ay_gun_sayisi(miladi_yil, ay)
            baslangic = MiladiTarih(yil=miladi_yil, ay=ay, gun=1, takvim="gregoryen")
            bitis = MiladiTarih(yil=miladi_yil, ay=ay, gun=son_gun, takvim="gregoryen")

        return CevrimSonucu(
            baslangic=baslangic,
            bitis=bitis,
            duzey="ay",
            yaklasik_gun=False,
            belirsiz=sonuc_belirsiz,
            notlar=tuple(notlar),
        )

    # 3. Tam gün
    if yil < RUMI_REFORM_YIL:
        baslangic = _rumi_gun_cevir_julian(yil, ay, gun, notlar)
    else:
        if yil == RUMI_REFORM_YIL and ay in (1, 2):
            sonuc_belirsiz = True
            notlar.append(_NOT_1333_OCAK_SUBAT)
        baslangic = _rumi_gun_cevir_gregoryen(yil, ay, gun)

    return CevrimSonucu(
        baslangic=baslangic,
        bitis=None,
        duzey="gun",
        yaklasik_gun=False,
        belirsiz=sonuc_belirsiz,
        notlar=tuple(notlar),
    )
