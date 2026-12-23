import asyncio
import logging
from dataclasses import asdict
from pathlib import Path
from typing import Literal

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.http import Hata
from beyin.isler import calistirani_bildir
from beyin.projeler import Harness

from . import Adaptor, BaglantiHazirDegil, Claude, HarnessHatasi, Kota
from .codex import Codex
from .modeller import ModelKatalogu, secimi_dogrula, varsayilan_model
from .opencode import OpenCode
from .sahte import Sahte

IsTuru = Literal["mekanik", "wiki"]
YEDEK_DURUM_SURESI = 3.0
BAGLANTI_ADLARI = {"codex": "ChatGPT", "opencode": "OpenCode", "claude": "Claude"}
_ARKA_PLAN_DINLENEN_MODELLER: dict[tuple[Path, str, str], dict[int, float]] = {}
logger = logging.getLogger(__name__)


def arka_plan_secimi(vt: Veritabani) -> Literal["codex", "opencode"]:
    with vt.baglan() as db:
        return db.execute("SELECT arka_plan FROM beyin_ayari WHERE id = 1").fetchone()[0]


def kota_uyarisi(ad: Harness, kota: Kota) -> str | None:
    if kota.dusuk_mu() and not kota.dolu_pencereler():
        return f"{BAGLANTI_ADLARI[ad]} kotası azaldı."
    return None


LUNA_EFFORT_SIRASI = ("max", "xhigh", "high", "medium")


def model_adi(id: str) -> str:
    """Katalogda adı olmayan model kimliğinden okunur ad: muse-ember-1.1-free → Muse Ember 1.1."""
    parcalar = [p for p in id.rpartition("/")[2].removesuffix("-free").split("-") if p]
    if len(parcalar) > 1 and parcalar[0].lower() == "gpt":
        parcalar[:2] = [f"GPT-{parcalar[1]}"]
    return " ".join(p if p[:1].isdigit() or p.startswith("GPT") else p.capitalize() for p in parcalar)


class HarnessYoneticisi:
    def __init__(self, ayarlar: Ayarlar):
        sahte = ayarlar.e2e_sahte_model == "1"
        if sahte:
            codex = Sahte(ayarlar)
        else:
            codex = Codex(
                ayarlar.codex_baslatici, ayarlar.codex_ikili, ayarlar.codex_ortam,
                ayarlar.vault_dizini, ayarlar.ajan_vault_dizini,
            )
        self.opencode = OpenCode(
            "" if sahte else ayarlar.opencode_adresi, "" if sahte else ayarlar.opencode_model,
            "" if sahte else ayarlar.opencode_parola.get_secret_value(), ayarlar.ajan_vault_dizini,
        )
        self.adaptorler: dict[Harness, Adaptor] = {
            "codex": codex, "claude": Claude(), "opencode": self.opencode,
        }
        self.ana = "codex" if sahte else ayarlar.ana_harness
        self.yedek = "opencode" if self.opencode.ayarli or ayarlar.yedek_harness == "opencode" else None
        self._opencode_ayari = (ayarlar.db_yolu, self.opencode.adres, ayarlar.opencode_model)
        self.opencode_arka_plan = (
            {"model": ayarlar.opencode_arka_plan_modeli, "effort": ayarlar.opencode_arka_plan_effort or None}
            if ayarlar.opencode_arka_plan_modeli and not sahte else None
        )
        self.modeller = ModelKatalogu(codex.modeller, {
            "luna": ayarlar.codex_luna_yedek_modeli,
            "sol": ayarlar.codex_sol_yedek_modeli,
            "astra": ayarlar.codex_astra_yedek_modeli,
        })

    async def arka_plan_modeli(self, is_turu: IsTuru, adaptor: Adaptor) -> dict[str, str]:
        ayarlar = await self._arka_plan_modeli(is_turu, adaptor)
        await self.calistirani_bildir(adaptor, ayarlar)
        return ayarlar

    async def calistirani_bildir(self, adaptor: Adaptor, ayarlar: dict) -> None:
        """Çalışan arka plan işine "kim, hangi modelle" bilgisini yazar; iş dışında bir şey yapmaz."""
        try:
            ad = next(ad for ad, a in self.adaptorler.items() if a is adaptor)
            model, effort = ayarlar.get("model"), ayarlar.get("effort")
            if ad == "codex":
                liste = await self.modeller.liste()
                secim = (next((m for m in liste.values() if m.id == model), None) if model
                         else varsayilan_model(liste) if liste else None)
                model = model or (secim.id if secim else None)
                adi = secim.ad if secim else (model_adi(model) if model else None)
            elif ad == "opencode":
                oturum = self.opencode._oturum_modeli(model, effort)
                model = f"{oturum['providerID']}/{oturum['id']}"
                effort = oturum.get("variant")
                katalog = self.opencode.son_katalog or []
                adi = next((k["ad"] for k in katalog if k.get("id") == model), None) or model_adi(model)
            else:
                adi = None
            calistirani_bildir({"baglanti": ad, "baglanti_adi": BAGLANTI_ADLARI.get(ad, ad),
                                "model": model, "model_adi": adi, "effort": effort})
        except Exception:
            logger.warning("İşi çalıştıran bilgisi kaydedilemedi.", exc_info=True)

    async def _arka_plan_modeli(self, is_turu: IsTuru, adaptor: Adaptor) -> dict[str, str]:
        if adaptor is self.opencode:
            self.opencode.gecici_hatada_bekle = True
        if adaptor is self.opencode and self.opencode_arka_plan:
            # Owner kararı (2026-12-14): arka plan işleri OpenCode'da ayarlanan modelle (Muse Ember max).
            return {k: v for k, v in self.opencode_arka_plan.items() if v}
        if is_turu == "mekanik":
            if adaptor is self.adaptorler["codex"]:
                # Owner kararı (2026-12-14): arka plan Luna işleri en yüksek düşünme düzeyinde çalışır.
                luna = (await self.modeller.liste()).get("luna", self.modeller.yedek["luna"])
                effort = next((e for e in LUNA_EFFORT_SIRASI if e in luna.effortlar), None)
                return await self.modeller.ayarlar("luna", model=luna.id, effort=effort)
            if adaptor is self.opencode:
                # İşleyici her iş için yeni bağlantı açar. Modelin dinlenme süresi worker'da tutulur.
                self.opencode.dinlenen = _ARKA_PLAN_DINLENEN_MODELLER.setdefault(self._opencode_ayari, {})
        return {}

    def kasa_ayarla(self, kasa: Path, ajan_kasasi: Path, *, surdurme_notu: str | None = None) -> None:
        for adaptor in self.adaptorler.values():
            if hasattr(adaptor, "kasa_ayarla"):
                adaptor.kasa_ayarla(kasa, ajan_kasasi, surdurme_notu)

    async def yeniden_baglan(self, ad: Harness, thread_id: str | None = None) -> bool:
        """Bağlantı yenilendiyse ve ajanın o oturumda çalışmadığı doğrulandıysa True."""
        adaptor = self.adaptorler[ad]
        try:
            await adaptor.kapat()
            await adaptor.baslat()
            if not await adaptor.bagli_mi():
                return False
            if thread_id is not None and hasattr(adaptor, "oturumu_durdur"):
                await adaptor.oturumu_durdur(thread_id)
            return True
        except HarnessHatasi:
            return False

    async def baslat(self) -> None:
        await asyncio.gather(*(adaptor.baslat() for adaptor in self.adaptorler.values()))

    async def kapat(self) -> None:
        await asyncio.gather(*(adaptor.kapat() for adaptor in self.adaptorler.values()))

    async def kota(self, ad: Harness) -> Kota:
        try:
            return await self.adaptorler[ad].kota_durumu()
        except HarnessHatasi:
            return Kota()

    async def hazir_kota(self, ad: Harness) -> Kota:
        try:
            bagli = await self.adaptorler[ad].bagli_mi()
        except HarnessHatasi:
            bagli = False
        if not bagli:
            raise BaglantiHazirDegil(f"{BAGLANTI_ADLARI[ad]} bağlantısı hazır değil.")
        return await self.kota(ad)

    async def model_secimini_dogrula(self, ad: Harness, model: str | None, effort: str | None) -> None:
        if ad == "codex":
            if model is not None or effort is not None:
                secimi_dogrula(await self.modeller.liste(), model, effort)
            return
        if ad == "opencode" and self.opencode.ayarli:
            if model is None and effort is None:
                return
            katalog = await self.opencode.katalog()
            kimlik = model if model is not None else katalog["varsayilan"]["model"]
            secim = next((kayit for kayit in katalog["modeller"] if kayit["id"] == kimlik), None)
            if secim is not None and (effort is None or effort in secim["effortlar"]):
                return
        raise Hata(422, "gecersiz_model", "Bu model veya çalışma düzeyi kullanılamıyor.")

    async def _ana_durum(self) -> dict:
        bagli = await self.adaptorler[self.ana].bagli_mi()
        kota = await self.kota(self.ana) if bagli else Kota()
        return {"harness": self.ana, "bagli": bagli, "kota": asdict(kota)}

    async def _yedek_durum(self, ad: Harness) -> dict:
        bagli = False
        kota = Kota()
        try:
            async with asyncio.timeout(YEDEK_DURUM_SURESI):
                bagli = await self.adaptorler[ad].bagli_mi()
                if bagli:
                    kota = await self.kota(ad)
        except (HarnessHatasi, TimeoutError):
            pass
        except Exception:
            logger.exception("Yedek bağlantının durumu alınamadı.")
        return {"harness": ad, "bagli": bagli, "kota": asdict(kota)}

    async def durum(self) -> dict:
        if self.yedek is None:
            return {**await self._ana_durum(), "yedek": None}
        if self.yedek == self.ana:
            ana = await self._ana_durum()
            return {**ana, "yedek": ana}
        ana, yedek = await asyncio.gather(self._ana_durum(), self._yedek_durum(self.yedek))
        return {**ana, "yedek": yedek}
