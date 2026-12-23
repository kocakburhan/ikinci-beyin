"""Hicrî ↔ Miladî ve JDN çeviri testleri."""

from __future__ import annotations

import pytest

from beyin.tarih import (
    GREGORYEN_BASLANGIC_JDN,
    HICRI_EPOCH_JDN,
    GecersizTarihHatasi,
    MiladiTarih,
    hicri_artik_yil_mi,
    hicri_ay_gun_sayisi,
    hicri_to_jdn,
    hicri_to_miladi,
    jdn_to_hicri,
    jdn_to_miladi,
    miladi_to_hicri,
    miladi_to_jdn,
)


def test_hicri_baslangic_1_muharrem_1():
    """1 Muharrem 1 h. → 16 Temmuz 622 (Julian, sivil epoch)."""
    sonuc = hicri_to_miladi(1, 1, 1)
    assert sonuc.baslangic == MiladiTarih(622, 7, 16, "julian")
    assert sonuc.bitis is None
    assert sonuc.duzey == "gun"
    assert sonuc.takvim == "julian"
    assert sonuc.yaklasik_gun is True
    assert sonuc.belirsiz is False


def test_istanbulun_fethi_20_cemaziyelevvel_857():
    """20 Cemaziyelevvel 857 h. → 29 Mayıs 1453 (Julian)."""
    sonuc = hicri_to_miladi(857, 5, 20)
    assert sonuc.baslangic == MiladiTarih(1453, 5, 29, "julian")
    assert sonuc.takvim == "julian"
    assert sonuc.yaklasik_gun is True


def test_mohac_20_zilkade_932_tablolu_sapma():
    """20 Zilkade 932 h. — tablolu takvimde 1 gün sapma ile 28 Ağustos 1526 (Julian).

    Not: Mohaç Muharebesi'nin tarihsel (hilal gözlemine dayalı) tarihi 29 Ağustos
    1526 Çarşamba'dır. Sivil epoch (16 Temmuz 622) + Tip II artık yıl düzeni
    kullanan tablolu takvimde 20 Zilkade 932 → 28 Ağustos 1526 (1 gün erken),
    21 Zilkade 932 → 29 Ağustos 1526 verir. Bu 1 günlük sapma ``yaklasik_gun=True``
    ile işaretlenir.
    """
    sonuc = hicri_to_miladi(932, 11, 20)
    assert sonuc.baslangic == MiladiTarih(1526, 8, 28, "julian")
    assert sonuc.takvim == "julian"
    assert sonuc.yaklasik_gun is True

    ertesi = hicri_to_miladi(932, 11, 21)
    assert ertesi.baslangic == MiladiTarih(1526, 8, 29, "julian")


def test_hicri_yalniz_yil_926():
    """h. 926 → 1519-1520 aralığı (Julian; 926 artık yıl olduğundan Zilhicce 30 gün)."""
    assert hicri_artik_yil_mi(926) is True
    sonuc = hicri_to_miladi(926)
    assert sonuc.duzey == "yil"
    assert sonuc.baslangic == MiladiTarih(1519, 12, 23, "julian")
    assert sonuc.bitis == MiladiTarih(1520, 12, 11, "julian")
    assert sonuc.takvim == "julian"
    assert sonuc.yaklasik_gun is False


def test_hicri_yil_ve_ay():
    """Muharrem 926 h. → Aralık 1519 / Ocak 1520 aralığı."""
    sonuc = hicri_to_miladi(926, 1)
    assert sonuc.duzey == "ay"
    assert sonuc.baslangic == MiladiTarih(1519, 12, 23, "julian")
    assert sonuc.bitis == MiladiTarih(1520, 1, 21, "julian")
    assert sonuc.takvim == "julian"


def test_1582_julian_gregoryen_gecisi():
    """15 Ekim 1582 öncesi Julian, sonrası Gregoryen; h. 990 geçişi keser."""
    assert jdn_to_miladi(GREGORYEN_BASLANGIC_JDN - 1) == MiladiTarih(
        1582, 10, 4, "julian"
    )
    assert jdn_to_miladi(GREGORYEN_BASLANGIC_JDN) == MiladiTarih(
        1582, 10, 15, "gregoryen"
    )

    with pytest.raises(GecersizTarihHatasi):
        miladi_to_jdn(1582, 10, 10)

    # h. 990 yılı Ocak 1582 (Julian) - Ocak 1583 (Gregoryen) arasındadır.
    sonuc_990 = hicri_to_miladi(990)
    assert sonuc_990.baslangic.takvim == "julian"
    assert sonuc_990.bitis is not None
    assert sonuc_990.bitis.takvim == "gregoryen"
    assert sonuc_990.takvim == "karma"

    # 1582 sonrası Hicrî tarih Gregoryen döner
    sonuc_1445 = hicri_to_miladi(1445, 1, 1)
    assert sonuc_1445.takvim == "gregoryen"
    assert sonuc_1445.baslangic == MiladiTarih(2023, 7, 19, "gregoryen")


def test_hicri_artik_yillar_30_yillik_dongu():
    """Tip II artık yıl düzeni: 2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29."""
    beklenen = {2, 5, 7, 10, 13, 16, 18, 21, 24, 26, 29}
    bulunan = {y for y in range(1, 31) if hicri_artik_yil_mi(y)}
    assert bulunan == beklenen

    assert hicri_ay_gun_sayisi(1, 12) == 29
    assert hicri_ay_gun_sayisi(2, 12) == 30
    assert hicri_ay_gun_sayisi(1, 1) == 30
    assert hicri_ay_gun_sayisi(1, 2) == 29


def test_gidis_donus_miladi_hicri_miladi():
    """Çok sayıda gün için Miladî → Hicrî → Miladî gidiş-dönüş tutarlılığı.

    622 (Julian) ile ~2080 (Gregoryen) arasında her 17 günde bir (~31.000 gün)
    ve 1582 geçişi etrafındaki tüm ardışık günler denenir.
    """
    # 1. Geniş aralıkta örnekleme (yaklaşık 1450 yıl)
    for jdn in range(HICRI_EPOCH_JDN, HICRI_EPOCH_JDN + 530_000, 17):
        miladi = jdn_to_miladi(jdn)
        hy, ha, hg = miladi_to_hicri(
            miladi.yil, miladi.ay, miladi.gun, takvim=miladi.takvim
        )
        geri = hicri_to_miladi(hy, ha, hg)
        assert geri.baslangic == miladi
        assert hicri_to_jdn(hy, ha, hg) == jdn

    # 2. 1582 Gregoryen geçişi etrafında kesintisiz 1000 ardışık gün
    for jdn in range(GREGORYEN_BASLANGIC_JDN - 500, GREGORYEN_BASLANGIC_JDN + 500):
        hy, ha, hg = jdn_to_hicri(jdn)
        assert hicri_to_jdn(hy, ha, hg) == jdn
        miladi = jdn_to_miladi(jdn)
        assert miladi_to_hicri(miladi.yil, miladi.ay, miladi.gun) == (hy, ha, hg)


def test_hicri_gecersiz_girdiler():
    with pytest.raises(GecersizTarihHatasi):
        hicri_to_miladi(0)
    with pytest.raises(GecersizTarihHatasi):
        hicri_to_miladi(932, 13, 1)
    with pytest.raises(GecersizTarihHatasi):
        hicri_to_miladi(932, 2, 30)  # Safer 29 gündür
    with pytest.raises(GecersizTarihHatasi):
        hicri_to_miladi(1, 12, 30)  # 1. yıl artık değil, Zilhicce 29 gün
    with pytest.raises(GecersizTarihHatasi):
        hicri_to_miladi(932, None, 10)  # Ay olmadan gün
    with pytest.raises(GecersizTarihHatasi):
        jdn_to_hicri(HICRI_EPOCH_JDN - 1)
