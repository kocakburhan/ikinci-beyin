"""Sorgulayıcılar, normalleştirme ve birleştirme testleri (ağsız)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any
from urllib.error import URLError

from beyin.kunye import (
    HizSinirlayici,
    Kunye,
    crossref_ara,
    crossref_doi_sorgula,
    googlebooks_isbn_sorgula,
    kunyeleri_birlestir,
    openlibrary_isbn_sorgula,
)


class SahteHttpIstemcisi:
    """URL eşleşmesine göre önceden tanımlı yanıt veya hata döndüren istemci."""

    def __init__(self, yanitlar: dict[str, dict[str, Any] | Exception]) -> None:
        self._yanitlar = yanitlar
        self.istekler: list[tuple[str, dict[str, str], float]] = []

    def get_json(
        self,
        url: str,
        headers: Mapping[str, str],
        timeout: float,
    ) -> dict[str, Any]:
        self.istekler.append((url, dict(headers), timeout))
        for desen, sonuc in self._yanitlar.items():
            if desen in url:
                if isinstance(sonuc, Exception):
                    raise sonuc
                return sonuc
        raise URLError("Bulunamadı")


def _anlik_sinirlayici() -> HizSinirlayici:
    return HizSinirlayici(min_aralik=0.0, uyku_fn=lambda _: None)


def test_crossref_doi_ve_normalleştirme() -> None:
    crossref_yaniti = {
        "status": "ok",
        "message": {
            "DOI": "10.1017/S002074380005528X",
            "type": "journal-article",
            "title": ["The Ottoman Empire and the World Around It"],
            "author": [{"given": "Suraiya", "family": "Faroqhi"}],
            "published-print": {"date-parts": [[2004, 5]]},
            "container-title": ["International Journal of Middle East Studies"],
            "volume": "36",
            "issue": "2",
            "page": "195-210",
            "publisher": "Cambridge University Press",
            "language": "en",
        },
    }
    istemci = SahteHttpIstemcisi({"api.crossref.org/works/10.1017": crossref_yaniti})
    kunye = crossref_doi_sorgula(
        "10.1017/S002074380005528X",
        istemci=istemci,
        sinirlayici=_anlik_sinirlayici(),
    )
    assert kunye is not None
    assert kunye.baslik == "The Ottoman Empire and the World Around It"
    assert kunye.yazarlar == ("Faroqhi, Suraiya",)
    assert kunye.yil == 2004
    assert kunye.tur == "makale"
    assert kunye.dil == "en"
    assert kunye.csl == {
        "type": "article-journal",
        "publisher": "Cambridge University Press",
        "container-title": "International Journal of Middle East Studies",
        "volume": "36",
        "issue": "2",
        "page": "195-210",
        "DOI": "10.1017/S002074380005528X",
    }
    assert "IkinciBeyin/" in istemci.istekler[0][1]["User-Agent"]


def test_crossref_ara_skor_ve_esik() -> None:
    arama_yaniti = {
        "message": {
            "items": [
                {
                    "DOI": "10.1000/alakasiz",
                    "type": "journal-article",
                    "title": ["Quantum Computing Basics"],
                    "author": [{"given": "Ada", "family": "Lovelace"}],
                    "issued": {"date-parts": [[2020]]},
                },
                {
                    "DOI": "10.1000/timar",
                    "type": "journal-article",
                    "title": ["Osmanlı Tımar Düzeni Üzerine Notlar"],
                    "author": [{"given": "Halil", "family": "İnalcık"}],
                    "issued": {"date-parts": [[1959]]},
                },
            ]
        }
    }
    istemci = SahteHttpIstemcisi({"query.bibliographic": arama_yaniti})

    eslesme = crossref_ara(
        "Osmanlı Tımar Düzeni Üzerine Notlar",
        "Halil İnalcık",
        istemci=istemci,
        sinirlayici=_anlik_sinirlayici(),
    )
    assert eslesme is not None
    assert eslesme.skor > 0.9
    assert eslesme.kunye.csl["DOI"] == "10.1000/timar"

    dusuk = crossref_ara(
        "Tamamen Farklı Bir Konu Başlığı",
        "Bilinmeyen Yazar",
        esik=0.65,
        istemci=istemci,
        sinirlayici=_anlik_sinirlayici(),
    )
    assert dusuk is None


def test_openlibrary_isbn_sorgula() -> None:
    istemci = SahteHttpIstemcisi(
        {
            "/isbn/9780306406157.json": {
                "title": "Osmanlı İmparatorluğu",
                "subtitle": "Klasik Çağ (1300-1600)",
                "authors": [{"key": "/authors/OL1A"}],
                "works": [{"key": "/works/OL1W"}],
                "publishers": ["Yapı Kredi Yayınları"],
                "publish_places": ["İstanbul"],
                "publish_date": "2003",
                "isbn_13": ["9780306406157"],
            },
            "/authors/OL1A.json": {"name": "Halil İnalcık"},
            "/works/OL1W.json": {"languages": [{"key": "/languages/tur"}]},
        }
    )
    kunye = openlibrary_isbn_sorgula(
        "978-0-306-40615-7",
        istemci=istemci,
        sinirlayici=_anlik_sinirlayici(),
    )
    assert kunye is not None
    assert kunye.baslik == "Osmanlı İmparatorluğu: Klasik Çağ (1300-1600)"
    assert kunye.yazarlar == ("İnalcık, Halil",)
    assert kunye.yil == 2003
    assert kunye.tur == "kitap"
    assert kunye.dil == "tr"
    assert kunye.csl == {
        "type": "book",
        "publisher": "Yapı Kredi Yayınları",
        "publisher-place": "İstanbul",
        "ISBN": "9780306406157",
    }


def test_googlebooks_isbn_sorgula_ve_bos_sonuc() -> None:
    gb_yaniti = {
        "totalItems": 1,
        "items": [
            {
                "volumeInfo": {
                    "title": "Tarih Metodolojisi",
                    "authors": ["Salih Özbaran"],
                    "publisher": "Tarih Vakfı",
                    "publishedDate": "1997-04-01",
                    "language": "tr",
                    "industryIdentifiers": [
                        {"type": "ISBN_10", "identifier": "0306406152"},
                        {"type": "ISBN_13", "identifier": "9780306406157"},
                    ],
                }
            }
        ],
    }
    istemci = SahteHttpIstemcisi({"volumes?q=isbn:9780306406157": gb_yaniti})
    kunye = googlebooks_isbn_sorgula(
        "9780306406157",
        istemci=istemci,
        sinirlayici=_anlik_sinirlayici(),
    )
    assert kunye is not None
    assert kunye.baslik == "Tarih Metodolojisi"
    assert kunye.yazarlar == ("Özbaran, Salih",)
    assert kunye.yil == 1997
    assert kunye.csl["ISBN"] == "9780306406157"

    bos_istemci = SahteHttpIstemcisi({"volumes?q=isbn:9780306406157": {"totalItems": 0}})
    assert (
        googlebooks_isbn_sorgula(
            "9780306406157",
            istemci=bos_istemci,
            sinirlayici=_anlik_sinirlayici(),
        )
        is None
    )


def test_ag_hatasinda_none() -> None:
    hatali = SahteHttpIstemcisi(
        {
            "api.crossref.org": TimeoutError("Zaman aşımı"),
            "openlibrary.org": URLError("Bağlantı reddedildi"),
            "googleapis.com": OSError("Ağ erişilemez"),
        }
    )
    sinir = _anlik_sinirlayici()
    assert crossref_doi_sorgula("10.1000/abc", istemci=hatali, sinirlayici=sinir) is None
    assert openlibrary_isbn_sorgula("9780306406157", istemci=hatali, sinirlayici=sinir) is None
    assert googlebooks_isbn_sorgula("9780306406157", istemci=hatali, sinirlayici=sinir) is None


def test_hiz_sinirlayici_servis_bazli() -> None:
    zaman = [10.0]
    beklemeler: list[float] = []

    def saat() -> float:
        return zaman[0]

    def uyku(sure: float) -> None:
        beklemeler.append(sure)
        zaman[0] += sure

    sinirlayici = HizSinirlayici(min_aralik=1.0, zaman_fn=saat, uyku_fn=uyku)
    sinirlayici.bekle("crossref")
    zaman[0] += 0.25
    sinirlayici.bekle("crossref")
    sinirlayici.bekle("openlibrary")  # farklı servis beklemez

    assert beklemeler == [0.75]


def test_kunyeleri_birlestir_oncelik_ve_alan_kaynaklari() -> None:
    ol = Kunye(
        baslik="Open Library Başlık",
        yazarlar=("İnalcık, Halil",),
        yil=None,
        tur="kitap",
        dil="tr",
        csl={"type": "book", "publisher": "YKY", "ISBN": "9780306406157"},
    )
    gb = Kunye(
        baslik="Google Books Başlık",
        yazarlar=("İnalcık, H.",),
        yil=1973,
        tur="kitap",
        dil="tr",
        csl={"type": "book", "publisher": "GB Yayınevi", "ISBN": "9780306406157"},
    )
    cr = Kunye(
        baslik="Crossref Başlık",
        yazarlar=("İnalcık, Halil",),
        yil=1974,
        tur="makale",
        dil="en",
        csl={"type": "article-journal", "DOI": "10.1000/xyz"},
    )

    # Kitap (DOI yok): Open Library > Google Books
    kitap_sonuc = kunyeleri_birlestir([("googlebooks", gb), ("openlibrary", ol)])
    assert kitap_sonuc.kunye.baslik == "Open Library Başlık"
    assert kitap_sonuc.kunye.yil == 1973
    assert kitap_sonuc.alan_kaynaklari["baslik"] == "openlibrary"
    assert kitap_sonuc.alan_kaynaklari["yil"] == "googlebooks"
    assert kitap_sonuc.alan_kaynaklari["csl.publisher"] == "openlibrary"

    # DOI varsa: Crossref öncelikli
    doi_sonuc = kunyeleri_birlestir([("openlibrary", ol), ("crossref", cr)])
    assert doi_sonuc.kunye.baslik == "Crossref Başlık"
    assert doi_sonuc.kunye.yil == 1974
    assert doi_sonuc.kunye.csl["DOI"] == "10.1000/xyz"
    assert doi_sonuc.kunye.csl["ISBN"] == "9780306406157"
    assert doi_sonuc.alan_kaynaklari["baslik"] == "crossref"
    assert doi_sonuc.alan_kaynaklari["csl.ISBN"] == "openlibrary"


def test_crossref_ara_tanitim_yazisini_eslestirmez():
    """Aynı başlıklı kitap tanıtım yazısında aranan yazar ilk yazar değilse eşleşme sayılmaz."""
    import json

    from beyin.kunye.sorgulayicilar import crossref_ara

    yanit = {
        "message": {
            "items": [
                {
                    "type": "journal-article",
                    "title": ["The Ottoman Empire. The Classical Age 1300-1600"],
                    "author": [
                        {"family": "Charanis", "given": "Peter"},
                        {"family": "Inalcik", "given": "Halil"},
                    ],
                    "issued": {"date-parts": [[1975]]},
                    "DOI": "10.2307/4348414",
                }
            ]
        }
    }

    class Istemci:
        def get_json(self, url, headers, timeout):
            return yanit

    sonuc = crossref_ara(
        "The Ottoman Empire: The Classical Age 1300-1600", "Inalcik", istemci=Istemci()
    )
    assert sonuc is None
