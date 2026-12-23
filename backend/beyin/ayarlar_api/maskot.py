import re
import unicodedata

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata

router = APIRouter()
EN_UZUN = 20
# Harf (Türkçe dahil), boşluk, kesme işareti, tire, nokta.
AD_DESENI = re.compile(r"^[^\W\d_](?:[^\W\d_]|[ '’.\-])*$")


class MaskotAdi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ad: str | None = None


def _temizle(ad: str | None) -> str | None:
    if ad is None:
        return None
    ad = " ".join(unicodedata.normalize("NFC", ad).split())
    if not ad:
        return None
    if len(ad) > EN_UZUN:
        raise Hata(422, "gecersiz_ad", f"Ad en çok {EN_UZUN} karakter olabilir.")
    if not AD_DESENI.match(ad):
        raise Hata(422, "gecersiz_ad", "Adda yalnızca harf, boşluk, kesme işareti, tire ve nokta kullanılabilir.")
    return ad


@router.get("/maskot")
def maskot_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return {"ad": db.execute("SELECT ad FROM maskot_ayari WHERE id = 1").fetchone()[0]}


@router.put("/maskot")
def maskot_guncelle(veri: MaskotAdi, request: Request, oturum: Oturum):
    ad = _temizle(veri.ad)
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("UPDATE maskot_ayari SET ad = ? WHERE id = 1", (ad,))
    return {"ad": ad}
