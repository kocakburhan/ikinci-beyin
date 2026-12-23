"""Julian Day Number (JDN) ve Julian/Gregoryen takvim çevirileri.

Algoritmalar:
    E. G. Richards, *Explanatory Supplement to the Astronomical Almanac* (3. basım,
    2013), Bölüm 15 — JDN ↔ Gregoryen ve JDN ↔ Julian tam sayı formülleri.

Tarihçilik geleneği:
    15 Ekim 1582 (JDN 2299161) öncesi tarihler Julian takviminde, 15 Ekim 1582
    ve sonrası tarihler Gregoryen takviminde verilir. 4 Ekim 1582 (Julian,
    JDN 2299160) gününü doğrudan 15 Ekim 1582 (Gregoryen, JDN 2299161) izler.
"""

from __future__ import annotations

from .modeller import GecersizTarihHatasi, MiladiTarih, TakvimTuru

# 15 Ekim 1582 (Gregoryen) — Gregoryen takvimin yürürlüğe girdiği ilk gün.
GREGORYEN_BASLANGIC_JDN = 2299161

_AY_GUNLERI = (0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)


def julian_artik_yil_mi(yil: int) -> bool:
    """Julian takvimde ``yil`` artık yıl mı?"""
    return yil % 4 == 0


def gregoryen_artik_yil_mi(yil: int) -> bool:
    """Gregoryen takvimde ``yil`` artık yıl mı?"""
    return (yil % 4 == 0 and yil % 100 != 0) or (yil % 400 == 0)


def julian_ay_gun_sayisi(yil: int, ay: int) -> int:
    """Julian takvimde verilen yıl ve ayın gün sayısını döndürür."""
    if not 1 <= ay <= 12:
        raise GecersizTarihHatasi(f"Geçersiz ay: {ay} (1-12 aralığında olmalı)")
    if ay == 2 and julian_artik_yil_mi(yil):
        return 29
    return _AY_GUNLERI[ay]


def gregoryen_ay_gun_sayisi(yil: int, ay: int) -> int:
    """Gregoryen takvimde verilen yıl ve ayın gün sayısını döndürür."""
    if not 1 <= ay <= 12:
        raise GecersizTarihHatasi(f"Geçersiz ay: {ay} (1-12 aralığında olmalı)")
    if ay == 2 and gregoryen_artik_yil_mi(yil):
        return 29
    return _AY_GUNLERI[ay]


def julian_to_jdn(yil: int, ay: int, gun: int) -> int:
    """Julian takvim tarihini Julian Day Number (JDN) tam sayısına çevirir."""
    max_gun = julian_ay_gun_sayisi(yil, ay)
    if not 1 <= gun <= max_gun:
        raise GecersizTarihHatasi(
            f"Julian {yil}-{ay:02d} için geçersiz gün: {gun} (1-{max_gun})"
        )
    a = (14 - ay) // 12
    y = yil + 4800 - a
    m = ay + 12 * a - 3
    return gun + (153 * m + 2) // 5 + 365 * y + y // 4 - 32083


def gregoryen_to_jdn(yil: int, ay: int, gun: int) -> int:
    """Gregoryen takvim tarihini Julian Day Number (JDN) tam sayısına çevirir."""
    max_gun = gregoryen_ay_gun_sayisi(yil, ay)
    if not 1 <= gun <= max_gun:
        raise GecersizTarihHatasi(
            f"Gregoryen {yil}-{ay:02d} için geçersiz gün: {gun} (1-{max_gun})"
        )
    a = (14 - ay) // 12
    y = yil + 4800 - a
    m = ay + 12 * a - 3
    return (
        gun
        + (153 * m + 2) // 5
        + 365 * y
        + y // 4
        - y // 100
        + y // 400
        - 32045
    )


def jdn_to_julian(jdn: int) -> MiladiTarih:
    """JDN tam sayısını Julian takvim tarihine çevirir."""
    f = jdn + 1401
    e = 4 * f + 3
    g = (e % 1461) // 4
    h = 5 * g + 2
    gun = (h % 153) // 5 + 1
    ay = ((h // 153 + 2) % 12) + 1
    yil = (e // 1461) - 4716 + (12 + 2 - ay) // 12
    return MiladiTarih(yil=yil, ay=ay, gun=gun, takvim="julian")


def jdn_to_gregoryen(jdn: int) -> MiladiTarih:
    """JDN tam sayısını Gregoryen takvim tarihine çevirir."""
    f = jdn + 1401 + (((4 * jdn + 274277) // 146097) * 3) // 4 - 38
    e = 4 * f + 3
    g = (e % 1461) // 4
    h = 5 * g + 2
    gun = (h % 153) // 5 + 1
    ay = ((h // 153 + 2) % 12) + 1
    yil = (e // 1461) - 4716 + (12 + 2 - ay) // 12
    return MiladiTarih(yil=yil, ay=ay, gun=gun, takvim="gregoryen")


def jdn_to_miladi(jdn: int) -> MiladiTarih:
    """JDN'yi tarihçilik geleneğine göre Julian (< 15 Ekim 1582) veya Gregoryen'e çevirir."""
    if jdn < GREGORYEN_BASLANGIC_JDN:
        return jdn_to_julian(jdn)
    return jdn_to_gregoryen(jdn)


def miladi_to_jdn(
    yil: int,
    ay: int,
    gun: int,
    takvim: TakvimTuru | None = None,
) -> int:
    """Miladî tarihi JDN'ye çevirir.

    ``takvim`` verilmezse 15 Ekim 1582 öncesi Julian, sonrası Gregoryen kabul edilir.
    5–14 Ekim 1582 arasındaki (Gregoryen reformunda atlanan) günler için hata verir.
    """
    if takvim == "julian":
        return julian_to_jdn(yil, ay, gun)
    if takvim == "gregoryen":
        return gregoryen_to_jdn(yil, ay, gun)

    if (yil, ay, gun) < (1582, 10, 5):
        return julian_to_jdn(yil, ay, gun)
    if (yil, ay, gun) < (1582, 10, 15):
        raise GecersizTarihHatasi(
            f"5-14 Ekim 1582 tarihleri Gregoryen reformu nedeniyle mevcut değildir: "
            f"{yil}-{ay:02d}-{gun:02d}"
        )
    return gregoryen_to_jdn(yil, ay, gun)
