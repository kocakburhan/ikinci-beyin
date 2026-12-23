"""Tablolu (aritmetik) Hicrî (İslamî) takvim ↔ Miladî takvim çevirisi.

Takvim parametreleri:
    - Epoch (başlangıç): Sivil (tabular) epoch — 1 Muharrem 1 H. = Cuma,
      16 Temmuz 622 (Julian), JDN = 1948440.
    - 30 yıllık döngü: 10631 gün (19 normal yıl × 354 gün + 11 artık yıl × 355 gün).
    - Artık yıl düzeni (Tip II — en yaygın sivil düzen; Kušyār ibn Labbān /
      Uluğ Bey / Dershowitz & Reingold *Calendrical Calculations*):
      30 yıllık döngüde 2, 5, 7, 10, 13, 16, 18, 21, 24, 26 ve 29. yıllar artıktır
      (``(11 * yil + 14) % 30 < 11``).
    - Ay uzunlukları: Tek aylar (1, 3, 5, 7, 9, 11) 30 gün; çift aylar
      (2, 4, 6, 8, 10) 29 gün; 12. ay (Zilhicce) normal yıllarda 29, artık
      yıllarda 30 gündür.

Not:
    Tablolu (aritmetik) İslam takvimi hilal gözlemine dayalı tarihsel kayıtlardan
    1-2 gün sapabilir. Gün düzeyindeki çevirilerde ``yaklasik_gun=True`` olarak
    işaretlenir.
"""

from __future__ import annotations

from .jdn import jdn_to_miladi, miladi_to_jdn
from .modeller import CevrimSonucu, GecersizTarihHatasi, TakvimTuru

# 1 Muharrem 1 H. = 16 Temmuz 622 (Julian, sivil epoch)
HICRI_EPOCH_JDN = 1948440

_TABLOLU_NOT = (
    "Tablolu İslam takvimi (sivil epoch, 16 Temmuz 622 Julian) kullanıldı; "
    "hilal gözlemine dayalı tarihsel kayıtlardan 1-2 gün sapabilir."
)


def hicri_artik_yil_mi(yil: int) -> bool:
    """Tablolu İslam takviminde (Tip II) ``yil`` artık yıl mı?"""
    if yil < 1:
        raise GecersizTarihHatasi(f"Hicrî yıl 1 veya daha büyük olmalıdır: {yil}")
    return (11 * yil + 14) % 30 < 11


def hicri_ay_gun_sayisi(yil: int, ay: int) -> int:
    """Tablolu İslam takviminde verilen yıl ve ayın gün sayısını döndürür."""
    if yil < 1:
        raise GecersizTarihHatasi(f"Hicrî yıl 1 veya daha büyük olmalıdır: {yil}")
    if not 1 <= ay <= 12:
        raise GecersizTarihHatasi(f"Geçersiz Hicrî ay: {ay} (1-12 aralığında olmalı)")
    if ay % 2 == 1:
        return 30
    if ay == 12 and hicri_artik_yil_mi(yil):
        return 30
    return 29


def hicri_to_jdn(yil: int, ay: int, gun: int) -> int:
    """Hicrî tarihi (sivil tablolu takvim) Julian Day Number'a çevirir."""
    max_gun = hicri_ay_gun_sayisi(yil, ay)
    if not 1 <= gun <= max_gun:
        raise GecersizTarihHatasi(
            f"Hicrî {yil}-{ay:02d} için geçersiz gün: {gun} (1-{max_gun})"
        )
    return (
        gun
        + (59 * (ay - 1) + 1) // 2
        + (yil - 1) * 354
        + (3 + 11 * yil) // 30
        + HICRI_EPOCH_JDN
        - 1
    )


def jdn_to_hicri(jdn: int) -> tuple[int, int, int]:
    """Julian Day Number'ı Hicrî (yıl, ay, gün) üçlüsüne çevirir."""
    if jdn < HICRI_EPOCH_JDN:
        raise GecersizTarihHatasi(
            f"JDN {jdn}, Hicrî başlangıçtan (16 Temmuz 622 Julian, JDN {HICRI_EPOCH_JDN}) öncedir."
        )
    yil = (30 * (jdn - HICRI_EPOCH_JDN) + 10646) // 10631
    yil_basi = hicri_to_jdn(yil, 1, 1)
    if jdn < yil_basi:
        yil -= 1
        yil_basi = hicri_to_jdn(yil, 1, 1)
    onceki_gunler = jdn - yil_basi
    ay = min(12, (2 * onceki_gunler + 59) // 59)
    ay_basi = hicri_to_jdn(yil, ay, 1)
    if jdn < ay_basi:
        ay -= 1
        ay_basi = hicri_to_jdn(yil, ay, 1)
    gun = jdn - ay_basi + 1
    return (yil, ay, gun)


def miladi_to_hicri(
    yil: int,
    ay: int,
    gun: int,
    takvim: TakvimTuru | None = None,
) -> tuple[int, int, int]:
    """Miladî tarihi tablolu Hicrî (yıl, ay, gün) üçlüsüne çevirir."""
    jdn = miladi_to_jdn(yil, ay, gun, takvim=takvim)
    return jdn_to_hicri(jdn)


def hicri_to_miladi(
    yil: int,
    ay: int | None = None,
    gun: int | None = None,
    *,
    belirsiz: bool = False,
) -> CevrimSonucu:
    """Hicrî yılı, yıl+ayı veya tam günü Miladî karşılığına çevirir.

    15 Ekim 1582 öncesi Julian, sonrası Gregoryen takvimde verilir.
    """
    if yil < 1:
        raise GecersizTarihHatasi(f"Hicrî yıl 1 veya daha büyük olmalıdır: {yil}")
    if gun is not None and ay is None:
        raise GecersizTarihHatasi("Gün belirtildiğinde ay da belirtilmelidir.")

    if ay is None:
        baslangic = jdn_to_miladi(hicri_to_jdn(yil, 1, 1))
        son_gun = hicri_ay_gun_sayisi(yil, 12)
        bitis = jdn_to_miladi(hicri_to_jdn(yil, 12, son_gun))
        return CevrimSonucu(
            baslangic=baslangic,
            bitis=bitis,
            duzey="yil",
            yaklasik_gun=False,
            belirsiz=belirsiz,
            notlar=(_TABLOLU_NOT,),
        )

    if gun is None:
        baslangic = jdn_to_miladi(hicri_to_jdn(yil, ay, 1))
        son_gun = hicri_ay_gun_sayisi(yil, ay)
        bitis = jdn_to_miladi(hicri_to_jdn(yil, ay, son_gun))
        return CevrimSonucu(
            baslangic=baslangic,
            bitis=bitis,
            duzey="ay",
            yaklasik_gun=False,
            belirsiz=belirsiz,
            notlar=(_TABLOLU_NOT,),
        )

    baslangic = jdn_to_miladi(hicri_to_jdn(yil, ay, gun))
    return CevrimSonucu(
        baslangic=baslangic,
        bitis=None,
        duzey="gun",
        yaklasik_gun=True,
        belirsiz=belirsiz,
        notlar=(_TABLOLU_NOT,),
    )
