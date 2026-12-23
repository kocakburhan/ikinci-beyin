import asyncio
import json
import logging
import math
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
from contextlib import suppress
from pathlib import Path
from time import monotonic
from urllib.parse import quote
from uuid import uuid4

import httpx

from . import Gorsel, HarnessHatasi, Kota, KotaDoldu, KotaPenceresi, Olay, OturumBulunamadi, TurDurumu
from .codex import BAGLANTI_HATASI, ISLEM_HATASI, arac_aciklamasi
from .modeller import ONBELLEK_SURESI

BAGLI_DEGIL = "OpenCode henüz bağlı değil."
OTURUM_YOK = "Önceki çalışma oturumu bulunamadı."
KESME_SURESI = 10
# Bir model turu hatayla biterse bu süre boyunca sıradaki model kullanılır.
YEDEGE_GECIS_SURESI = 30 * 60

_BITIS: dict[str, TurDurumu] = {
    "session.execution.succeeded": "tamamlandi",
    "session.execution.interrupted": "kesildi",
    "session.execution.failed": "hata",
}

logger = logging.getLogger(__name__)


def model_listesi(metin: str) -> list[dict[str, str]]:
    """"opencode-go/model#seviye, opencode-go/yedek#seviye" biçimini model referanslarına çevirir."""
    modeller = []
    for parca in metin.split(","):
        ad, _, seviye = parca.strip().partition("#")
        saglayici, _, model_id = ad.partition("/")
        if saglayici == "opencode-go" and model_id:
            model = {"providerID": saglayici, "id": model_id}
            if seviye.strip():
                model["variant"] = seviye.strip()
            modeller.append(model)
    return modeller


def _model_kimligi(model: dict) -> str:
    return f"{model['providerID']}/{model['id']}"


def _katalogu_sec(kayitlar: list[dict], varsayilan: str) -> list[dict]:
    aileler = {}
    for kayit in kayitlar:
        if kayit["providerID"] != "opencode-go" or not kayit["enabled"]:
            continue
        # Bazı kayıtlarda aile alanı yok; o zaman model kendi ailesidir.
        id = kayit["id"]
        aile = kayit.get("family") or id
        if (not kayit["capabilities"]["tools"] or kayit.get("status") == "deprecated"
                or id.endswith("-free") or aile.startswith(("gpt", "claude"))):
            continue
        surum = tuple(map(int, re.findall(r"\d+", id)))
        if aile not in aileler or surum > aileler[aile][0]:
            aileler[aile] = surum, {
                "id": _model_kimligi(kayit), "ad": kayit["name"],
                "effortlar": [variant["id"] for variant in kayit["variants"]],
            }
    return sorted(
        (model for _, model in aileler.values()),
        key=lambda model: (model["id"] != varsayilan, model["ad"]),
    )


def _oturum_yolu(thread_id: str) -> str:
    if not re.fullmatch(r"ses[a-zA-Z0-9_-]*", thread_id):
        raise OturumBulunamadi(OTURUM_YOK)
    return f"/api/session/{thread_id}"


# Ücretsiz modellerin (ör. Muse Ember 1.1 Free) kendi günlük istek sınırı vardır; OpenCode'un kota
# penceresinde görünmez. Sınır hatası kota dolması sayılır ki arka plan işleri çökmeden beklesin.
SINIR_HATASI = re.compile(r"rate.?limit|too many requests|daily.{0,20}limit|request limit|quota|\b429\b",
                          re.IGNORECASE)
SINIR_BEKLEMESI = 3600
# Sağlayıcı geçici olarak yanıt vermiyorsa (503, "Endpoint is unavailable") arka plan işi deneme hakkı
# harcamadan 30 saniye bekleyip yeniden dener (owner kararı 2026-12-14).
GECICI_HATA = re.compile(r"\b50[234]\b|unavailable|overloaded|server_error|temporarily", re.IGNORECASE)
GECICI_BEKLEME = 30
GECICI_METIN = "Model şu an yanıt vermiyor; 30 saniye sonra yeniden denenecek."


def sinir_kotasi() -> Kota:
    return Kota(bes_saatlik=KotaPenceresi(0, int(time.time()) + SINIR_BEKLEMESI))


def _denetle(yanit: httpx.Response) -> None:
    if yanit.is_success:
        return
    if yanit.status_code == 429:
        raise KotaDoldu(sinir_kotasi())
    if yanit.status_code == 404:
        with suppress(ValueError):
            hata = yanit.json()
            if isinstance(hata, dict) and hata.get("_tag") == "SessionNotFoundError":
                raise OturumBulunamadi(OTURUM_YOK)
    raise HarnessHatasi(BAGLANTI_HATASI if yanit.status_code in {401, 403, 502, 503, 504} else ISLEM_HATASI)


async def _istek(istemci: httpx.AsyncClient, yontem: str, yol: str, **secenekler):
    try:
        yanit = await istemci.request(yontem, yol, **secenekler)
        _denetle(yanit)
        return yanit.json() if yanit.content else None
    except (httpx.RequestError, ValueError) as exc:
        raise HarnessHatasi(BAGLANTI_HATASI) from exc


async def _satirlar(yanit: httpx.Response) -> AsyncIterator[str]:
    # SSE satırları yalnızca \r\n, \n ya da \r ile biter. httpx'in aiter_lines'ı str.splitlines gibi
    # U+2028, U+0085 vb. karakterlerde de böler; bunlar JSON içinde kaçışsız gelebilir (kaynak metinleri).
    tampon = ""
    async for parca in yanit.aiter_text():
        tampon += parca
        while True:
            eslesme = _SATIR_SONU.search(tampon)
            if eslesme is None or (eslesme.group() == "\r" and eslesme.end() == len(tampon)):
                break
            yield tampon[:eslesme.start()]
            tampon = tampon[eslesme.end():]
    if tampon:
        yield tampon.removesuffix("\r")


_SATIR_SONU = re.compile(r"\r\n|\r|\n")


async def _sse(yanit: httpx.Response) -> AsyncIterator[dict]:
    satirlar = []
    async for satir in _satirlar(yanit):
        if satir.startswith("data:"):
            satirlar.append(satir[5:].removeprefix(" "))
        elif not satir and satirlar:
            olay = json.loads("\n".join(satirlar))
            satirlar.clear()
            yield olay


async def _sunucuda_durdur(istemci: httpx.AsyncClient, yol: str, mesaj_id: str) -> None:
    # Teslim edilmemiş mesaj kesme sonrasında beklemede kalmasın.
    await _istek(istemci, "DELETE", f"{yol}/inbox/{mesaj_id}")
    await _istek(istemci, "POST", f"{yol}/interrupt", params={"resume": "false"})


def _arac_etiketi(ad: str, girdi: dict, kasa: Path) -> str:
    if ad in {"write", "edit", "patch"}:
        yol = girdi.get("path")
        degisimler = []
        if isinstance(yol, str) and yol and not any(parca.startswith(".") for parca in Path(yol).parts):
            degisimler.append({"path": yol})
        return arac_aciklamasi({"type": "fileChange", "changes": degisimler}, kasa)
    if ad in {"read", "grep", "glob", "bash", "shell"}:
        eylem = {"read": "read", "grep": "search", "glob": "listFiles"}.get(ad)
        return arac_aciklamasi({
            "type": "commandExecution", "commandActions": [{"type": eylem}],
        }, kasa)
    return arac_aciklamasi({"type": "webSearch" if ad == "websearch" else "dynamicToolCall"}, kasa)


def _kota_penceresi(veri: dict | None) -> KotaPenceresi | None:
    if not isinstance(veri, dict):
        return None
    yuzde = veri.get("percent")
    if not isinstance(yuzde, (float, int)) or not math.isfinite(yuzde):
        return None
    kalan = 0 if yuzde >= 100 else max(1, min(100, round(100 - yuzde)))
    sifir = veri.get("resetsAt")
    sifirlanma = int(sifir / 1000) if isinstance(sifir, (float, int)) and math.isfinite(sifir) else None
    return KotaPenceresi(kalan, sifirlanma)


class OpenCodeTuru:
    def __init__(
        self, istemci: httpx.AsyncClient, thread_id: str, mesaj_id: str, kasa: Path,
        yanit: httpx.Response, akis: AsyncIterator[dict], kapatinca: Callable[[], None],
        kota_durumu: Callable[[], Awaitable[Kota]],
        basarisiz_olunca: Callable[[], None] = lambda: None,
        gecici_hatada_bekle: bool = False,
    ):
        self.istemci = istemci
        self.thread_id = thread_id
        self.mesaj_id = mesaj_id
        self.kasa = kasa
        self.yol = _oturum_yolu(thread_id)
        self.yanit = yanit
        self.kapatinca = kapatinca
        self.kota_durumu = kota_durumu
        self.basarisiz_olunca = basarisiz_olunca
        self.gecici_hatada_bekle = gecici_hatada_bekle
        self.olaylar: asyncio.Queue[Olay | KotaDoldu] = asyncio.Queue()
        self.sunucuda_bitti = False
        self.kesme_kilidi = asyncio.Lock()
        self.gorev = asyncio.create_task(self._dinle(akis))

    async def akisi_dinle(self) -> AsyncIterator[Olay]:
        while True:
            olay = await self.olaylar.get()
            if isinstance(olay, KotaDoldu):
                raise olay
            yield olay
            if olay.tur == "tur_bitti":
                return

    async def _dinle(self, akis: AsyncIterator[dict]) -> None:
        alindi = False
        son_mesaj = None
        parcalar: dict[int, str] = {}
        araclar: dict[str, str] = {}
        try:
            async for olay in akis:
                veri = olay["data"]
                if veri.get("sessionID") != self.thread_id:
                    continue
                tur = olay["type"]
                if tur == "session.inbox.delivered" and veri["inboxID"] == self.mesaj_id:
                    alindi = True
                elif tur == "session.inbox.cancelled" and veri["inboxID"] == self.mesaj_id:
                    self.sunucuda_bitti = True
                    self.olaylar.put_nowait(Olay("tur_bitti", "", "kesildi"))
                    return
                elif tur == "session.deleted":
                    self.sunucuda_bitti = True
                    raise OturumBulunamadi(OTURUM_YOK)
                elif tur in _BITIS and (alindi or tur == "session.execution.failed"):
                    self.sunucuda_bitti = True
                    durum = _BITIS[tur]
                    metin = "\n\n".join(metin for _, metin in sorted(parcalar.items()))
                    if durum == "tamamlandi" and son_mesaj:
                        yanit = await _istek(self.istemci, "GET", f"{self.yol}/message/{quote(son_mesaj, safe='')}")
                        metin = "\n\n".join(
                            parca["text"] for parca in yanit["data"]["content"] if parca["type"] == "text"
                        )
                    if durum == "hata":
                        hata_ayrinti = veri.get("error") or veri.get("message") or veri.get("reason")
                        logger.warning("OpenCode turu başarısız: %s", str(hata_ayrinti)[:500])
                        kota = await self.kota_durumu()
                        if not kota.dolu_pencereler() and SINIR_HATASI.search(str(hata_ayrinti or "")):
                            kota = sinir_kotasi()
                        if kota.dolu_pencereler():
                            self.olaylar.put_nowait(Olay("kota", kota=kota))
                            self.olaylar.put_nowait(KotaDoldu(kota))
                            return
                        if self.gecici_hatada_bekle and GECICI_HATA.search(str(hata_ayrinti or "")):
                            bekleme = Kota(bes_saatlik=KotaPenceresi(0, int(time.time()) + GECICI_BEKLEME))
                            self.olaylar.put_nowait(KotaDoldu(bekleme, GECICI_METIN))
                            return
                        self.basarisiz_olunca()
                        self.olaylar.put_nowait(Olay("hata", ISLEM_HATASI))
                    self.olaylar.put_nowait(Olay("tur_bitti", metin, durum))
                    return
                elif not alindi:
                    continue
                elif tur == "session.step.started":
                    son_mesaj = veri["assistantMessageID"]
                    parcalar.clear()
                    araclar.clear()
                elif tur in {"session.text.delta", "session.text.ended"}:
                    sira = veri["ordinal"]
                    onceki = parcalar.get(sira, "")
                    metin = veri["delta"] if tur == "session.text.delta" else veri["text"]
                    if metin and (tur == "session.text.delta" or not onceki):
                        ayirici = "\n\n" if sira not in parcalar and parcalar else ""
                        self.olaylar.put_nowait(Olay("metin_parcasi", ayirici + metin))
                    parcalar[sira] = onceki + metin if tur == "session.text.delta" else metin
                elif tur == "session.tool.input.started":
                    araclar[veri["id"]] = veri["name"]
                elif tur == "session.tool.called":
                    ad = araclar.pop(veri["id"], "")
                    etiket = _arac_etiketi(ad, veri["input"], self.kasa)
                    self.olaylar.put_nowait(Olay("arac_adimi", etiket))
            raise HarnessHatasi(BAGLANTI_HATASI)
        except HarnessHatasi as exc:
            self._hata(str(exc))
        except httpx.RequestError:
            self._hata(BAGLANTI_HATASI)
        except (KeyError, TypeError, ValueError, AttributeError):
            logger.exception("OpenCode olayı işlenemedi.")
            self._hata(ISLEM_HATASI)
        finally:
            await self.yanit.aclose()

    def _hata(self, metin: str) -> None:
        self.olaylar.put_nowait(Olay("hata", metin))
        self.olaylar.put_nowait(Olay("tur_bitti", durum="hata"))

    @property
    def durdu_mu(self) -> bool:
        return self.sunucuda_bitti

    async def durdur(self) -> None:
        async with self.kesme_kilidi:
            if self.sunucuda_bitti:
                return
            try:
                await _sunucuda_durdur(self.istemci, self.yol, self.mesaj_id)
                async with asyncio.timeout(KESME_SURESI):
                    await asyncio.shield(self.gorev)
            except (HarnessHatasi, TimeoutError):
                if not self.gorev.done():
                    self.gorev.cancel()
                    await asyncio.gather(self.gorev, return_exceptions=True)
                    self._hata(BAGLANTI_HATASI)

    async def kapat(self) -> None:
        try:
            await self.durdur()
        finally:
            self.gorev.cancel()
            await asyncio.gather(self.gorev, return_exceptions=True)
            self.kapatinca()


class OpenCode:
    def __init__(self, adres: str, model: str, parola: str, ajan_kasasi: Path):
        self.adres = adres.strip()
        self.modeller = model_listesi(model)
        self.dinlenen: dict[int, float] = {}
        self.oturum_modelleri: dict[str, dict[str, str]] = {}
        self.son_katalog: list[dict] | None = None
        self.katalog_yenileme = 0.0
        self.katalog_kilidi = asyncio.Lock()
        self.parola = parola
        self.ajan_kasasi = ajan_kasasi
        self.istemci: httpx.AsyncClient | None = None
        self.turlar: dict[str, OpenCodeTuru | None] = {}
        # Yalnızca arka plan işleri için açılır: sohbette geçici hata kullanıcıya hemen gösterilir.
        self.gecici_hatada_bekle = False
        self.surdurme_notu: str | None = None
        self._surdurulen: set[str] = set()

    def kasa_ayarla(self, kasa: Path, ajan_kasasi: Path, surdurme_notu: str | None = None) -> None:
        self.ajan_kasasi = ajan_kasasi
        self.surdurme_notu = surdurme_notu

    async def oturumu_durdur(self, thread_id: str) -> None:
        """Bağlantı koptuktan sonra oturumun sunucuda çalışmadığını doğrular; doğrulanamazsa hata verir."""
        istemci = self._istemci()
        try:
            await _istek(istemci, "POST", f"{_oturum_yolu(thread_id)}/interrupt", params={"resume": "false"})
        except OturumBulunamadi:
            return
        for _ in range(int(KESME_SURESI)):
            try:
                calisanlar = await _istek(istemci, "GET", "/api/session/active")
            except HarnessHatasi:
                return  # Liste alınamıyorsa kabul edilmiş kesme isteği yeterli sayılır.
            if thread_id not in json.dumps(calisanlar):
                return
            await asyncio.sleep(1)
        raise HarnessHatasi(BAGLANTI_HATASI)

    async def baslat(self) -> None:
        if self.istemci is None and self.ayarli:
            try:
                adres = httpx.URL(self.adres)
            except httpx.InvalidURL:
                return
            if adres.scheme in {"http", "https"} and adres.host:
                self.istemci = httpx.AsyncClient(
                    base_url=adres, auth=("opencode", self.parola) if self.parola else None,
                    timeout=5, trust_env=False,
                )

    async def kapat(self) -> None:
        istemci, self.istemci = self.istemci, None
        if istemci is not None:
            await asyncio.gather(*(tur.kapat() for tur in list(self.turlar.values()) if tur is not None))
            await istemci.aclose()

    @property
    def ayarli(self) -> bool:
        return bool(self.adres and self.modeller)

    @property
    def varsayilan(self) -> dict:
        model = self.modeller[0]
        return {"model": _model_kimligi(model), "effort": model.get("variant")}

    def sohbet_ayarlari(self, model: str | None, effort: str | None) -> dict:
        if model is not None:
            return {"model": model, "effort": effort}
        varsayilan = self.varsayilan
        if effort is not None:
            varsayilan["effort"] = effort
        return varsayilan

    def _ayar_katalogu(self) -> list[dict]:
        modeller = {}
        for model in self.modeller:
            id = _model_kimligi(model)
            kayit = modeller.setdefault(id, {"id": id, "ad": model["id"], "effortlar": []})
            if (seviye := model.get("variant")) and seviye not in kayit["effortlar"]:
                kayit["effortlar"].append(seviye)
        return sorted(
            modeller.values(), key=lambda kayit: (kayit["id"] != self.varsayilan["model"], kayit["ad"]),
        )

    async def _model_kayitlari(self) -> list[dict] | None:
        try:
            yanit = await _istek(self._istemci(), "GET", "/api/model", params=self._konum())
            return yanit["data"] if isinstance(yanit["data"], list) else None
        except (HarnessHatasi, KeyError, TypeError):
            return None

    async def katalog(self, *, durumla: bool = False) -> dict | None:
        if not self.ayarli:
            return None
        async with self.katalog_kilidi:
            yenile = monotonic() >= self.katalog_yenileme
            kayitlar = await self._model_kayitlari() if yenile or durumla else None
            if yenile and kayitlar is not None:
                try:
                    self.son_katalog = _katalogu_sec(kayitlar, self.varsayilan["model"])
                except (KeyError, TypeError, AttributeError):
                    pass
                else:
                    self.katalog_yenileme = monotonic() + ONBELLEK_SURESI
            return {
                "modeller": self.son_katalog if self.son_katalog is not None else self._ayar_katalogu(),
                "varsayilan": self.varsayilan,
                **({"bagli": self._hazir_mi(kayitlar)} if durumla else {}),
            }

    @property
    def model(self) -> dict[str, str] | None:
        """Hata vermemiş ilk model; hepsi dinlenmedeyse ana model."""
        simdi = time.monotonic()
        for sira, model in enumerate(self.modeller):
            if self.dinlenen.get(sira, 0) <= simdi:
                return model
        return self.modeller[0] if self.modeller else None

    def _dinlendir(self, model: dict[str, str]) -> None:
        if len(self.modeller) > 1 and model in self.modeller:
            self.dinlenen[self.modeller.index(model)] = time.monotonic() + YEDEGE_GECIS_SURESI

    def _oturum_modeli(self, model: str | None, effort: str | None) -> dict[str, str]:
        if model is None and effort is None:
            secim = self.model
            if secim is None:
                raise HarnessHatasi(BAGLI_DEGIL)
            return secim
        saglayici, _, id = (model or self.varsayilan["model"]).partition("/")
        return {"providerID": saglayici, "id": id, **({"variant": effort} if effort is not None else {})}

    async def _modeli_ayarla(self, thread_id: str, model: dict[str, str]) -> None:
        if self.oturum_modelleri.get(thread_id) != model:
            await _istek(self._istemci(), "POST", f"{_oturum_yolu(thread_id)}/model", json={"model": model})
            self.oturum_modelleri[thread_id] = model

    def _istemci(self) -> httpx.AsyncClient:
        if self.istemci is None:
            raise HarnessHatasi(BAGLI_DEGIL)
        return self.istemci

    def _konum(self) -> dict[str, str]:
        return {"location[directory]": str(self.ajan_kasasi)}

    async def bagli_mi(self) -> bool:
        return self._hazir_mi(await self._model_kayitlari())

    def _hazir_mi(self, kayitlar: list[dict] | None) -> bool:
        acik = {
            (model.get("providerID"), model.get("modelID") or model.get("id"))
            for model in kayitlar or [] if isinstance(model, dict) and model.get("enabled")
        }
        return any((model["providerID"], model["id"]) in acik for model in self.modeller)

    async def oturum_ac(
        self, baglam: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        istemci = self._istemci()
        oturum_modeli = self._oturum_modeli(model, effort)
        yanit = await _istek(istemci, "POST", "/api/session", json={
            "location": {"directory": str(self.ajan_kasasi)},
            "model": oturum_modeli,
            "permissions": [
                {"action": eylem, "resource": "*", "effect": "allow"} for eylem in ("edit", "shell")
            ],
        })
        try:
            thread_id = yanit["data"]["id"]
            _oturum_yolu(thread_id)
            self.oturum_modelleri[thread_id] = oturum_modeli
        except (KeyError, TypeError) as exc:
            raise HarnessHatasi(ISLEM_HATASI) from exc
        if baglam:
            try:
                await _istek(
                    istemci, "PUT", f"/api/experimental/session/{thread_id}/instructions/entries/baglam",
                    json={"value": baglam},
                )
            except (HarnessHatasi, asyncio.CancelledError):
                with suppress(HarnessHatasi):
                    await _istek(istemci, "DELETE", _oturum_yolu(thread_id))
                raise
        return thread_id

    async def oturum_surdur(
        self, thread_id: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        istemci = self._istemci()
        yol = _oturum_yolu(thread_id)
        yanit = await _istek(istemci, "GET", yol)
        try:
            oturum = yanit["data"]
            if oturum["location"]["directory"] != str(self.ajan_kasasi):
                raise OturumBulunamadi(OTURUM_YOK)
            kayit = oturum.get("model") or {}
            hedef = self._oturum_modeli(model, effort)
            self.oturum_modelleri[thread_id] = {
                alan: kayit[alan] for alan in ("providerID", "id", "variant") if kayit.get(alan) is not None
            }
            await self._modeli_ayarla(thread_id, hedef)
            if self.surdurme_notu:
                self._surdurulen.add(oturum["id"])
            return oturum["id"]
        except (KeyError, TypeError, AttributeError) as exc:
            raise HarnessHatasi(ISLEM_HATASI) from exc

    async def mesaj_gonder(
        self, thread_id: str, icerik: str, *, model: str | None = None, effort: str | None = None,
        gorseller: Sequence[Gorsel] = (),
    ) -> OpenCodeTuru:
        istemci = self._istemci()
        yol = _oturum_yolu(thread_id)
        if thread_id in self.turlar:
            raise HarnessHatasi("Bu sohbette bir cevap hazırlanıyor.")
        self.turlar[thread_id] = None
        yanit = None
        mesaj_id = f"msg_{uuid4().hex}"
        gonderiliyor = False

        def turu_birak() -> None:
            if self.turlar.get(thread_id) is tur:
                self.turlar.pop(thread_id)

        try:
            # İlk olay, sunucunun aboneliği kaydettiğini doğrular.
            istek = istemci.build_request(
                "GET", "/api/event", headers={"Accept": "text/event-stream"},
                timeout=httpx.Timeout(5, read=45),
            )
            yanit = await istemci.send(istek, stream=True)
            if not yanit.is_success or not yanit.headers.get("content-type", "").startswith("text/event-stream"):
                raise HarnessHatasi(BAGLANTI_HATASI)
            akis = _sse(yanit)
            if (await anext(akis, {})).get("type") != "server.connected":
                raise HarnessHatasi(BAGLANTI_HATASI)
            oturum_modeli = self._oturum_modeli(model, effort)
            await self._modeli_ayarla(thread_id, oturum_modeli)
            gonderiliyor = True
            metin = (
                f"{self.surdurme_notu}\n\n{icerik}"
                if (thread_id in self._surdurulen and self.surdurme_notu)
                else icerik
            )
            istem: dict = {"id": mesaj_id, "text": metin}
            if gorseller:
                istem["files"] = [{"uri": gorsel.data_url(), "name": gorsel.ad} for gorsel in gorseller]
            await _istek(istemci, "POST", f"{yol}/prompt", json=istem)
            self._surdurulen.discard(thread_id)
            tur = OpenCodeTuru(
                istemci, thread_id, mesaj_id, self.ajan_kasasi, yanit, akis,
                turu_birak, self.kota_durumu,
                (lambda: self._dinlendir(oturum_modeli)) if model is None and effort is None
                else (lambda: None),
                self.gecici_hatada_bekle,
            )
            self.turlar[thread_id] = tur
            return tur
        except BaseException as exc:
            try:
                if gonderiliyor and (isinstance(exc, asyncio.CancelledError) or str(exc) == BAGLANTI_HATASI):
                    with suppress(HarnessHatasi):
                        await _sunucuda_durdur(istemci, yol, mesaj_id)
            finally:
                if yanit is not None:
                    await yanit.aclose()
                self.turlar.pop(thread_id, None)
            if isinstance(exc, (httpx.RequestError, ValueError, AttributeError)):
                raise HarnessHatasi(BAGLANTI_HATASI) from exc
            raise

    async def kota_durumu(self) -> Kota:
        try:
            yanit = await _istek(self._istemci(), "GET", "/api/experimental/usage/limits", params=self._konum())
            go = (yanit["data"] or {}).get("go")
            if go:
                return Kota(_kota_penceresi(go.get("rolling")), _kota_penceresi(go.get("weekly")))
        except (HarnessHatasi, AttributeError, KeyError, TypeError, ValueError, OverflowError):
            pass
        return Kota()
