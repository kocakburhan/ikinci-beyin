import unicodedata
from time import time

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict

from beyin.ayarlar_api.maskot import AD_DESENI
from beyin.giris import Oturum
from beyin.http import Hata
from beyin.kaynak.depo import ayir, markdown, oku, vault_yaz
from beyin.projeler import tarih

router = APIRouter()
PROFIL_YOLU = "profil/ben.md"
EN_UZUN = 40


class ProfilGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ad: str


def _temizle(ad: str) -> str:
    ad = " ".join(unicodedata.normalize("NFC", ad).split())
    if not ad:
        raise Hata(422, "gecersiz_ad", "Ad boş olamaz.")
    if len(ad) > EN_UZUN:
        raise Hata(422, "gecersiz_ad", f"Ad en çok {EN_UZUN} karakter olabilir.")
    if not AD_DESENI.match(ad):
        raise Hata(422, "gecersiz_ad", "Adda yalnızca harf, boşluk, kesme işareti, tire ve nokta kullanılabilir.")
    return ad


def kullanici_adi(vault) -> str | None:
    hedef = vault.yol(PROFIL_YOLU)
    if not hedef.is_file():
        return None
    ust, _ = ayir(oku(hedef))
    ad = (ust or {}).get("ad")
    return (ad.strip() or None) if isinstance(ad, str) else None


@router.get("/profil")
def profil_getir(request: Request, oturum: Oturum):
    vault = request.app.state.vault
    with vault.kilit():
        vault._hazirlik_kontrolu()
        return {"ad": kullanici_adi(vault)}


@router.put("/profil")
def profil_guncelle(veri: ProfilGuncelle, request: Request, oturum: Oturum):
    ad = _temizle(veri.ad)
    vault = request.app.state.vault
    zaman = int(time())
    with vault.kilit():
        vault._hazirlik_kontrolu()
        hedef = vault.yol(PROFIL_YOLU)
        if hedef.is_file():
            ust, govde = ayir(oku(hedef))
            ust = ust or {}
        else:
            ust = {"id": "profil-ben", "tip": "profil", "baslik": "Ben", "esanlamlar": [],
                   "etiketler": ["profil"], "durum": "onayli", "olusturan": "kullanici"}
            govde = "\n# Ben\n"
        eski = ust.get("ad")
        ust["ad"] = ad
        ust["guncellendi"] = tarih(zaman)
        if isinstance(eski, str) and eski.strip() and eski.strip() != ad:
            govde = govde.replace(eski.strip(), ad)
        elif not (isinstance(eski, str) and eski.strip()):
            govde = govde.rstrip("\n") + f"\n\n- Adım {ad}. Bana adımla, \"{ad}\" diye hitap et.\n"
        vault_yaz(vault, PROFIL_YOLU, markdown(ust, govde))
        vault._commit("Ad güncellendi", "kullanici", (PROFIL_YOLU,))
    return {"ad": ad}
