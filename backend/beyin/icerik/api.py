from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, model_validator

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata
from beyin.kaynak.depo import is_ekle
from beyin.projeler import GORUNUR_PROJE, ProjeKimligi

from .isler import IS_TURU, dogrulama_isleri
from .taslaklar import Platform, Seri, YayinDurumu, tarih_oku, ustu_guncelle

router = APIRouter(prefix="/projeler/{proje_id}/icerik")


class YayinGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    yayin_durumu: YayinDurumu | None = None
    yayin_tarihi: str | None = None

    @model_validator(mode="after")
    def alanlari_dogrula(self):
        if not self.model_fields_set or ("yayin_durumu" in self.model_fields_set and self.yayin_durumu is None):
            raise ValueError("Yayın durumu geçersiz.")
        if self.yayin_tarihi is not None and tarih_oku(self.yayin_tarihi) is None:
            raise ValueError("Yayın tarihi geçersiz.")
        return self


def _proje_kontrol(db, proje_id):
    proje = db.execute(GORUNUR_PROJE + " AND p.id = ? AND p.tur = 'icerik'", (proje_id,)).fetchone()
    if proje is None:
        raise Hata(404, "icerik_projesi_bulunamadi", "İçerik projesi bulunamadı.")
    return proje


def _seri(request, proje_id, *, yazma_oturumu=None):
    with request.app.state.vt.baglan() as db:
        if yazma_oturumu is not None:
            oturum_kontrol(db, yazma_oturumu)
        proje = _proje_kontrol(db, proje_id)
        return Seri(request.app.state.vault, proje_id), proje["ad"]


@router.get("")
def seri_getir(proje_id: ProjeKimligi, request: Request, oturum: Oturum):
    seri, ad = _seri(request, proje_id)
    return {"ad": ad, **seri.belgeler()}


@router.get("/taslaklar")
def taslaklari_getir(
    proje_id: ProjeKimligi, request: Request, oturum: Oturum,
    platform: Platform | None = None, durum: YayinDurumu | None = None,
):
    seri, _ = _seri(request, proje_id)
    with request.app.state.vt.baglan() as db:
        isler = dogrulama_isleri(db, proje_id)
    taslaklar, atlanan = seri.taslaklar(isler, platform, durum)
    return {"taslaklar": taslaklar, "okunamayan": atlanan}


@router.get("/takvim")
def takvimi_getir(proje_id: ProjeKimligi, request: Request, oturum: Oturum):
    seri, _ = _seri(request, proje_id)
    taslaklar, _ = seri.taslaklar({})
    return sorted(
        (t for t in taslaklar if t["yayin_tarihi"] is not None),
        key=lambda t: t["yayin_tarihi"],
    )


@router.get("/taslaklar/{taslak_id}")
def taslagi_getir(proje_id: ProjeKimligi, taslak_id: str, request: Request, oturum: Oturum):
    seri, _ = _seri(request, proje_id)
    taslak = seri.taslak(taslak_id)
    with request.app.state.vt.baglan() as db:
        is_ = dogrulama_isleri(db, proje_id, taslak_id).get(taslak_id)
    return taslak.ayrinti(is_)


@router.patch("/taslaklar/{taslak_id}")
def yayin_guncelle(
    proje_id: ProjeKimligi, taslak_id: str, veri: YayinGuncelle, request: Request, oturum: Oturum,
):
    with request.app.state.vault.kilit():
        seri, _ = _seri(request, proje_id, yazma_oturumu=oturum)
        taslak = seri.taslak(taslak_id)
        guncel = veri.model_dump(exclude_unset=True)
        if guncel.get("yayin_durumu") == "yayinlandi" and taslak.dogrulama != "tamam":
            raise Hata(409, "dogrulama_gerekli", "Yayınlandı olarak işaretlemek için önce taslağı doğrulayın.")
        if guncel.get("yayin_tarihi") is None and taslak.ust.get("yayin_tarihi") is None:
            guncel.pop("yayin_tarihi", None)
        hedef = taslak.yol
        if "yayin_durumu" in guncel:
            hedef = seri.yol_adaylari(taslak_id)[int(guncel["yayin_durumu"] == "yayinlandi")]
        ham = taslak.ham
        if any(taslak.ust.get(alan) != deger for alan, deger in guncel.items()):
            ham = ustu_guncelle(ham, taslak.ust, guncel, taslak.govde)
        seri.kaydet(taslak, ham, "İçeriğin yayın bilgisi güncellendi", "kullanici", hedef)
        taslak = Seri(seri.vault, proje_id).taslak(taslak_id)
    with request.app.state.vt.baglan() as db:
        is_ = dogrulama_isleri(db, proje_id, taslak_id).get(taslak_id)
    return taslak.ayrinti(is_)


@router.post("/taslaklar/{taslak_id}/dogrula", status_code=202)
def dogrulama_iste(proje_id: ProjeKimligi, taslak_id: str, request: Request, oturum: Oturum):
    seri, _ = _seri(request, proje_id)
    taslak = seri.taslak(taslak_id)
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        onceki = dogrulama_isleri(db, proje_id, taslak_id).get(taslak_id)
        if onceki and onceki["durum"] in ("bekliyor", "calisiyor"):
            return {"is_id": onceki["id"]}
        is_id = is_ekle(db, IS_TURU, {
            "proje_id": proje_id, "taslak_id": taslak_id, "blob": taslak.blob,
        })
    return {"is_id": is_id}
