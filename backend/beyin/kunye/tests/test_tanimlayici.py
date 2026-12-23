"""Tanımlayıcı çıkarma, ISBN doğrulama ve dönüştürme testleri."""

from __future__ import annotations

import pytest

from beyin.kunye import (
    doi_cikar,
    doi_temizle,
    ilk_doi_cikar,
    ilk_isbn_cikar,
    isbn10_gecerli_mi,
    isbn10_to_13,
    isbn13_gecerli_mi,
    isbn_cikar,
    isbn_gecerli_mi,
)


def test_doi_cikar_ve_temizle() -> None:
    metin = (
        "Bu makale (https://doi.org/10.1017/S002074380005528X). "
        "Ayrıca bkz. doi: 10.2307/1595603, sayfa 12. "
        "Tekrar eden https://dx.doi.org/10.1017/S002074380005528X."
    )
    assert doi_cikar(metin) == [
        "10.1017/S002074380005528X",
        "10.2307/1595603",
    ]
    assert ilk_doi_cikar(metin) == "10.1017/S002074380005528X"
    assert doi_temizle("  https://doi.org/10.1002/(SICI)1097-0258(19980515). ") == (
        "10.1002/(SICI)1097-0258(19980515)"
    )
    assert ilk_doi_cikar("DOI bulunmayan metin.") is None


def test_isbn_dogrulama_ve_donusturme() -> None:
    # Gerçek geçerli ISBN-10 ve ISBN-13 (10 haneli X kontrollü dahil)
    assert isbn10_gecerli_mi("0-306-40615-2")
    assert isbn10_gecerli_mi("0-8044-2957-X")
    assert not isbn10_gecerli_mi("0-306-40615-3")

    assert isbn13_gecerli_mi("978-0-306-40615-7")
    assert not isbn13_gecerli_mi("978-0-306-40615-8")

    assert isbn_gecerli_mi("0306406152")
    assert isbn_gecerli_mi("9780306406157")
    assert not isbn_gecerli_mi("12345")

    assert isbn10_to_13("0-306-40615-2") == "9780306406157"
    assert isbn10_to_13("0-8044-2957-x") == "9780804429573"

    with pytest.raises(ValueError):
        isbn10_to_13("0-306-40615-9")


def test_serbest_metinden_isbn_cikar() -> None:
    metin = (
        "İlk baskı 1973. ISBN-10: 0-8044-2957-X.\n"
        "Yeni baskı 978-0-306-40615-7 numaralıdır.\n"
        "Geçersiz ISBN: 978-0-306-40615-9 dikkate alınmaz."
    )
    assert isbn_cikar(metin) == ["080442957X", "9780306406157"]
    assert ilk_isbn_cikar(metin) == "080442957X"
    assert ilk_isbn_cikar("ISBN yok") is None
