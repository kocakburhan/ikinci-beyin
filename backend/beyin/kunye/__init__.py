"""Künye bulma, normalleştirme, citekey üretimi ve mükerrer kontrolü paketi."""

from .citekey import citekey_sadeles, citekey_uret, ilk_yazar_soyadi
from .frontmatter import frontmatter_olustur
from .modeller import (
    AramaEslesmesi,
    BirlestirmeSonucu,
    KaynakTuru,
    Kunye,
    MevcutKaynak,
    MukerrerDurumu,
    MukerrerSonucu,
)
from .mukerrer import mukerrer_kontrol
from .normallestir import (
    crossref_normallestir,
    dil_normallestir,
    googlebooks_normallestir,
    kunyeleri_birlestir,
    openlibrary_normallestir,
    yazar_bicimle,
    yil_cikar,
)
from .sorgulayicilar import (
    HizSinirlayici,
    HttpIstemcisi,
    UrllibHttpIstemcisi,
    crossref_ara,
    crossref_doi_sorgula,
    googlebooks_isbn_sorgula,
    openlibrary_isbn_sorgula,
)
from .tanimlayici import (
    doi_cikar,
    doi_temizle,
    ilk_doi_cikar,
    ilk_isbn_cikar,
    isbn10_gecerli_mi,
    isbn10_to_13,
    isbn13_gecerli_mi,
    isbn_cikar,
    isbn_gecerli_mi,
    isbn_temizle,
)

__all__ = [
    "AramaEslesmesi",
    "BirlestirmeSonucu",
    "HizSinirlayici",
    "HttpIstemcisi",
    "KaynakTuru",
    "Kunye",
    "MevcutKaynak",
    "MukerrerDurumu",
    "MukerrerSonucu",
    "UrllibHttpIstemcisi",
    "citekey_sadeles",
    "citekey_uret",
    "crossref_ara",
    "crossref_doi_sorgula",
    "crossref_normallestir",
    "dil_normallestir",
    "doi_cikar",
    "doi_temizle",
    "frontmatter_olustur",
    "googlebooks_isbn_sorgula",
    "googlebooks_normallestir",
    "ilk_doi_cikar",
    "ilk_isbn_cikar",
    "ilk_yazar_soyadi",
    "isbn10_gecerli_mi",
    "isbn10_to_13",
    "isbn13_gecerli_mi",
    "isbn_cikar",
    "isbn_gecerli_mi",
    "isbn_temizle",
    "kunyeleri_birlestir",
    "mukerrer_kontrol",
    "openlibrary_isbn_sorgula",
    "openlibrary_normallestir",
    "yazar_bicimle",
    "yil_cikar",
]
