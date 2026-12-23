from base64 import b64encode
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from typing import Literal, Protocol


@dataclass(frozen=True)
class Gorsel:
    """Modele mesajla birlikte verilen görsel; dosya yolu değil, içeriğin kendisi gider."""
    mime: str
    veri: bytes
    ad: str = "gorsel"

    def data_url(self) -> str:
        return f"data:{self.mime};base64,{b64encode(self.veri).decode('ascii')}"


OlayTuru = Literal["metin_parcasi", "arac_adimi", "tur_bitti", "hata", "kota", "baglam"]
TurDurumu = Literal["tamamlandi", "kesildi", "hata"]


@dataclass(frozen=True)
class KotaPenceresi:
    kalan_yuzde: int
    sifirlanma_zamani: int | None


@dataclass(frozen=True)
class Kota:
    bes_saatlik: KotaPenceresi | None = None
    haftalik: KotaPenceresi | None = None

    def dusuk_mu(self) -> bool:
        return any(
            pencere is not None and pencere.kalan_yuzde < 10
            for pencere in (self.bes_saatlik, self.haftalik)
        )

    def dolu_pencereler(self) -> tuple[KotaPenceresi, ...]:
        return tuple(
            pencere for pencere in (self.bes_saatlik, self.haftalik)
            if pencere is not None and pencere.kalan_yuzde == 0
        )

    def yenilenme(self, simdi: int) -> int | None:
        return max(
            (pencere.sifirlanma_zamani for pencere in self.dolu_pencereler()
             if pencere.sifirlanma_zamani is not None and pencere.sifirlanma_zamani > simdi),
            default=None,
        )


@dataclass(frozen=True)
class Olay:
    tur: OlayTuru
    metin: str | None = None
    durum: TurDurumu | None = None
    kota: Kota | None = None
    yuzde: int | None = None


class HarnessHatasi(Exception):
    pass


class BaglantiHazirDegil(HarnessHatasi):
    pass


class KotaDoldu(HarnessHatasi):
    def __init__(self, kota: Kota, metin: str | None = None):
        self.kota = kota
        # Kota dışında bir bekleme nedeni (ör. modelin sağlayıcısı geçici olarak yanıt vermiyor).
        self.metin = metin


class OturumBulunamadi(HarnessHatasi):
    pass


class Tur(Protocol):
    def akisi_dinle(self) -> AsyncIterator[Olay]: ...
    async def durdur(self) -> None: ...
    async def kapat(self) -> None: ...


class Adaptor(Protocol):
    async def baslat(self) -> None: ...
    async def kapat(self) -> None: ...
    async def bagli_mi(self) -> bool: ...
    async def oturum_ac(
        self, baglam: str, *, model: str | None = None, effort: str | None = None,
    ) -> str: ...
    async def oturum_surdur(
        self, thread_id: str, *, model: str | None = None, effort: str | None = None,
    ) -> str: ...
    async def mesaj_gonder(
        self, thread_id: str, icerik: str, *, model: str | None = None, effort: str | None = None,
        gorseller: Sequence[Gorsel] = (),
    ) -> Tur: ...
    async def kota_durumu(self) -> Kota: ...


class BagliDegil:
    def __init__(self, ad: str):
        self.ad = ad

    async def baslat(self) -> None:
        pass

    async def kapat(self) -> None:
        pass

    async def bagli_mi(self) -> bool:
        return False

    async def oturum_ac(
        self, baglam: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        raise HarnessHatasi(f"{self.ad} henüz bağlı değil.")

    async def oturum_surdur(
        self, thread_id: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        raise HarnessHatasi(f"{self.ad} henüz bağlı değil.")

    async def mesaj_gonder(
        self, thread_id: str, icerik: str, *, model: str | None = None, effort: str | None = None,
        gorseller: Sequence[Gorsel] = (),
    ) -> Tur:
        raise HarnessHatasi(f"{self.ad} henüz bağlı değil.")

    async def kota_durumu(self) -> Kota:
        return Kota()


class Claude(BagliDegil):
    def __init__(self):
        super().__init__("Claude")
