"""Sohbete eklenen görseller: modele mesajla birlikte doğrudan verilir, istenirse kütüphaneye de eklenir."""

import os
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Annotated

from fastapi import APIRouter, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field

from beyin.giris import Oturum, oturum_kontrol, simdi
from beyin.harness import Gorsel
from beyin.http import Hata, SayisalKimlik
from beyin.kaynak.bicim import BICIMLER
from beyin.kaynak.depo import _diskte
from beyin.kaynak.gorsel import gorsel_hazirla, gorsel_mu

router = APIRouter()

EN_FAZLA_GORSEL = 10
GORSEL_BAYT = 50_000_000
GorselKimlikleri = Annotated[list[SayisalKimlik], Field(max_length=EN_FAZLA_GORSEL)]


class KutuphaneKarari(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ekle: bool


def dizin(ayarlar) -> Path:
    return ayarlar.veri_dizini / "sohbet-gorselleri"


def _yol(ayarlar, ozet) -> Path:
    return _diskte(dizin(ayarlar), ozet)


def gorunum(satir) -> dict:
    return {
        "id": satir["id"], "ad": satir["ad"], "kutuphane": satir["kutuphane"],
        "alim_id": satir["alim_id"], "adres": f"/api/sohbet-gorselleri/{satir['id']}",
    }


def mesaj_gorselleri(db, mesaj_idleri) -> dict[int, list[dict]]:
    if not mesaj_idleri:
        return {}
    sonuc: dict[int, list[dict]] = {}
    for satir in db.execute(f"""
        SELECT * FROM sohbet_gorseli WHERE mesaj_id IN ({",".join("?" * len(mesaj_idleri))}) ORDER BY id
    """, list(mesaj_idleri)):
        sonuc.setdefault(satir["mesaj_id"], []).append(gorunum(satir))
    return sonuc


def mesaja_bagla(db, sohbet_id: int, mesaj_id: int, idler: list[int]) -> None:
    """Gönderilen görselleri mesaja bağlar; başka sohbetin ya da önceki mesajın görseli kabul edilmez."""
    if not idler:
        return
    if len(set(idler)) != len(idler):
        raise Hata(422, "gecersiz_istek", "Gönderilen bilgiler eksik veya geçersiz.")
    guncellenen = db.execute(f"""
        UPDATE sohbet_gorseli SET mesaj_id = ?
        WHERE sohbet_id = ? AND mesaj_id IS NULL AND id IN ({",".join("?" * len(idler))})
    """, (mesaj_id, sohbet_id, *idler)).rowcount
    if guncellenen != len(idler):
        raise Hata(409, "gorsel_bulunamadi", "Eklenen görsel bulunamadı. Görseli yeniden ekleyin.")


def modele_hazirla(ayarlar, vt, mesaj_id: int) -> list[Gorsel]:
    with vt.baglan() as db:
        satirlar = db.execute("SELECT * FROM sohbet_gorseli WHERE mesaj_id = ? ORDER BY id", (mesaj_id,)).fetchall()
    gorseller = []
    for satir in satirlar:
        gorseller.extend(gorsel_hazirla(_yol(ayarlar, satir["sha256"]), ayarlar.kaynak_sayfa_siniri, satir["ad"]))
    if len(gorseller) > EN_FAZLA_GORSEL * 4:
        raise Hata(413, "gorsel_siniri", "Bir mesajdaki görsel sayısı sınırı aşıyor.")
    return gorseller


def yetimleri_sil(ayarlar, vt, en_az_yas=3600) -> None:
    """Silinen sohbetlerden kalan görsel dosyalarını kaldırır. Yeni eklenen dosyaya dokunmaz."""
    kok = dizin(ayarlar)
    if not kok.is_dir() or kok.is_symlink():
        return
    with vt.baglan() as db:
        kullanilan = {satir[0] for satir in db.execute("SELECT DISTINCT sha256 FROM sohbet_gorseli")}
    sinir = simdi() - en_az_yas
    for yol in kok.iterdir():
        try:
            if yol.name not in kullanilan and yol.is_file() and yol.stat().st_mtime < sinir:
                yol.unlink()
        except OSError:
            pass


def _sohbet(db, sohbet_id):
    sohbet = db.execute("SELECT id, proje_id FROM sohbet WHERE id = ?", (sohbet_id,)).fetchone()
    if sohbet is None:
        raise Hata(404, "sohbet_bulunamadi", "Sohbet bulunamadı.")
    return sohbet


def _gorsel(db, id):
    satir = db.execute("SELECT * FROM sohbet_gorseli WHERE id = ?", (id,)).fetchone()
    if satir is None:
        raise Hata(404, "gorsel_bulunamadi", "Görsel bulunamadı.")
    return satir


def _kaydet(app, sohbet_id, dosya, oturum):
    from beyin.kaynak.api import _servis

    ayarlar, vt = app.state.ayarlar, app.state.vt
    with vt.baglan() as db:
        _sohbet(db, sohbet_id)
    yetimleri_sil(ayarlar, vt)
    kaynaklar = _servis(app)
    with TemporaryDirectory(dir=ayarlar.veri_dizini) as gecici_dizin:
        ozet, bicim, boyut, ad, gecici = kaynaklar.dosyalar.hazirla(dosya.file, dosya.filename or "Görsel",
                                                                     gecici_dizin)
        if not gorsel_mu(bicim):
            raise Hata(415, "gorsel_degil", "Sohbete yalnızca görsel doğrudan eklenebilir.")
        if boyut > GORSEL_BAYT:
            raise Hata(413, "dosya_boyutu", "Görsel boyut sınırını aşıyor.")
        # Bozuk ya da aşırı büyük görsel mesaj gönderilirken değil, eklenirken reddedilir.
        gorsel_hazirla(gecici, ayarlar.kaynak_sayfa_siniri, ad)
        hedef_dizin = dizin(ayarlar)
        hedef_dizin.mkdir(mode=0o700, exist_ok=True)
        try:
            os.link(gecici, _yol(ayarlar, ozet))
        except FileExistsError:
            pass
    with vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        _sohbet(db, sohbet_id)
        id = db.execute("""
            INSERT INTO sohbet_gorseli (sohbet_id, sha256, bicim, ad, boyut, olusturuldu)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (sohbet_id, ozet, bicim, ad, boyut, simdi())).lastrowid
        return gorunum(_gorsel(db, id))


@router.post("/sohbetler/{id}/gorseller", status_code=201)
async def gorsel_ekle(id: SayisalKimlik, request: Request, oturum: Oturum):
    from beyin.kaynak.api import _dosyalar, _form

    async with _form(request, dosya_sayisi=1) as form:
        dosyalar = _dosyalar(form)
        if len(dosyalar) != 1 or set(form) - {"dosya"}:
            raise Hata(422, "gecersiz_istek", "Gönderilen bilgiler eksik veya geçersiz.")
        return await run_in_threadpool(_kaydet, request.app, id, dosyalar[0], oturum)


@router.get("/sohbet-gorselleri/{id}")
def gorseli_getir(id: SayisalKimlik, request: Request, oturum: Oturum):
    ayarlar = request.app.state.ayarlar
    with request.app.state.vt.baglan() as db:
        satir = _gorsel(db, id)
    yol = _yol(ayarlar, satir["sha256"])
    if not yol.is_file():
        raise Hata(404, "gorsel_bulunamadi", "Görsel bulunamadı.")
    basliklar = {"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox",
                 "Cache-Control": "private, max-age=86400"}
    if satir["bicim"] == "tiff":
        # Tarayıcılar TIFF göstermez; ilk sayfa gösterilebilir biçime çevrilir.
        ilk = gorsel_hazirla(yol, ayarlar.kaynak_sayfa_siniri)[0]
        return Response(ilk.veri, media_type=ilk.mime, headers=basliklar)
    return FileResponse(yol, media_type=BICIMLER[satir["bicim"]][1], headers=basliklar)


def _karar(app, id, ekle, oturum):
    from beyin.kaynak.api import _servis

    ayarlar, vt = app.state.ayarlar, app.state.vt
    with vt.baglan() as db:
        satir = _gorsel(db, id)
        sohbet = _sohbet(db, satir["sohbet_id"])
    if satir["mesaj_id"] is None:
        raise Hata(409, "gorsel_gonderilmedi", "Görsel henüz bir mesajla gönderilmedi.")
    if satir["kutuphane"] is not None:
        return gorunum(satir)
    alim_id = None
    if ekle:
        dosya = (satir["sha256"], satir["bicim"], satir["boyut"], satir["ad"], _yol(ayarlar, satir["sha256"]))
        alim = _servis(app).yukle([dosya], sohbet["proje_id"])[0]
        alim_id = alim["alim_id"]
    with vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("""
            UPDATE sohbet_gorseli SET kutuphane = ?, alim_id = ? WHERE id = ? AND kutuphane IS NULL
        """, ("eklendi" if ekle else "hayir", alim_id, id))
        return gorunum(_gorsel(db, id))


@router.post("/sohbet-gorselleri/{id}/kutuphane")
async def kutuphane_karari(id: SayisalKimlik, veri: KutuphaneKarari, request: Request, oturum: Oturum):
    return await run_in_threadpool(_karar, request.app, id, veri.ekle, oturum)
