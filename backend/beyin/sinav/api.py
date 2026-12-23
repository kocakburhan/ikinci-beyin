from typing import Annotated, Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field, StringConstraints

from beyin.giris import Oturum
from beyin.http import SayisalKimlik
from beyin.projeler import ProjeKimligi

from . import zayif
from .bicim import KIMLIK_DESENI
from .depo import ders_bul

router = APIRouter()
Dosya = Annotated[str, StringConstraints(max_length=252, pattern=rf"^{KIMLIK_DESENI}$")]


KonuKimligi = Annotated[str, StringConstraints(max_length=255, pattern=rf"^{KIMLIK_DESENI}$")]


class Deneme(BaseModel):
    proje_id: ProjeKimligi
    sinav: Literal["vize", "final", "quiz", "butunleme"] | None = None
    soru_sayisi: int | None = Field(default=None, ge=1, le=20)
    sure_dakika: int | None = Field(default=None, ge=10, le=240)
    not_: str | None = Field(default=None, alias="not", max_length=500)
    konular: list[KonuKimligi] | None = Field(default=None, max_length=5)


class Cevap(BaseModel):
    metin: str = Field(max_length=20000)


@router.get("/sinavlar")
def listele(proje_id: ProjeKimligi, request: Request, oturum: Oturum):
    return request.app.state.sinavlar.listele(proje_id)


@router.post("/sinavlar/deneme", status_code=202)
def deneme(veri: Deneme, request: Request, oturum: Oturum):
    secenekler = veri.model_dump(by_alias=True, exclude={"proje_id"}, exclude_none=True)
    return request.app.state.sinavlar.hazirla(veri.proje_id, oturum, **secenekler)


@router.get("/sinavlar/{proje_id}/{dosya}")
def detay(proje_id: ProjeKimligi, dosya: Dosya, request: Request, oturum: Oturum):
    return request.app.state.sinavlar.detay(proje_id, dosya)


@router.post("/sinavlar/{proje_id}/{dosya}/baslat")
def baslat(proje_id: ProjeKimligi, dosya: Dosya, request: Request, oturum: Oturum):
    return request.app.state.sinavlar.baslat(proje_id, dosya, oturum)


@router.put("/sinavlar/{proje_id}/{dosya}/cevaplar/{no}")
def cevapla(proje_id: ProjeKimligi, dosya: Dosya, no: SayisalKimlik, veri: Cevap, request: Request, oturum: Oturum):
    return request.app.state.sinavlar.cevapla(proje_id, dosya, no, veri.metin, oturum)


@router.post("/sinavlar/{proje_id}/{dosya}/gonder", status_code=202)
def gonder(proje_id: ProjeKimligi, dosya: Dosya, request: Request, oturum: Oturum):
    return request.app.state.sinavlar.gonder(proje_id, dosya, oturum)


@router.post("/sinavlar/{proje_id}/{dosya}/kartlara-cevir", status_code=202)
def kartlara_cevir(proje_id: ProjeKimligi, dosya: Dosya, request: Request, oturum: Oturum):
    return request.app.state.sinavlar.kartlara_cevir(proje_id, dosya, oturum)


@router.get("/zayif-konular")
def zayif_konular(request: Request, oturum: Oturum, proje_id: ProjeKimligi | None = None):
    vt = request.app.state.vt
    if proje_id is not None:
        with vt.baglan() as db:
            ders_bul(db, proje_id)
    return {"konular": zayif.listele(vt, request.app.state.vault, proje_id)}
