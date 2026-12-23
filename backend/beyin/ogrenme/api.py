from datetime import date
from typing import Annotated

from fastapi import APIRouter, Request
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, StrictBool, field_validator, model_validator

from beyin.giris import Oturum
from beyin.projeler import ProjeKimligi
from beyin.sinav.bicim import KIMLIK_DESENI
from beyin.sinav.depo import ders_bul

from . import haftalar, konu

router = APIRouter()
Surum = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{7,64}$")]
KonuKimligi = Annotated[str, StringConstraints(max_length=255, pattern=rf"^{KIMLIK_DESENI}$")]
Citekey = Annotated[str, StringConstraints(max_length=200, pattern=r"^[a-z0-9][a-z0-9-]*$")]
ISTEK_ID_DESENI = r"^[A-Za-z0-9-]+$"


class SinavGirdisi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tur: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = None
    tarih: date | None = None
    bicim: Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)] | None = None
    kapsam: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None = None


class HaftaGirdisi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    hafta: Annotated[int, Field(ge=1, le=1000, strict=True)]
    konu: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
    kaynaklar: list[Citekey] = Field(default_factory=list, max_length=200)
    konular: list[KonuKimligi] = Field(default_factory=list, max_length=200)


class HaftalarGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    surum: Surum | None = None
    haftalar: list[HaftaGirdisi] = Field(max_length=366)
    sinavlar: list[SinavGirdisi] | None = None

    @model_validator(mode="after")
    def hafta_tekrari_olamaz(self):
        nolar = [h.hafta for h in self.haftalar]
        if len(set(nolar)) != len(nolar):
            raise ValueError("Hafta numarası tekrar ediyor.")
        return self


class KendiniTest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    istek_id: Annotated[str, Field(min_length=8, max_length=64, pattern=ISTEK_ID_DESENI)]
    konu_id: KonuKimligi
    proje_id: ProjeKimligi | None = None
    soru: Annotated[str, Field(min_length=1, max_length=5000)]
    dogru: StrictBool

    @field_validator("soru")
    @classmethod
    def soru_bos_olamaz(cls, deger):
        if not deger.strip():
            raise ValueError("Soru boş olamaz.")
        return deger


def _onbellek(request: Request):
    mevcut = getattr(request.app.state, "kart_onbellegi", None)
    if mevcut is None:
        from beyin.kartlar.ayristir import KartOnbellegi

        mevcut = KartOnbellegi()
        request.app.state.kart_onbellegi = mevcut
    return mevcut


@router.get("/dersler/{id}/haftalar")
def haftalari_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    return haftalar.getir(
        request.app.state.vt, request.app.state.vault, id, kart_onbellegi=_onbellek(request)
    )


@router.put("/dersler/{id}/haftalar")
def haftalari_kaydet(id: ProjeKimligi, veri: HaftalarGuncelle, request: Request, oturum: Oturum):
    haftalar_listesi = [h.model_dump() for h in veri.haftalar]
    sinavlar_listesi = [s.model_dump() for s in veri.sinavlar] if veri.sinavlar is not None else None
    return haftalar.guncelle(
        request.app.state.vt, request.app.state.vault, id, oturum, veri.surum,
        haftalar_listesi, sinavlar_listesi, kart_onbellegi=_onbellek(request),
    )


@router.get("/konular/durum")
def konular_durum(request: Request, oturum: Oturum, proje_id: ProjeKimligi | None = None):
    vt = request.app.state.vt
    if proje_id is not None:
        with vt.baglan() as db:
            ders_bul(db, proje_id)
    return {"konular": konu.konu_durumlari(
        vt, request.app.state.vault, proje_id, kart_onbellegi=_onbellek(request)
    )}


@router.post("/kendini-test", status_code=204)
def kendini_test(veri: KendiniTest, request: Request, oturum: Oturum):
    konu.kendini_test_kaydet(
        request.app.state.vt, oturum, istek_id=veri.istek_id, konu_id=veri.konu_id,
        proje_id=veri.proje_id, soru=veri.soru, dogru=veri.dogru,
    )
    return Response(status_code=204)
