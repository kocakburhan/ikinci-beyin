"""Yeni künyeyi mevcut kaynaklarla karşılaştıran mükerrer kontrolü."""

from __future__ import annotations

from collections.abc import Iterable
from difflib import SequenceMatcher

from ._metin import karsilastirma_icin_normallestir
from .citekey import citekey_sadeles, ilk_yazar_soyadi
from .modeller import Kunye, MevcutKaynak, MukerrerSonucu
from .tanimlayici import (
    doi_temizle,
    isbn10_gecerli_mi,
    isbn10_to_13,
    isbn_temizle,
)


def _isbn_normallestir(isbn: str | int | None) -> str | None:
    if isbn is None or isbn == "":
        return None
    # Elle ya da ajanla yazılan kaynak.md'de tırnaksız ISBN YAML'da sayı olarak okunur.
    temiz = isbn_temizle(str(isbn))
    if not temiz:
        return None
    if len(temiz) == 10 and isbn10_gecerli_mi(temiz):
        return isbn10_to_13(temiz)
    return temiz


def _doi_normallestir(doi: str | float | None) -> str | None:
    if doi is None or doi == "":
        return None
    doi = str(doi)
    temiz = doi_temizle(doi)
    return temiz.lower() if temiz else doi.strip().lower() or None


def mukerrer_kontrol(
    yeni: Kunye,
    mevcutlar: Iterable[MevcutKaynak],
    *,
    baslik_esigi: float = 0.85,
) -> MukerrerSonucu:
    """Yeni künyenin mevcut kaynaklar arasında olup olmadığını kontrol eder.

    - Aynı DOI veya ISBN → ``kesin``
    - Yüksek başlık benzerliği + aynı ilk yazar soyadı + aynı yıl → ``olasi``
    - Eşleşme yoksa → ``yok``
    """
    mevcut_listesi = list(mevcutlar)

    yeni_doi = _doi_normallestir(
        str(yeni.csl["DOI"]) if yeni.csl.get("DOI") else None
    )
    yeni_isbn = _isbn_normallestir(
        str(yeni.csl["ISBN"]) if yeni.csl.get("ISBN") else None
    )

    for kaynak in mevcut_listesi:
        mevcut_doi = _doi_normallestir(kaynak.doi)
        if yeni_doi and mevcut_doi and yeni_doi == mevcut_doi:
            return MukerrerSonucu(durum="kesin", citekey=kaynak.citekey, neden="doi")

        mevcut_isbn = _isbn_normallestir(kaynak.isbn)
        if yeni_isbn and mevcut_isbn and yeni_isbn == mevcut_isbn:
            return MukerrerSonucu(durum="kesin", citekey=kaynak.citekey, neden="isbn")

    yeni_baslik = karsilastirma_icin_normallestir(yeni.baslik)
    yeni_soyad = citekey_sadeles(ilk_yazar_soyadi(yeni.yazarlar))

    if yeni_baslik and yeni_soyad and yeni.yil is not None:
        for kaynak in mevcut_listesi:
            if kaynak.yil is None or kaynak.yil != yeni.yil:
                continue
            mevcut_soyad = citekey_sadeles(ilk_yazar_soyadi(kaynak.yazarlar))
            if not mevcut_soyad or mevcut_soyad != yeni_soyad:
                continue
            mevcut_baslik = karsilastirma_icin_normallestir(kaynak.baslik)
            if not mevcut_baslik:
                continue
            benzerlik = SequenceMatcher(None, yeni_baslik, mevcut_baslik).ratio()
            if benzerlik >= baslik_esigi:
                return MukerrerSonucu(
                    durum="olasi",
                    citekey=kaynak.citekey,
                    neden="baslik_yazar_yil",
                )

    return MukerrerSonucu(durum="yok")
