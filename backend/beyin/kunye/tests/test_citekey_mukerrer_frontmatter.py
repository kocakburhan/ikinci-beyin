"""Citekey üretimi, mükerrer kontrolü ve frontmatter testleri."""

from __future__ import annotations

from beyin.kunye import (
    Kunye,
    MevcutKaynak,
    citekey_sadeles,
    citekey_uret,
    frontmatter_olustur,
    mukerrer_kontrol,
)


def test_citekey_turkce_sadelesme() -> None:
    assert citekey_sadeles("İnalcık") == "inalcik"
    assert citekey_sadeles("Özbaran") == "ozbaran"
    assert citekey_sadeles("Şahin") == "sahin"
    assert citekey_sadeles("Âşıkpaşazâde") == "asikpasazade"
    assert citekey_sadeles("O'Brien-Test") == "obrientest"
    assert citekey_sadeles("Çalışkan Ünal") == "caliskanunal"


def test_citekey_uret_cakisma_yilsiz_kurumsal() -> None:
    kunye = Kunye(baslik="Klasik Çağ", yazarlar=("İnalcık, Halil",), yil=1973)

    assert citekey_uret(kunye, set()) == "inalcik1973"
    assert citekey_uret(kunye, {"inalcik1973"}) == "inalcik1973a"
    assert citekey_uret(kunye, {"inalcik1973", "inalcik1973a"}) == "inalcik1973b"

    yilsiz = Kunye(baslik="Tarihsiz Risale", yazarlar=("İnalcık, Halil",), yil=None)
    assert citekey_uret(yilsiz, set()) == "inalciktarihsiz"

    kurumsal = Kunye(
        baslik="Belleten",
        yazarlar=("Türk Tarih Kurumu",),
        yil=1990,
    )
    assert citekey_uret(kurumsal, set(), kurumsal_kisa_ad="TTK") == "ttk1990"


def test_mukerrer_kontrolu() -> None:
    mevcutlar = [
        MevcutKaynak(
            citekey="inalcik1973",
            baslik="Osmanlı İmparatorluğu: Klasik Çağ (1300-1600)",
            yazarlar=("İnalcık, Halil",),
            yil=1973,
            isbn="9780306406157",
        ),
        MevcutKaynak(
            citekey="faroqhi2004",
            baslik="The Ottoman Empire and the World Around It",
            yazarlar=("Faroqhi, Suraiya",),
            yil=2004,
            doi="10.1017/S002074380005528X",
        ),
    ]

    # Aynı DOI (büyük/küçük harf duyarsız) → kesin
    ayni_doi = Kunye(
        baslik="Farklı Başlık",
        yazarlar=("Faroqhi, S.",),
        yil=2004,
        csl={"DOI": "10.1017/s002074380005528x"},
    )
    sonuc_doi = mukerrer_kontrol(ayni_doi, mevcutlar)
    assert sonuc_doi.durum == "kesin"
    assert sonuc_doi.citekey == "faroqhi2004"

    # Aynı ISBN (ISBN-10 → ISBN-13 eşleşmesi) → kesin
    ayni_isbn = Kunye(
        baslik="Başka Baskı",
        yazarlar=("İnalcık, Halil",),
        yil=2003,
        csl={"ISBN": "0-306-40615-2"},
    )
    sonuc_isbn = mukerrer_kontrol(ayni_isbn, mevcutlar)
    assert sonuc_isbn.durum == "kesin"
    assert sonuc_isbn.citekey == "inalcik1973"

    # Benzer başlık (Türkçe harf/noktalama farklı) + aynı ilk yazar soyadı + yıl → olasi
    olasi = Kunye(
        baslik="Osmanli Imparatorlugu Klasik Cag 1300 1600",
        yazarlar=("İnalcık, H.",),
        yil=1973,
    )
    sonuc_olasi = mukerrer_kontrol(olasi, mevcutlar)
    assert sonuc_olasi.durum == "olasi"
    assert sonuc_olasi.citekey == "inalcik1973"

    # Farklı eser → yok
    yeni = Kunye(
        baslik="Devlet-i Aliyye",
        yazarlar=("İnalcık, Halil",),
        yil=2009,
    )
    sonuc_yok = mukerrer_kontrol(yeni, mevcutlar)
    assert sonuc_yok.durum == "yok"
    assert sonuc_yok.citekey is None


def test_frontmatter_olustur() -> None:
    kunye = Kunye(
        baslik="Osmanlı İmparatorluğu: Klasik Çağ (1300-1600)",
        yazarlar=("İnalcık, Halil",),
        yil=1973,
        tur="kitap",
        dil="tr",
        csl={"type": "book", "publisher": "YKY", "ISBN": "9780306406157"},
    )
    fm = frontmatter_olustur(
        kunye,
        "inalcik1973",
        alanlar=["alan-osmanli-tarihi-2"],
        dosya="orijinal.pdf",
    )
    assert fm == {
        "id": "inalcik1973",
        "tip": "kaynak",
        "citekey": "inalcik1973",
        "baslik": "Osmanlı İmparatorluğu: Klasik Çağ (1300-1600)",
        "tur": "kitap",
        "birincil": False,
        "yazarlar": ["İnalcık, Halil"],
        "yil": 1973,
        "dil": "tr",
        "alanlar": ["alan-osmanli-tarihi-2"],
        "dosya": "orijinal.pdf",
        "isleme": "bekliyor",
        "islenen_bolumler": [],
        "csl": {"type": "book", "publisher": "YKY", "ISBN": "9780306406157"},
    }


def test_mukerrer_kontrolu_sayi_olarak_okunan_isbn() -> None:
    # kaynak.md'de tırnaksız ISBN YAML'dan int gelir; kontrol çökmemeli, eşleşmeyi bulmalı.
    mevcutlar = [MevcutKaynak(citekey="anonim", baslik="Bir Kitap", isbn=9780306406157)]  # type: ignore[arg-type]
    yeni = Kunye(baslik="Başka", csl={"ISBN": "978-0-306-40615-7"})
    assert mukerrer_kontrol(yeni, mevcutlar).durum == "kesin"
    assert mukerrer_kontrol(Kunye(baslik="Başka"), mevcutlar).durum == "yok"
