"""Crossref, Open Library ve Google Books bibliyografik sorgulayıcıları."""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Mapping
from difflib import SequenceMatcher
from typing import Any, Protocol
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from ._metin import karsilastirma_icin_normallestir
from .modeller import AramaEslesmesi, Kunye
from .normallestir import (
    crossref_normallestir,
    googlebooks_normallestir,
    openlibrary_normallestir,
)
from .tanimlayici import doi_temizle, isbn_gecerli_mi, isbn_temizle

VARSAYILAN_USER_AGENT = "IkinciBeyin/1.0 (tarih-arastirma-uygulamasi)"
VARSAYILAN_ZAMAN_ASIMI = 10.0
VARSAYILAN_ARAMA_ESIGI = 0.65


class HttpIstemcisi(Protocol):
    """Testlerde ağsız taklit edilebilen HTTP JSON istemcisi arayüzü."""

    def get_json(
        self,
        url: str,
        headers: Mapping[str, str],
        timeout: float,
    ) -> dict[str, Any]:
        """Verilen URL'den JSON nesnesi getirir."""


class UrllibHttpIstemcisi:
    """Standart kütüphane ``urllib.request`` tabanlı HTTP JSON istemcisi."""

    def get_json(
        self,
        url: str,
        headers: Mapping[str, str],
        timeout: float,
    ) -> dict[str, Any]:
        istek = Request(url, headers=dict(headers), method="GET")
        with urlopen(istek, timeout=timeout) as yanit:
            govde = yanit.read().decode("utf-8")
        veri = json.loads(govde)
        if not isinstance(veri, dict):
            raise ValueError("Beklenen JSON nesnesi alınamadı.")
        return veri


class HizSinirlayici:
    """Servis başına saniyede en fazla 1 istek kuralını uygular."""

    def __init__(
        self,
        min_aralik: float = 1.0,
        zaman_fn: Callable[[], float] = time.monotonic,
        uyku_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_aralik = min_aralik
        self._zaman_fn = zaman_fn
        self._uyku_fn = uyku_fn
        self._son_istek: dict[str, float] = {}

    def bekle(self, servis: str) -> None:
        """Gerekirse servis için minimum aralık dolana kadar bekler."""
        simdi = self._zaman_fn()
        onceki = self._son_istek.get(servis)
        if onceki is not None:
            gecen = simdi - onceki
            if gecen < self._min_aralik:
                self._uyku_fn(self._min_aralik - gecen)
                simdi = self._zaman_fn()
        self._son_istek[servis] = simdi


_VARSAYILAN_ISTEMCI = UrllibHttpIstemcisi()
_VARSAYILAN_SINIRLAYICI = HizSinirlayici()


def _guvenli_get_json(
    servis: str,
    url: str,
    *,
    istemci: HttpIstemcisi | None = None,
    sinirlayici: HizSinirlayici | None = None,
    timeout: float = VARSAYILAN_ZAMAN_ASIMI,
    user_agent: str = VARSAYILAN_USER_AGENT,
) -> dict[str, Any] | None:
    """Hız sınırı ve kibar User-Agent ile JSON çeker; hata/zaman aşımında ``None`` döner."""
    aktif_istemci = istemci or _VARSAYILAN_ISTEMCI
    aktif_sinirlayici = sinirlayici or _VARSAYILAN_SINIRLAYICI
    basliklar = {
        "User-Agent": user_agent,
        "Accept": "application/json",
    }
    try:
        aktif_sinirlayici.bekle(servis)
        return aktif_istemci.get_json(url, basliklar, timeout)
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, ValueError, OSError):
        return None


def _benzerlik_skoru(
    aranan_baslik: str,
    sonuc: Kunye,
    aranan_yazar: str | None = None,
) -> float:
    """Başlık ve isteğe bağlı yazar soyadı için 0..1 arası benzerlik skoru hesaplar."""
    norm_aranan = karsilastirma_icin_normallestir(aranan_baslik)
    norm_sonuc = karsilastirma_icin_normallestir(sonuc.baslik)
    if not norm_aranan or not norm_sonuc:
        return 0.0

    baslik_skoru = SequenceMatcher(None, norm_aranan, norm_sonuc).ratio()
    if not aranan_yazar or not aranan_yazar.strip():
        return baslik_skoru

    yazar_norm = karsilastirma_icin_normallestir(aranan_yazar)
    aranan_soyad = (
        yazar_norm.split(",")[0].strip()
        if "," in aranan_yazar
        else yazar_norm.split()[-1]
    )
    sonuc_soyadlari = {
        karsilastirma_icin_normallestir(y.split(",", 1)[0])
        # Yalnızca ilk yazar: kitap tanıtım yazılarında (review) incelenen eserin
        # yazarı sonradan listelenir; onları eşleşme saymamak gerekir.
        for y in sonuc.yazarlar[:1]
        if y.strip()
    }
    yazar_eslesti = any(
        aranan_soyad == s or aranan_soyad in s.split()
        for s in sonuc_soyadlari
        if s
    )
    if not yazar_eslesti:
        # Yazar verilmiş ama ilk yazarla uyuşmuyorsa aynı başlıklı başka bir eserdir
        # (çoğunlukla tanıtım yazısı); eşleşme sayılmaz.
        return 0.0
    return 0.75 * baslik_skoru + 0.25


def crossref_doi_sorgula(
    doi: str,
    *,
    istemci: HttpIstemcisi | None = None,
    sinirlayici: HizSinirlayici | None = None,
    timeout: float = VARSAYILAN_ZAMAN_ASIMI,
) -> Kunye | None:
    """Crossref API üzerinden DOI ile künye sorgular."""
    temiz = doi_temizle(doi)
    if not temiz:
        return None
    url = f"https://api.crossref.org/works/{quote(temiz, safe='')}"
    veri = _guvenli_get_json(
        "crossref",
        url,
        istemci=istemci,
        sinirlayici=sinirlayici,
        timeout=timeout,
    )
    if not veri or not isinstance(veri.get("message"), dict):
        return None
    return crossref_normallestir(veri)


def crossref_ara(
    baslik: str,
    yazar: str | None = None,
    *,
    esik: float = VARSAYILAN_ARAMA_ESIGI,
    satir_sayisi: int = 5,
    istemci: HttpIstemcisi | None = None,
    sinirlayici: HizSinirlayici | None = None,
    timeout: float = VARSAYILAN_ZAMAN_ASIMI,
) -> AramaEslesmesi | None:
    """Crossref ``query.bibliographic`` ile başlık ve yazar araması yapar.

    En yüksek skorlu eşleşmeyi döndürür; skor ``esik`` değerinin altındaysa ``None`` döner.
    """
    sorgu_parcalari = [baslik.strip()]
    if yazar and yazar.strip():
        sorgu_parcalari.append(yazar.strip())
    sorgu = " ".join(p for p in sorgu_parcalari if p)
    if not sorgu:
        return None

    parametreler = urlencode({"query.bibliographic": sorgu, "rows": satir_sayisi})
    url = f"https://api.crossref.org/works?{parametreler}"
    veri = _guvenli_get_json(
        "crossref",
        url,
        istemci=istemci,
        sinirlayici=sinirlayici,
        timeout=timeout,
    )
    if not veri:
        return None
    mesaj = veri.get("message")
    if not isinstance(mesaj, dict):
        return None
    ogeler = mesaj.get("items")
    if not isinstance(ogeler, list) or not ogeler:
        return None

    en_iyi: AramaEslesmesi | None = None
    for oge in ogeler:
        if not isinstance(oge, dict):
            continue
        kunye = crossref_normallestir(oge)
        skor = _benzerlik_skoru(baslik, kunye, yazar)
        if en_iyi is None or skor > en_iyi.skor:
            en_iyi = AramaEslesmesi(kunye=kunye, skor=skor)

    if en_iyi is None or en_iyi.skor < esik:
        return None
    return en_iyi


def openlibrary_isbn_sorgula(
    isbn: str,
    *,
    istemci: HttpIstemcisi | None = None,
    sinirlayici: HizSinirlayici | None = None,
    timeout: float = VARSAYILAN_ZAMAN_ASIMI,
) -> Kunye | None:
    """Open Library API üzerinden ISBN ile kitap künyesi sorgular."""
    temiz = isbn_temizle(isbn)
    if not isbn_gecerli_mi(temiz):
        return None

    url = f"https://openlibrary.org/isbn/{quote(temiz, safe='')}.json"
    kitap = _guvenli_get_json(
        "openlibrary",
        url,
        istemci=istemci,
        sinirlayici=sinirlayici,
        timeout=timeout,
    )
    if not kitap or not kitap.get("title"):
        return None

    yazarlar_verisi: list[dict[str, Any]] = []
    for yazar_ref in kitap.get("authors") or []:
        if isinstance(yazar_ref, dict) and yazar_ref.get("key") and not yazar_ref.get("name"):
            yazar_url = f"https://openlibrary.org{yazar_ref['key']}.json"
            yazar_kaydi = _guvenli_get_json(
                "openlibrary",
                yazar_url,
                istemci=istemci,
                sinirlayici=sinirlayici,
                timeout=timeout,
            )
            if yazar_kaydi:
                yazarlar_verisi.append(yazar_kaydi)

    eser_kaydi: dict[str, Any] | None = None
    if not kitap.get("languages"):
        works = kitap.get("works")
        if isinstance(works, list) and works and isinstance(works[0], dict) and works[0].get("key"):
            eser_url = f"https://openlibrary.org{works[0]['key']}.json"
            eser_kaydi = _guvenli_get_json(
                "openlibrary",
                eser_url,
                istemci=istemci,
                sinirlayici=sinirlayici,
                timeout=timeout,
            )

    return openlibrary_normallestir(
        kitap,
        yazarlar_verisi=yazarlar_verisi or None,
        eser=eser_kaydi,
    )


def googlebooks_isbn_sorgula(
    isbn: str,
    *,
    istemci: HttpIstemcisi | None = None,
    sinirlayici: HizSinirlayici | None = None,
    timeout: float = VARSAYILAN_ZAMAN_ASIMI,
) -> Kunye | None:
    """Google Books API üzerinden ISBN ile kitap künyesi sorgular (anahtarsız)."""
    temiz = isbn_temizle(isbn)
    if not isbn_gecerli_mi(temiz):
        return None

    url = f"https://www.googleapis.com/books/v1/volumes?q=isbn:{quote(temiz, safe='')}"
    veri = _guvenli_get_json(
        "googlebooks",
        url,
        istemci=istemci,
        sinirlayici=sinirlayici,
        timeout=timeout,
    )
    if not veri:
        return None
    ogeler = veri.get("items")
    if not isinstance(ogeler, list) or not ogeler:
        return None
    return googlebooks_normallestir(veri)
