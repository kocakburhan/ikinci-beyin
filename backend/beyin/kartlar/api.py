import json
import logging
import sqlite3
from datetime import UTC, datetime
from sqlite3 import Connection, Row
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Path, Query, Request
from fastapi.responses import Response
from fsrs import Card, Scheduler
from pydantic import BaseModel, ConfigDict, Field

from beyin.giris import Oturum, oturum_kontrol
from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.ogrenme.haftalar import _ders_ust, _hafta_girdileri, yaklasan_sinavlar
from beyin.ogrenme.konu import konu_durumlari
from beyin.projeler import GORUNUR_PROJE, ProjeKimligi
from beyin.yazim.depo import Goruntu

from . import duzenle, secim, zamanlama
from .anki import anki_metni_uret
from .ayristir import BOS_DERS, DersKartlari, Kart, KartOnbellegi
from .cesit import gecerli_cesitler_haritasi
from .model import etkin_zamanlama

router = APIRouter()
KartKimligi = Annotated[str, Path(pattern=r"^[0-9a-f]{6}$")]
ISTEK_ID_DESENI = r"^[A-Za-z0-9-]+$"


class TekrarIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    derece: Annotated[int, Field(ge=1, le=4, strict=True)]
    sure_ms: Annotated[int, Field(ge=0, le=600_000, strict=True)] | None = None
    istek_id: Annotated[
        str, Field(min_length=8, max_length=64, pattern=ISTEK_ID_DESENI)
    ] | None = None
    beklenen_son_tekrar: Annotated[int, Field(strict=True)] | None = None


class GeriAlIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kayit_id: Annotated[int, Field(ge=1, strict=True)] | None = None


class GosterimOgesi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    proje_id: ProjeKimligi
    kart_id: Annotated[str, Field(pattern=r"^[0-9a-f]{6}$")]


class GosterimIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kartlar: Annotated[list[GosterimOgesi], Field(max_length=100)]


class KartEkleIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    soru: str
    cevap: str
    konu_id: str | None = None
    kaynak: str | None = None


class KartGuncelleIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    soru: str
    cevap: str
    beklenen_soru: str
    beklenen_cevap: str


def _onbellek(request: Request) -> KartOnbellegi:
    mevcut = getattr(request.app.state, "kart_onbellegi", None)
    if mevcut is None:
        mevcut = KartOnbellegi()
        request.app.state.kart_onbellegi = mevcut
    return mevcut


def _aktif_dersler(db: Connection) -> list[Row]:
    return db.execute(
        GORUNUR_PROJE + " AND p.tur = 'ders' AND p.arsivli = 0 ORDER BY p.guncellendi DESC, p.id"
    ).fetchall()


def _ders_bul(db: Connection, proje_id: str) -> Row:
    satir = db.execute(
        GORUNUR_PROJE + " AND p.id = ? AND p.tur = 'ders'",
        (proje_id,),
    ).fetchone()
    if satir is None:
        raise Hata(404, "proje_bulunamadi", "Ders projesi bulunamadı.")
    return satir


def _bugun_yeni_sayisi(db: Connection, gun: str) -> int:
    return db.execute(
        "SELECT COUNT(*) FROM kart_tekrar_gunlugu WHERE yerel_gun = ? AND onceki_fsrs IS NULL",
        (gun,),
    ).fetchone()[0]


def _zamanlamalar(db: Connection, proje_idleri: list[str]) -> dict[tuple[str, str], Row]:
    if not proje_idleri:
        return {}
    satirlar = db.execute(
        """
        SELECT proje_id, kart_id, fsrs, vade, durum, son_tekrar
        FROM kart_zamanlama
        WHERE proje_id IN (SELECT value FROM json_each(?))
        """,
        (json.dumps(proje_idleri),),
    ).fetchall()
    return {(s["proje_id"], s["kart_id"]): s for s in satirlar}


def _wiki_konular(db: Connection, konu_idleri: set[str]) -> dict[str, tuple[str, str]]:
    if not konu_idleri:
        return {}
    satirlar = db.execute(
        "SELECT id, baslik, yol FROM wiki_sayfa WHERE id IN (SELECT value FROM json_each(?))",
        (json.dumps(sorted(konu_idleri)),),
    ).fetchall()
    return {s["id"]: (s["baslik"], s["yol"]) for s in satirlar}


def _kayitli_kartlar(db: Connection, proje_idleri: list[str]) -> set[tuple[str, str]]:
    if not proje_idleri:
        return set()
    satirlar = db.execute(
        """
        SELECT proje_id, kart_id FROM kart_kayitli
        WHERE proje_id IN (SELECT value FROM json_each(?))
        """,
        (json.dumps(proje_idleri),),
    ).fetchall()
    return {(s["proje_id"], s["kart_id"]) for s in satirlar}


def _kart_kayitli_mi(db: Connection, proje_id: str, kart_id: str) -> bool:
    return db.execute(
        "SELECT 1 FROM kart_kayitli WHERE proje_id = ? AND kart_id = ?",
        (proje_id, kart_id),
    ).fetchone() is not None


def _kisisellestirmeyi_dene(app) -> None:
    """Yeterli yeni gözlem biriktiyse kişiselleştirme işini kuyruğa ekler (yanıttan sonra).

    Hata değerlendirmeyi etkilemez; yalnızca günlüğe yazılır.
    """
    from .isler import egitim_gerekirse_kuyruga_ekle

    try:
        egitim_gerekirse_kuyruga_ekle(app.state.vt, app.state.kuyruk)
    except Exception as hata:  # noqa: BLE001
        kaydet(logging.WARNING, "kart_modeli_kuyruk_hatasi", hata=str(hata))


def _cesit_uretimini_dene(app) -> None:
    """Aday kart varsa ve bugün çalışmadıysa soru çeşidi işini kuyruğa ekler."""
    from .isler import cesit_isi_gerekirse_kuyruga_ekle

    try:
        onbellek = getattr(app.state, "kart_onbellegi", None)
        cesit_isi_gerekirse_kuyruga_ekle(
            app.state.vt, app.state.vault, app.state.kuyruk, kart_onbellegi=onbellek
        )
    except Exception as hata:  # noqa: BLE001
        kaydet(logging.WARNING, "kart_cesidi_kuyruk_hatasi", hata=str(hata))


def _gecmis_yukle(db: Connection, proje_idleri: list[str]) -> list[secim.GecmisKaydi]:
    if not proje_idleri:
        return []
    satirlar = db.execute(
        """
        SELECT id, proje_id, kart_id, zaman, derece, yerel_gun, sure_ms
        FROM kart_tekrar_gunlugu
        WHERE proje_id IN (SELECT value FROM json_each(?))
        ORDER BY zaman, id
        """,
        (json.dumps(proje_idleri),),
    ).fetchall()
    return [
        secim.GecmisKaydi(
            id=s["id"],
            proje_id=s["proje_id"],
            kart_id=s["kart_id"],
            zaman=s["zaman"],
            derece=s["derece"],
            yerel_gun=s["yerel_gun"],
            sure_ms=s["sure_ms"],
        )
        for s in satirlar
    ]


def _gosterimler_yukle(db: Connection, proje_idleri: list[str]) -> dict[tuple[str, str], int]:
    if not proje_idleri:
        return {}
    satirlar = db.execute(
        """
        SELECT proje_id, kart_id, zaman
        FROM kart_gosterim
        WHERE proje_id IN (SELECT value FROM json_each(?))
        """,
        (json.dumps(proje_idleri),),
    ).fetchall()
    return {(s["proje_id"], s["kart_id"]): s["zaman"] for s in satirlar}


def _zamanlama_bilgisi(zamanlar: dict[tuple[str, str], Row]) -> dict[tuple[str, str], secim.ZamanlamaBilgisi]:
    return {
        anahtar: secim.ZamanlamaBilgisi(
            vade=s["vade"],
            durum=s["durum"],
            son_tekrar=s["son_tekrar"],
        )
        for anahtar, s in zamanlar.items()
    }


def _ders_haftalari_haritasi(vault, proje_idleri: list[str]) -> dict[str, list[dict]]:
    if not proje_idleri:
        return {}
    goruntu = Goruntu(vault)
    sonuc: dict[str, list[dict]] = {}
    for pid in proje_idleri:
        try:
            _, ust, _ = _ders_ust(goruntu, pid)
        except Hata as hata:
            if hata.durum in (413, 422):
                sonuc[pid] = []
                continue
            raise
        sonuc[pid] = _hafta_girdileri(ust)
    return sonuc


def _utc_iso(zaman_ts: int) -> str:
    return datetime.fromtimestamp(zaman_ts, UTC).isoformat()


def _istanbul_gun(zaman_ts: int) -> str:
    return zamanlama.yerel_gun(datetime.fromtimestamp(zaman_ts, UTC))


def _kart_gorunumu(
    kart: Kart,
    zamanlama_satiri: Row | None,
    konular: dict[str, tuple[str, str]],
    simdi,
    *,
    kayitli: bool = False,
    zamanlayici_: Scheduler | None = None,
) -> dict:
    konu = None
    if kart.konu_id is not None:
        bulunan = konular.get(kart.konu_id)
        if bulunan is not None:
            konu = {"id": kart.konu_id, "baslik": bulunan[0], "yol": bulunan[1]}
        else:
            konu = {"id": kart.konu_id, "baslik": None, "yol": None}

    fsrs_json = zamanlama_satiri["fsrs"] if zamanlama_satiri is not None else None
    durum = zamanlama_satiri["durum"] if zamanlama_satiri is not None else "yeni"
    son_tekrar = zamanlama_satiri["son_tekrar"] if zamanlama_satiri is not None else None
    return {
        "proje_id": kart.proje_id,
        "kart_id": kart.kart_id,
        "soru": kart.soru,
        "cevap": kart.cevap,
        "konu": konu,
        "kaynak": kart.kaynak,
        "durum": durum,
        "araliklar": zamanlama.aralik_onizleme(
            fsrs_json, kart.kart_id, simdi, zamanlayici_=zamanlayici_
        ),
        "son_tekrar": son_tekrar,
        "kayitli": bool(kayitli),
    }


def _tekrar_yaniti(satir: Row, *, yinelenen: bool) -> dict:
    sonraki_vade = satir["sonraki_vade"]
    return {
        "sonraki": _utc_iso(sonraki_vade),
        "aralik_saniye": sonraki_vade - satir["zaman"],
        "durum": satir["sonraki_durum"],
        "kayit_id": satir["id"],
        "sonraki_gun": _istanbul_gun(sonraki_vade),
        "yinelenen": yinelenen,
    }


def ders_sayilari(db: Connection, vault, projeler, vault_dersleri, simdi: datetime) -> dict[str, secim.DersOzetSayilari]:
    """Ekranda gerçekten gösterilecek kart sayıları; bütün sayaçlar bunu kullanır."""
    proje_idleri = [p["id"] for p in projeler]
    return secim.ozet_sayilari(
        ders_kartlari={pid: vault_dersleri.get(pid, BOS_DERS).kartlar for pid in proje_idleri},
        zamanlamalar=_zamanlama_bilgisi(_zamanlamalar(db, proje_idleri)),
        gecmis=_gecmis_yukle(db, proje_idleri),
        sinavlar=yaklasan_sinavlar(vault, projeler, zamanlama.yerel_gun(simdi)),
        haftalar=_ders_haftalari_haritasi(vault, proje_idleri),
        simdi=simdi,
    )


@router.get("/kartlar/ozet")
def kartlar_ozet(request: Request, oturum: Oturum):
    simdi = zamanlama.simdi_utc()
    gun = zamanlama.yerel_gun(simdi)
    gunluk_sinir = request.app.state.ayarlar.gunluk_yeni_kart
    vault = request.app.state.vault
    vault_dersleri = _onbellek(request).dersler(vault)

    with request.app.state.vt.baglan() as db:
        projeler = _aktif_dersler(db)
        kalan_gunluk = max(0, gunluk_sinir - _bugun_yeni_sayisi(db, gun))
        sayilar = ders_sayilari(db, vault, projeler, vault_dersleri, simdi)

    toplam_vade = 0
    toplam_ham_yeni = 0
    toplam_sonraki_vade = None
    dersler = []
    for proje in projeler:
        pid = proje["id"]
        dk: DersKartlari = vault_dersleri.get(pid, BOS_DERS)
        sayi = sayilar[pid]
        toplam_vade += sayi.vade
        toplam_ham_yeni += sayi.yeni_ham
        if sayi.sonraki_vade is not None and (
            toplam_sonraki_vade is None or sayi.sonraki_vade < toplam_sonraki_vade
        ):
            toplam_sonraki_vade = sayi.sonraki_vade
        dersler.append({
            "proje_id": pid,
            "baslik": proje["ad"],
            "vade": sayi.vade,
            "yeni": min(sayi.yeni_ham, kalan_gunluk),
            "yeni_ham": sayi.yeni_ham,
            "toplam": len(dk.kartlar),
            "gecersiz": dk.gecersiz,
            "sonraki_vade": sayi.sonraki_vade,
        })

    return {
        "vade": toplam_vade,
        "yeni": min(toplam_ham_yeni, kalan_gunluk),
        "kalan_gunluk_yeni": kalan_gunluk,
        "sonraki_vade": toplam_sonraki_vade,
        "dersler": dersler,
    }


@router.get("/kartlar/sira")
def kartlar_sira(
    request: Request,
    oturum: Oturum,
    proje_id: ProjeKimligi | None = None,
    konu_id: str | None = None,
    hafta: Annotated[int, Query(ge=1, le=60)] | None = None,
    sure_dk: Annotated[int, Query(ge=5, le=120)] | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    simdi = zamanlama.simdi_utc()
    simdi_ts = int(simdi.timestamp())
    gun = zamanlama.yerel_gun(simdi)
    gunluk_sinir = request.app.state.ayarlar.gunluk_yeni_kart
    vault = request.app.state.vault
    onbellek = _onbellek(request)
    vault_dersleri = onbellek.dersler(vault)

    with request.app.state.vt.baglan() as db:
        if proje_id is not None:
            proje = _ders_bul(db, proje_id)
            projeler = [proje] if not proje["arsivli"] else []
        else:
            projeler = _aktif_dersler(db)
        proje_idleri = [p["id"] for p in projeler]
        kalan_gunluk = max(0, gunluk_sinir - _bugun_yeni_sayisi(db, gun))
        zamanlar = _zamanlamalar(db, proje_idleri)
        gecmis = _gecmis_yukle(db, proje_idleri)
        gosterimler = _gosterimler_yukle(db, proje_idleri)
        _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)

        ders_kartlari = {pid: vault_dersleri.get(pid, BOS_DERS).kartlar for pid in proje_idleri}
        kart_haritasi = {
            (pid, kart.kart_id): kart
            for pid, kartlar in ders_kartlari.items()
            for kart in kartlar
        }
        cesitler = gecerli_cesitler_haritasi(db, proje_idleri, kart_haritasi)
        kayitlilar = _kayitli_kartlar(db, proje_idleri)

    sinavlar = yaklasan_sinavlar(vault, projeler, gun)
    haftalar = _ders_haftalari_haritasi(vault, proje_idleri)
    konu_durum_haritasi = (
        {
            k["konu"]: k["durum"]
            for k in konu_durumlari(
                request.app.state.vt,
                vault,
                proje_id,
                kart_onbellegi=onbellek,
                simdi_ts=simdi_ts,
            )
        }
        if projeler
        else {}
    )

    sonuc = secim.kart_sirasi_sec(
        ders_sirasi=proje_idleri,
        ders_kartlari=ders_kartlari,
        zamanlamalar=_zamanlama_bilgisi(zamanlar),
        gecmis=gecmis,
        sinavlar=sinavlar,
        konu_durumlari=konu_durum_haritasi,
        haftalar=haftalar,
        gosterimler=gosterimler,
        cesitler=cesitler,
        kalan_gunluk_yeni=kalan_gunluk,
        simdi=simdi,
        konu_id=konu_id,
        hafta=hafta,
        sure_dk=sure_dk,
        limit=limit,
    )

    konu_idleri = {o.kart.konu_id for o in sonuc.kartlar if o.kart.konu_id is not None}
    with request.app.state.vt.baglan() as db:
        konular = _wiki_konular(db, konu_idleri)

    gorunumler = [
        {
            **_kart_gorunumu(
                oge.kart,
                zamanlar.get((oge.kart.proje_id, oge.kart.kart_id)),
                konular,
                simdi,
                kayitli=(oge.kart.proje_id, oge.kart.kart_id) in kayitlilar,
                zamanlayici_=sch,
            ),
            "sebep": oge.sebep,
            "gosterilen_soru": oge.gosterilen_soru,
            "cesit": oge.cesit,
            "alistirma": oge.alistirma,
        }
        for oge in sonuc.kartlar
    ]

    yaklasan = None
    for proje in projeler:
        s = sinavlar.get(proje["id"])
        if s is not None and (yaklasan is None or s["kalan_gun"] < yaklasan["kalan_gun"]):
            yaklasan = {
                "proje_id": proje["id"],
                "ders": proje["ad"],
                "tur": s["tur"],
                "tarih": s["tarih"],
                "kalan_gun": s["kalan_gun"],
            }

    return {
        "kartlar": gorunumler,
        "kalan_vade": sonuc.kalan_vade,
        "kalan_yeni": sonuc.kalan_yeni,
        "yaklasan_sinav": yaklasan,
        "dinlenen": sonuc.dinlenen,
        "tahmini_dk": sonuc.tahmini_dk,
    }


@router.post("/kartlar/gosterim", status_code=204)
def kartlar_gosterim(veri: GosterimIstegi, request: Request, oturum: Oturum):
    simdi_ts = int(zamanlama.simdi_utc().timestamp())
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        if not veri.kartlar:
            return Response(status_code=204)
        proje_idleri = sorted({k.proje_id for k in veri.kartlar})
        gecerli_projeler = {
            satir[0]
            for satir in db.execute(
                GORUNUR_PROJE + " AND p.tur = 'ders' AND p.id IN (SELECT value FROM json_each(?))",
                (json.dumps(proje_idleri),),
            ).fetchall()
        }
        for oge in veri.kartlar:
            if oge.proje_id not in gecerli_projeler:
                continue
            db.execute(
                """
                INSERT INTO kart_gosterim (proje_id, kart_id, zaman)
                VALUES (?, ?, ?)
                ON CONFLICT(proje_id, kart_id) DO UPDATE SET zaman = excluded.zaman
                """,
                (oge.proje_id, oge.kart_id, simdi_ts),
            )
    return Response(status_code=204)


@router.get("/kartlar/inatci")
def kartlar_inatci(
    request: Request,
    oturum: Oturum,
    proje_id: ProjeKimligi | None = None,
):
    simdi = zamanlama.simdi_utc()
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)

    with request.app.state.vt.baglan() as db:
        if proje_id is not None:
            proje = _ders_bul(db, proje_id)
            projeler = [proje] if not proje["arsivli"] else []
        else:
            projeler = _aktif_dersler(db)
        proje_idleri = [p["id"] for p in projeler]
        if not proje_idleri:
            return {"kartlar": []}
        gecmis = _gecmis_yukle(db, proje_idleri)
        zamanlar = _zamanlamalar(db, proje_idleri)
        kayitlilar = _kayitli_kartlar(db, proje_idleri)
        _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)

        unutmalar = secim.tekrarlanan_unutmalar(gecmis)
        if not unutmalar:
            return {"kartlar": []}

        son_dereceler: dict[tuple[str, str], int] = {}
        for kayit in gecmis:
            son_dereceler[(kayit.proje_id, kayit.kart_id)] = kayit.derece

        adaylar: list[tuple[int, Kart, int]] = []
        for (pid, kid), unutma_gunu in unutmalar.items():
            kart = vault_dersleri.get(pid, BOS_DERS).harita.get(kid)
            if kart is None:
                continue
            adaylar.append((unutma_gunu, kart, son_dereceler[(pid, kid)]))

        adaylar.sort(key=lambda o: (-o[0], o[1].proje_id, o[1].kart_id))
        konu_idleri = {k.konu_id for _, k, _ in adaylar if k.konu_id is not None}
        konular = _wiki_konular(db, konu_idleri)
        kartlar = [
            {
                **_kart_gorunumu(
                    kart,
                    zamanlar.get((kart.proje_id, kart.kart_id)),
                    konular,
                    simdi,
                    kayitli=(kart.proje_id, kart.kart_id) in kayitlilar,
                    zamanlayici_=sch,
                ),
                "unutma_gunu": unutma_gunu,
                "son_derece": son_derece,
            }
            for unutma_gunu, kart, son_derece in adaylar
        ]
    return {"kartlar": kartlar}


@router.post("/kartlar/{proje_id}/{kart_id}/tekrar")
def kart_tekrar(
    proje_id: ProjeKimligi,
    kart_id: KartKimligi,
    veri: TekrarIstegi,
    request: Request,
    oturum: Oturum,
    arka_plan: BackgroundTasks,
):
    simdi = zamanlama.simdi_utc()
    simdi_ts = int(simdi.timestamp())
    gun = zamanlama.yerel_gun(simdi)
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    dk = vault_dersleri.get(proje_id, BOS_DERS)
    if kart_id not in dk.harita:
        raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        proje = db.execute(
            GORUNUR_PROJE + " AND p.id = ? AND p.tur = 'ders'",
            (proje_id,),
        ).fetchone()
        if proje is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

        if veri.istek_id is not None:
            eski = db.execute(
                "SELECT * FROM kart_tekrar_gunlugu WHERE istek_id = ?",
                (veri.istek_id,),
            ).fetchone()
            if eski is not None:
                if (
                    eski["proje_id"] != proje_id
                    or eski["kart_id"] != kart_id
                    or eski["derece"] != veri.derece
                ):
                    raise Hata(
                        409, "istek_cakismasi", "Bu istek başka bir değerlendirmeyle çakışıyor."
                    )
                return _tekrar_yaniti(eski, yinelenen=True)
            if db.execute(
                "SELECT 1 FROM kart_geri_alma "
                "WHERE json_extract(kayit, '$.istek_id') = ? LIMIT 1",
                (veri.istek_id,),
            ).fetchone() is not None:
                raise Hata(
                    409, "istek_geri_alindi", "Bu değerlendirme geri alındı; yeniden gönderilemez."
                )

        mevcut = db.execute(
            "SELECT fsrs, son_tekrar FROM kart_zamanlama WHERE proje_id = ? AND kart_id = ?",
            (proje_id, kart_id),
        ).fetchone()
        onceki_fsrs = mevcut["fsrs"] if mevcut is not None else None
        guncel_son_tekrar = mevcut["son_tekrar"] if mevcut is not None else None
        if (
            "beklenen_son_tekrar" in veri.model_fields_set
            and veri.beklenen_son_tekrar != guncel_son_tekrar
        ):
            raise Hata(409, "kart_degisti", "Bu kart başka bir yerde değerlendirildi.")

        politika, model_id, sch = etkin_zamanlama(
            db, request.app.state.ayarlar.tekrar_politikasi
        )
        yeni_kart, yeni_durum, _ = zamanlama.tekrar_uygula(
            onceki_fsrs, kart_id, veri.derece, simdi, zamanlayici_=sch
        )
        yeni_fsrs = yeni_kart.to_json()
        yeni_vade = int(yeni_kart.due.timestamp())

        db.execute(
            """
            INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(proje_id, kart_id) DO UPDATE SET
                fsrs = excluded.fsrs,
                vade = excluded.vade,
                durum = excluded.durum,
                son_tekrar = excluded.son_tekrar
            """,
            (proje_id, kart_id, yeni_fsrs, yeni_vade, yeni_durum, simdi_ts),
        )
        try:
            imlec = db.execute(
                """
                INSERT INTO kart_tekrar_gunlugu (
                    proje_id, kart_id, zaman, derece, sure_ms, onceki_fsrs, yerel_gun,
                    istek_id, politika, model_id, sonraki_vade, sonraki_durum
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    proje_id, kart_id, simdi_ts, veri.derece, veri.sure_ms, onceki_fsrs, gun,
                    veri.istek_id, politika, model_id, yeni_vade, yeni_durum,
                ),
            )
        except sqlite3.IntegrityError:
            db.execute("ROLLBACK")
            if veri.istek_id is None:
                raise
            eski = db.execute(
                "SELECT * FROM kart_tekrar_gunlugu WHERE istek_id = ?",
                (veri.istek_id,),
            ).fetchone()
            if eski is None:
                raise
            if (
                eski["proje_id"] != proje_id
                or eski["kart_id"] != kart_id
                or eski["derece"] != veri.derece
            ):
                raise Hata(
                    409, "istek_cakismasi", "Bu istek başka bir değerlendirmeyle çakışıyor."
                )
            return _tekrar_yaniti(eski, yinelenen=True)
        kayit_satiri = db.execute(
            "SELECT * FROM kart_tekrar_gunlugu WHERE id = ?",
            (imlec.lastrowid,),
        ).fetchone()
        arka_plan.add_task(_kisisellestirmeyi_dene, request.app)
        if veri.derece >= 3:
            arka_plan.add_task(_cesit_uretimini_dene, request.app)
        return _tekrar_yaniti(kayit_satiri, yinelenen=False)


@router.post("/kartlar/geri-al")
def kart_geri_al(veri: GeriAlIstegi, request: Request, oturum: Oturum):
    simdi = zamanlama.simdi_utc()
    simdi_ts = int(simdi.timestamp())
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)

    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        if veri.kayit_id is not None:
            son = db.execute(
                "SELECT * FROM kart_tekrar_gunlugu WHERE id = ?",
                (veri.kayit_id,),
            ).fetchone()
            if son is None:
                raise Hata(
                    409, "geri_alinamaz", "Bu değerlendirme artık geri alınamıyor."
                )
            _ders_bul(db, son["proje_id"])
            if db.execute(
                "SELECT 1 FROM kart_tekrar_gunlugu "
                "WHERE proje_id = ? AND kart_id = ? AND id > ? LIMIT 1",
                (son["proje_id"], son["kart_id"], son["id"]),
            ).fetchone() is not None:
                raise Hata(
                    409, "geri_alinamaz", "Bu değerlendirme artık geri alınamıyor."
                )
        else:
            son = db.execute(
                "SELECT * FROM kart_tekrar_gunlugu ORDER BY id DESC LIMIT 1"
            ).fetchone()
            if son is None:
                raise Hata(
                    409, "geri_alinacak_tekrar_yok", "Geri alınacak bir tekrar bulunamadı."
                )

        proje_id = son["proje_id"]
        kart_id = son["kart_id"]
        kayit_id = son["id"]
        dk = vault_dersleri.get(proje_id, BOS_DERS)
        kart = dk.harita.get(kart_id)

        onceki_fsrs = son["onceki_fsrs"]
        if onceki_fsrs is None:
            db.execute(
                "DELETE FROM kart_zamanlama WHERE proje_id = ? AND kart_id = ?",
                (proje_id, kart_id),
            )
            geri_satir = None
        else:
            onceki_kart = Card.from_json(onceki_fsrs)
            onceki_vade = int(onceki_kart.due.timestamp())
            onceki_durum = zamanlama.fsrs_durumu(onceki_kart)
            onceki_son_tekrar = (
                int(onceki_kart.last_review.timestamp()) if onceki_kart.last_review is not None else None
            )
            db.execute(
                """
                INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(proje_id, kart_id) DO UPDATE SET
                    fsrs = excluded.fsrs,
                    vade = excluded.vade,
                    durum = excluded.durum,
                    son_tekrar = excluded.son_tekrar
                """,
                (proje_id, kart_id, onceki_fsrs, onceki_vade, onceki_durum, onceki_son_tekrar),
            )
            geri_satir = db.execute(
                "SELECT proje_id, kart_id, fsrs, vade, durum, son_tekrar "
                "FROM kart_zamanlama WHERE proje_id = ? AND kart_id = ?",
                (proje_id, kart_id),
            ).fetchone()

        db.execute(
            """
            INSERT INTO kart_geri_alma (gunluk_id, proje_id, kart_id, kayit, zaman)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                kayit_id, proje_id, kart_id,
                json.dumps(dict(son), ensure_ascii=False), simdi_ts,
            ),
        )
        db.execute("DELETE FROM kart_tekrar_gunlugu WHERE id = ?", (kayit_id,))
        kayitli = _kart_kayitli_mi(db, proje_id, kart_id)
        if kart is not None:
            konular = _wiki_konular(db, {kart.konu_id} if kart.konu_id else set())
            _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)
            gorunum = _kart_gorunumu(
                kart, geri_satir, konular, simdi, kayitli=kayitli, zamanlayici_=sch
            )
        else:
            gorunum = None

    return {
        "kart": gorunum,
        "kayit_id": kayit_id,
        "proje_id": proje_id,
        "kart_id": kart_id,
    }


@router.get("/kartlar/son")
def kartlar_son(
    request: Request,
    oturum: Oturum,
    proje_id: ProjeKimligi | None = None,
):
    simdi = zamanlama.simdi_utc()
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    with request.app.state.vt.baglan() as db:
        if proje_id is not None:
            proje = _ders_bul(db, proje_id)
            projeler = [proje] if not proje["arsivli"] else []
        else:
            projeler = _aktif_dersler(db)
        proje_idleri = [p["id"] for p in projeler]
        if not proje_idleri:
            return {"son": None}
        son = db.execute(
            """
            SELECT g.*, p.ad AS ders_adi
            FROM kart_tekrar_gunlugu g
            JOIN proje p ON p.id = g.proje_id
            WHERE g.proje_id IN (SELECT value FROM json_each(?))
            ORDER BY g.id DESC LIMIT 1
            """,
            (json.dumps(proje_idleri),),
        ).fetchone()
        if son is None:
            return {"son": None}
        pid = son["proje_id"]
        kid = son["kart_id"]
        zaman_satiri = db.execute(
            "SELECT vade FROM kart_zamanlama WHERE proje_id = ? AND kart_id = ?",
            (pid, kid),
        ).fetchone()
        sonraki_vade = son["sonraki_vade"]
        if sonraki_vade is None:
            sonraki_vade = zaman_satiri["vade"]
        gecmis_satirlari = db.execute(
            """
            SELECT zaman, yerel_gun, derece FROM kart_tekrar_gunlugu
            WHERE proje_id = ? AND kart_id = ?
            ORDER BY id DESC LIMIT 10
            """,
            (pid, kid),
        ).fetchall()
        yeni_var = db.execute(
            "SELECT 1 FROM kart_tekrar_gunlugu "
            "WHERE proje_id = ? AND kart_id = ? AND id > ? LIMIT 1",
            (pid, kid, son["id"]),
        ).fetchone()
        ders_adi = son["ders_adi"]
        son_kayit = {
            "kayit_id": son["id"],
            "proje_id": pid,
            "kart_id": kid,
            "ders": ders_adi,
            "derece": son["derece"],
            "zaman": son["zaman"],
            "sonraki": _utc_iso(sonraki_vade),
            "sonraki_gun": _istanbul_gun(sonraki_vade),
            "gecmis": [
                {"zaman": s["zaman"], "gun": s["yerel_gun"], "derece": s["derece"]}
                for s in reversed(gecmis_satirlari)
            ],
            "geri_alinabilir": yeni_var is None,
        }
    kart = vault_dersleri.get(pid, BOS_DERS).harita.get(kid)
    son_kayit["soru"] = kart.soru if kart is not None else None
    return {"son": son_kayit}


@router.get("/kartlar/kayitli")
def kartlar_kayitli(request: Request, oturum: Oturum):
    simdi = zamanlama.simdi_utc()
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    with request.app.state.vt.baglan() as db:
        projeler = _aktif_dersler(db)
        proje_idleri = [p["id"] for p in projeler]
        if not proje_idleri:
            return {"kartlar": []}
        satirlar = db.execute(
            """
            SELECT k.proje_id, k.kart_id, k.olusturuldu, p.ad AS ders_adi
            FROM kart_kayitli k
            JOIN proje p ON p.id = k.proje_id
            WHERE k.proje_id IN (SELECT value FROM json_each(?))
            ORDER BY k.olusturuldu DESC, k.rowid DESC
            """,
            (json.dumps(proje_idleri),),
        ).fetchall()
        if not satirlar:
            return {"kartlar": []}
        zamanlar = _zamanlamalar(db, proje_idleri)
        _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)
        kartlar = []
        for satir in satirlar:
            pid = satir["proje_id"]
            kid = satir["kart_id"]
            kart = vault_dersleri.get(pid, BOS_DERS).harita.get(kid)
            gorunum = None
            if kart is not None:
                konular = _wiki_konular(db, {kart.konu_id} if kart.konu_id else set())
                gorunum = _kart_gorunumu(
                    kart, zamanlar.get((pid, kid)), konular, simdi,
                    kayitli=True, zamanlayici_=sch,
                )
            kartlar.append({
                "proje_id": pid,
                "kart_id": kid,
                "ders": satir["ders_adi"],
                "olusturuldu": satir["olusturuldu"],
                "kart": gorunum,
            })
    return {"kartlar": kartlar}


@router.put("/kartlar/{proje_id}/{kart_id}/kayit", status_code=204)
def kart_kaydet(
    proje_id: ProjeKimligi,
    kart_id: KartKimligi,
    request: Request,
    oturum: Oturum,
):
    simdi_ts = int(zamanlama.simdi_utc().timestamp())
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    if kart_id not in vault_dersleri.get(proje_id, BOS_DERS).harita:
        raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        proje = db.execute(
            GORUNUR_PROJE + " AND p.id = ? AND p.tur = 'ders'",
            (proje_id,),
        ).fetchone()
        if proje is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")
        db.execute(
            """
            INSERT INTO kart_kayitli (proje_id, kart_id, olusturuldu)
            VALUES (?, ?, ?)
            ON CONFLICT(proje_id, kart_id) DO NOTHING
            """,
            (proje_id, kart_id, simdi_ts),
        )
    return Response(status_code=204)


@router.delete("/kartlar/{proje_id}/{kart_id}/kayit", status_code=204)
def kart_kayit_sil(
    proje_id: ProjeKimligi,
    kart_id: KartKimligi,
    request: Request,
    oturum: Oturum,
):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute(
            "DELETE FROM kart_kayitli WHERE proje_id = ? AND kart_id = ?",
            (proje_id, kart_id),
        )
    return Response(status_code=204)


@router.get("/kartlar/anki")
def kartlar_anki(
    request: Request,
    oturum: Oturum,
    proje_id: ProjeKimligi,
):
    with request.app.state.vt.baglan() as db:
        proje = _ders_bul(db, proje_id)

    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    dk = vault_dersleri.get(proje_id, BOS_DERS)
    icerik = anki_metni_uret(proje_id, proje["ad"], dk.kartlar)
    return Response(
        content=icerik.encode("utf-8"),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{proje_id}-kartlar.txt"'},
    )


@router.post("/kartlar/{proje_id}", status_code=201)
def kart_ekle(
    proje_id: ProjeKimligi,
    veri: KartEkleIstegi,
    request: Request,
    oturum: Oturum,
):
    simdi = zamanlama.simdi_utc()
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        proje = _ders_bul(db, proje_id)
        if proje["arsivli"]:
            raise Hata(409, "proje_arsivli", "Arşivli derse kart eklenemez.")
        kullanilan = {
            satir[0]
            for satir in db.execute(
                "SELECT kart_id FROM kart_zamanlama WHERE proje_id = ?",
                (proje_id,),
            ).fetchall()
        }

    kart = duzenle.kart_ekle(
        request.app.state.vault,
        proje_id,
        veri.soru,
        veri.cevap,
        konu_id=veri.konu_id,
        kaynak=veri.kaynak,
        kullanilan_idler=kullanilan,
    )
    with request.app.state.vt.baglan() as db:
        konular = _wiki_konular(db, {kart.konu_id} if kart.konu_id else set())
        _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)
        return _kart_gorunumu(kart, None, konular, simdi, kayitli=False, zamanlayici_=sch)


@router.put("/kartlar/{proje_id}/{kart_id}")
def kart_guncelle(
    proje_id: ProjeKimligi,
    kart_id: KartKimligi,
    veri: KartGuncelleIstegi,
    request: Request,
    oturum: Oturum,
):
    simdi = zamanlama.simdi_utc()
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        proje = _ders_bul(db, proje_id)
        if proje["arsivli"]:
            raise Hata(409, "proje_arsivli", "Arşivli dersin kartları değiştirilemez.")

    kart = duzenle.kart_guncelle(
        request.app.state.vault,
        proje_id,
        kart_id,
        veri.soru,
        veri.cevap,
        veri.beklenen_soru,
        veri.beklenen_cevap,
    )
    with request.app.state.vt.baglan() as db:
        zaman_satiri = db.execute(
            "SELECT fsrs, vade, durum, son_tekrar FROM kart_zamanlama "
            "WHERE proje_id = ? AND kart_id = ?",
            (proje_id, kart_id),
        ).fetchone()
        konular = _wiki_konular(db, {kart.konu_id} if kart.konu_id else set())
        kayitli = _kart_kayitli_mi(db, proje_id, kart_id)
        _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)
        return _kart_gorunumu(
            kart, zaman_satiri, konular, simdi, kayitli=kayitli, zamanlayici_=sch
        )


@router.delete("/kartlar/{proje_id}/{kart_id}", status_code=204)
def kart_sil(
    proje_id: ProjeKimligi,
    kart_id: KartKimligi,
    request: Request,
    oturum: Oturum,
):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        proje = _ders_bul(db, proje_id)
        if proje["arsivli"]:
            raise Hata(409, "proje_arsivli", "Arşivli dersin kartları silinemez.")

    duzenle.kart_sil(request.app.state.vault, proje_id, kart_id)
    return Response(status_code=204)


@router.get("/kartlar/{proje_id}/{kart_id}")
def kart_getir(
    proje_id: ProjeKimligi,
    kart_id: KartKimligi,
    request: Request,
    oturum: Oturum,
):
    simdi = zamanlama.simdi_utc()
    vault_dersleri = _onbellek(request).dersler(request.app.state.vault)
    kart = vault_dersleri.get(proje_id, BOS_DERS).harita.get(kart_id)
    if kart is None:
        raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")
    with request.app.state.vt.baglan() as db:
        proje = db.execute(
            GORUNUR_PROJE + " AND p.id = ? AND p.tur = 'ders'",
            (proje_id,),
        ).fetchone()
        if proje is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")
        zaman_satiri = db.execute(
            "SELECT fsrs, vade, durum, son_tekrar FROM kart_zamanlama "
            "WHERE proje_id = ? AND kart_id = ?",
            (proje_id, kart_id),
        ).fetchone()
        konular = _wiki_konular(db, {kart.konu_id} if kart.konu_id else set())
        kayitli = _kart_kayitli_mi(db, proje_id, kart_id)
        _, _, sch = etkin_zamanlama(db, request.app.state.ayarlar.tekrar_politikasi)
        gorunum = _kart_gorunumu(
            kart, zaman_satiri, konular, simdi, kayitli=kayitli, zamanlayici_=sch
        )
    return gorunum
