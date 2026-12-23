import logging
import sqlite3
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.websockets import WebSocketClose
from starlette.exceptions import HTTPException

from beyin import giris, projeler
from beyin.atlas.api import router as atlas_router
from beyin.ayarlar import Ayarlar
from beyin.ayarlar_api import router as ayarlar_api_router
from beyin.bildirim.api import router as bildirim_router
from beyin.db import Veritabani
from beyin.gunluk import kaydet
from beyin.harita.api import router as harita_router
from beyin.harness.yonetim import HarnessYoneticisi
from beyin.bilgi.api import router as bilgi_router
from beyin.http import Hata
from beyin.icerik.api import router as icerik_router
from beyin.isler import IsKuyrugu
from beyin.isler.api import router as isler_router
from beyin.sohbet.api import router as sohbet_router
from beyin.sohbet.gorseller import router as sohbet_gorsel_router
from beyin.sohbet.servis import Sohbetler
from beyin.kaynak import isler as kaynak_isleyicileri  # İşleyicileri kayıt eder.
from beyin.kaynak.api import IC_ARAMA_YOLU, ic_router, router as kaynak_router
from beyin.kaynak.okuma import router as okuma_router
from beyin.kaynak.vurgular import router as vurgular_router
from beyin.ogrenme.api import router as ogrenme_router
from beyin.kartlar.api import router as kartlar_router
from beyin.kartlar.istatistik import router as kartlar_istatistik_router
from beyin.sinav import isler as sinav_isleyicileri  # İşleyicileri kayıt eder.
from beyin.sinav.api import router as sinav_router
from beyin.sinav.servis import Sinavlar
from beyin.site.api import router as site_router
from beyin.takvim.api import router as takvim_router
from beyin.takvim.api_planlama import router as takvim_planlama_router
from beyin.vault import Vault
from beyin.vault.sablon_aktar import sablonu_aktar
from beyin.wiki.api import router as wiki_router
from beyin.wiki.bakim_api import router as bakim_router
from beyin.wiki.gorus import router as gorus_router
from beyin.yazim.api import router as yazim_router


def hata_yaniti(hata: Hata) -> JSONResponse:
    return JSONResponse(
        {"hata": hata.kod, "mesaj": hata.mesaj}, hata.durum, headers=hata.basliklar,
    )


class ApiAgKorumasi:
    def __init__(self, app, ayarlar):
        self.app = app
        self.http_ip = str(ayarlar.http_api_ip) if ayarlar.http_api_ip else None
        self.arama_ip = str(ayarlar.ic_arama_api_ip) if ayarlar.ic_arama_api_ip else None

    async def __call__(self, scope, receive, send):
        tur = scope["type"]
        if tur in {"http", "websocket"}:
            sunucu = scope.get("server")
            ip = sunucu[0] if sunucu else None
            if ip == self.arama_ip and self.arama_ip:
                izinli = tur == "http" and scope["path"] == IC_ARAMA_YOLU
            else:
                izinli = self.http_ip is None or ip == self.http_ip
            if not izinli:
                yanit = (WebSocketClose(code=1008) if tur == "websocket" else
                         hata_yaniti(Hata(404, "bulunamadi", "İstenen sayfa bulunamadı.")))
                await yanit(scope, receive, send)
                return
        await self.app(scope, receive, send)


def create_app(settings: Ayarlar | None = None) -> FastAPI:
    ayarlar = settings if settings is not None else Ayarlar()
    vt = Veritabani(ayarlar.db_yolu)
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    proje_servisi = projeler.Projeler(vt, vault)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        vt.gocleri_uygula()
        vault.vault_hazirla()
        try:
            sablonu_aktar(vault)
        except (Hata, OSError):
            kaydet(logging.ERROR, "sablon_aktarimi_basarisiz")
        for id in proje_servisi.bekleyen_kimlikler():
            try:
                proje_servisi.tamamla(id)
            except (Hata, OSError, UnicodeError):
                kaydet(logging.ERROR, "proje_vault_islemi_bekliyor")
        sohbetler = app.state.sohbetler = Sohbetler(vt, vault, HarnessYoneticisi(ayarlar), ayarlar)
        try:
            await sohbetler.baslat()
            kaydet(logging.INFO, "uygulama_basladi")
            yield
        finally:
            await sohbetler.kapat()

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.ayarlar = ayarlar
    app.state.vt = vt
    app.state.vault = vault
    app.state.projeler = proje_servisi
    app.state.kuyruk = IsKuyrugu(vt)
    app.state.sinavlar = Sinavlar(vt, vault)

    @app.middleware("http")
    async def api_korumasi(request: Request, call_next):
        if request.url.path == "/api" or request.url.path.startswith("/api/"):
            if request.method not in {"GET", "HEAD", "OPTIONS"} and request.headers.get("X-Beyin") != "1":
                response = hata_yaniti(Hata(403, "istek_reddedildi", "Bu istek doğrulanamadı."))
            else:
                try:
                    response = await call_next(request)
                except sqlite3.OperationalError:
                    kaydet(logging.ERROR, "veritabani_islemi_basarisiz")
                    response = hata_yaniti(Hata(503, "veritabani_hatasi", "İşlem şu anda tamamlanamadı."))
                except Exception as exc:
                    kaydet(logging.ERROR, "beklenmeyen_hata", istisna=type(exc).__name__)
                    response = hata_yaniti(Hata(500, "sunucu_hatasi", "Beklenmeyen bir sorun oluştu."))
            if belirtec := getattr(request.state, "oturum_yenile", None):
                if response.status_code < 400:
                    giris.oturum_cerezi(request, response, belirtec)
            response.headers["Cache-Control"] = "no-store"
            return response
        return await call_next(request)

    @app.exception_handler(Hata)
    async def uygulama_hatasi(request: Request, hata: Hata):
        return hata_yaniti(hata)

    @app.exception_handler(RequestValidationError)
    async def dogrulama_hatasi(request: Request, hata: RequestValidationError):
        return hata_yaniti(Hata(422, "gecersiz_istek", "Gönderilen bilgiler eksik veya geçersiz."))

    @app.exception_handler(HTTPException)
    async def http_hatasi(request: Request, hata: HTTPException):
        kod, mesaj = {
            404: ("bulunamadi", "İstenen sayfa bulunamadı."),
            405: ("yontem_desteklenmiyor", "Bu işlem desteklenmiyor."),
        }.get(hata.status_code, ("istek_basarisiz", "İstek tamamlanamadı."))
        return hata_yaniti(Hata(hata.status_code, kod, mesaj, hata.headers))

    api = APIRouter(prefix="/api")
    api.include_router(giris.router)
    api.include_router(projeler.router)
    api.include_router(isler_router)
    api.include_router(icerik_router)
    api.include_router(sohbet_router)
    api.include_router(sohbet_gorsel_router)
    api.include_router(kaynak_router)
    api.include_router(vurgular_router)
    api.include_router(okuma_router)
    api.include_router(gorus_router)
    api.include_router(ogrenme_router)
    api.include_router(bilgi_router)
    api.include_router(wiki_router)
    api.include_router(atlas_router)
    api.include_router(bakim_router)
    # /kartlar/istatistik ve /kartlar/gun/{gun}, /kartlar/{proje}/{kart} kalıbından önce eşleşmeli.
    api.include_router(kartlar_istatistik_router)
    api.include_router(kartlar_router)
    api.include_router(sinav_router)
    api.include_router(ayarlar_api_router)
    api.include_router(bildirim_router)
    api.include_router(site_router)
    api.include_router(yazim_router)
    api.include_router(harita_router)
    api.include_router(takvim_router)
    api.include_router(takvim_planlama_router)

    @api.get("/saglik")
    def saglik():
        try:
            with vt.baglan() as db:
                db.execute("SELECT surum FROM schema_version LIMIT 1").fetchone()
            db_hazir = True
        except sqlite3.Error:
            db_hazir = False
        try:
            vault_hazir = vault.hazir_mi()
        except OSError:
            vault_hazir = False
        durum = {
            "veritabani": "hazir" if db_hazir else "hata",
            "vault": "hazir" if vault_hazir else "hata",
        }
        if not (db_hazir and vault_hazir):
            return JSONResponse(
                {"hata": "uygulama_hazir_degil", "mesaj": "Uygulama henüz hazır değil.", **durum},
                status_code=503,
            )
        return durum

    app.include_router(api)
    app.include_router(ic_router)
    app.add_middleware(ApiAgKorumasi, ayarlar=ayarlar)
    return app
