import asyncio
import logging
from contextlib import suppress
from typing import Annotated, Literal

from fastapi import APIRouter, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator
from starlette.requests import HTTPConnection

from beyin.giris import CEREZ, Oturum, oturum_kontrol, ozet, simdi
from beyin.harness.modeller import VARSAYILAN_EFFORT, varsayilan_model
from beyin.harness.yonetim import arka_plan_secimi
from beyin.http import Hata, SayisalKimlik

from .gorseller import GorselKimlikleri
from .kartlar import KIMLIK
from .servis import SIRADA, Sohbetler

router = APIRouter()

logger = logging.getLogger(__name__)


class MesajIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")

    icerik: Annotated[str, StringConstraints(strip_whitespace=True, max_length=64000)]
    gorseller: GorselKimlikleri = []

    @model_validator(mode="after")
    def bos_olmamali(self):
        if not self.icerik and not self.gorseller:
            raise ValueError("Mesaj boş olamaz.")
        return self


class BeyinAyari(BaseModel):
    model_config = ConfigDict(extra="forbid")

    arka_plan: Literal["codex", "opencode"]


@router.delete("/sohbetler/{id}", status_code=204)
async def sohbeti_sil(id: SayisalKimlik, request: Request, oturum: Oturum):
    await request.app.state.sohbetler.sil(id, oturum)


@router.post("/sohbetler/{id}/mesajlar", status_code=202)
async def mesaj_gonder(id: SayisalKimlik, veri: MesajIstegi, request: Request, oturum: Oturum):
    tur = await request.app.state.sohbetler.gonder(id, veri.icerik, oturum, veri.gorseller)
    return {"mesaj_id": tur.mesaj_id, "tur_id": tur.id}


@router.post("/sohbetler/{id}/durdur", status_code=204)
async def durdur(id: SayisalKimlik, request: Request):
    # Kasa kilidini bekleyen başka bir yazma işlemi, durdurma isteğini engellememeli.
    if not await asyncio.to_thread(_oturum_gecerli, request):
        raise Hata(401, "oturum_gerekli", "Devam etmek için giriş yapın.")
    await request.app.state.sohbetler.durdur(id)
    return Response(status_code=204)


@router.get("/beyin/durum")
async def beyin_durum(request: Request, oturum: Oturum):
    return await request.app.state.sohbetler.harness.durum()


@router.get("/beyin/modeller")
async def beyin_modelleri(request: Request, oturum: Oturum):
    yonetici = request.app.state.sohbetler.harness
    modeller, opencode = await asyncio.gather(yonetici.modeller.liste(), yonetici.opencode.katalog(durumla=True))
    return {
        "modeller": list(modeller.values()),
        "varsayilan": {"model": varsayilan_model(modeller).id, "effort": VARSAYILAN_EFFORT},
        "opencode": opencode,
    }


@router.get("/beyin/ayarlar")
def beyin_ayarlarini_getir(request: Request, oturum: Oturum):
    return {"arka_plan": arka_plan_secimi(request.app.state.vt)}


@router.put("/beyin/ayarlar")
def beyin_ayarlarini_guncelle(veri: BeyinAyari, request: Request, oturum: Oturum):
    if veri.arka_plan == "opencode" and not request.app.state.sohbetler.harness.opencode.ayarli:
        raise Hata(422, "gecersiz_ayar", "OpenCode bağlantısı ayarlanmamış.")
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("UPDATE beyin_ayari SET arka_plan = ? WHERE id = 1", (veri.arka_plan,))
    return veri


@router.get("/degisiklikler")
def degisiklikler(
    request: Request, oturum: Oturum,
    durum: Literal["bekliyor", "onaylandi", "geri_alindi"] = "bekliyor",
):
    return request.app.state.sohbetler.kartlar.listele(durum)


SIRADAKI_KARARLAR: set[asyncio.Task] = set()


async def _karari_uygula(servis, commit: str, durum: str) -> None:
    try:
        async with servis.kilit:
            await asyncio.to_thread(servis.kartlar.isle, commit, durum)
    except Hata as hata:
        logger.warning("Sıradaki kart kararı uygulanamadı: %s (%s)", commit, hata.kod)
    except Exception:
        logger.exception("Sıradaki kart kararı uygulanamadı: %s", commit)


async def kart_isle(request: Request, commit: str, durum: str):
    """Kasa boşsa kararı hemen uygular. Bir sohbet cevabı ya da arka plan işi kasayı tutuyorsa
    istek bekletilmez: karar sıraya alınır, kasa boşalınca uygulanır ve 202 döner."""
    servis: Sohbetler = request.app.state.sohbetler
    if not servis.kilit.locked():
        async with servis.kilit:
            try:
                return await asyncio.to_thread(servis.kartlar.isle, commit, durum, bekle=False)
            except BlockingIOError:
                pass
    if not KIMLIK.fullmatch(commit):
        raise Hata(400, "gecersiz_degisiklik", "Değişiklik kimliği geçersiz.")
    gorev = asyncio.create_task(_karari_uygula(servis, commit, durum))
    SIRADAKI_KARARLAR.add(gorev)
    gorev.add_done_callback(SIRADAKI_KARARLAR.discard)
    return JSONResponse({"commit": commit, "durum": "bekliyor", "sirada": True, "istenen": durum},
                        status_code=202)


@router.post("/degisiklikler/{commit}/onayla")
async def onayla(commit: str, request: Request, oturum: Oturum):
    return await kart_isle(request, commit, "onaylandi")


@router.post("/degisiklikler/{commit}/geri-al")
async def geri_al(commit: str, request: Request, oturum: Oturum):
    return await kart_isle(request, commit, "geri_alindi")


def _oturum_gecerli(baglanti: HTTPConnection) -> bool:
    belirtec = baglanti.cookies.get(CEREZ, "")
    if len(belirtec) != 43:
        return False
    with baglanti.app.state.vt.baglan() as db:
        return db.execute(
            "SELECT 1 FROM oturum WHERE belirtec_ozeti = ? AND bitis > ?", (ozet(belirtec), simdi()),
        ).fetchone() is not None


async def _acik_kaldikca(ws: WebSocket) -> None:
    while True:
        try:
            async with asyncio.timeout(30):
                ileti = await ws.receive()
                if ileti["type"] == "websocket.disconnect":
                    return
                # İstemci yoklaması: yanıt gelmezse istemci bağlantıyı ölü sayıp yeniden bağlanır.
                if ileti.get("text") == "ping":
                    await ws.send_json({"tur": "pong"})
        except TimeoutError:
            if not await asyncio.to_thread(_oturum_gecerli, ws):
                await ws.close(1008)
                return


async def _olaylari_gonder(ws: WebSocket, kuyruk: asyncio.Queue) -> None:
    while True:
        olay = await kuyruk.get()
        if olay is None:
            await ws.close(1013)
            return
        await ws.send_json(olay)


@router.websocket("/sohbetler/{id}/akis")
async def akis(ws: WebSocket, id: SayisalKimlik):
    origin = ws.headers.get("origin")
    if (origin is not None and origin != ws.app.state.ayarlar.origin
            or not await asyncio.to_thread(_oturum_gecerli, ws)):
        await ws.close(1008)
        return
    servis: Sohbetler = ws.app.state.sohbetler
    try:
        await servis.son_tur(id)
    except Hata:
        await ws.close(1008)
        return
    await ws.accept()
    kuyruk = servis.abone_ol(id)
    gorevler = []
    try:
        if aktif := servis.aktif.get(id):
            await ws.send_json({
                "tur": "tur_durumu", "tur_id": aktif.id, "durum": aktif.durum,
                "mesaj_id": aktif.mesaj_id, "metin": "".join(aktif.parcalar),
                "adimlar": list(aktif.adimlar),
            })
            if aktif.durum == "sirada":
                await ws.send_json({"tur": "sirada", "tur_id": aktif.id, "metin": SIRADA})
        elif kayit := servis._son_tur(id):
            await ws.send_json({
                "tur": "tur_durumu", "tur_id": kayit["id"], "durum": kayit["durum"],
                "mesaj_id": kayit["asistan_mesaj_id"], "hata": kayit["hata"],
            })
        gorevler = [
            asyncio.create_task(_olaylari_gonder(ws, kuyruk)),
            asyncio.create_task(_acik_kaldikca(ws)),
        ]
        tamamlanan, _ = await asyncio.wait(gorevler, return_when=asyncio.FIRST_COMPLETED)
        for gorev in tamamlanan:
            gorev.result()
    except WebSocketDisconnect:
        pass
    except Hata:
        await ws.close(1008)
    finally:
        servis.aboneligi_bitir(id, kuyruk)
        for gorev in gorevler:
            gorev.cancel()
        with suppress(asyncio.CancelledError):
            await asyncio.gather(*gorevler, return_exceptions=True)
