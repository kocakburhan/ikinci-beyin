import logging
import re
from contextlib import asynccontextmanager
from time import time
from typing import Literal

import yaml
from fastapi import APIRouter, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field

from beyin.giris import Oturum
from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.kaynak.depo import _YAML, ayir, markdown, oku, vault_yaz
from beyin.kaynak.indeks import Indeks
from beyin.projeler import ProjeKimligi

from . import donem, indeks, sorgu

DUZELTMELER = "atlas/sinir-duzeltmeleri.yaml"


def _baslat(app):
    # Wiki yönlendiricisi önce kendi önbelleğini hazırladı.
    dizin = Indeks(app.state.vt, app.state.vault)
    with dizin.vault.kilit():
        indeks.guncelle(dizin, dizin._git_bas())


@asynccontextmanager
async def _yasam(app):
    await run_in_threadpool(_baslat, app)
    yield


router = APIRouter(prefix="/atlas", lifespan=_yasam)


def _kayitlar(request, proje_id):
    with request.app.state.vt.baglan() as db:
        db.execute("BEGIN")
        return sorgu.kayitlar(db, proje_id)


@router.get("/veri-izni", status_code=204)
def veri_izni(oturum: Oturum):
    return Response(status_code=204)


@router.get("/kayitlar")
def kayitlar(request: Request, oturum: Oturum, proje_id: ProjeKimligi | None = None):
    sonuc = _kayitlar(request, proje_id)
    return {"kayitlar": sonuc, "aralik": donem.aralik(sonuc)}


@router.get("/kayitlar/{id}")
def kayit(id: str, request: Request, oturum: Oturum):
    for k in _kayitlar(request, None):
        if k["id"] == id:
            return k
    raise Hata(404, "bulunamadi", "Kayıt bulunamadı.")


@router.get("/yogun-donem")
def yogun_donem(request: Request, oturum: Oturum, proje_id: ProjeKimligi | None = None):
    return donem.yogun_donem(_kayitlar(request, proje_id))


@router.get("/anlatilar")
def anlatilar(request: Request, oturum: Oturum, proje_id: ProjeKimligi | None = None):
    with request.app.state.vt.baglan() as db:
        db.execute("BEGIN")
        return sorgu.anlatilar(db, proje_id)


@router.get("/anlatilar/{id}")
def anlati(id: str, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        db.execute("BEGIN")
        sonuc = sorgu.anlatilar(db, id=id)
    if not sonuc:
        raise Hata(404, "bulunamadi", "Anlatı bulunamadı.")
    return sonuc[0]


@router.get("/sorular")
def sorular(request: Request, oturum: Oturum):
    state = request.app.state
    with state.vault.kilit(), state.vt.baglan() as db:
        sonuc = []
        for r in db.execute("""
            SELECT yol FROM atlas_soru ORDER BY durum = 'acik' DESC, olusturuldu DESC, id
        """):
            try:
                sonuc.append(indeks.soru_oku(oku(state.vault.yol(r["yol"]))))
            except (OSError, *indeks.HATALAR):
                kaydet(logging.WARNING, "atlas_soru_okunamadi", yol=r["yol"])
        return sonuc


class Cevap(BaseModel):
    model_config = ConfigDict(extra="forbid")
    cevap: indeks.Metin


class Onemsiz(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    onemsiz: Literal[True]


class Bildirim(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    koordinat: indeks.Koordinat
    yil: float = Field(strict=True)
    not_: str | None = Field(None, alias="not")


def _degisti():
    return Hata(409, "soru_degisti", "Soru değişti. Listeyi yenileyin.")


def _onemsiz_yap(vault, ust, eski, yeni):
    if not vault.yol(DUZELTMELER).exists():
        return
    eski[DUZELTMELER] = oku(vault.yol(DUZELTMELER))
    try:
        belge = yaml.load(eski[DUZELTMELER], Loader=_YAML)
        eslesen = [d for d in belge["duzeltmeler"] if d["id"] == ust["hedef_anahtari"]]
    except indeks.HATALAR as hata:
        raise _degisti() from hata
    if len(eslesen) > 1:
        raise _degisti()
    if not eslesen or eslesen[0].get("durum") != "soruldu":
        # Bağlı düzeltme kaydı yoksa yalnızca soru kapanır; aynı anahtar bir daha sorulmaz.
        del eski[DUZELTMELER]
        return
    eslesen[0]["durum"] = "onemsiz"
    yeni[DUZELTMELER] = yaml.safe_dump(belge, allow_unicode=True, sort_keys=False)


@router.post("/sorular/{id}")
def cevapla(id: str, veri: Cevap | Onemsiz, request: Request, oturum: Oturum):
    vault = request.app.state.vault
    with vault.kilit(), request.app.state.vt.baglan(yaz=True) as db:
        r = db.execute("SELECT * FROM atlas_soru WHERE id = ?", (id,)).fetchone()
        if not r:
            raise Hata(404, "bulunamadi", "Soru bulunamadı.")
        yol = r["yol"]
        if r["durum"] != "acik" or not vault.yol(yol).is_file():
            raise _degisti()
        bas = db.execute("SELECT git_bas FROM atlas_indeks_bas").fetchone()[0]
        if vault._git(vault.dizin, "diff", "--quiet", bas, "--", yol, kontrol=False).returncode:
            raise _degisti()
        eski = {yol: oku(vault.yol(yol))}
        ust, govde = ayir(eski[yol])
        if (ust.get("id") != id or ust.get("hedef_anahtari") != r["hedef_anahtari"]
                or ust.get("durum") != "acik"):
            raise _degisti()
        cevap = veri.cevap if isinstance(veri, Cevap) else None
        ust["durum"] = "cevaplandi" if cevap else "onemsiz"
        if cevap:
            giris = re.split(r"(?m)^##[ \t]+Cevap[ \t]*\r?$", govde, maxsplit=1)[0]
            govde = f"{giris.rstrip()}\n\n## Cevap\n\n{cevap}\n"
        yeni = {yol: markdown(ust, govde)}
        soru = indeks.soru_oku(yeni[yol])
        hedef = soru["hedef"]
        if hedef["koordinat"] is not None:
            if cevap:
                anahtar = r["hedef_anahtari"]
                sorgu.arastirma_hedefi_ekle(db, anahtar, {
                    "anahtar": anahtar, "koordinat": hedef["koordinat"], "yil": hedef["yil"],
                    "soru": id, "cevap": cevap,
                })
            else:
                _onemsiz_yap(vault, ust, eski, yeni)
        elif cevap:
            sorgu.arastirma_hedefi_ekle(db, r["hedef_anahtari"], {
                "anahtar": r["hedef_anahtari"], "sayfa": hedef["sayfa"], "alan": hedef["alan"],
                "soru": id, "cevap": cevap,
            })
        db.execute("UPDATE atlas_soru SET durum = ?, cevaplandi = ? WHERE id = ?",
                   (ust["durum"], int(time()), id))
        if vault._git(vault.dizin, "status", "--porcelain", "--", *yeni).stdout:
            raise _degisti()
        try:
            for ad, metin in yeni.items():
                vault_yaz(vault, ad, metin)
            vault._commit("Atlas sorusu yanıtlandı", "kullanici", tuple(yeni))
        except (Hata, OSError):
            for ad in yeni:
                vault_yaz(vault, ad, eski[ad])
            raise
        return soru


@router.post("/sinir-bildir", status_code=202)
def sinir_bildir(veri: Bildirim, request: Request, oturum: Oturum):
    enlem, boylam = veri.koordinat
    yil = int(veri.yil) if veri.yil.is_integer() else veri.yil
    anahtar = f"sinir:{enlem},{boylam}:{yil}"
    with request.app.state.vt.baglan(yaz=True) as db:
        sorgu.arastirma_hedefi_ekle(db, anahtar, {
            "anahtar": anahtar, **veri.model_dump(by_alias=True, exclude_none=True),
        })
    return {"kabul": True}
