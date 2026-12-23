import json
import logging
from contextlib import asynccontextmanager
from hmac import compare_digest
from tempfile import TemporaryDirectory
from typing import Annotated, Literal

import anyio
from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, JsonValue, StringConstraints, ValidationError
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException
from starlette.formparsers import MultiPartException

from beyin.arama import anlam
from beyin.arama.anlam import SONUC_SINIRI, YerelGomucu
from beyin.giris import Oturum
from beyin.gunluk import kaydet
from beyin.http import Hata, SayisalKimlik
from beyin.kunye import KaynakTuru
from beyin.projeler import ProjeKimligi

from .kart_bilgisi import NOT_SINIRI
from .servis import Kaynaklar

Metin = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100_000)]
Url = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4096)]
Baslik = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
Arama = Annotated[str, Query(max_length=400)]
AramaTuru = Literal["kaynak", "wiki", "not", "hepsi"]
AramaSayisi = Annotated[int, Query(ge=1, le=SONUC_SINIRI)]
IC_ARAMA_YOLU = "/ic/ara"
SayfaSirasi = Annotated[int, Query(ge=1, le=2**63 - 1)]


def _servis(app):
    return Kaynaklar(app.state.ayarlar, app.state.vt, app.state.vault)


async def _wiki_izle(indeks):
    while True:
        await anyio.sleep(5)
        try:
            await run_in_threadpool(indeks.wiki_isi_gerekirse_ekle)
        except Exception as hata:
            kaydet(logging.ERROR, "wiki_indeks_isi_eklenemedi", istisna=type(hata).__name__)


async def _anlam_izle(indeks, gomucu):
    # Model yalnızca bu süreçte (api) açılır: eksik vektörler burada küçük gruplarla üretilir,
    # model bir süre kullanılmazsa bellekten atılır.
    while True:
        try:
            await run_in_threadpool(anlam.bosta_birak)
            while await run_in_threadpool(indeks.anlam_bekleyen_var, gomucu):
                if not await run_in_threadpool(indeks.anlam_indeksle, gomucu, _ilerleme_yok):
                    break
                await anyio.sleep(0.2)
        except Exception as hata:
            kaydet(logging.ERROR, "anlam_indeksi_guncellenemedi", istisna=type(hata).__name__)
        await anyio.sleep(5)


def _ilerleme_yok(*_):
    pass


@asynccontextmanager
async def _yasam(app):
    indeks = _servis(app).indeks
    gomucu = YerelGomucu(app.state.ayarlar)
    async with anyio.create_task_group() as grup:
        grup.start_soon(_wiki_izle, indeks)
        grup.start_soon(_anlam_izle, indeks, gomucu)
        try:
            yield
        finally:
            grup.cancel_scope.cancel()


router = APIRouter(lifespan=_yasam)
ic_router = APIRouter()


class Baglanti(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: Url
    proje_id: ProjeKimligi | None = None


class Yakalama(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: Url | None = None
    metin: Metin | None = None
    proje_id: ProjeKimligi | None = None


class YakalamayiAktar(BaseModel):
    model_config = ConfigDict(extra="forbid")
    proje_id: ProjeKimligi | None = None


class KunyeDuzelt(BaseModel):
    model_config = ConfigDict(extra="forbid")
    baslik: Baslik | None = None
    yazarlar: list[Baslik] | None = Field(default=None, max_length=100)
    yil: int | None = Field(default=None, ge=-9999, le=9999)
    tur: KaynakTuru | None = None
    dil: Literal["tr", "en"] | None = None
    birincil: bool | None = None
    csl: dict[str, JsonValue] | None = None
    kunye_eksik: bool | None = None
    alanlar: list[ProjeKimligi] | None = Field(default=None, max_length=100)


class KaynakNotlari(BaseModel):
    model_config = ConfigDict(extra="forbid")
    notlar: Annotated[str, Field(max_length=NOT_SINIRI)]
    onceki: Annotated[str, Field(max_length=200_000)]


def _gecersiz():
    return Hata(422, "gecersiz_istek", "Gönderilen bilgiler eksik veya geçersiz.")


def _buyuk():
    return Hata(413, "yukleme_siniri", "Yükleme boyutu sınırı aşıldı.")


@asynccontextmanager
async def _form(request, *, dosya_sayisi):
    # Dosyaları ayrıştırıcıya geçmeden akışta sınırla. Küçük bir pay
    # multipart başlıkları ve paylaşım alanları içindir.
    sinir = request.app.state.ayarlar.kaynak_yukleme_bayt + 1_000_000
    alinan = 0
    asildi = False

    async def al():
        nonlocal alinan, asildi
        mesaj = await request.receive()
        alinan += len(mesaj.get("body", b""))
        if alinan > sinir:
            asildi = True
            # Starlette bu istisnada açık geçici yükleme dosyalarını kapatır.
            raise MultiPartException("Yükleme sınırı aşıldı.")
        return mesaj

    if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        raise Hata(415, "gecersiz_istek", "Dosya yüklemek için çok parçalı form gönderin.")
    try:
        boyut = int(request.headers.get("content-length", "0"))
    except ValueError as hata:
        raise _gecersiz() from hata
    if boyut > sinir:
        raise _buyuk()
    sinirli = Request(request.scope, receive=al)
    try:
        async with sinirli.form(max_files=dosya_sayisi, max_fields=4, max_part_size=412_000) as form:
            yield form
    except (MultiPartException, HTTPException) as hata:
        if asildi:
            raise _buyuk() from hata
        raise _gecersiz() from hata


def _alan(form, ad):
    degerler = form.getlist(ad)
    if len(degerler) > 1 or (degerler and not isinstance(degerler[0], str)):
        raise _gecersiz()
    return degerler[0] if degerler else None


def _dogrula(model, veri):
    try:
        return model.model_validate(veri)
    except ValidationError as hata:
        raise _gecersiz() from hata


def _dosyalar(form):
    dosyalar = [deger for alan, deger in form.multi_items() if alan in {"dosya", "dosyalar"}]
    if any(not isinstance(deger, UploadFile) for deger in dosyalar):
        raise _gecersiz()
    return dosyalar


def _hazirla(servis, dosyalar, gecici_dizin):
    toplam = 0
    sonuc = []
    for dosya in dosyalar:
        toplam += dosya.size or 0
        if toplam > servis.ayarlar.kaynak_yukleme_bayt:
            raise _buyuk()
        sonuc.append(servis.dosyalar.hazirla(dosya.file, dosya.filename or "Kaynak", gecici_dizin))
    return sonuc


def _dosyalari_yukle(servis, dosyalar, proje_id):
    with TemporaryDirectory(dir=servis.ayarlar.veri_dizini) as gecici_dizin:
        return servis.yukle(_hazirla(servis, dosyalar, gecici_dizin), proje_id)


def _dosya_yakala(servis, dosyalar, veri):
    with TemporaryDirectory(dir=servis.ayarlar.veri_dizini) as gecici_dizin:
        dosya, = _hazirla(servis, dosyalar, gecici_dizin)
        return servis.yakala(dosya, None, veri.metin, veri.proje_id)


@router.post("/kaynaklar/yukle", status_code=202)
async def yukle(request: Request, oturum: Oturum):
    servis = _servis(request.app)
    async with _form(request, dosya_sayisi=20) as form:
        alanlar = _dogrula(YakalamayiAktar, {"proje_id": _alan(form, "proje_id")})
        dosyalar = _dosyalar(form)
        if not dosyalar or set(form) - {"dosya", "dosyalar", "proje_id"}:
            raise _gecersiz()
        return await run_in_threadpool(_dosyalari_yukle, servis, dosyalar, alanlar.proje_id)


@router.post("/kaynaklar/baglanti", status_code=202)
def baglanti(veri: Baglanti, request: Request, oturum: Oturum):
    return _servis(request.app).baglanti(veri.url, veri.proje_id)


@router.post("/gelen-kutusu", status_code=202)
async def yakala(request: Request, oturum: Oturum):
    servis = _servis(request.app)
    if request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
        async with _form(request, dosya_sayisi=1) as form:
            if set(form) - {"dosya", "dosyalar", "proje_id", "url", "metin"}:
                raise _gecersiz()
            veri = _dogrula(Yakalama, {ad: _alan(form, ad) for ad in ("proje_id", "url", "metin")})
            dosyalar = _dosyalar(form)
            if dosyalar:
                if veri.url:
                    raise _gecersiz()
                return await run_in_threadpool(_dosya_yakala, servis, dosyalar, veri)
    else:
        govde = bytearray()
        async for parca in request.stream():
            govde.extend(parca)
            if len(govde) > 1_250_000:
                raise _buyuk()
        try:
            veri = _dogrula(Yakalama, json.loads(govde))
        except (ValueError, RecursionError) as hata:
            raise _gecersiz() from hata
    if not (veri.url or veri.metin):
        raise _gecersiz()
    return await run_in_threadpool(servis.yakala, None, veri.url, veri.metin, veri.proje_id)


@router.post("/gelen-kutusu/{id}/kaynaga-donustur", status_code=202)
def yakalamayi_donustur(id: str, request: Request, oturum: Oturum, veri: YakalamayiAktar | None = None):
    return _servis(request.app).yakalamayi_donustur(
        id,
        veri.proje_id if veri is not None else None,
        proje_belirtildi=veri is not None and "proje_id" in veri.model_fields_set,
    )


@router.get("/kaynaklar")
def kaynaklari_getir(request: Request, oturum: Oturum, tur: KaynakTuru | None = None,
                     proje_id: ProjeKimligi | None = None, q: Arama | None = None):
    return _servis(request.app).liste(tur, proje_id, q)


@router.get("/kaynaklar/alimlar")
def etkin_alimlari_getir(request: Request, oturum: Oturum):
    return _servis(request.app).etkin_alimlar()


@router.get("/kaynaklar/alim/{id}")
def alimi_getir(id: SayisalKimlik, request: Request, oturum: Oturum):
    return _servis(request.app).alim_gorunumu(id)


@router.get("/kaynaklar/{citekey}")
def kaynagi_getir(citekey: str, request: Request, oturum: Oturum):
    return _servis(request.app).getir(citekey)


@router.get("/kaynaklar/{citekey}/atif-sayisi")
def kaynak_atif_sayisi(citekey: str, request: Request, oturum: Oturum):
    return {"belge_sayisi": _servis(request.app).atif_sayisi(citekey)}


@router.get("/kaynaklar/{citekey}/bilgi")
def kaynak_bilgisi(citekey: str, request: Request, oturum: Oturum):
    return _servis(request.app).bilgi(citekey)


@router.put("/kaynaklar/{citekey}/notlar")
def kaynak_notlari_guncelle(citekey: str, veri: KaynakNotlari, request: Request, oturum: Oturum):
    return _servis(request.app).notlari_guncelle(citekey, veri.notlar, veri.onceki)


@router.delete("/kaynaklar/{citekey}", status_code=204)
def kaynagi_sil(citekey: str, request: Request, oturum: Oturum):
    _servis(request.app).sil(citekey)


@router.patch("/kaynaklar/{citekey}")
def kaynagi_guncelle(citekey: str, veri: KunyeDuzelt, request: Request, oturum: Oturum):
    degisiklik = veri.model_dump(exclude_unset=True)
    if any(alan in degisiklik and degisiklik[alan] is None
           for alan in ("baslik", "tur", "yazarlar", "alanlar", "csl", "kunye_eksik")):
        raise _gecersiz()
    try:
        boyut = len(json.dumps(degisiklik, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (ValueError, RecursionError) as hata:
        raise _gecersiz() from hata
    if boyut > 48_000:
        raise _buyuk()
    return _servis(request.app).guncelle(citekey, degisiklik)


@router.get("/kaynaklar/{citekey}/dosya")
def kaynak_dosyasi(citekey: str, request: Request, oturum: Oturum):
    yol, (uzanti, mime, _, _) = _servis(request.app).dosya(citekey)
    if not yol.is_file():
        raise Hata(404, "dosya_bulunamadi", "Kaynağın özgün dosyası bulunamadı.")
    return FileResponse(yol, filename=f"{citekey}{uzanti}", media_type=mime,
                        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})


@router.post("/kaynaklar/{citekey}/isle", status_code=202)
def kaynagi_isle(citekey: str, request: Request, oturum: Oturum):
    return _servis(request.app).isle(citekey)


@router.get("/kaynaklar/{citekey}/metin")
def kaynak_metni(citekey: str, request: Request, oturum: Oturum,
                 sayfa: Annotated[str, Query(max_length=100)] | None = None,
                 bas: SayfaSirasi | None = None, son: SayfaSirasi | None = None):
    return _servis(request.app).metin(citekey, sayfa, bas=bas, son=son)


@router.get("/kaynaklar/{citekey}/sayfalar")
def kaynak_sayfalari(citekey: str, request: Request, oturum: Oturum):
    return _servis(request.app).sayfalar(citekey)


@router.get("/ara")
def ara(request: Request, oturum: Oturum, q: Arama = "",
        tur: AramaTuru = "hepsi", proje_id: ProjeKimligi | None = None):
    return _servis(request.app).indeks.ara(q, tur, proje_id, gomucu=YerelGomucu(request.app.state.ayarlar))


def ic_arama_arayuzu(request: Request) -> bool:
    ip = request.app.state.ayarlar.ic_arama_api_ip
    sunucu = request.scope.get("server")
    return bool(ip and sunucu and sunucu[0] == str(ip))


def _ic_arama_yetkisi(request: Request):
    ayarlar = request.app.state.ayarlar
    ajanlar = (ayarlar.ic_arama_ajan_ip, ayarlar.ic_arama_icerik_ajan_ip,
               ayarlar.ic_arama_arka_plan_ajan_ip)
    anahtar = ayarlar.ic_arama_anahtari.get_secret_value().encode()
    gonderilen = request.headers.get("X-Beyin-Arama-Anahtari", "").encode()
    if (not ic_arama_arayuzu(request) or not request.client
            or request.client.host not in {str(ip) for ip in ajanlar if ip}
            or not anahtar or not compare_digest(anahtar, gonderilen)):
        raise Hata(403, "istek_reddedildi", "Bu istek doğrulanamadı.")


@ic_router.get(IC_ARAMA_YOLU, dependencies=[Depends(_ic_arama_yetkisi)])
def ic_ara(request: Request, response: Response, q: Arama = "",
           tur: AramaTuru = "hepsi", sayi: AramaSayisi = 10):
    response.headers["Cache-Control"] = "no-store"
    return _servis(request.app).indeks.ara(
        q, tur, None, gomucu=YerelGomucu(request.app.state.ayarlar)
    )[:sayi]
