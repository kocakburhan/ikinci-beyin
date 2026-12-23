"""SEMA §1 ve §5 kurallarına göre citekey üretimi ve çakışma çözümü."""

from __future__ import annotations

import re
import string
from collections.abc import Iterable, Iterator, Sequence

from ._metin import ascii_sadeles
from .modeller import Kunye


def citekey_sadeles(metin: str) -> str:
    """Metni citekey için küçük harf ASCII alfanümerik biçime sadeleştirir.

    Boşluk, kesme işareti ve tireler atılır.
    """
    return re.sub(r"[^a-z0-9]", "", ascii_sadeles(metin))


def ilk_yazar_soyadi(yazarlar: Sequence[str]) -> str:
    """Yazar listesinden ilk yazarın soyadını çıkarır."""
    for yazar in yazarlar:
        temiz = yazar.strip()
        if not temiz:
            continue
        if "," in temiz:
            return temiz.split(",", 1)[0].strip()
        return temiz.split()[-1]
    return ""


def _alfabetik_sonekler() -> Iterator[str]:
    """``a, b, ..., z, aa, ab, ...`` şeklinde sonsuz sonek üretir."""
    harfler = string.ascii_lowercase
    uzunluk = 1
    while True:
        if uzunluk == 1:
            for ch in harfler:
                yield ch
        else:
            # 2+ harf için taban-26 üretimi
            toplam = len(harfler) ** uzunluk
            for idx in range(toplam):
                parcalar: list[str] = []
                kalan = idx
                for _ in range(uzunluk):
                    parcalar.append(harfler[kalan % 26])
                    kalan //= 26
                yield "".join(reversed(parcalar))
        uzunluk += 1


def citekey_uret(
    kunye: Kunye,
    mevcut_citekeyler: Iterable[str] = (),
    *,
    kurumsal_kisa_ad: str | None = None,
) -> str:
    """Künyeden benzersiz citekey üretir.

    Kurallar (SEMA §5):
    - İlk yazarın sadeleştirilmiş soyadı + yıl (ör. ``inalcik1973``)
    - Yılsız eserlerde ``soyadtarihsiz``
    - Kurumsal yazar verilmişse ``kurumsal_kisa_ad`` kullanılır (ör. ``ttk1990``)
    - Çakışmada ilk eserin adı değişmez; sonrakilere ``a``, ``b``, ... eklenir.
    """
    if kurumsal_kisa_ad and kurumsal_kisa_ad.strip():
        kok = citekey_sadeles(kurumsal_kisa_ad)
    else:
        kok = citekey_sadeles(ilk_yazar_soyadi(kunye.yazarlar))

    if not kok:
        kok = "anonim"

    yil_kismi = str(kunye.yil) if kunye.yil is not None else "tarihsiz"
    temel = f"{kok}{yil_kismi}"

    mevcut = set(mevcut_citekeyler)
    if temel not in mevcut:
        return temel

    for sonek in _alfabetik_sonekler():
        aday = f"{temel}{sonek}"
        if aday not in mevcut:
            return aday
    raise RuntimeError("Benzersiz citekey üretilemedi.")  # pragma: no cover
