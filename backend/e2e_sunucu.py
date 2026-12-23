"""Playwright'ın kullandığı yerel uygulama ve test yaşam döngüsü."""

import asyncio
import os
import secrets
import shutil
import sys
from contextlib import AsyncExitStack, asynccontextmanager, closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from sqlite3 import connect
from tempfile import mkdtemp

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from starlette.routing import Mount

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.giris import eslestirme_kodu_uret
from beyin.harness.sahte import Senaryo
from beyin.isler import IsKuyrugu
from beyin.isler.calistirici import calistir
from beyin.kartlar import zamanlama
from beyin.main import create_app
from beyin.vault import Vault


def db_kopyala(kaynak: Path, hedef: Path) -> None:
    hedef.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(kaynak)) as db, closing(connect(hedef)) as kopya:
        db.backup(kopya)


@asynccontextmanager
async def uygulama_yasami(uygulama: FastAPI):
    hazir, dur = asyncio.Event(), asyncio.Event()

    async def yasat():
        async with uygulama.router.lifespan_context(uygulama):
            hazir.set()
            await dur.wait()

    # İçteki AnyIO görev grupları aynı görevde açılıp kapanır.
    gorev = asyncio.create_task(yasat())
    bekleyici = asyncio.create_task(hazir.wait())
    try:
        await asyncio.wait((gorev, bekleyici), return_when=asyncio.FIRST_COMPLETED)
        if gorev.done():
            await gorev
        yield
    finally:
        bekleyici.cancel()
        dur.set()
        await gorev


def test_uygulamasi(kok: Path, origin: str, anahtar: str) -> FastAPI:
    bos_db = kok / "bos.db"
    oturumlu_db = kok / "oturumlu.db"
    bos_vault = kok / "bos-vault"
    sablon = Path(__file__).resolve().parents[1] / "vault-sablonu"
    yasam = AsyncExitStack()
    kontrol_kilidi = asyncio.Lock()
    uygulama: FastAPI
    senaryo_yolu: Path

    async def sifirla(kaynak: Path) -> None:
        nonlocal uygulama, senaryo_yolu
        await yasam.aclose()
        zamanlama.SAAT_KAYMASI = timedelta(0)
        # Gecikmiş bir istek eski uygulamaya dönse bile yeni testin dosyalarına dokunamaz.
        dizin = Path(mkdtemp(dir=kok))
        senaryo_yolu = dizin / "senaryo.json"
        senaryo_yolu.write_text("{}", encoding="utf-8")
        ayarlar = Ayarlar(
            _env_file=None, origin=origin, rp_id="localhost", gelistirme_modu=True,
            veri_dizini=dizin / "veri", vault_dizini=dizin / "vault",
            vault_sablon_dizini=sablon, ajan_vault_dizini=dizin / "vault",
            e2e_sahte_model=os.environ["BEYIN_E2E_SAHTE_MODEL"],
            sahte_senaryo=senaryo_yolu, anlam_modeli="", yedek_harness=None,
        )
        db_kopyala(kaynak, ayarlar.db_yolu)
        shutil.copytree(bos_vault, ayarlar.vault_dizini, symlinks=True)
        uygulama = create_app(ayarlar)
        await yasam.enter_async_context(uygulama_yasami(uygulama))

    @asynccontextmanager
    async def lifespan(app):
        Veritabani(bos_db).gocleri_uygula()
        Vault(bos_vault, sablon).vault_hazirla()
        async with yasam:
            await sifirla(bos_db)
            yield

    kontrol = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    def yetki(request: Request) -> None:
        if not secrets.compare_digest(request.headers.get("X-E2E-Kontrol", ""), anahtar):
            raise HTTPException(404)

    @kontrol.post("/__e2e/sifirla")
    async def test_sifirla(request: Request, oturumlu: bool = True):
        yetki(request)
        async with kontrol_kilidi:
            await sifirla(oturumlu_db if oturumlu else bos_db)

    @kontrol.post("/__e2e/eslestirme")
    async def eslestirme(request: Request):
        yetki(request)
        return {"kod": eslestirme_kodu_uret(uygulama.state.vt)}

    @kontrol.post("/__e2e/oturumu-sakla")
    async def oturumu_sakla(request: Request):
        yetki(request)
        db_kopyala(uygulama.state.vt.yol, oturumlu_db)

    @kontrol.post("/__e2e/saat")
    async def saat(request: Request, veri: dict):
        # Sunucu saati verilen ana kaydırılır ve akmaya devam eder (süre ölçen akışlar bozulmaz).
        yetki(request)
        hedef = datetime.fromisoformat(veri["zaman"])
        zamanlama.SAAT_KAYMASI = hedef - datetime.now(UTC)

    @kontrol.post("/__e2e/senaryo")
    async def senaryo(request: Request, veri: Senaryo):
        yetki(request)
        gecici = senaryo_yolu.with_suffix(".tmp")
        gecici.write_text(veri.model_dump_json(), encoding="utf-8")
        gecici.replace(senaryo_yolu)

    @kontrol.post("/__e2e/isleri-calistir")
    async def isleri_calistir(request: Request, denemeleri_bitir: bool = False):
        # denemeleri_bitir: yeniden denemesi bekleyen işler beklemeden çalıştırılır (son hâli görmek için).
        yetki(request)
        ayarlar = uygulama.state.ayarlar
        ortam = {
            **os.environ,
            "BEYIN_E2E_SAAT_KAYMASI": str(zamanlama.SAAT_KAYMASI.total_seconds()),
            "BEYIN_E2E_DENEMELERI_BITIR": "1" if denemeleri_bitir else "",
            "BEYIN_ORIGIN": ayarlar.origin,
            "BEYIN_RP_ID": ayarlar.rp_id,
            "BEYIN_GELISTIRME_MODU": "1",
            "BEYIN_VAULT_DIZINI": str(ayarlar.vault_dizini),
            "BEYIN_VERI_DIZINI": str(ayarlar.veri_dizini),
            "BEYIN_SAHTE_SENARYO": str(ayarlar.sahte_senaryo),
            "BEYIN_ANLAM_MODELI": "",
        }
        async with kontrol_kilidi:
            surec = await asyncio.create_subprocess_exec(
                sys.executable, __file__, "--isleri-calistir", env=ortam, cwd=kok,
            )
            try:
                async with asyncio.timeout(20):
                    if await surec.wait() != 0:
                        raise HTTPException(500, "Test işleyicisi başarısız oldu.")
            finally:
                if surec.returncode is None:
                    surec.kill()
                    await surec.wait()

    async def yonlendir(scope, receive, send):
        await uygulama(scope, receive, send)

    kontrol.router.routes.append(Mount("/", app=yonlendir))
    return kontrol


def main() -> None:
    # Geliştiricinin .env dosyası ve gerçek bağlantı ayarları test sürecine girmez.
    for ad in list(os.environ):
        if ad.startswith("BEYIN_") and not ad.startswith("BEYIN_E2E_"):
            del os.environ[ad]
    api_portu = int(os.environ["BEYIN_E2E_API_PORT"])
    web_portu = int(os.environ["BEYIN_E2E_WEB_PORT"])
    anahtar = os.environ["BEYIN_E2E_KONTROL_ANAHTARI"]
    if not anahtar:
        raise RuntimeError("E2E kontrol anahtarı eksik.")
    origin = f"http://localhost:{web_portu}"
    dizin = Path(os.environ["BEYIN_E2E_GECICI_DIZIN"])
    uvicorn.run(
        test_uygulamasi(dizin, origin, anahtar), host="127.0.0.1", port=api_portu,
        access_log=False, proxy_headers=False, timeout_graceful_shutdown=3,
    )


def hazir_isleri_calistir() -> None:
    # beyin.main içe aktarılırken kaynak ve sınav işleyicileri kayıt edilir.
    zamanlama.SAAT_KAYMASI = timedelta(seconds=float(os.environ.get("BEYIN_E2E_SAAT_KAYMASI") or 0))
    vt = Veritabani(Ayarlar(_env_file=None).db_yolu)
    kuyruk = IsKuyrugu(vt)
    for _ in range(30):
        is_ = kuyruk.al()
        if is_ is None and os.environ.get("BEYIN_E2E_DENEMELERI_BITIR"):
            with vt.baglan(yaz=True) as db:
                ertelenen = db.execute(
                    "UPDATE is_kuyrugu SET sonraki_deneme = 0 WHERE durum = 'bekliyor' AND sonraki_deneme > 0"
                ).rowcount
            is_ = kuyruk.al() if ertelenen else None
        if is_ is None:
            return
        calistir(kuyruk, is_)
    raise RuntimeError("Test iş kuyruğu sınırı doldu.")


if __name__ == "__main__":
    if sys.argv[1:] == ["--isleri-calistir"]:
        hazir_isleri_calistir()
    else:
        main()
