"""Serbest metinden DOI ve ISBN çıkarma, doğrulama ve dönüştürme."""

from __future__ import annotations

import re

# DOI: 10.<4-9 hane>/<sonek>. URL veya 'doi:' öneki temizlenir.
_DOI_DESEN = re.compile(
    r"(?:https?://(?:dx\.)?doi\.org/|doi\s*:\s*)?(10\.\d{4,9}/[^\s<>\"'{}|\\^`]+)",
    re.IGNORECASE,
)

# Etiketli ISBN adayları (ISBN, ISBN-10, ISBN-13)
_ETIKETLI_ISBN_DESEN = re.compile(
    r"\bISBN(?:-?1[03])?\s*[:#]?\s*([0-9][0-9\-\s]{8,18}[0-9Xx])\b",
    re.IGNORECASE,
)

# Etiketsiz 13 haneli 978/979 ISBN adayları
_ETIKETSIZ_ISBN13_DESEN = re.compile(
    r"(?<!\d)(97[89][-\s]?(?:\d[-\s]?){9}\d)(?!\d)"
)

_SON_NOKTALAMA = ".,;:!?\"'“”‘’"


def _parantez_dengele(deger: str) -> str:
    """Eşleşmemiş sondaki kapanış parantezlerini/köşeli parantezleri temizler."""
    degisti = True
    while degisti and deger:
        degisti = False
        if deger.endswith(")") and deger.count(")") > deger.count("("):
            deger = deger[:-1]
            degisti = True
        elif deger.endswith("]") and deger.count("]") > deger.count("["):
            deger = deger[:-1]
            degisti = True
    return deger


def doi_temizle(ham: str) -> str | None:
    """Ham DOI metnini temizler; geçerli biçimde değilse ``None`` döner."""
    eslesme = _DOI_DESEN.search(ham.strip())
    if not eslesme:
        return None
    doi = eslesme.group(1).rstrip(_SON_NOKTALAMA)
    doi = _parantez_dengele(doi).rstrip(_SON_NOKTALAMA)
    if "/" not in doi or len(doi.split("/", 1)[1]) == 0:
        return None
    return doi


def doi_cikar(metin: str) -> list[str]:
    """Serbest metindeki tüm benzersiz DOI'leri sırayla döndürür."""
    sonuclar: list[str] = []
    gorulen: set[str] = set()
    for eslesme in _DOI_DESEN.finditer(metin):
        aday = eslesme.group(1).rstrip(_SON_NOKTALAMA)
        aday = _parantez_dengele(aday).rstrip(_SON_NOKTALAMA)
        if "/" not in aday or len(aday.split("/", 1)[1]) == 0:
            continue
        anahtar = aday.lower()
        if anahtar not in gorulen:
            gorulen.add(anahtar)
            sonuclar.append(aday)
    return sonuclar


def ilk_doi_cikar(metin: str) -> str | None:
    """Serbest metindeki ilk geçerli DOI'yi döndürür."""
    liste = doi_cikar(metin)
    return liste[0] if liste else None


def isbn_temizle(deger: str) -> str:
    """ISBN içindeki tire ve boşlukları kaldırır, son ``x`` harfini büyütür."""
    temiz = re.sub(r"[\s\-]+", "", deger.strip())
    if temiz.endswith("x"):
        temiz = temiz[:-1] + "X"
    return temiz


def isbn10_gecerli_mi(isbn: str) -> bool:
    """Verilen ISBN-10 değerinin sağlama toplamını doğrular."""
    temiz = isbn_temizle(isbn)
    if len(temiz) != 10:
        return False
    if not temiz[:9].isdigit():
        return False
    if not (temiz[9].isdigit() or temiz[9] == "X"):
        return False

    toplam = 0
    for idx, ch in enumerate(temiz):
        deger = 10 if ch == "X" else int(ch)
        toplam += (10 - idx) * deger
    return toplam % 11 == 0


def isbn13_gecerli_mi(isbn: str) -> bool:
    """Verilen ISBN-13 değerinin sağlama toplamını doğrular."""
    temiz = isbn_temizle(isbn)
    if len(temiz) != 13 or not temiz.isdigit():
        return False
    if not (temiz.startswith("978") or temiz.startswith("979")):
        return False

    toplam = 0
    for idx, ch in enumerate(temiz):
        agirlik = 1 if idx % 2 == 0 else 3
        toplam += agirlik * int(ch)
    return toplam % 10 == 0


def isbn_gecerli_mi(isbn: str) -> bool:
    """ISBN-10 veya ISBN-13 geçerliliğini doğrular."""
    temiz = isbn_temizle(isbn)
    if len(temiz) == 10:
        return isbn10_gecerli_mi(temiz)
    if len(temiz) == 13:
        return isbn13_gecerli_mi(temiz)
    return False


def isbn10_to_13(isbn10: str) -> str:
    """Geçerli bir ISBN-10'u ISBN-13'e dönüştürür.

    Geçersiz ISBN-10 verilmesi durumunda ``ValueError`` fırlatır.
    """
    temiz = isbn_temizle(isbn10)
    if not isbn10_gecerli_mi(temiz):
        raise ValueError(f"Geçersiz ISBN-10: {isbn10!r}")

    govde = "978" + temiz[:9]
    toplam = 0
    for idx, ch in enumerate(govde):
        agirlik = 1 if idx % 2 == 0 else 3
        toplam += agirlik * int(ch)
    kontrol = (10 - (toplam % 10)) % 10
    return f"{govde}{kontrol}"


def isbn_cikar(metin: str) -> list[str]:
    """Serbest metinden geçerli, temizlenmiş ISBN-10/13 değerlerini döndürür."""
    sonuclar: list[str] = []
    gorulen: set[str] = set()

    for eslesme in _ETIKETLI_ISBN_DESEN.finditer(metin):
        temiz = isbn_temizle(eslesme.group(1))
        if isbn_gecerli_mi(temiz) and temiz not in gorulen:
            gorulen.add(temiz)
            sonuclar.append(temiz)

    for eslesme in _ETIKETSIZ_ISBN13_DESEN.finditer(metin):
        temiz = isbn_temizle(eslesme.group(1))
        if isbn13_gecerli_mi(temiz) and temiz not in gorulen:
            gorulen.add(temiz)
            sonuclar.append(temiz)

    return sonuclar


def ilk_isbn_cikar(metin: str) -> str | None:
    """Serbest metindeki ilk geçerli ISBN'i döndürür."""
    liste = isbn_cikar(metin)
    return liste[0] if liste else None
