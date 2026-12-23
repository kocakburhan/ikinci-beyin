"""Türkçe metin sadeleştirme ve karşılaştırma yardımcıları."""

from __future__ import annotations

import re
import unicodedata

_TURKCE_HARF_TABLOSU = str.maketrans(
    {
        "ç": "c",
        "Ç": "c",
        "ğ": "g",
        "Ğ": "g",
        "ı": "i",
        "I": "i",
        "İ": "i",
        "ö": "o",
        "Ö": "o",
        "ş": "s",
        "Ş": "s",
        "ü": "u",
        "Ü": "u",
        "â": "a",
        "Â": "a",
        "î": "i",
        "Î": "i",
        "û": "u",
        "Û": "u",
    }
)


def ascii_sadeles(metin: str) -> str:
    """Türkçe karakterleri ve aksanları ASCII karşılıklarına sadeleştirir.

    SEMA §1 kuralı: ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u, â→a, î→i, û→u.
    Diğer Unicode aksanları NFKD ayrıştırmasıyla temizlenir.
    """
    cevrilmis = metin.translate(_TURKCE_HARF_TABLOSU)
    ayristirilmis = unicodedata.normalize("NFKD", cevrilmis)
    birlesik_temiz = "".join(
        ch for ch in ayristirilmis if not unicodedata.combining(ch)
    )
    return birlesik_temiz.lower()


def karsilastirma_icin_normallestir(metin: str) -> str:
    """Başlık ve ad karşılaştırması için sadeleştirilmiş kelime dizisi üretir."""
    sade = ascii_sadeles(metin)
    sade = re.sub(r"[^a-z0-9\s]", " ", sade)
    return re.sub(r"\s+", " ", sade).strip()
