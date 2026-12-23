"""Yalnızca yerel testler için dosyadan okunan, ağ kullanmayan adaptör."""

import asyncio
from collections.abc import AsyncIterator, Sequence
from typing import Annotated
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from beyin.ayarlar import Ayarlar
from beyin.vault import Vault

from . import Gorsel, Kota, KotaDoldu, KotaPenceresi, Olay, OturumBulunamadi


class SenaryoModeli(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Pencere(SenaryoModeli):
    kalan_yuzde: int = Field(ge=0, le=100)
    sifirlanma_zamani: int | None = None


class KotaAyari(SenaryoModeli):
    bes_saatlik: Pencere | None = None
    haftalik: Pencere | None = None

    def kota(self) -> Kota:
        return Kota(
            KotaPenceresi(**self.bes_saatlik.model_dump()) if self.bes_saatlik else None,
            KotaPenceresi(**self.haftalik.model_dump()) if self.haftalik else None,
        )


class DosyaIslemi(SenaryoModeli):
    yol: str
    metin: str | None  # null: sil


class Adim(SenaryoModeli):
    eslesme: Annotated[str, Field(min_length=1)]
    metin_parcalari: list[str] = Field(default_factory=list)
    arac_adimlari: list[str] = Field(default_factory=list)
    dosyalar: list[DosyaIslemi] = Field(default_factory=list)
    gecikme_ms: int = Field(default=0, ge=0)
    hata: str | None = None
    kota: KotaAyari | None = None


class Senaryo(SenaryoModeli):
    adimlar: list[Adim] = Field(default_factory=list)
    kota: KotaAyari = Field(default_factory=lambda: KotaAyari(
        bes_saatlik=Pencere(kalan_yuzde=80), haftalik=Pencere(kalan_yuzde=70),
    ))


class SahteTur:
    def __init__(self, adim: Adim, vault: Vault):
        self.adim = adim
        self.vault = vault
        self.kesildi = asyncio.Event()
        self.bitti = False

    @property
    def durdu_mu(self) -> bool:
        return self.bitti

    async def durdur(self) -> None:
        self.kesildi.set()
        self.bitti = True

    async def kapat(self) -> None:
        await self.durdur()

    async def _bekle(self) -> None:
        if self.adim.gecikme_ms:
            try:
                await asyncio.wait_for(self.kesildi.wait(), self.adim.gecikme_ms / 1000)
            except TimeoutError:
                pass
        else:
            await asyncio.sleep(0)

    async def akisi_dinle(self) -> AsyncIterator[Olay]:
        adim = self.adim
        if adim.kota is not None:
            yield Olay("kota", kota=adim.kota.kota())
        olaylar = [
            *(Olay("arac_adimi", metin=metin) for metin in adim.arac_adimlari),
            *(Olay("metin_parcasi", metin=metin) for metin in adim.metin_parcalari),
        ]
        for olay in olaylar:
            await self._bekle()
            if self.kesildi.is_set():
                break
            yield olay
        await self._bekle()
        if self.kesildi.is_set():
            self.bitti = True
            yield Olay("tur_bitti", durum="kesildi")
            return
        if adim.hata is not None:
            self.bitti = True
            yield Olay("hata", metin=adim.hata)
            yield Olay("tur_bitti", durum="hata")
            return

        # Sohbet ve arka plan işleyicileri kasa kilidi ve commit'i kendileri yönetir.
        hedefler = [(self.vault.yol(islem.yol), islem.metin) for islem in adim.dosyalar]
        for hedef, metin in hedefler:
            if metin is None:
                hedef.unlink(missing_ok=True)
            else:
                hedef.parent.mkdir(parents=True, exist_ok=True)
                hedef.write_text(metin, encoding="utf-8")
        self.bitti = True
        yield Olay("tur_bitti", durum="tamamlandi", metin="".join(adim.metin_parcalari))


class Sahte:
    def __init__(self, ayarlar: Ayarlar):
        self.vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
        self.senaryo_yolu = ayarlar.sahte_senaryo
        self.oturumlar: set[str] = set()
        self.surdurme_notu: str | None = None
        self._surdurulen: set[str] = set()

    def kasa_ayarla(self, kasa, ajan_kasasi, surdurme_notu: str | None = None) -> None:
        self.vault = Vault(kasa, self.vault.sablon)
        self.surdurme_notu = surdurme_notu

    def _senaryo(self) -> Senaryo:
        if self.senaryo_yolu is None:
            return Senaryo()
        return Senaryo.model_validate_json(self.senaryo_yolu.read_bytes())

    async def baslat(self) -> None:
        self._senaryo()

    async def kapat(self) -> None:
        self.oturumlar.clear()

    async def bagli_mi(self) -> bool:
        return True

    async def modeller(self) -> list[dict]:
        return []  # ModelKatalogu yerel yedek listesini kullanır.

    async def oturum_ac(
        self, baglam: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        thread_id = uuid4().hex
        self.oturumlar.add(thread_id)
        return thread_id

    async def oturum_surdur(
        self, thread_id: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        if thread_id not in self.oturumlar:
            raise OturumBulunamadi(thread_id)
        if self.surdurme_notu:
            self._surdurulen.add(thread_id)
        return thread_id

    async def mesaj_gonder(
        self, thread_id: str, icerik: str, *, model: str | None = None, effort: str | None = None,
        gorseller: Sequence[Gorsel] = (),
    ) -> SahteTur:
        if thread_id not in self.oturumlar:
            raise OturumBulunamadi(thread_id)
        self._surdurulen.discard(thread_id)
        senaryo = self._senaryo()
        adim = next((adim for adim in senaryo.adimlar if adim.eslesme in icerik), None)
        if adim is None:
            adim = Adim(eslesme="varsayılan", metin_parcalari=["Bu, sahte modelin varsayılan yanıtı."])
        kota = (adim.kota or senaryo.kota).kota()
        if kota.dolu_pencereler():
            raise KotaDoldu(kota)
        return SahteTur(adim, self.vault)

    async def kota_durumu(self) -> Kota:
        return self._senaryo().kota.kota()
