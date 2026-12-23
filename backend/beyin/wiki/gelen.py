import logging
import re
from typing import Literal

import yaml
from fastapi import APIRouter, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict

from beyin.giris import Oturum
from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.kaynak.bicim import BICIMLER, temiz_ad
from beyin.kaynak.indeks import _parcalari_sil
from beyin.kaynak.depo import YAKALAMA, ayir, markdown, oku, vault_yaz
from beyin.kaynak.servis import Kaynaklar
from beyin.projeler import ProjeKimligi, proje_bul, silme_dosyalari

from .metin import kirp

router = APIRouter()
YakalamaDurumu = Literal["bekliyor", "islendi", "reddedildi"]
SEMA_KIMLIGI = re.compile(r"yakalama-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}")
ALANLAR = ("id", "tip", "yakalama_turu", "url", "yakalandi", "alan", "guvenilmez", "durum", "dosya_adi")


class YakalamaGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    durum: Literal["reddedildi", "bekliyor"]
    alan: ProjeKimligi | None = None
    beklenen_durum: YakalamaDurumu | None = None


def _servis(app):
    return Kaynaklar(app.state.ayarlar, app.state.vt, app.state.vault)


def _bulunamadi():
    return Hata(404, "yakalama_bulunamadi", "Gelen kutusu kaydı bulunamadı.")


def _kimlik_mi(id):
    return YAKALAMA.fullmatch(id) or SEMA_KIMLIGI.fullmatch(id)


def _kart(metin, id):
    try:
        ust, govde = ayir(metin)
        if (ust.get("id") != id or ust.get("tip") != "yakalama"
                or ust.get("durum") not in ("bekliyor", "islendi", "reddedildi")
                or any(ust.get(alan) is not None and not isinstance(ust[alan], str)
                       for alan in ALANLAR if alan != "guvenilmez")
                or not isinstance(ust.get("guvenilmez"), bool)
                or not ust.get("yakalandi") or not ust.get("yakalama_turu")):
            raise ValueError
    except (ValueError, yaml.YAMLError, RecursionError) as hata:
        raise Hata(422, "yakalama_okunamadi", "Gelen kutusu kaydı okunamadı.") from hata
    return ust, govde


def _gorunum(servis, ust, govde, satir):
    alim = servis.alim_gorunumu(satir["alim_id"]) if satir and satir["alim_id"] is not None else None
    is_id = satir["is_id"] if satir else None
    return {
        **{alan: ust.get(alan) for alan in ALANLAR},
        "onizleme": kirp(govde) if ust["yakalama_turu"] == "metin" else None,
        "alim": alim,
        "is": servis.kuyruk.getir(is_id) if is_id is not None else None,
        "dosya_boyutu": satir["boyut"] if satir and satir["boyut"] is not None else None,
        "dosya_var": bool(satir and satir["sha256"]),
    }


@router.get("/gelen-kutusu")
def gelen_listesi(request: Request, oturum: Oturum, durum: YakalamaDurumu | None = None):
    servis = _servis(request.app)
    sonuc = []
    with servis.vault.kilit(), servis.vt.baglan() as db:
        dizin = servis.vault.yol("gelen-kutusu")
        satirlar = {s["id"]: s for s in db.execute("""
            SELECT g.id, g.alim_id, g.is_id, g.sha256, d.boyut FROM gelen_kutusu g
            LEFT JOIN kaynak_dosya d ON d.sha256 = g.sha256
        """)}
        for dosya in dizin.glob("*.md"):
            if not _kimlik_mi(dosya.stem) or not dosya.is_file():
                continue
            try:
                yol = servis.vault.yol(f"gelen-kutusu/{dosya.name}")
                ust, govde = _kart(oku(yol), dosya.stem)
            except (Hata, OSError, UnicodeError) as hata:
                kaydet(logging.WARNING, "yakalama_okunamadi", id=dosya.stem, istisna=type(hata).__name__)
                continue
            if durum is None or ust["durum"] == durum:
                sonuc.append(_gorunum(servis, ust, govde, satirlar.get(dosya.stem)))
    return sorted(sonuc, key=lambda kart: (kart["yakalandi"], kart["id"]), reverse=True)


@router.get("/gelen-kutusu/{id}/dosya")
def gelen_dosyasi(id: str, request: Request, oturum: Oturum):
    if not _kimlik_mi(id):
        raise _bulunamadi()
    servis = _servis(request.app)
    with servis.vt.baglan() as db:
        satir = db.execute("""
            SELECT g.sha256, d.bicim, g.ad FROM gelen_kutusu g
            LEFT JOIN kaynak_dosya d ON d.sha256 = g.sha256 WHERE g.id = ?
        """, (id,)).fetchone()
    if satir is None or not satir["sha256"] or satir["bicim"] not in BICIMLER:
        raise Hata(404, "dosya_bulunamadi", "Yakalamaya ait dosya bulunamadı.")
    yol = servis.dosyalar.yol(satir["sha256"])
    if not yol.is_file():
        raise Hata(404, "dosya_bulunamadi", "Yakalamaya ait dosya bulunamadı.")
    uzanti, mime, tur, _ = BICIMLER[satir["bicim"]]
    dosya_adi = temiz_ad(satir["ad"]) if satir["ad"] else f"{id}{uzanti}"
    return FileResponse(
        yol,
        filename=dosya_adi,
        media_type=mime,
        content_disposition_type="inline" if tur in ("foto", "ses") or satir["bicim"] == "pdf"
        else "attachment",
        headers={"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"},
    )


@router.patch("/gelen-kutusu/{id}")
def gelen_guncelle(id: str, veri: YakalamaGuncelle, request: Request, oturum: Oturum):
    if not _kimlik_mi(id):
        raise _bulunamadi()
    servis = _servis(request.app)
    yol = f"gelen-kutusu/{id}.md"
    with servis.vault.kilit():
        with servis.vt.baglan(yaz=True) as db:
            satir = db.execute("""
                SELECT g.alim_id, g.is_id, g.sha256, d.boyut FROM gelen_kutusu g
                LEFT JOIN kaynak_dosya d ON d.sha256 = g.sha256 WHERE g.id = ?
            """, (id,)).fetchone()
            try:
                metin = oku(servis.vault.yol(yol))
            except FileNotFoundError as hata:
                raise _bulunamadi() from hata
            except UnicodeError as hata:
                raise Hata(422, "yakalama_okunamadi", "Gelen kutusu kaydı okunamadı.") from hata
            ust, govde = _kart(metin, id)
            if ust["durum"] == "islendi" or (satir is not None and satir["alim_id"] is not None):
                raise Hata(409, "yakalama_islendi", "Kaynağa dönüştürülmüş yakalama güncellenemez.")
            if veri.beklenen_durum is not None and ust["durum"] != veri.beklenen_durum:
                raise Hata(
                    409,
                    "yakalama_durumu_degisti",
                    "Gelen kutusu kaydının durumu başka bir işlemle değişti.",
                )
            guncel = dict(ust, durum=veri.durum)
            if "alan" in veri.model_fields_set:
                if veri.alan is None:
                    guncel.pop("alan", None)
                else:
                    proje_bul(db, veri.alan)
                    guncel["alan"] = veri.alan
                db.execute("UPDATE gelen_kutusu SET proje_id = ? WHERE id = ?", (veri.alan, id))
            if guncel != ust:
                vault_yaz(servis.vault, yol, markdown(guncel, govde))
                try:
                    servis.vault._commit("Gelen kutusu kaydı güncellendi", "sistem", (yol,))
                except Hata:
                    vault_yaz(servis.vault, yol, metin)
                    raise
        return _gorunum(servis, guncel, govde, satir)


@router.delete("/gelen-kutusu/{id}", status_code=204)
def gelen_sil(id: str, request: Request, oturum: Oturum):
    if not _kimlik_mi(id):
        raise _bulunamadi()
    servis = _servis(request.app)
    yol = f"gelen-kutusu/{id}.md"
    with (servis.vault.kilit(), silme_dosyalari(servis.vault, "Gelen kutusu kaydı silindi") as dosyalar,
          servis.vt.baglan(yaz=True) as db):
        satir = db.execute("SELECT sha256 FROM gelen_kutusu WHERE id = ?", (id,)).fetchone()
        if satir is None and not servis.vault.yol(yol).is_file():
            raise _bulunamadi()
        degistir, tasi, kaydet = dosyalar
        db.execute("DELETE FROM gelen_kutusu WHERE id = ?", (id,))
        if satir and satir["sha256"]:
            servis.dosyalar.bosta_sil(db, satir["sha256"], tasi)
        _parcalari_sil(db, yol=yol)
        degistir(yol)
        kaydet()
