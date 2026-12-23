import pytest

from beyin.sinav.bicim import ayristir

UST = """---
tip: sinav
sinav_turu: deneme
ders: osmanli
tarih: 2026-12-06
bicim: karma
sinav: vize
sure_dakika: 30
toplam_puan: 30
---
"""
KLASIK = """## Soru 1 (20 puan)
Tımarı **açıklayınız**.

Konu: [[timar]] · [[mohac]]
"""
TEST = """## Soru 2 (10 puan)
Hangi seçenek doğrudur?
A) İlk seçenek
B) İkinci seçenek
Konu: [[timar]]
"""
DEGERLENDIRME = """
### Değerlendirme
Puan: 8/20
Ölçütler: Doğruluk 3/10 · Kapsam 5/10
**Güçlü:** Doğru başlangıç.
İkinci satır.
**Eksik:** Kapsam.
**Yanlış:** Yok

### Örnek cevap
Örnek [@kaynak].
"""
TEST_DEGERLENDIRME = """
### Değerlendirme
Puan: 0/10
Doğru şık: B
**Güçlü:** Yok
**Eksik:** Gerekçe.
**Yanlış:** Doğru seçenek B.
"""


def test_klasik_ve_test_birlikte():
    metin = UST + KLASIK + "\n### Cevap\n**Yanıt**\n" + DEGERLENDIRME + "\n" + TEST + TEST_DEGERLENDIRME
    sinav = ayristir(metin, "osmanli")
    assert sinav.degerlendirildi
    klasik, test = sinav.sorular
    assert klasik["metin"] == "Tımarı **açıklayınız**."
    assert klasik["konular"] == ["timar", "mohac"] and klasik["siklar"] is None
    assert klasik["cevap"] == "**Yanıt**"
    assert klasik["degerlendirme"] == {
        "puan": 8, "tam_puan": 20, "dogru_sik": None,
        "olcutler": [{"ad": "Doğruluk", "puan": 3, "tam": 10}, {"ad": "Kapsam", "puan": 5, "tam": 10}],
        "guclu": "Doğru başlangıç.\nİkinci satır.", "eksik": "Kapsam.", "yanlis": "Yok",
    }
    assert klasik["ornek_cevap"] == "Örnek [@kaynak]."
    assert test["siklar"] == [{"harf": "A", "metin": "İlk seçenek"}, {"harf": "B", "metin": "İkinci seçenek"}]
    assert test["degerlendirme"]["dogru_sik"] == "B"
    assert test["degerlendirme"]["olcutler"] == []


@pytest.mark.parametrize("son", [
    "", "\n### Değerlendirme\nPuan: ??",
    DEGERLENDIRME.replace("8/20", "21/20"),
    DEGERLENDIRME.replace("3/10", "3/0"),
    DEGERLENDIRME.replace("**Eksik:** Kapsam.", ""),
    TEST_DEGERLENDIRME.replace("0/10", "0/20"),
])
def test_eksik_ve_bozuk_degerlendirme_null(son):
    sinav = ayristir(UST + KLASIK + son, "osmanli")
    assert sinav.sorular[0]["degerlendirme"] is None
    assert sinav.degerlendirildi == bool(son)


@pytest.mark.parametrize("cevap", ["  **yanıt**\n", "## Soru 9 (20 puan)\n### Değerlendirme\n", "~~~\nörnek"])
def test_cevap_markdownu_soru_yapisini_degistirmez(cevap):
    sinav = ayristir(UST + KLASIK + "\n" + TEST, "osmanli")
    yeni = ayristir(sinav.cevaplari_yaz({1: cevap}), "osmanli")
    assert [soru["cevap"] for soru in yeni.sorular] == [cevap, "(Cevap verilmedi)"]
    assert not yeni.cevap_konumlari and not yeni.degerlendirildi


def test_ham_markdown_girintisi_korunur():
    metin = UST + "## Soru 1 (20 puan)\n    alıntı\n\n### Cevap\n    yanıt  \n"
    sinav = ayristir(metin, "osmanli")
    soru, = sinav.sorular
    assert soru["metin"] == "    alıntı"
    assert soru["cevap"] == "    yanıt  "
