"""Takvim hatırlatmaları ve akıllı planlama önerisi uçları."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Request, Response
from pydantic import Field, field_validator

from beyin.giris import Oturum, oturum_kontrol
from beyin.icerik.taslaklar import tarih_oku

from . import hatirlatma, planlama, zaman
from .api import TakvimRotasi, _oku, _yok
from .bicim import Girdi, Kimlik
from .depo import TakvimDeposu
from .gorunum import TakvimGorunumu, ayarlar

router = APIRouter(prefix="/takvim", route_class=TakvimRotasi)


class ErtelemeIstegi(Girdi):
    anahtar: str
    dk: Annotated[int, Field(ge=5, le=120)] = 10

    @field_validator("anahtar")
    @classmethod
    def anahtari_dogrula(cls, deger):
        if hatirlatma.anahtar_coz(deger) is None:
            raise ValueError("Hatırlatma anahtarı geçersiz.")
        return deger


class KapatmaIstegi(Girdi):
    anahtar: str

    @field_validator("anahtar")
    @classmethod
    def anahtari_dogrula(cls, deger):
        if hatirlatma.anahtar_coz(deger) is None:
            raise ValueError("Hatırlatma anahtarı geçersiz.")
        return deger


class PlanOnerisiIstegi(Girdi):
    gorevler: list[Kimlik] | None = None
    baslangic: str | None = None
    gun_sayisi: Annotated[int, Field(ge=1, le=28)] = 14
    son: str | None = None
    sureler: dict[Kimlik, Annotated[int, Field(ge=5, le=1440)]] | None = None

    @field_validator("baslangic", "son")
    @classmethod
    def tarih_dogrula(cls, deger):
        if deger is None:
            return None
        if not tarih_oku(deger):
            raise ValueError("Tarih yıl-ay-gün biçiminde olmalı.")
        if date.fromisoformat(deger) > date.max - 35 * zaman.GUN:
            raise ValueError("Tarih desteklenen aralığın dışında.")
        return deger


@router.get("/hatirlatmalar")
def hatirlatmalari_getir(
    request: Request,
    oturum: Oturum,
    gun_sayisi: Annotated[int, Field(ge=1, le=14)] = 7,
):
    with _oku(request.app.state) as takvim:
        ayar = ayarlar(takvim.db)
        return hatirlatma.yaklasanlar(takvim, ayar, takvim.db, takvim.simdi, gun_sayisi)


@router.post("/hatirlatmalar/ertele", status_code=204)
def hatirlatmayi_ertele(veri: ErtelemeIstegi, request: Request, oturum: Oturum):
    state = request.app.state
    depo = TakvimDeposu(state.vault)
    tur, oge_id, gun, saat = hatirlatma.anahtar_coz(veri.anahtar)
    with state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        takvim = TakvimGorunumu(depo, db, zaman.simdi())
        if hatirlatma.ornegi_bul(takvim, tur, oge_id, gun, saat) is None:
            raise _yok()
        yeni_zaman = takvim.simdi + veri.dk * 60
        db.execute("""
            INSERT INTO takvim_erteleme (anahtar, tur, oge_id, gun, saat, zaman)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(anahtar) DO UPDATE SET zaman = excluded.zaman
        """, (veri.anahtar, tur, oge_id, gun, saat, yeni_zaman))
    return Response(status_code=204)


@router.post("/hatirlatmalar/kapat", status_code=204)
def hatirlatmayi_kapat(veri: KapatmaIstegi, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("DELETE FROM takvim_erteleme WHERE anahtar = ?", (veri.anahtar,))
    return Response(status_code=204)


@router.post("/oneriler/plan")
def plan_oner(veri: PlanOnerisiIstegi, request: Request, oturum: Oturum):
    with _oku(request.app.state) as takvim:
        oturum_kontrol(takvim.db, oturum)
        ayar = ayarlar(takvim.db)
        return planlama.plan_oner(
            takvim,
            ayar,
            gorevler=veri.gorevler,
            baslangic=date.fromisoformat(veri.baslangic) if veri.baslangic else None,
            gun_sayisi=veri.gun_sayisi,
            son=date.fromisoformat(veri.son) if veri.son else None,
            sureler=veri.sureler,
        )
