import re
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, StrictBool

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata
from beyin.projeler import ProjeKimligi, proje_bul, sohbet_baglantisini_dogrula, sohbet_satiri_ekle

from .bicim import (
    ALTI_HEX, ANSIKLOPEDI, ATIF, DOSYA_SINIRI, RENK, aciklamayi_duzenle, dongudeki_dugumler,
    kimlik_uret, kok_dugumu, tek_satir, yaz,
)
from .depo import HaritaDeposu, harita_degismis


def _gecersiz(mesaj="Gönderilen harita bilgileri eksik veya geçersiz."):
    return Hata(422, "gecersiz_harita", mesaj)


class HaritaRotasi(APIRoute):
    def get_route_handler(self):
        isle = super().get_route_handler()

        async def harita_istegi(request):
            try:
                return await isle(request)
            except RequestValidationError as hata:
                if any(alan["loc"][0] == "body" for alan in hata.errors()):
                    raise _gecersiz() from hata
                raise

        return harita_istegi


router = APIRouter(prefix="/projeler/{id}/haritalar", route_class=HaritaRotasi)


async def _sinirli_govde(request: Request, oturum: Oturum):
    try:
        govde = (await request.body()).decode("utf-8")
    except UnicodeError as hata:
        raise _gecersiz() from hata
    if len(govde) > DOSYA_SINIRI:
        raise _gecersiz("Harita boyut sınırını aşıyor.")
    return oturum


class Girdi(BaseModel):
    model_config = ConfigDict(extra="forbid")


class HaritaOlustur(Girdi):
    baslik: str


class DugumGirdisi(Girdi):
    id: str
    ust: str | None
    baslik: str
    aciklama: str
    renk: str | None
    oneri: StrictBool
    ansiklopedi: list[str]
    kaynaklar: list[str]


class OkGirdisi(Girdi):
    id: str
    kaynak: str
    hedef: str
    etiket: str
    oneri: StrictBool


class HaritaKaydi(Girdi):
    surum: str
    dugumler: list[DugumGirdisi]
    oklar: list[OkGirdisi]


def _dogrula(dugumler, oklar):
    ustler = {d["id"]: d["ust"] for d in dugumler}
    if len(ustler) != len(dugumler):
        raise _gecersiz("Kutu kimlikleri tekrar edemez.")
    if "kok" not in ustler or ustler["kok"] is not None:
        raise _gecersiz("Haritada üstü olmayan bir kök kutu bulunmalı.")
    for d in dugumler:
        if d["id"] != "kok":
            if not ALTI_HEX.fullmatch(d["id"]):
                raise _gecersiz("Bir kutunun kimliği geçersiz.")
            if d["ust"] not in ustler:
                raise _gecersiz("Bir kutunun üstü bulunamadı.")
        if d["renk"] is not None and not RENK.fullmatch(d["renk"]):
            raise _gecersiz("Bir kutunun rengi geçersiz.")
        if any(not re.fullmatch(ANSIKLOPEDI, oge) for oge in d["ansiklopedi"]):
            raise _gecersiz("Bir ansiklopedi bağlantısı geçersiz.")
        if any(not re.fullmatch(ATIF, oge) for oge in d["kaynaklar"]):
            raise _gecersiz("Bir kaynak atfı geçersiz.")
    if dongudeki_dugumler(ustler):
        raise _gecersiz("Kutular birbirinin altına döngü oluşturacak şekilde bağlanamaz.")
    kimlikler = set(ustler)
    for ok in oklar:
        if not ALTI_HEX.fullmatch(ok["id"]) or ok["id"] in kimlikler:
            raise _gecersiz("Bir okun kimliği geçersiz veya tekrar ediyor.")
        kimlikler.add(ok["id"])
        if ok["kaynak"] not in ustler or ok["hedef"] not in ustler or ok["kaynak"] == ok["hedef"]:
            raise _gecersiz("Her ok, iki farklı kutuyu birbirine bağlamalı.")


def _kokeni_hesapla(ogeler, eskiler, metin_alanlari):
    kimlikler = {eski["id"]: eski for eski in eskiler}
    for oge in ogeler:
        eski = kimlikler.get(oge["id"])
        yazan = eski["yazan"] if eski else "kullanici"
        if yazan == "ai" and any(oge[alan] != eski[alan] for alan in metin_alanlari):
            yazan = "karma"
        oge["yazan"] = yazan
        oge["oneri"] = bool(eski and eski["oneri"] and oge["oneri"])


def _proje(db, id, *, yazma=False):
    proje = proje_bul(db, id)
    if yazma and proje["arsivli"]:
        raise Hata(409, "proje_arsivli", "Arşivli projede değişiklik yapılamaz.")
    return proje


def _sohbet(db, id, harita):
    return db.execute("SELECT * FROM sohbet WHERE proje_id = ? AND harita = ?", (id, harita)).fetchone()


def _yeni_metin(harita, id, olusturuldu, guncellendi, dugumler, oklar):
    metin = yaz(harita, id, olusturuldu, guncellendi, dugumler, oklar)
    if len(metin) > DOSYA_SINIRI:
        raise _gecersiz("Harita dosyası boyut sınırını aşıyor.")
    try:
        return metin.encode("utf-8")
    except UnicodeError as hata:
        raise _gecersiz("Haritada okunamayan karakterler var.") from hata


def _gorunum(vt, depo, kimlik, nesne=None, icerik=None):
    nesne = nesne or depo.nesne(kimlik)
    yol = depo.yol(kimlik)
    if icerik is None:
        _, icerik = depo.oku(yol, nesne)
    with vt.baglan() as db:
        sohbet = _sohbet(db, depo.proje_id, kimlik)
    return dict(id=kimlik, proje_id=depo.proje_id, baslik=icerik.dugumler[0]["baslik"], surum=nesne,
                dugumler=icerik.dugumler, oklar=icerik.oklar, uyarilar=icerik.uyarilar,
                sohbet_id=sohbet["id"] if sohbet else None, guncellendi=depo.son_commit_zamani(yol))


@router.get("")
def haritalari_listele(id: ProjeKimligi, request: Request, oturum: Oturum):
    state = request.app.state
    with state.vt.baglan() as db:
        depo = HaritaDeposu(state.vault, _proje(db, id))
    sonuc = []
    for kimlik, yol, nesne in depo.dosyalar():
        _, harita = depo.oku(yol, nesne)
        sonuc.append(dict(id=kimlik, baslik=harita.dugumler[0]["baslik"], dugum_sayisi=len(harita.dugumler),
                          oneri_sayisi=sum(d["oneri"] for d in (*harita.dugumler, *harita.oklar)),
                          guncellendi=depo.son_commit_zamani(yol)))
    return sorted(sonuc, key=lambda ozet: (-ozet["guncellendi"], ozet["id"]))


@router.post("", status_code=201)
def harita_olustur(id: ProjeKimligi, veri: HaritaOlustur, request: Request, oturum: Oturum):
    baslik = tek_satir(veri.baslik).strip()
    if not baslik:
        raise _gecersiz("Harita başlığı boş olamaz.")
    state = request.app.state
    with state.vault.kilit():
        with state.vt.baglan() as db:
            oturum_kontrol(db, oturum)
            proje = _proje(db, id, yazma=True)
            ayrilmis = {s["harita"] for s in db.execute(
                "SELECT harita FROM sohbet WHERE proje_id = ? AND harita IS NOT NULL", (id,)
            )}
        depo = HaritaDeposu(state.vault, proje)
        ayrilmis.update(kimlik for kimlik, _, _ in depo.dosyalar())
        dizin = state.vault.yol(depo.klasor)
        temel = kimlik = kimlik_uret(baslik)
        sira = 2
        while kimlik in ayrilmis or (dizin / f"{kimlik}.md").exists() or (dizin / f"{kimlik}.md").is_symlink():
            ek = f"-{sira}"
            kimlik = temel[:80 - len(ek)].rstrip("-") + ek
            sira += 1
        bugun = date.today().isoformat()
        metin = _yeni_metin(kimlik, id, bugun, bugun, [kok_dugumu(baslik)], [])
        depo.kaydet(depo.yol(kimlik), None, metin, f"Zihin haritası oluşturuldu ({kimlik})")
        return _gorunum(state.vt, HaritaDeposu(state.vault, proje), kimlik)


@router.get("/{harita}")
def haritayi_getir(id: ProjeKimligi, harita: str, request: Request, oturum: Oturum):
    state = request.app.state
    with state.vt.baglan() as db:
        depo = HaritaDeposu(state.vault, _proje(db, id))
    return _gorunum(state.vt, depo, harita)


@router.put("/{harita}")
def haritayi_kaydet(
    id: ProjeKimligi, harita: str, veri: HaritaKaydi, request: Request,
    oturum: Annotated[object, Depends(_sinirli_govde)],
):
    state = request.app.state
    with state.vault.kilit():
        with state.vt.baglan() as db:
            oturum_kontrol(db, oturum)
            proje = _proje(db, id, yazma=True)
        depo = HaritaDeposu(state.vault, proje)
        nesne = depo.nesne(harita)
        if nesne != veri.surum:
            raise harita_degismis()
        girdi = veri.model_dump()
        dugumler, oklar = girdi["dugumler"], girdi["oklar"]
        _dogrula(dugumler, oklar)
        for d in dugumler:
            d["baslik"] = tek_satir(d["baslik"])
            d["aciklama"] = aciklamayi_duzenle(d["aciklama"])
        for o in oklar:
            o["etiket"] = tek_satir(o["etiket"])
            if not o["etiket"].strip():
                o["etiket"] = ""
        dugumler.sort(key=lambda d: d["id"] != "kok")
        yol = depo.yol(harita)
        ham, onceki = depo.oku(yol, nesne)
        _kokeni_hesapla(dugumler, onceki.dugumler, ("baslik", "aciklama"))
        _kokeni_hesapla(oklar, onceki.oklar, ("etiket",))
        if dugumler == onceki.dugumler and oklar == onceki.oklar:
            return _gorunum(state.vt, depo, harita, nesne, onceki)
        bugun = date.today().isoformat()
        metin = _yeni_metin(harita, id, onceki.olusturuldu or bugun, bugun, dugumler, oklar)
        depo.kaydet(yol, ham, metin, f"Zihin haritası düzenlendi ({harita})")
        return _gorunum(state.vt, HaritaDeposu(state.vault, proje), harita)


@router.delete("/{harita}", status_code=204)
def haritayi_sil(id: ProjeKimligi, harita: str, surum: str, request: Request, oturum: Oturum):
    state = request.app.state
    with state.vault.kilit():
        with state.vt.baglan() as db:
            oturum_kontrol(db, oturum)
            depo = HaritaDeposu(state.vault, _proje(db, id, yazma=True))
        nesne = depo.nesne(harita)
        if nesne != surum:
            raise harita_degismis()
        yol = depo.yol(harita)
        ham, _ = depo.oku(yol, nesne)
        depo.kaydet(yol, ham, None, f"Zihin haritası silindi ({harita})")
    return Response(status_code=204)


def _harita_sohbetini_al(state, oturum, id, harita, harness=None):
    with state.vault.kilit(), state.vt.baglan(yaz=harness is not None) as db:
        oturum_kontrol(db, oturum)
        proje = _proje(db, id, yazma=True)
        depo = HaritaDeposu(state.vault, proje)
        nesne = depo.nesne(harita)
        if sohbet := _sohbet(db, id, harita):
            return dict(sohbet)
        if harness is None:
            return None
        _, icerik = depo.oku(depo.yol(harita), nesne)
        return sohbet_satiri_ekle(db, id, f"Harita: {icerik.dugumler[0]['baslik']}", harness, harita=harita)


@router.post("/{harita}/sohbet")
async def harita_sohbetini_ac(id: ProjeKimligi, harita: str, request: Request, oturum: Oturum):
    state = request.app.state
    sohbet = await run_in_threadpool(_harita_sohbetini_al, state, oturum, id, harita)
    if sohbet is not None:
        return sohbet
    harness = await sohbet_baglantisini_dogrula(request)
    return await run_in_threadpool(_harita_sohbetini_al, state, oturum, id, harita, harness)
