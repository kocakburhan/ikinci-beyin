"""Tarih metni ayrıştırma, EDTF ve Türkçe gösterim testleri."""

from __future__ import annotations

import pytest

from beyin.tarih import (
    AyristirilmisTarih,
    AyristirmaHatasi,
    CevrimSonucu,
    MiladiTarih,
    ayristir,
    cevir,
    edtf,
    goster,
    hicri_to_miladi,
    rumi_to_miladi,
)


@pytest.mark.parametrize(
    ("girdi", "beklenen"),
    [
        ("h. 932", AyristirilmisTarih("hicri", 932, None, None, "h. 932")),
        ("H. 926", AyristirilmisTarih("hicri", 926, None, None, "H. 926")),
        ("932 h.", AyristirilmisTarih("hicri", 932, None, None, "932 h.")),
        ("Hicrî 932", AyristirilmisTarih("hicri", 932, None, None, "Hicrî 932")),
        ("20 Zilkade 932", AyristirilmisTarih("hicri", 932, 11, 20, "20 Zilkade 932")),
        (
            "20 Zilkâde 932 h.",
            AyristirilmisTarih("hicri", 932, 11, 20, "20 Zilkâde 932 h."),
        ),
        (
            "15 Rebiülâhir 1200",
            AyristirilmisTarih("hicri", 1200, 4, 15, "15 Rebiülâhir 1200"),
        ),
        (
            "20 Cemâziyelevvel 857",
            AyristirilmisTarih("hicri", 857, 5, 20, "20 Cemâziyelevvel 857"),
        ),
        (
            "10 Zi'lhicce 932",
            AyristirilmisTarih("hicri", 932, 12, 10, "10 Zi'lhicce 932"),
        ),
        ("5 Şa'bân 1100", AyristirilmisTarih("hicri", 1100, 8, 5, "5 Şa'bân 1100")),
        ("1 Receb 900", AyristirilmisTarih("hicri", 900, 7, 1, "1 Receb 900")),
        ("Muharrem 926", AyristirilmisTarih("hicri", 926, 1, None, "Muharrem 926")),
        ("r. 1293", AyristirilmisTarih("rumi", 1293, None, None, "r. 1293")),
        ("Malî 1293", AyristirilmisTarih("rumi", 1293, None, None, "Malî 1293")),
        ("1 Mart 1333 R", AyristirilmisTarih("rumi", 1333, 3, 1, "1 Mart 1333 R")),
        (
            "29 Teşrinievvel 1339 R",
            AyristirilmisTarih("rumi", 1339, 10, 29, "29 Teşrinievvel 1339 R"),
        ),
        (
            "29 Teşrîn-i Evvel 1339",
            AyristirilmisTarih("rumi", 1339, 10, 29, "29 Teşrîn-i Evvel 1339"),
        ),
        (
            "20 Kânûn-ı Sânî 1337 R",
            AyristirilmisTarih("rumi", 1337, 1, 20, "20 Kânûn-ı Sânî 1337 R"),
        ),
        ("m. 1526", AyristirilmisTarih("miladi", 1526, None, None, "m. 1526")),
        (
            "h. 932?",
            AyristirilmisTarih("hicri", 932, None, None, "h. 932?", belirsiz=True),
        ),
    ],
)
def test_ayristir_gecerli_girdiler(girdi: str, beklenen: AyristirilmisTarih):
    assert ayristir(girdi) == beklenen


@pytest.mark.parametrize(
    "bozuk",
    [
        "",
        "   ",
        "?",
        "932",  # Takvim işareti yok
        "1 Mart 1333",  # Mart hem Rumî hem Miladî — takvim işareti gerekli
        "20 Zilkade 932 R",  # Hicrî ay + Rumî işareti çelişkisi
        "29 Teşrinievvel 1339 H",  # Rumî ay + Hicrî işareti çelişkisi
        "h. 932 r.",  # Çelişkili ön ve son işaret
        "10 Bilinmeyen 932 h.",  # Tanınmayan ay
        "rastgele metin",
    ],
)
def test_ayristir_gecersiz_girdiler(bozuk: str):
    with pytest.raises(AyristirmaHatasi):
        ayristir(bozuk)


def test_edtf_bicimleri():
    # Gün (tek tarih)
    assert edtf(hicri_to_miladi(857, 5, 20)) == "1453-05-29"
    assert edtf(hicri_to_miladi(1, 1, 1)) == "0622-07-16"
    assert edtf(rumi_to_miladi(1333, 3, 1)) == "1917-03-01"
    assert edtf(rumi_to_miladi(1339, 10, 29)) == "1923-10-29"

    # Yıl aralığı
    assert edtf(hicri_to_miladi(926)) == "1519/1520"
    assert edtf(rumi_to_miladi(1293)) == "1877/1878"
    assert edtf(rumi_to_miladi(1339)) == "1923"

    # Ay aralığı ve tek ay
    assert edtf(hicri_to_miladi(926, 1)) == "1519-12/1520-01"
    assert edtf(rumi_to_miladi(1339, 10)) == "1923-10"

    # Belirsizlik işareti (?)
    assert edtf(rumi_to_miladi(1250)) == "1834/1835?"
    assert edtf(hicri_to_miladi(926, belirsiz=True)) == "1519/1520?"


def test_goster_bicimleri():
    # Gün gösterimi
    mohac_tarihsel = CevrimSonucu(
        baslangic=MiladiTarih(1526, 8, 29, "julian"),
        duzey="gun",
    )
    assert goster("h. 932", mohac_tarihsel) == "h. 932 (M. 29 Ağustos 1526)"

    # Yıl aralığı gösterimi
    assert goster("h. 926", hicri_to_miladi(926)) == "h. 926 (M. 1519-1520)"
    assert goster("r. 1293", rumi_to_miladi(1293)) == "r. 1293 (M. 1877-1878)"

    # Ay aralığı gösterimi
    assert (
        goster("Muharrem 926", hicri_to_miladi(926, 1))
        == "Muharrem 926 (M. Aralık 1519-Ocak 1520)"
    )
    assert (
        goster("Mart 1293 R", rumi_to_miladi(1293, 3))
        == "Mart 1293 R (M. Mart-Nisan 1877)"
    )
    assert (
        goster("Teşrinievvel 1339 R", rumi_to_miladi(1339, 10))
        == "Teşrinievvel 1339 R (M. Ekim 1923)"
    )

    # Belirsiz gösterim
    assert goster("r. 1250", rumi_to_miladi(1250)) == "r. 1250 (M. 1834-1835?)"


def test_cevir_ust_duzey():
    assert cevir("h. 926") == {
        "tarih": "1519/1520",
        "tarih_ozgun": "h. 926",
        "tarih_cevrim": "otomatik",
        "gosterim": "h. 926 (M. 1519-1520)",
    }
    assert cevir("r. 1293") == {
        "tarih": "1877/1878",
        "tarih_ozgun": "r. 1293",
        "tarih_cevrim": "otomatik",
        "gosterim": "r. 1293 (M. 1877-1878)",
    }
    assert cevir("29 Teşrinievvel 1339 R") == {
        "tarih": "1923-10-29",
        "tarih_ozgun": "29 Teşrinievvel 1339 R",
        "tarih_cevrim": "otomatik",
        "gosterim": "29 Teşrinievvel 1339 R (M. 29 Ekim 1923)",
    }
    assert cevir("1 Mart 1333 R") == {
        "tarih": "1917-03-01",
        "tarih_ozgun": "1 Mart 1333 R",
        "tarih_cevrim": "otomatik",
        "gosterim": "1 Mart 1333 R (M. 1 Mart 1917)",
    }
    assert cevir("20 Cemaziyelevvel 857 h.") == {
        "tarih": "1453-05-29",
        "tarih_ozgun": "20 Cemaziyelevvel 857 h.",
        "tarih_cevrim": "otomatik",
        "gosterim": "20 Cemaziyelevvel 857 h. (M. 29 Mayıs 1453)",
    }
    assert cevir("m. 1526") == {
        "tarih": "1526",
        "tarih_ozgun": "m. 1526",
        "tarih_cevrim": "kaynak",
        "gosterim": "m. 1526 (M. 1526)",
    }
