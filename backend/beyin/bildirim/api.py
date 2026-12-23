from time import time
from typing import Annotated, Literal

from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field, StrictBool, field_validator

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata

from .vapid import anahtar_coz, endpoint_gecerli, kodla

router = APIRouter(prefix="/bildirim")


class AbonelikAnahtarlari(BaseModel):
    p256dh: Annotated[str, Field(max_length=88)]
    auth: Annotated[str, Field(max_length=24)]

    @field_validator("p256dh")
    @classmethod
    def p256dh_dogrula(cls, deger):
        ham = anahtar_coz(deger, 65)
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ham)
        return kodla(ham)

    @field_validator("auth")
    @classmethod
    def auth_dogrula(cls, deger):
        return kodla(anahtar_coz(deger, 16))


class Abonelik(BaseModel):
    endpoint: Annotated[str, Field(max_length=4096)]
    keys: AbonelikAnahtarlari
    expirationTime: Annotated[int, Field(strict=True, gt=0, lt=2**53)] | None = None

    @field_validator("endpoint")
    @classmethod
    def endpoint_dogrula(cls, deger):
        if not endpoint_gecerli(deger):
            raise ValueError("Bildirim adresi desteklenmiyor.")
        return deger


class Tercihler(BaseModel):
    degisiklik: StrictBool
    kaynak: StrictBool
    tekrar: StrictBool
    sinav: StrictBool
    takvim: StrictBool | None = None
    atlas: StrictBool | None = None
    bilgi: StrictBool | None = None
    israr: Literal["sakin", "israrli"] | None = None
    tekrar_saati: Annotated[str, Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]


def _tercihleri_oku(db, cihaz_id, vapid):
    kayit = dict(db.execute("""
        SELECT degisiklik, kaynak, tekrar, sinav, takvim, atlas, bilgi, israr, tekrar_saati
        FROM bildirim_tercih WHERE id = 1
    """).fetchone())
    for tur in ("degisiklik", "kaynak", "tekrar", "sinav", "takvim", "atlas", "bilgi"):
        kayit[tur] = bool(kayit[tur])
    kayit["cihaz_abone"] = db.execute("""
        SELECT 1 FROM bildirim_abonelik WHERE cihaz_id = ? AND (bitis IS NULL OR bitis > ?)
    """, (cihaz_id, int(time()))).fetchone() is not None
    return dict(kayit, vapid_acik_anahtar=vapid or None)


@router.get("/tercihler")
def tercihleri_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return _tercihleri_oku(db, oturum["cihaz_id"], request.app.state.ayarlar.vapid_acik_anahtar)


@router.put("/tercihler")
def tercihleri_guncelle(veri: Tercihler, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("""
            UPDATE bildirim_tercih
            SET degisiklik = :degisiklik, kaynak = :kaynak, tekrar = :tekrar, sinav = :sinav,
                takvim = coalesce(:takvim, takvim), atlas = coalesce(:atlas, atlas),
                bilgi = coalesce(:bilgi, bilgi), israr = coalesce(:israr, israr),
                tekrar_saati = :tekrar_saati WHERE id = 1
        """, veri.model_dump())
        db.execute("""
            DELETE FROM bildirim_gonderim
            WHERE (tur = 'degisiklik' AND NOT :degisiklik)
               OR (tur = 'kaynak' AND NOT :kaynak)
               OR (tur = 'tekrar' AND NOT :tekrar)
               OR (tur = 'sinav' AND NOT :sinav)
               OR (tur = 'takvim' AND NOT :takvim)
               OR (tur = 'bilgi' AND NOT :bilgi)
        """, veri.model_dump())
        return _tercihleri_oku(db, oturum["cihaz_id"], request.app.state.ayarlar.vapid_acik_anahtar)


@router.post("/abonelik", status_code=204)
def abone_ol(veri: Abonelik, request: Request, oturum: Oturum):
    if not request.app.state.ayarlar.vapid_acik_anahtar:
        raise Hata(503, "bildirim_kapali", "Bildirimler henüz kullanıma hazır değil.")
    bitis = veri.expirationTime // 1000 if veri.expirationTime is not None else None
    if bitis is not None and bitis <= time():
        raise Hata(422, "abonelik_suresi_doldu", "Bildirim iznini yenileyip tekrar dene.")
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        cihaz_id = oturum["cihaz_id"]
        db.execute("""
            DELETE FROM bildirim_abonelik
            WHERE (endpoint = ? AND cihaz_id != ?) OR (
                cihaz_id = ? AND (endpoint != ? OR p256dh != ? OR auth != ?)
            )
        """, (veri.endpoint, cihaz_id, cihaz_id, veri.endpoint, veri.keys.p256dh, veri.keys.auth))
        db.execute("""
            INSERT INTO bildirim_abonelik (cihaz_id, endpoint, p256dh, auth, bitis)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT (cihaz_id) DO UPDATE SET bitis = excluded.bitis
        """, (cihaz_id, veri.endpoint, veri.keys.p256dh, veri.keys.auth, bitis))


@router.delete("/abonelik", status_code=204)
def abonelikten_cik(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("DELETE FROM bildirim_abonelik WHERE cihaz_id = ?", (oturum["cihaz_id"],))
