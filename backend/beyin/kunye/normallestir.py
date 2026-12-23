"""Farklı bibliyografik kaynaklardan gelen yanıtları normalleştirme ve birleştirme."""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

from .modeller import BirlestirmeSonucu, Kunye

_YIL_DESEN = re.compile(r"\b(1\d{3}|20\d{2})\b")

_CROSSREF_TUR_ESLEME: dict[str, tuple[str, str]] = {
    "journal-article": ("makale", "article-journal"),
    "proceedings-article": ("makale", "paper-conference"),
    "book": ("kitap", "book"),
    "monograph": ("kitap", "book"),
    "edited-book": ("kitap", "book"),
    "reference-book": ("kitap", "book"),
    "book-chapter": ("bolum", "chapter"),
    "book-section": ("bolum", "chapter"),
    "dissertation": ("tez", "thesis"),
}

_CSL_ALANLARI = (
    "type",
    "publisher",
    "publisher-place",
    "container-title",
    "volume",
    "issue",
    "page",
    "DOI",
    "ISBN",
)


def yazar_bicimle(ad: str) -> str:
    """Yazar adını ``Soyad, Ad`` biçimine çevirir."""
    temiz = " ".join(ad.split())
    if not temiz:
        return ""
    if "," in temiz:
        parcalar = [p.strip() for p in temiz.split(",", 1)]
        if parcalar[1]:
            return f"{parcalar[0]}, {parcalar[1]}"
        return parcalar[0]
    kelimeler = temiz.split(" ")
    if len(kelimeler) == 1:
        return kelimeler[0]
    soyad = kelimeler[-1]
    on_ad = " ".join(kelimeler[:-1])
    return f"{soyad}, {on_ad}"


def dil_normallestir(deger: str | None) -> str | None:
    """Dil kodunu ``tr``, ``en`` veya ``diger`` olarak normalleştirir."""
    if not deger:
        return None
    temiz = deger.strip().lower()
    if not temiz:
        return None
    if temiz.startswith("/languages/"):
        temiz = temiz.rsplit("/", 1)[-1]
    if temiz in {"tr", "tur", "turkish", "türkçe"}:
        return "tr"
    if temiz in {"en", "eng", "english"}:
        return "en"
    return "diger"


def yil_cikar(deger: Any) -> int | None:
    """Çeşitli tarih/sayı biçimlerinden 4 haneli yılı ayıklar."""
    if isinstance(deger, int):
        return deger if 1000 <= deger <= 2999 else None
    if isinstance(deger, str):
        eslesme = _YIL_DESEN.search(deger)
        if eslesme:
            return int(eslesme.group(1))
    return None


def _ilk_metin(deger: Any) -> str:
    """Liste veya metin alanından ilk boş olmayan metni döndürür."""
    if isinstance(deger, str):
        return " ".join(deger.split())
    if isinstance(deger, list):
        for eleman in deger:
            if isinstance(eleman, str) and eleman.strip():
                return " ".join(eleman.split())
    return ""


def _baslik_birlestir(baslik: str, alt_baslik: str) -> str:
    if not alt_baslik:
        return baslik
    if not baslik:
        return alt_baslik
    if alt_baslik.lower() in baslik.lower():
        return baslik
    return f"{baslik}: {alt_baslik}"


def crossref_normallestir(veri: dict[str, Any]) -> Kunye:
    """Crossref ``works`` yanıtını ``Kunye`` nesnesine dönüştürür."""
    mesaj = veri.get("message") if isinstance(veri.get("message"), dict) else veri

    baslik = _ilk_metin(mesaj.get("title"))
    alt_baslik = _ilk_metin(mesaj.get("subtitle"))
    tam_baslik = _baslik_birlestir(baslik, alt_baslik)

    yazarlar: list[str] = []
    for yazar in mesaj.get("author") or []:
        if not isinstance(yazar, dict):
            continue
        soyad = (yazar.get("family") or "").strip()
        ad = (yazar.get("given") or "").strip()
        if soyad and ad:
            yazarlar.append(f"{soyad}, {ad}")
        elif soyad:
            yazarlar.append(soyad)
        elif yazar.get("name"):
            yazarlar.append(str(yazar["name"]).strip())

    yil: int | None = None
    for tarih_alani in ("published-print", "published-online", "issued", "created"):
        tarih_obj = mesaj.get(tarih_alani)
        if isinstance(tarih_obj, dict):
            parcalar = tarih_obj.get("date-parts")
            if isinstance(parcalar, list) and parcalar and isinstance(parcalar[0], list) and parcalar[0]:
                yil = yil_cikar(parcalar[0][0])
                if yil is not None:
                    break

    cr_tur = str(mesaj.get("type") or "").strip().lower()
    tur, csl_tur = _CROSSREF_TUR_ESLEME.get(cr_tur, ("kitap", cr_tur or "book"))

    dil = dil_normallestir(mesaj.get("language"))

    csl: dict[str, Any] = {"type": csl_tur}
    eslemeler = (
        ("publisher", mesaj.get("publisher")),
        ("publisher-place", mesaj.get("publisher-location")),
        ("container-title", _ilk_metin(mesaj.get("container-title"))),
        ("volume", mesaj.get("volume")),
        ("issue", mesaj.get("issue")),
        ("page", mesaj.get("page")),
        ("DOI", mesaj.get("DOI")),
        ("ISBN", _ilk_metin(mesaj.get("ISBN"))),
    )
    for anahtar, deger in eslemeler:
        if deger is not None and str(deger).strip():
            csl[anahtar] = str(deger).strip()

    return Kunye(
        baslik=tam_baslik,
        yazarlar=tuple(yazarlar),
        yil=yil,
        tur=tur,
        dil=dil,
        csl=csl,
    )


def openlibrary_normallestir(
    kitap: dict[str, Any],
    yazarlar_verisi: Sequence[dict[str, Any]] | None = None,
    eser: dict[str, Any] | None = None,
) -> Kunye:
    """Open Library ISBN kaydını (ve varsa yazar/eser kayıtlarını) normalleştirir."""
    baslik = _baslik_birlestir(
        _ilk_metin(kitap.get("title")),
        _ilk_metin(kitap.get("subtitle")),
    )

    yazarlar: list[str] = []
    if yazarlar_verisi:
        for y in yazarlar_verisi:
            ad = _ilk_metin(y.get("name"))
            if ad:
                yazarlar.append(yazar_bicimle(ad))
    if not yazarlar:
        for y in kitap.get("authors") or []:
            if isinstance(y, dict) and y.get("name"):
                yazarlar.append(yazar_bicimle(str(y["name"])))

    yil = yil_cikar(kitap.get("publish_date"))

    dil: str | None = None
    for dil_listesi in (kitap.get("languages"), (eser or {}).get("languages")):
        if isinstance(dil_listesi, list) and dil_listesi:
            ilk = dil_listesi[0]
            kod = ilk.get("key") if isinstance(ilk, dict) else ilk
            dil = dil_normallestir(str(kod) if kod else None)
            if dil:
                break

    csl: dict[str, Any] = {"type": "book"}
    yayinevi = _ilk_metin(kitap.get("publishers"))
    if yayinevi:
        csl["publisher"] = yayinevi
    yer = _ilk_metin(kitap.get("publish_places"))
    if yer:
        csl["publisher-place"] = yer
    isbn = _ilk_metin(kitap.get("isbn_13")) or _ilk_metin(kitap.get("isbn_10"))
    if isbn:
        csl["ISBN"] = isbn

    return Kunye(
        baslik=baslik,
        yazarlar=tuple(yazarlar),
        yil=yil,
        tur="kitap",
        dil=dil,
        csl=csl,
    )


def googlebooks_normallestir(veri: dict[str, Any]) -> Kunye:
    """Google Books ``volumes`` yanıtını ``Kunye`` nesnesine dönüştürür."""
    if "volumeInfo" in veri and isinstance(veri["volumeInfo"], dict):
        bilgi = veri["volumeInfo"]
    elif isinstance(veri.get("items"), list) and veri["items"]:
        bilgi = veri["items"][0].get("volumeInfo") or {}
    else:
        bilgi = veri

    baslik = _baslik_birlestir(
        _ilk_metin(bilgi.get("title")),
        _ilk_metin(bilgi.get("subtitle")),
    )

    yazarlar = tuple(
        yazar_bicimle(str(a))
        for a in (bilgi.get("authors") or [])
        if str(a).strip()
    )

    yil = yil_cikar(bilgi.get("publishedDate"))
    dil = dil_normallestir(bilgi.get("language"))

    csl: dict[str, Any] = {"type": "book"}
    yayinevi = _ilk_metin(bilgi.get("publisher"))
    if yayinevi:
        csl["publisher"] = yayinevi

    isbn_13 = ""
    isbn_10 = ""
    for kimlik in bilgi.get("industryIdentifiers") or []:
        if not isinstance(kimlik, dict):
            continue
        tip = str(kimlik.get("type") or "")
        deger = str(kimlik.get("identifier") or "").strip()
        if tip == "ISBN_13" and deger:
            isbn_13 = deger
        elif tip == "ISBN_10" and deger:
            isbn_10 = deger
    if isbn_13 or isbn_10:
        csl["ISBN"] = isbn_13 or isbn_10

    return Kunye(
        baslik=baslik,
        yazarlar=yazarlar,
        yil=yil,
        tur="kitap",
        dil=dil,
        csl=csl,
    )


def kunyeleri_birlestir(
    sonuclar: Sequence[tuple[str, Kunye]],
    doi_oncelikli: bool | None = None,
) -> BirlestirmeSonucu:
    """Birden fazla kaynaktan gelen ``Kunye`` nesnelerini öncelik kuralıyla birleştirir.

    Öncelik kuralı:
    - DOI varsa (veya ``doi_oncelikli=True``): Crossref > Open Library > Google Books.
    - Kitap / DOI yoksa: Open Library > Google Books > Crossref.
    """
    if not sonuclar:
        raise ValueError("Birleştirilecek en az bir künye verilmelidir.")

    doi_var = doi_oncelikli if doi_oncelikli is not None else any(
        bool(k.csl.get("DOI")) for _, k in sonuclar
    )
    if doi_var:
        oncelik_sirasi = {"crossref": 0, "openlibrary": 1, "googlebooks": 2}
    else:
        oncelik_sirasi = {"openlibrary": 0, "googlebooks": 1, "crossref": 2}

    sirali = sorted(
        sonuclar,
        key=lambda cift: oncelik_sirasi.get(cift[0], 99),
    )

    alan_kaynaklari: dict[str, str] = {}

    baslik = ""
    for kaynak, kunye in sirali:
        if kunye.baslik:
            baslik = kunye.baslik
            alan_kaynaklari["baslik"] = kaynak
            break

    yazarlar: tuple[str, ...] = ()
    for kaynak, kunye in sirali:
        if kunye.yazarlar:
            yazarlar = kunye.yazarlar
            alan_kaynaklari["yazarlar"] = kaynak
            break

    yil: int | None = None
    for kaynak, kunye in sirali:
        if kunye.yil is not None:
            yil = kunye.yil
            alan_kaynaklari["yil"] = kaynak
            break

    tur = "kitap"
    for kaynak, kunye in sirali:
        if kunye.tur:
            tur = kunye.tur
            alan_kaynaklari["tur"] = kaynak
            break

    dil: str | None = None
    for kaynak, kunye in sirali:
        if kunye.dil:
            dil = kunye.dil
            alan_kaynaklari["dil"] = kaynak
            break

    csl: dict[str, Any] = {}
    tum_csl_anahtarlari = list(_CSL_ALANLARI)
    for _, kunye in sirali:
        for anahtar in kunye.csl:
            if anahtar not in tum_csl_anahtarlari:
                tum_csl_anahtarlari.append(anahtar)

    for anahtar in tum_csl_anahtarlari:
        for kaynak, kunye in sirali:
            deger = kunye.csl.get(anahtar)
            if deger is not None and str(deger).strip():
                csl[anahtar] = deger
                alan_kaynaklari[f"csl.{anahtar}"] = kaynak
                break

    return BirlestirmeSonucu(
        kunye=Kunye(
            baslik=baslik,
            yazarlar=yazarlar,
            yil=yil,
            tur=tur,
            dil=dil,
            csl=csl,
        ),
        alan_kaynaklari=alan_kaynaklari,
    )
