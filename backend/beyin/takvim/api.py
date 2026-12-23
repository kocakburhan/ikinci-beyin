import time
from contextlib import ExitStack, contextmanager
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import ConfigDict, Field, StrictBool, StrictInt, ValidationError, field_validator, model_validator

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata
from beyin.icerik.taslaklar import tarih_oku
from beyin.projeler import GORUNUR_PROJE, sohbet_baglantisini_dogrula, sohbet_satiri_ekle

from . import calisma, zaman
from .bicim import DOSYALAR, MODELLER, Girdi, Kimlik, Proje, Saat, Tur
from .depo import TakvimDeposu
from .gorunum import TakvimGorunumu, ayarlar, davetler, oneri_mi

Dosya = Literal["gorevler", "etkinlikler", "hedefler"]
DOSYA_TURLERI = {yol.split("/")[-1].removesuffix(".md"): tur for tur, yol in DOSYALAR.items()}
SUNUCU_ALANLARI = {"istisna", "tamamlandi", "oneri_gun", "oneri_saat"}


def _gecersiz(mesaj="Gönderilen takvim bilgileri eksik veya geçersiz."):
    return Hata(422, "gecersiz_takvim", mesaj)


KILIT_BEKLEME_SN = 5.0


@contextmanager
def _kilit(state):
    # Sohbet turu kasayı tur boyunca tutar; takvim isteği askıda kalmasın diye kısa bekleyip vazgeçer.
    son = time.monotonic() + KILIT_BEKLEME_SN
    with ExitStack() as yigin:
        while True:
            try:
                yigin.enter_context(state.vault.kilit(bekle=False))
                break
            except BlockingIOError:
                if time.monotonic() >= son:
                    raise Hata(409, "kasa_mesgul", "Asistan şu an çalışıyor. Bitince tekrar dene.") from None
                time.sleep(0.2)
        yield


def _yok():
    return Hata(404, "takvim_ogesi_yok", "Takvim öğesi bulunamadı.")


class TakvimRotasi(APIRoute):
    def get_route_handler(self):
        isle = super().get_route_handler()

        async def takvim_istegi(request):
            try:
                return await isle(request)
            except RequestValidationError as hata:
                if request.url.path.endswith("/ayarlar"):
                    raise Hata(422, "gecersiz_ayar", "Takvim ayarlarından biri geçersiz.") from hata
                raise _gecersiz() from hata

        return takvim_istegi


router = APIRouter(prefix="/takvim", route_class=TakvimRotasi)


class TakvimAyarlari(Girdi):
    gunluk_sinir_dk: Annotated[int, Field(ge=1, le=1440)]
    sabah_ozeti: StrictBool
    sabah_saati: Saat
    aksam_notu: StrictBool
    aksam_saati: Saat
    etkinlik_hatirlat_dk: StrictInt | None
    sessiz_baslangic: Saat
    sessiz_bitis: Saat
    haftalik_davet: StrictBool
    haftalik_davet_saati: Saat
    aylik_davet: StrictBool
    sinav_daveti: StrictBool
    calisma_baslangic: Saat
    calisma_bitis: Saat

    @model_validator(mode="after")
    def calisma_araligi(self):
        if self.calisma_baslangic >= self.calisma_bitis:
            raise ValueError("Çalışma saatlerinin başlangıcı bitişten önce olmalı.")
        return self

    @field_validator("etkinlik_hatirlat_dk")
    @classmethod
    def hatirlatma_suresi(cls, deger):
        if deger not in (None, 5, 10, 15, 30, 60):
            raise ValueError("Hatırlatma süresi geçersiz.")
        return deger


class CalismaBaslangici(Girdi):
    gorev_id: Kimlik | None = None
    proje_id: Proje | None = None


class CalismaBitisi(Girdi):
    not_: str | None = Field(default=None, alias="not")


class OneriOgesi(Girdi):
    tur: Tur
    id: Kimlik


class Oneriler(Girdi):
    ogeler: list[OneriOgesi]
    tumu: StrictBool = False


class TopluGorevSatiri(Girdi):
    id: Kimlik
    model_config = ConfigDict(extra="allow", strict=True)


class TopluGorevGirdisi(Girdi):
    degisiklikler: Annotated[list[TopluGorevSatiri], Field(min_length=1, max_length=100)]


def _gun(deger):
    if not tarih_oku(deger):
        raise _gecersiz("Tarih yıl-ay-gün biçiminde olmalı.")
    gun = date.fromisoformat(deger)
    # Gün sınırı ve haftanın bitişi için üst uçta yer bırak.
    if gun > date.max - 7 * zaman.GUN:
        raise _gecersiz("Tarih desteklenen aralığın dışında.")
    return gun


@contextmanager
def _oku(state):
    depo = TakvimDeposu(state.vault)
    with state.vt.baglan() as db:
        db.execute("BEGIN")
        yield TakvimGorunumu(depo, db, zaman.simdi())


@contextmanager
def _yaz(state, oturum):
    with _kilit(state), state.vt.baglan() as db:
        oturum_kontrol(db, oturum)
        yield TakvimGorunumu(TakvimDeposu(state.vault), db, zaman.simdi())


@router.get("")
def takvimi_getir(baslangic: str, bitis: str, request: Request, oturum: Oturum):
    bas, son = _gun(baslangic), _gun(bitis)
    if not 0 <= (son - bas).days < 62:
        raise _gecersiz("Takvim aralığı en çok 62 gün olabilir.")
    with _oku(request.app.state) as takvim:
        return takvim.aralik(bas, son)


@router.get("/bugun")
def bugunu_getir(request: Request, oturum: Oturum):
    with _oku(request.app.state) as takvim:
        return takvim.bugun_ozeti()


@router.get("/ozet")
def hafta_ozeti(hafta: str, request: Request, oturum: Oturum):
    with _oku(request.app.state) as takvim:
        return takvim.hafta_ozeti(_gun(hafta))


@router.get("/ayarlar")
def ayarlari_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return ayarlar(db)


@router.put("/ayarlar")
def ayarlari_kaydet(veri: TakvimAyarlari, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        alanlar = veri.model_dump()
        # Sütun adları yalnızca sabit model alanlarından gelir.
        atamalar = ", ".join(f"{ad} = :{ad}" for ad in alanlar)
        db.execute(f"UPDATE takvim_ayari SET {atamalar} WHERE id = 1", alanlar)
        return ayarlar(db)


@router.get("/davetler")
def davetleri_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return davetler(db)


@router.post("/davetler/{id}/kapat", status_code=204)
def daveti_kapat(id: Annotated[int, Field(ge=1, le=2**63 - 1)], request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        sonuc = db.execute("UPDATE takvim_daveti SET kapandi = coalesce(kapandi, ?) WHERE id = ?",
                           (int(zaman.simdi().timestamp()), id))
        if not sonuc.rowcount:
            raise _yok()
    return Response(status_code=204)


@router.get("/calisma/aktif")
def aktif_calismayi_getir(request: Request, oturum: Oturum):
    with _oku(request.app.state) as takvim:
        return calisma.aktif(takvim.db, takvim.simdi, takvim.depo.gorevler())


@router.post("/calisma/basla")
def calismayi_baslat(veri: CalismaBaslangici, request: Request, oturum: Oturum):
    state = request.app.state
    with _kilit(state), state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        depo = TakvimDeposu(state.vault)
        gorev = None
        if veri.gorev_id is not None:
            gorev = depo.belge("gorev").ogeler.get(veri.gorev_id)
            if gorev is None:
                raise _yok()
        proje = veri.proje_id or (gorev["proje"] if gorev else None)
        return calisma.baslat(db, int(zaman.simdi().timestamp()), veri.gorev_id, proje, depo.gorevler())


@router.post("/calisma/duraklat")
def calismayi_duraklat(request: Request, oturum: Oturum):
    state = request.app.state
    depo = TakvimDeposu(state.vault)
    with state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        return calisma.duraklat(db, int(zaman.simdi().timestamp()), depo.gorevler())


@router.post("/calisma/devam")
def calismayi_devam_ettir(request: Request, oturum: Oturum):
    state = request.app.state
    depo = TakvimDeposu(state.vault)
    with state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        return calisma.devam(db, int(zaman.simdi().timestamp()), depo.gorevler())


@router.post("/calisma/bitir")
def calismayi_bitir(veri: CalismaBitisi, request: Request, oturum: Oturum):
    state = request.app.state
    depo = TakvimDeposu(state.vault)
    with state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        return calisma.bitir(db, int(zaman.simdi().timestamp()), veri.not_, depo.gorevler())


def _takvim_sohbeti(vt, oturum, harness=None):
    with vt.baglan(yaz=harness is not None) as db:
        oturum_kontrol(db, oturum)
        if satir := db.execute("SELECT * FROM sohbet WHERE ozel = 'takvim'").fetchone():
            return dict(satir)
        if harness is not None:
            return sohbet_satiri_ekle(db, None, "Takvim", harness, ozel="takvim")
    return None


@router.post("/sohbet")
async def sohbeti_ac(request: Request, oturum: Oturum):
    vt = request.app.state.vt
    sohbet = await run_in_threadpool(_takvim_sohbeti, vt, oturum)
    if sohbet is not None:
        return sohbet
    harness = await sohbet_baglantisini_dogrula(request)
    return await run_in_threadpool(_takvim_sohbeti, vt, oturum, harness)


def _onerileri_isle(takvim, veri, onayla):
    depo = takvim.depo
    if veri.tumu and veri.ogeler:
        raise _gecersiz("Tüm öneriler seçildiğinde öğe listesi boş olmalı.")
    ogeler = {(o.tur, o.id) for o in veri.ogeler}
    if veri.tumu:
        ogeler = {(tur, kimlik) for tur in DOSYALAR for kimlik, oge in depo.belge(tur).ogeler.items()
                  if oneri_mi(oge)}
    yollar = set()
    for tur, kimlik in sorted(ogeler):
        belge = depo.belge(tur)
        oge = belge.ogeler.get(kimlik)
        if oge is None:
            raise _yok()
        if not oneri_mi(oge):
            continue
        if not onayla and oge["oneri"]:
            del belge.ogeler[kimlik]
        else:
            oge["oneri"] = False
            if tur == "gorev":
                for alan in ("gun", "saat"):
                    oneri = oge[f"oneri_{alan}"]
                    if onayla and oneri is not None:
                        oge[alan] = oneri
                    oge[f"oneri_{alan}"] = None
        yollar.add(DOSYALAR[tur])
    yollar.update(depo.arsivle(takvim.bugun))
    depo.kaydet(yollar, "Öneriler onaylandı" if onayla else "Öneriler reddedildi")


@router.post("/oneriler/onayla", status_code=204)
def onerileri_onayla(veri: Oneriler, request: Request, oturum: Oturum):
    with _yaz(request.app.state, oturum) as takvim:
        _onerileri_isle(takvim, veri, True)
    return Response(status_code=204)


@router.post("/oneriler/reddet", status_code=204)
def onerileri_reddet(veri: Oneriler, request: Request, oturum: Oturum):
    with _yaz(request.app.state, oturum) as takvim:
        _onerileri_isle(takvim, veri, False)
    return Response(status_code=204)


def _alanlari_hazirla(tur, girdi, eski, bugun):
    model = MODELLER[tur]
    izinli = set(model.model_fields) - SUNUCU_ALANLARI
    if eski is None:
        izinli.discard("durum")
    if girdi.keys() - izinli:
        raise _gecersiz("Bu takvim alanı değiştirilemez.")
    alanlar = {ad: eski[ad] for ad in model.model_fields} if eski else {}
    alanlar.update(girdi)
    if girdi.get("aciklama", "") is None:
        alanlar["aciklama"] = ""
    if girdi.get("adimlar", []) is None:
        alanlar["adimlar"] = []
    if tur == "gorev":
        if eski is None:
            alanlar["durum"] = "acik"
        elif girdi.get("durum") == "tamam":
            alanlar["tamamlandi"] = bugun.isoformat()
        elif girdi.get("durum") == "acik":
            alanlar["tamamlandi"] = None
    if tur == "hedef" and alanlar.get("olcu") != "elle" and "ilerleme" not in girdi:
        alanlar["ilerleme"] = None
    try:
        oge = model.model_validate(alanlar).model_dump()
        oge["baslik"].encode("utf-8")
        oge["aciklama"].encode("utf-8")
        for adim in oge.get("adimlar", []):
            adim["metin"].encode("utf-8")
    except (ValidationError, UnicodeError) as hata:
        raise _gecersiz() from hata
    return oge


def _kapsam_gunu(tur, oge, kapsam, gun):
    if kapsam == "tumu" and gun is None:
        return None
    if kapsam != "bu" or tur != "etkinlik" or not oge["tekrar"] or gun is None:
        raise _gecersiz("Yalnızca tekrarlı bir etkinliğin günü seçilebilir.")
    if not zaman.tekrar_var(oge, _gun(gun)):
        raise _yok()
    return gun


def _oge_yaz(takvim, tur, mesaj):
    yollar = takvim.depo.arsivle(takvim.bugun)
    yollar.add(DOSYALAR[tur])
    takvim.depo.kaydet(yollar, mesaj)


def _oge_gorunumu(takvim, tur, oge):
    if tur == "gorev":
        return takvim.gorev(oge)
    if tur == "etkinlik":
        return dict(oge, tekrar_gunu=oge["tarih"])
    return takvim.hedef(oge)


def _kelime_projesini_dogrula(db, tur, oge):
    if tur == "hedef" and oge["olcu"] == "kelime" and db.execute(
        GORUNUR_PROJE + " AND p.tur = 'yazim' AND p.id = ?", (oge["proje"],)
    ).fetchone() is None:
        raise _gecersiz("Kelime hedefi için bir yazım projesi seç.")


@router.post("/gorevler/toplu")
def gorevleri_toplu_guncelle(veri: TopluGorevGirdisi, request: Request, oturum: Oturum):
    with _yaz(request.app.state, oturum) as takvim:
        belge = takvim.depo.belge("gorev")
        gorulen = set()
        guncellenecekler = []
        for satir in veri.degisiklikler:
            alanlar = satir.model_dump()
            kimlik = alanlar.pop("id")
            if kimlik in gorulen:
                raise _gecersiz("Aynı görev birden fazla kez güncellenemez.")
            gorulen.add(kimlik)
            eski = belge.ogeler.get(kimlik)
            if eski is None:
                raise _yok()
            oge = _alanlari_hazirla("gorev", alanlar, eski, takvim.bugun)
            yazan = eski["yazan"]
            if yazan == "ai" and any(oge[alan] != eski[alan] for alan in ("baslik", "aciklama")):
                yazan = "karma"
            oge.update(id=kimlik, yazan=yazan, oneri=eski["oneri"])
            guncellenecekler.append((kimlik, oge))
        for kimlik, oge in guncellenecekler:
            belge.ogeler[kimlik] = oge
        sonuc = [takvim.gorev(oge) for _, oge in guncellenecekler]
        _oge_yaz(takvim, "gorev", f"{len(guncellenecekler)} görev güncellendi")
        return sonuc


@router.post("/{dosya}", status_code=201)
def oge_ekle(dosya: Dosya, veri: dict, request: Request, oturum: Oturum):
    tur = DOSYA_TURLERI[dosya]
    with _yaz(request.app.state, oturum) as takvim:
        oge = _alanlari_hazirla(tur, veri, None, takvim.bugun)
        _kelime_projesini_dogrula(takvim.db, tur, oge)
        kimlik = takvim.depo.kimlik()
        oge.update(id=kimlik, yazan="kullanici", oneri=False)
        takvim.depo.belge(tur).ogeler[kimlik] = oge
        sonuc = _oge_gorunumu(takvim, tur, oge)
        _oge_yaz(takvim, tur, f"Öğe eklendi ({kimlik})")
        return sonuc


@router.patch("/{dosya}/{id}")
def oge_guncelle(dosya: Dosya, id: str, veri: dict, request: Request, oturum: Oturum,
                 kapsam: Literal["bu", "tumu"] = "tumu", gun: str | None = None):
    tur = DOSYA_TURLERI[dosya]
    with _yaz(request.app.state, oturum) as takvim:
        belge = takvim.depo.belge(tur)
        eski = belge.ogeler.get(id)
        if eski is None:
            raise _yok()
        tek_gun = _kapsam_gunu(tur, eski, kapsam, gun)
        temel = eski
        if tek_gun:
            temel = dict(eski, tarih=tek_gun, tekrar=None, son=None, istisna=[])
            veri = {**veri, "tekrar": None, "son": None}
        oge = _alanlari_hazirla(tur, veri, temel, takvim.bugun)
        _kelime_projesini_dogrula(takvim.db, tur, oge)
        yazan = eski["yazan"]
        if yazan == "ai" and any(oge[alan] != eski[alan] for alan in ("baslik", "aciklama")):
            yazan = "karma"
        kimlik = id
        if tek_gun:
            kimlik = takvim.depo.kimlik()
            eski["istisna"] = sorted({*eski["istisna"], tek_gun})
            belge.ek_alanlar[kimlik] = dict(belge.ek_alanlar.get(id, {}))
        oge.update(id=kimlik, yazan=yazan, oneri=eski["oneri"])
        belge.ogeler[kimlik] = oge
        sonuc = _oge_gorunumu(takvim, tur, oge)
        _oge_yaz(takvim, tur, f"Öğe düzenlendi ({kimlik})")
        return sonuc


@router.delete("/{dosya}/{id}", status_code=204)
def oge_sil(dosya: Dosya, id: str, request: Request, oturum: Oturum,
            kapsam: Literal["bu", "tumu"] = "tumu", gun: str | None = None):
    tur = DOSYA_TURLERI[dosya]
    with _yaz(request.app.state, oturum) as takvim:
        belge = takvim.depo.belge(tur)
        oge = belge.ogeler.get(id)
        if oge is None:
            raise _yok()
        if tek_gun := _kapsam_gunu(tur, oge, kapsam, gun):
            oge["istisna"] = sorted({*oge["istisna"], tek_gun})
        else:
            del belge.ogeler[id]
        _oge_yaz(takvim, tur, f"Öğe silindi ({id})")
    return Response(status_code=204)
