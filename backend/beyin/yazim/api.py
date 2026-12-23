import json
from difflib import unified_diff
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, StringConstraints

from beyin.giris import Oturum
from beyin.http import Hata, SayisalKimlik
from beyin.kaynak.servis import Kaynaklar
from beyin.projeler import ProjeKimligi, proje_bul

from .cikti import MIME, cikti_yolu, sablonu_dogrula
from .denetim import denetim_raporu
from .depo import BOLUM_ADI, SABLON_SINIRI, Goruntu, YazimProjesi, bolum, proje_alanini_yaz, ust_oku
from .kanit import kanit_ekle, kanitlari_getir
from .kaynakca import kaynakcaya_ekle, kayitlari_hazirla
from .metin import editor_metni, kullanici_metni, ust_harita

router = APIRouter(prefix="/projeler/{id}/yazim")
Surum = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{7,64}$")]
Stil = Literal["isnad", "chicago", "apa"]


class Girdi(BaseModel):
    model_config = ConfigDict(extra="forbid")


class BolumGuncelle(Girdi):
    metin: Annotated[str, StringConstraints(max_length=600_000)]
    surum: Surum


class GeriDon(Girdi):
    eski: Surum
    surum: Surum


class CiktiGirdi(Girdi):
    bicim: Literal["docx", "pdf"]
    stil: Stil | None = None


class StilGirdi(Girdi):
    stil: Stil


class KaynakcaGirdi(Girdi):
    bicim: Literal["doi", "isbn", "bibtex", "ris"]
    metin: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1_000_000)]


class KanitGirdi(Girdi):
    citekey: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    vurgu_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    aciklama: Annotated[str, StringConstraints(strip_whitespace=True, max_length=10_000)] | None = None


def _proje(request, id):
    with request.app.state.vt.baglan() as db:
        proje = proje_bul(db, id)
    if proje["tur"] != "yazim":
        raise Hata(404, "yazim_bulunamadi", "Yazım projesi bulunamadı.")
    return proje


def _bolum_yolu(id, dosya):
    if len(dosya) > 255 or not BOLUM_ADI.fullmatch(dosya):
        raise Hata(404, "bolum_bulunamadi", "Bölüm bulunamadı.")
    return f"yazim/{id}/bolumler/{dosya}"


def _bolum_nesnesi(goruntu, yol, *, gerekli=True):
    nesne = dict(goruntu.dosyalar(yol)).get(yol)
    if gerekli and nesne is None:
        raise Hata(404, "bolum_bulunamadi", "Bölüm bulunamadı.")
    return nesne


def _tarihsel_goruntu(vault, kimlik, bas):
    goruntu = Goruntu(vault, kimlik)
    if vault._git(vault.dizin, "merge-base", "--is-ancestor", goruntu.surum, bas, kontrol=False).returncode:
        raise Hata(404, "surum_bulunamadi", "Bölüm sürümü bulunamadı.")
    return goruntu


def _kaydet(vault, yol, surum, duzenle, mesaj):
    with vault.kilit():
        goruntu = Goruntu(vault)
        nesne = _bolum_nesnesi(goruntu, yol)
        onceki = goruntu.metin(nesne)
        if nesne != surum:
            raise Hata(409, "bolum_degismis", "Bölüm değişti. Yeniden açıp düzenlemenizi karşılaştırın.")
        yeni = duzenle(goruntu, onceki)
        if yeni == onceki:
            return bolum(onceki, yol, nesne)
        goruntu.degisiklikleri_kaydet({yol: (onceki, yeni)}, mesaj)
        return bolum(yeni, yol, _bolum_nesnesi(Goruntu(vault), yol))


@router.get("")
def yazim_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    proje = _proje(request, id)
    return YazimProjesi(Goruntu(request.app.state.vault), id).gorunum(proje["ad"])


@router.put("/bolumler/{dosya}")
def bolumu_kaydet(id: ProjeKimligi, dosya: str, veri: BolumGuncelle, request: Request, oturum: Oturum):
    _proje(request, id)
    yol = _bolum_yolu(id, dosya)

    def duzenle(_goruntu, onceki):
        ust_oku(onceki)
        ust, metin, _ = ust_harita(onceki.replace("\r\n", "\n"))
        sonuc = kullanici_metni(metin, veri.metin.replace("\r\n", "\n"))
        if sonuc == metin:
            return onceki
        ayirac = "\n\n" if ust and sonuc and not ust.endswith("\n\n") else ""
        return ust.rstrip("\n") + ayirac + sonuc if ayirac else ust + sonuc

    return _kaydet(request.app.state.vault, yol, veri.surum, duzenle, f"Bölüm düzenlendi ({dosya})")


@router.get("/bolumler/{dosya}/gecmis")
def gecmisi_getir(id: ProjeKimligi, dosya: str, request: Request, oturum: Oturum):
    _proje(request, id)
    vault = request.app.state.vault
    yol = _bolum_yolu(id, dosya)
    _bolum_nesnesi(Goruntu(vault), yol)
    return vault.gecmis(yol, limit=100)


@router.get("/bolumler/{dosya}/karsilastir")
def karsilastir(id: ProjeKimligi, dosya: str, eski: Surum, yeni: Surum, request: Request, oturum: Oturum):
    _proje(request, id)
    vault = request.app.state.vault
    yol = _bolum_yolu(id, dosya)
    bas = Goruntu(vault).surum
    goruntuler = [_tarihsel_goruntu(vault, kimlik, bas) for kimlik in (eski, yeni)]
    metinler = []
    for goruntu in goruntuler:
        nesne = _bolum_nesnesi(goruntu, yol, gerekli=False)
        metinler.append(goruntu.metin(nesne).splitlines() if nesne else [])
    fark = unified_diff(*metinler, fromfile="Önceki sürüm", tofile="Sonraki sürüm", lineterm="")
    return {"fark": "\n".join(fark)}


@router.post("/bolumler/{dosya}/geri-don")
def geri_don(id: ProjeKimligi, dosya: str, veri: GeriDon, request: Request, oturum: Oturum):
    _proje(request, id)
    vault = request.app.state.vault
    yol = _bolum_yolu(id, dosya)

    def duzenle(goruntu, _onceki):
        eski = _tarihsel_goruntu(vault, veri.eski, goruntu.surum)
        metin = eski.metin(_bolum_nesnesi(eski, yol))
        ust_oku(metin)
        return metin

    return _kaydet(vault, yol, veri.surum, duzenle, f"Bölümün önceki sürümüne dönüldü ({dosya})")


@router.get("/bolumler/{dosya}/denetim")
def bolum_denetimi(id: ProjeKimligi, dosya: str, request: Request, oturum: Oturum):
    _proje(request, id)
    vault = request.app.state.vault
    yol = _bolum_yolu(id, dosya)
    goruntu = Goruntu(vault)
    nesne = _bolum_nesnesi(goruntu, yol)
    _, govde, _ = ust_harita(goruntu.metin(nesne).replace("\r\n", "\n"))
    # Satır numaraları kullanıcının düzenleyicide gördüğü metne göre verilir.
    return denetim_raporu(vault, editor_metni(govde).strip("\n"))


@router.get("/beyan")
def beyan_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    _proje(request, id)
    return YazimProjesi(Goruntu(request.app.state.vault), id).beyan()


@router.post("/kanitlar", status_code=201)
def kanit_ekle_uc(id: ProjeKimligi, veri: KanitGirdi, request: Request, oturum: Oturum):
    _proje(request, id)
    kanit, zaten_var = kanit_ekle(
        request.app.state.vault, id, veri.citekey, veri.vurgu_id, veri.aciklama,
    )
    sonuc = {**kanit, "zaten_var": zaten_var}
    if zaten_var:
        return JSONResponse(status_code=200, content=sonuc)
    return sonuc


@router.get("/kanitlar")
def kanitlari_getir_uc(id: ProjeKimligi, request: Request, oturum: Oturum):
    _proje(request, id)
    return {"kanitlar": kanitlari_getir(request.app.state.vault, id)}


@router.put("/atif-stili")
def stil_kaydet(id: ProjeKimligi, veri: StilGirdi, request: Request, oturum: Oturum):
    _proje(request, id)
    vault = request.app.state.vault
    yol = f"yazim/{id}/proje.md"
    with vault.kilit():
        goruntu = Goruntu(vault)
        nesne = dict(goruntu.dosyalar(yol)).get(yol)
        onceki = goruntu.metin(nesne) if nesne else None
        yeni = proje_alanini_yaz(id, onceki, "atif_stili", veri.stil)
        if yeni != onceki:
            goruntu.degisiklikleri_kaydet({yol: (onceki, yeni)}, "Projenin atıf stili güncellendi")
    return {"atif_stili": veri.stil}


def _proje_sablonunu_kaydet(vault, id, sablon):
    try:
        sablonu_dogrula(sablon)
    except ValueError as hata:
        raise Hata(422, "yazim_sablon", str(hata)) from hata

    proje_yolu = f"yazim/{id}/proje.md"
    secim = "sablon/yuklenen.docx"
    sablon_yolu = f"yazim/{id}/{secim}"
    with vault.kilit():
        goruntu = Goruntu(vault)
        proje = YazimProjesi(goruntu, id)
        eski_nesne = proje.dosyalar.get(sablon_yolu)
        eski_sablon = goruntu.blob(eski_nesne, SABLON_SINIRI) if eski_nesne else None
        degisiklikler = {}
        if eski_sablon != sablon:
            degisiklikler[sablon_yolu] = (eski_sablon, sablon)
        if proje.ust.get("sablon") != secim:
            onceki = proje.metin("proje.md") if proje_yolu in proje.dosyalar else None
            degisiklikler[proje_yolu] = (onceki, proje_alanini_yaz(id, onceki, "sablon", secim))
        goruntu.degisiklikleri_kaydet(degisiklikler, "Projenin belge şablonu güncellendi")
    return {"sablon_durumu": "proje"}


@router.put("/sablon")
async def sablon_yukle(id: ProjeKimligi, request: Request, oturum: Oturum):
    await run_in_threadpool(_proje, request, id)
    if request.headers.get("content-type") != MIME["docx"]:
        raise Hata(422, "yazim_sablon", "Geçerli bir Word şablonu seç.")
    sablon = bytearray()
    async for parca in request.stream():
        if len(sablon) + len(parca) > SABLON_SINIRI:
            raise Hata(413, "yazim_dosya_buyuk", "Belge şablonu boyut sınırını aşıyor.")
        sablon.extend(parca)
    return await run_in_threadpool(_proje_sablonunu_kaydet, request.app.state.vault, id, bytes(sablon))


@router.post("/kaynakca", status_code=201)
def kaynakca_ekle(id: ProjeKimligi, veri: KaynakcaGirdi, request: Request, oturum: Oturum):
    _proje(request, id)
    if veri.bicim in {"doi", "isbn"} and len(veri.metin) > 512:
        raise Hata(422, "tanimlayici_gecersiz", "Kaynak numarası çok uzun.")
    state = request.app.state
    servis = Kaynaklar(state.ayarlar, state.vt, state.vault)
    kayitlar = kayitlari_hazirla(servis, veri.bicim, veri.metin)
    return kaynakcaya_ekle(servis, id, kayitlar)


@router.post("/ciktilar", status_code=202)
def cikti_iste(id: ProjeKimligi, veri: CiktiGirdi, request: Request, oturum: Oturum):
    kayit = _proje(request, id)
    goruntu = Goruntu(request.app.state.vault)
    proje = YazimProjesi(goruntu, id)
    stil = proje.atif_stili()
    if stil is None:
        raise Hata(409, "atif_stili_gerekli", "Önce atıf stilini seç.")
    if not any(b["metin"].strip() for b in proje.bolumler()):
        raise Hata(422, "yazim_bos", "Çıktı almak için önce bir bölüm yazın.")
    proje.sablon()
    is_id = request.app.state.kuyruk.ekle("yazim_cikti", {
        "proje_id": id, "ad": kayit["ad"], "surum": goruntu.surum, "bicim": veri.bicim,
        "stil": veri.stil or stil,
        "kimlik": uuid4().hex,
    })
    return {"is_id": is_id}


@router.get("/ciktilar/{is_id}")
def cikti_indir(id: ProjeKimligi, is_id: SayisalKimlik, request: Request, oturum: Oturum):
    _proje(request, id)
    with request.app.state.vt.baglan() as db:
        kayit = db.execute("""
            SELECT durum, yuk FROM is_kuyrugu
            WHERE id = ? AND tur = 'yazim_cikti' AND json_extract(yuk, '$.proje_id') = ?
        """, (is_id, id)).fetchone()
    if not kayit or kayit["durum"] != "bitti":
        raise Hata(404, "cikti_bulunamadi", "İndirilecek belge henüz hazır değil.")
    yuk = json.loads(kayit["yuk"])
    hedef = cikti_yolu(request.app.state.ayarlar, yuk["kimlik"], yuk["bicim"])
    if not hedef.is_file() or hedef.is_symlink():
        raise Hata(404, "cikti_bulunamadi", "İndirilecek belge bulunamadı.")
    return FileResponse(hedef, media_type=MIME[yuk["bicim"]], filename=f"{id}.{yuk['bicim']}")
