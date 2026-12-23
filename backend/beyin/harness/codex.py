import asyncio
import json
import logging
import os
import re
import signal
from collections.abc import Sequence
from contextlib import suppress
from pathlib import Path

from . import Gorsel, HarnessHatasi, Kota, KotaDoldu, KotaPenceresi, Olay, OturumBulunamadi, TurDurumu

logger = logging.getLogger(__name__)
ISTEK_SURESI = 15
KESME_SURESI = 5
BAGLANTI_HATASI = "Beyin bağlantısı kesildi. Yeniden deneyebilirsiniz."
ISLEM_HATASI = "Beyin bu işlemi tamamlayamadı."


def _kota_hatasi(hata: dict | None) -> bool:
    return (hata or {}).get("codexErrorInfo") == "usageLimitExceeded"


class RpcHatasi(HarnessHatasi):
    def __init__(self, hata: dict):
        super().__init__(ISLEM_HATASI)
        self.kod = hata.get("code")
        self.aciklama = str(hata.get("message", ""))

    def thread_kayip_mi(self) -> bool:
        return self.kod in {-32600, -32602} and self.aciklama.lower().startswith(
            ("no rollout found for thread id ", "thread not found:")
        )


class Baglanti:
    def __init__(self, surec: asyncio.subprocess.Process):
        self.surec = surec
        self.sira = 0
        self.yanitlar: dict[int, asyncio.Future] = {}
        self.akislar: dict[str, asyncio.Queue] = {}
        self.kota = Kota()
        self.kapali = False
        self._kapatma: asyncio.Task | None = None
        self.okuyucu = asyncio.create_task(self._oku())

    async def _yaz(self, ileti: dict) -> None:
        try:
            self.surec.stdin.write(json.dumps(ileti, ensure_ascii=False).encode() + b"\n")
            await self.surec.stdin.drain()
        except (ConnectionError, OSError) as exc:
            raise HarnessHatasi(BAGLANTI_HATASI) from exc

    async def istek(self, yontem: str, parametre: dict | None = None) -> dict:
        if self.kapali:
            raise HarnessHatasi(BAGLANTI_HATASI)
        self.sira += 1
        id = self.sira
        yanit = self.yanitlar[id] = asyncio.get_running_loop().create_future()
        ileti = {"id": id, "method": yontem}
        if parametre is not None:
            ileti["params"] = parametre
        try:
            async with asyncio.timeout(ISTEK_SURESI):
                await self._yaz(ileti)
                veri = await yanit
            if veri is None:
                raise HarnessHatasi(BAGLANTI_HATASI)
            if "error" in veri:
                raise RpcHatasi(veri["error"])
            return veri["result"]
        except TimeoutError as exc:
            await self.kapat()
            raise HarnessHatasi(BAGLANTI_HATASI) from exc
        finally:
            self.yanitlar.pop(id, None)

    async def _oku(self) -> None:
        try:
            while satir := await self.surec.stdout.readline():
                ileti = json.loads(satir)
                if "method" not in ileti:
                    yanit = self.yanitlar.get(ileti.get("id"))
                    if yanit is not None and not yanit.done():
                        yanit.set_result(ileti)
                    continue
                if "id" in ileti:
                    logger.warning("Codex app-server isteği reddedildi.")
                    await self._yaz({
                        "id": ileti["id"],
                        "error": {"code": -32601, "message": "Request not supported"},
                    })
                    continue
                yontem = ileti["method"]
                veri = ileti.get("params") or {}
                if yontem == "account/rateLimits/updated":
                    self._kotayi_guncelle(veri.get("rateLimits"))
                    for akis in self.akislar.values():
                        akis.put_nowait((yontem, self.kota))
                elif (akis := self.akislar.get(veri.get("threadId"))) is not None:
                    akis.put_nowait((yontem, veri))
        except (ValueError, TypeError, AttributeError, HarnessHatasi, OSError):
            logger.warning("Codex app-server akışı kesildi.")
        finally:
            self.kapali = True
            for yanit in self.yanitlar.values():
                if not yanit.done():
                    yanit.set_result(None)
            for akis in self.akislar.values():
                akis.put_nowait(None)
            self._kapatmayi_baslat()

    def _kotayi_guncelle(self, veri: dict | None) -> None:
        if not veri or veri.get("limitId") not in {None, "codex"}:
            return
        pencereler = {300: self.kota.bes_saatlik, 10080: self.kota.haftalik}
        for anahtar in ("primary", "secondary"):
            pencere = veri.get(anahtar) or {}
            dakika = pencere.get("windowDurationMins")
            kullanilan = pencere.get("usedPercent")
            if dakika in pencereler and isinstance(kullanilan, int):
                pencereler[dakika] = KotaPenceresi(
                    max(0, min(100, 100 - kullanilan)), pencere.get("resetsAt"),
                )
        self.kota = Kota(pencereler[300], pencereler[10080])

    async def kota_durumu(self) -> Kota:
        try:
            yanit = await self.istek("account/rateLimits/read")
        except RpcHatasi:
            return self.kota
        kovalar = yanit.get("rateLimitsByLimitId") or {}
        self._kotayi_guncelle(kovalar.get("codex") or yanit.get("rateLimits"))
        return self.kota

    def _kapatmayi_baslat(self) -> asyncio.Task:
        if self._kapatma is None:
            self._kapatma = asyncio.create_task(self._sureci_kapat())
        return self._kapatma

    async def _sureci_kapat(self) -> None:
        self.kapali = True
        # Launcher ve aynı süreç grubunda kalan alt süreçleri de durdur.
        with suppress(ProcessLookupError):
            os.killpg(self.surec.pid, signal.SIGTERM)
        try:
            await asyncio.wait_for(self.surec.wait(), 2)
        except TimeoutError:
            pass
        with suppress(ProcessLookupError):
            os.killpg(self.surec.pid, signal.SIGKILL)
        await self.surec.wait()
        if not self.okuyucu.done():
            self.okuyucu.cancel()
        await asyncio.gather(self.okuyucu, return_exceptions=True)

    async def kapat(self) -> None:
        await asyncio.shield(self._kapatmayi_baslat())


BOLUM_ADLARI = {
    "wiki": "Ansiklopedi", "profil": "Profil", "dersler": "Ders", "projeler": "Proje",
    "arastirmalar": "Araştırma", "yazim": "Yazım", "icerik": "İçerik", "gunluk": "Günlük",
}


def ust_baslik(dosya: Path) -> str | None:
    try:
        with dosya.open(encoding="utf-8") as akis:
            if akis.readline().strip() != "---":
                return None
            for _ in range(40):
                satir = akis.readline()
                if not satir or satir.strip() == "---":
                    return None
                if eslesme := re.fullmatch(r"baslik:\s*[\"']?(.{1,120}?)[\"']?\s*", satir.rstrip("\n")):
                    return eslesme.group(1).strip() or None
    except (OSError, UnicodeDecodeError):
        return None
    return None


def sayfa_adi(yol: Path, kasa: Path | None = None) -> str:
    """Vault yolunu kullanıcıya gösterilecek sade sayfa adına çevirir; varsa sayfanın kendi başlığını kullanır."""
    ad = ust_baslik(kasa / yol) if kasa is not None else None
    if ad is None:
        ad = "Proje kartı" if yol.stem == "_alan" else re.sub(r"^\d+-", "", yol.stem)
        ad = ad.replace("-", " ").replace("_", " ").strip()
        ad = ad[:1].replace("i", "İ").upper() + ad[1:]
    bolum = BOLUM_ADLARI.get(yol.parts[0])
    return f"{bolum} · {ad}" if bolum else ad


def arac_aciklamasi(oge: dict, kasa: Path) -> str | None:
    match oge.get("type"):
        case "collabAgentToolCall" if oge.get("tool") == "spawnAgent":
            satirlar = (oge.get("prompt") or "").strip().splitlines()
            gorev = " ".join(satirlar[0].split()) if satirlar else "Görev hazırlanıyor"
            if len(gorev) > 100:
                gorev = gorev[:99].rstrip() + "…"
            return f"Yardımcı: {gorev}"
        case "subAgentActivity" if oge["kind"] == "started":
            ad = re.sub(r"[-_]+", " ", Path(oge["agentPath"]).name).strip()
            return f"Yardımcı: {ad or 'Görev hazırlanıyor'}"
        case "commandExecution":
            eylemler = {a.get("type") for a in oge.get("commandActions", [])}
            if "search" in eylemler:
                return "Notlarında arıyor"
            if eylemler & {"read", "listFiles"}:
                return "Dosyalara bakıyor"
            return "Notlarını inceliyor"
        case "fileChange":
            degisimler = oge.get("changes", [])
            if len(degisimler) == 1:
                yol = Path(degisimler[0]["path"])
                if yol.is_absolute() and yol.is_relative_to(kasa):
                    yol = yol.relative_to(kasa)
                gorunen = yol.as_posix()
                if (
                    re.fullmatch(r"(?:wiki|profil|dersler|projeler|arastirmalar|yazim|icerik|gunluk)/"
                                 r"[a-zA-Z0-9_./-]{1,160}", gorunen)
                    and not {".", "..", ".git"}.intersection(yol.parts)
                ):
                    return f"Yazıyor: {sayfa_adi(yol, kasa)}"
            return "Dosyaları güncelliyor"
        case "mcpToolCall" | "dynamicToolCall":
            return "Bilgileri inceliyor"
        case "webSearch":
            return "İnternette arıyor"
    return None


def baglam_yuzdesi(kullanim: dict) -> int | None:
    pencere = kullanim.get("modelContextWindow")
    kullanilan = (kullanim.get("last") or {}).get("totalTokens")
    if not isinstance(pencere, int) or pencere <= 0 or not isinstance(kullanilan, int):
        return None
    return max(0, min(100, (100 * kullanilan + pencere // 2) // pencere))


class CodexTuru:
    def __init__(
        self, baglanti: Baglanti, thread_id: str, tur_id: str, akis: asyncio.Queue, kasa: Path,
    ):
        self.baglanti = baglanti
        self.kasa = kasa
        self.thread_id = thread_id
        self.tur_id = tur_id
        self.akis = akis
        self.bitti = asyncio.Event()

    async def akisi_dinle(self):
        taslaklar: dict[str, list[str]] = {}
        tamamlanan: dict[str, str] = {}
        gorunen_yardimcilar: set[str] = set()
        kota_doldu = False
        try:
            while ileti := await self.akis.get():
                yontem, veri = ileti
                if yontem == "account/rateLimits/updated":
                    yield Olay("kota", kota=veri)
                    continue
                if yontem == "turn/completed":
                    tur = veri["turn"]
                    if tur["id"] != self.tur_id:
                        continue
                    durum: TurDurumu = {
                        "completed": "tamamlandi", "interrupted": "kesildi",
                    }.get(tur["status"], "hata")
                    for oge in tur.get("items", []):
                        if oge.get("type") == "agentMessage":
                            taslaklar.setdefault(oge["id"], [])
                            tamamlanan[oge["id"]] = oge["text"]
                    metin = "\n\n".join(
                        tamamlanan.get(id, "".join(parcalar))
                        for id, parcalar in taslaklar.items()
                    )
                    self.bitti.set()
                    if durum == "hata" and (kota_doldu or _kota_hatasi(tur.get("error"))):
                        raise KotaDoldu(self.baglanti.kota)
                    yield Olay("tur_bitti", metin, durum)
                    return
                if veri.get("turnId") != self.tur_id:
                    continue
                if yontem == "item/agentMessage/delta":
                    parcalar = taslaklar.setdefault(veri["itemId"], [])
                    ayirici = "\n\n" if not parcalar and len(taslaklar) > 1 else ""
                    parcalar.append(veri["delta"])
                    yield Olay("metin_parcasi", ayirici + veri["delta"])
                elif yontem in {"item/started", "item/completed"}:
                    oge = veri["item"]
                    if oge["type"] == "subAgentActivity":
                        # Başlangıç etkinliği iki bildirimde de raporlanabilir.
                        if oge["agentThreadId"] not in gorunen_yardimcilar:
                            if aciklama := arac_aciklamasi(oge, self.kasa):
                                gorunen_yardimcilar.add(oge["agentThreadId"])
                                yield Olay("arac_adimi", aciklama)
                    elif yontem == "item/started":
                        if aciklama := arac_aciklamasi(oge, self.kasa):
                            yield Olay("arac_adimi", aciklama)
                    elif oge["type"] == "agentMessage":
                        if oge["id"] not in taslaklar:
                            yield Olay("metin_parcasi", ("\n\n" if taslaklar else "") + oge["text"])
                            taslaklar[oge["id"]] = []
                        tamamlanan[oge["id"]] = oge["text"]
                elif yontem == "thread/tokenUsage/updated":
                    yield Olay("baglam", yuzde=baglam_yuzdesi(veri["tokenUsage"]))
                elif yontem == "error" and not veri.get("willRetry"):
                    if _kota_hatasi(veri["error"]):
                        kota_doldu = True
                    else:
                        yield Olay("hata", ISLEM_HATASI)
            if kota_doldu:
                raise KotaDoldu(self.baglanti.kota)
            raise HarnessHatasi(BAGLANTI_HATASI)
        finally:
            self.baglanti.akislar.pop(self.thread_id, None)

    @property
    def durdu_mu(self) -> bool:
        return self.bitti.is_set() or (
            self.baglanti.kapali and self.baglanti.surec.returncode is not None
        )

    async def durdur(self) -> None:
        if self.bitti.is_set():
            return
        try:
            async with asyncio.timeout(KESME_SURESI):
                await self.baglanti.istek(
                    "turn/interrupt", {"threadId": self.thread_id, "turnId": self.tur_id},
                )
                await self.bitti.wait()
        except (HarnessHatasi, TimeoutError):
            if not self.bitti.is_set():
                await self.baglanti.kapat()

    async def kapat(self) -> None:
        if self.baglanti.kapali or not self.bitti.is_set():
            await self.baglanti.kapat()
        self.baglanti.akislar.pop(self.thread_id, None)


class Codex:
    def __init__(
        self, baslatici: list[str], ikili: str, ortam: dict[str, str],
        kasa: Path, ajan_kasasi: Path,
    ):
        self.baslatici = baslatici
        self.ikili = ikili
        self.ortam = ortam
        self.kasa = kasa
        self.ajan_kasasi = ajan_kasasi
        self.baglanti: Baglanti | None = None
        self.kilit = asyncio.Lock()
        self.kapaniyor = False
        self.surdurme_notu: str | None = None
        self._surdurulen: set[str] = set()

    def kasa_ayarla(self, kasa: Path, ajan_kasasi: Path, surdurme_notu: str | None = None) -> None:
        self.kasa = kasa
        self.ajan_kasasi = ajan_kasasi
        self.surdurme_notu = surdurme_notu

    async def baslat(self) -> None:
        self.kapaniyor = False
        if self.baslatici:
            try:
                await self._baglan()
            except HarnessHatasi:
                logger.warning("Codex app-server başlatılamadı.")

    async def _baglan(self) -> Baglanti:
        async with self.kilit:
            if self.kapaniyor or not self.baslatici:
                raise HarnessHatasi("Codex henüz bağlı değil.")
            if self.baglanti is not None:
                if not self.baglanti.kapali and self.baglanti.surec.returncode is None:
                    return self.baglanti
                await self.baglanti.kapat()
            ortam = {"PATH": os.defpath, "LANG": "C.UTF-8", **self.ortam}
            try:
                surec = await asyncio.create_subprocess_exec(
                    *self.baslatici, self.ikili, "app-server",
                    "-c", "features.multi_agent_v2=true", cwd=self.kasa, env=ortam,
                    stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL, start_new_session=True, limit=64 * 1024 * 1024,
                )
            except (OSError, ValueError) as exc:
                raise HarnessHatasi("Beyin bağlantısı başlatılamadı.") from exc
            baglanti = self.baglanti = Baglanti(surec)
            try:
                await baglanti.istek("initialize", {
                    "clientInfo": {"name": "ikinci-beyin", "title": None, "version": "0.0.1"},
                    "capabilities": None,
                })
                await baglanti._yaz({"method": "initialized"})
            except BaseException:
                await baglanti.kapat()
                raise
            return baglanti

    async def kapat(self) -> None:
        self.kapaniyor = True
        async with self.kilit:
            if self.baglanti is not None:
                await self.baglanti.kapat()

    async def bagli_mi(self) -> bool:
        try:
            baglanti = await self._baglan()
            hesap = await baglanti.istek("account/read", {"refreshToken": False})
        except HarnessHatasi:
            return False
        return hesap.get("account") is not None

    def _thread_ayarlari(self) -> dict:
        return {
            "cwd": str(self.ajan_kasasi), "approvalPolicy": "never", "sandbox": "danger-full-access",
        }

    async def modeller(self) -> list[dict]:
        baglanti = await self._baglan()
        modeller = []
        cursor = None
        gorulen = set()
        while True:
            yanit = await baglanti.istek("model/list", {"includeHidden": False, "cursor": cursor})
            modeller.extend(yanit["data"])
            cursor = yanit.get("nextCursor")
            if cursor is None:
                return modeller
            if cursor in gorulen:
                raise HarnessHatasi(ISLEM_HATASI)
            gorulen.add(cursor)

    async def oturum_ac(
        self, baglam: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        baglanti = await self._baglan()
        ayarlar = {**self._thread_ayarlari(), "developerInstructions": baglam}
        if model is not None:
            ayarlar["model"] = model
        if effort is not None:
            ayarlar["config"] = {"model_reasoning_effort": effort}
        yanit = await baglanti.istek("thread/start", ayarlar)
        thread_id = yanit["thread"]["id"]
        self._surdurulen.discard(thread_id)
        return thread_id

    async def oturum_surdur(
        self, thread_id: str, *, model: str | None = None, effort: str | None = None,
    ) -> str:
        baglanti = await self._baglan()
        try:
            yanit = await baglanti.istek("thread/resume", {
                **self._thread_ayarlari(), "threadId": thread_id, "excludeTurns": True,
            })
        except RpcHatasi as exc:
            if exc.thread_kayip_mi():
                raise OturumBulunamadi("Önceki çalışma oturumu bulunamadı.") from exc
            raise
        surdurulen = yanit["thread"]["id"]
        if self.surdurme_notu:
            self._surdurulen.add(surdurulen)
        return surdurulen

    async def mesaj_gonder(
        self, thread_id: str, icerik: str, *, model: str | None = None, effort: str | None = None,
        gorseller: Sequence[Gorsel] = (),
    ) -> CodexTuru:
        # Açılmış bir oturum başka bir süreçte örtük olarak yeniden başlatılmaz.
        baglanti = self.baglanti
        if baglanti is None or baglanti.kapali:
            raise HarnessHatasi(BAGLANTI_HATASI)
        if thread_id in baglanti.akislar:
            raise HarnessHatasi("Bu sohbette bir cevap hazırlanıyor.")
        akis = baglanti.akislar[thread_id] = asyncio.Queue()
        try:
            metin = (
                f"{self.surdurme_notu}\n\n{icerik}"
                if (thread_id in self._surdurulen and self.surdurme_notu)
                else icerik
            )
            parametreler = {
                "threadId": thread_id,
                "input": [
                    {"type": "text", "text": metin, "text_elements": []},
                    *({"type": "image", "url": gorsel.data_url(), "detail": "high"} for gorsel in gorseller),
                ],
            }
            if model is not None:
                parametreler["model"] = model
            if effort is not None:
                parametreler["effort"] = effort
            yanit = (await baglanti.istek("turn/start", parametreler))["turn"]
            self._surdurulen.discard(thread_id)
            if yanit.get("status") == "failed" and _kota_hatasi(yanit.get("error")):
                raise KotaDoldu(baglanti.kota)
            return CodexTuru(baglanti, thread_id, yanit["id"], akis, self.ajan_kasasi)
        except KotaDoldu:
            baglanti.akislar.pop(thread_id, None)
            raise
        except RpcHatasi as exc:
            baglanti.akislar.pop(thread_id, None)
            if exc.thread_kayip_mi():
                self._surdurulen.discard(thread_id)
                raise OturumBulunamadi("Önceki çalışma oturumu bulunamadı.") from exc
            raise
        except BaseException:
            baglanti.akislar.pop(thread_id, None)
            await baglanti.kapat()
            raise

    async def kota_durumu(self) -> Kota:
        baglanti = await self._baglan()
        return await baglanti.kota_durumu()
