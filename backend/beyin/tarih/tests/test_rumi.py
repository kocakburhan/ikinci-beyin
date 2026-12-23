"""Rumî (malî) → Miladî çeviri testleri."""

from __future__ import annotations

import pytest

from beyin.tarih import GecersizTarihHatasi, MiladiTarih, rumi_to_miladi


def test_1_mart_1333_rumi():
    """1 Mart 1333 R → 1 Mart 1917 (Gregoryen)."""
    sonuc = rumi_to_miladi(1333, 3, 1)
    assert sonuc.baslangic == MiladiTarih(1917, 3, 1, "gregoryen")
    assert sonuc.bitis is None
    assert sonuc.duzey == "gun"
    assert sonuc.takvim == "gregoryen"
    assert sonuc.belirsiz is False


def test_29_tesrinievvel_1339_rumi():
    """29 Teşrinievvel 1339 R → 29 Ekim 1923 (Cumhuriyetin ilanı)."""
    sonuc = rumi_to_miladi(1339, 10, 29)
    assert sonuc.baslangic == MiladiTarih(1923, 10, 29, "gregoryen")
    assert sonuc.takvim == "gregoryen"
    assert sonuc.belirsiz is False


def test_rumi_yalniz_yil_1293():
    """r. 1293 → 1877-1878 aralığı (93 Harbi yılı)."""
    sonuc = rumi_to_miladi(1293)
    assert sonuc.duzey == "yil"
    assert sonuc.baslangic == MiladiTarih(1877, 3, 13, "gregoryen")
    assert sonuc.bitis == MiladiTarih(1878, 3, 12, "gregoryen")
    assert sonuc.takvim == "gregoryen"
    assert sonuc.belirsiz is False


def test_1900_julian_gregoryen_12_ve_13_gun_farki():
    """1 Mart 1900 öncesi 12 gün, sonrası 13 gün fark."""
    # 1877 (1900 öncesi): +12 gün
    assert rumi_to_miladi(1293, 3, 1).baslangic == MiladiTarih(1877, 3, 13, "gregoryen")
    # 16 Şubat 1315 R = 16 Şubat 1900 Julian = 28 Şubat 1900 Gregoryen (+12)
    assert rumi_to_miladi(1315, 2, 16).baslangic == MiladiTarih(1900, 2, 28, "gregoryen")
    # 17 Şubat 1315 R = 17 Şubat 1900 Julian = 1 Mart 1900 Gregoryen
    assert rumi_to_miladi(1315, 2, 17).baslangic == MiladiTarih(1900, 3, 1, "gregoryen")
    # 29 Şubat 1315 R (Julian 1900 artık yıl!) = 13 Mart 1900 Gregoryen (+13)
    assert rumi_to_miladi(1315, 2, 29).baslangic == MiladiTarih(1900, 3, 13, "gregoryen")
    # 1 Mart 1316 R = 14 Mart 1900 Gregoryen (+13)
    assert rumi_to_miladi(1316, 3, 1).baslangic == MiladiTarih(1900, 3, 14, "gregoryen")


def test_1917_reformu_gecis_gunleri():
    """15 Şubat 1332 → 28 Şubat 1917; 16 Şubat 1332 → 1 Mart 1917; 17-28 Şubat geçersiz."""
    s15 = rumi_to_miladi(1332, 2, 15)
    assert s15.baslangic == MiladiTarih(1917, 2, 28, "gregoryen")
    assert s15.belirsiz is False

    s16 = rumi_to_miladi(1332, 2, 16)
    assert s16.baslangic == MiladiTarih(1917, 3, 1, "gregoryen")
    assert s16.notlar

    for atlanan_gun in range(17, 29):
        with pytest.raises(GecersizTarihHatasi):
            rumi_to_miladi(1332, 2, atlanan_gun)

    # 1332 yılı 14 Mart 1916 – 28 Şubat 1917
    y1332 = rumi_to_miladi(1332)
    assert y1332.baslangic == MiladiTarih(1916, 3, 14, "gregoryen")
    assert y1332.bitis == MiladiTarih(1917, 2, 28, "gregoryen")


def test_1333_ve_1334_sonrasi_yil_basi():
    """1333 on aylık yıl; 1334–1341 arası 1 Kânunusani = 1 Ocak (+584)."""
    # 1333 yalnız yıl: 1 Mart 1917 – 31 Aralık 1917
    y1333 = rumi_to_miladi(1333)
    assert y1333.baslangic == MiladiTarih(1917, 3, 1, "gregoryen")
    assert y1333.bitis == MiladiTarih(1917, 12, 31, "gregoryen")
    assert y1333.belirsiz is False

    # 1333 Kânunusani: resmî yılda yok, malî yılda 1918 olabilir → belirsiz=True
    ocak_1333 = rumi_to_miladi(1333, 1, 15)
    assert ocak_1333.baslangic == MiladiTarih(1918, 1, 15, "gregoryen")
    assert ocak_1333.belirsiz is True

    # 20 Kânunusani 1337 R = 20 Ocak 1921 (Teşkilat-ı Esasiye Kanunu)
    anayasa = rumi_to_miladi(1337, 1, 20)
    assert anayasa.baslangic == MiladiTarih(1921, 1, 20, "gregoryen")
    assert anayasa.belirsiz is False

    # 1339 yalnız yıl: 1 Ocak 1923 – 31 Aralık 1923
    y1339 = rumi_to_miladi(1339)
    assert y1339.baslangic == MiladiTarih(1923, 1, 1, "gregoryen")
    assert y1339.bitis == MiladiTarih(1923, 12, 31, "gregoryen")


def test_rumi_1840_oncesi_ve_1341_sonrasi_belirsiz():
    """1256 (1840) öncesi sıvış yılı ve 1341 (1925) sonrası belirsiz işaretlenir."""
    eski = rumi_to_miladi(1250)
    assert eski.belirsiz is True
    assert eski.notlar

    sonrasi = rumi_to_miladi(1345, 3, 1)
    assert sonrasi.belirsiz is True
    assert sonrasi.notlar


def test_rumi_yil_ve_ay():
    """Ay düzeyinde Rumî çevirileri."""
    mart_1293 = rumi_to_miladi(1293, 3)
    assert mart_1293.duzey == "ay"
    assert mart_1293.baslangic == MiladiTarih(1877, 3, 13, "gregoryen")
    assert mart_1293.bitis == MiladiTarih(1877, 4, 12, "gregoryen")

    ekim_1339 = rumi_to_miladi(1339, 10)
    assert ekim_1339.duzey == "ay"
    assert ekim_1339.baslangic == MiladiTarih(1923, 10, 1, "gregoryen")
    assert ekim_1339.bitis == MiladiTarih(1923, 10, 31, "gregoryen")


def test_rumi_gecersiz_girdiler():
    with pytest.raises(GecersizTarihHatasi):
        rumi_to_miladi(0)
    with pytest.raises(GecersizTarihHatasi):
        rumi_to_miladi(1293, 13, 1)
    with pytest.raises(GecersizTarihHatasi):
        rumi_to_miladi(1293, None, 10)
    with pytest.raises(GecersizTarihHatasi):
        rumi_to_miladi(1339, 2, 29)  # 1923 artık yıl değil
