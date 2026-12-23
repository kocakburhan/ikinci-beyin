import json
import math
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import APIRouter, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from beyin.arama.normallestir import arama_bicimi
from beyin.giris import Oturum
from beyin.http import Hata
from beyin.kaynak.indeks import Indeks
from beyin.projeler import ProjeKimligi

from . import onbellek, zaman
from .gelen import router as gelen_router
from .metin import ALFABE, KIMLIK, ozet_basliklarini_coz, turkce_sira, wiki_bol

WikiTipi = Literal["kisi", "olay", "yer", "kurum", "kavram", "donem", "tartisma"]
WikiDurumu = Literal["taslak", "onayli", "eskimis"]
WikiKimligi = Annotated[str, StringConstraints(max_length=255, pattern=f"^{KIMLIK.pattern}$")]
Arama = Annotated[str, Query(max_length=400)]
TarihSiniri = Annotated[str, Query(max_length=16)]
OZET_ALANLARI = ("id", "tip", "yol", "baslik", "ozet", "durum", "guncellendi")

ORTAK_SUZME = """
    (? IS NULL OR s.tip = ?)
    AND (? = '' OR EXISTS (SELECT 1 FROM json_each(s.arama) WHERE instr(value, ?) = 1))
    AND (? IS NULL OR EXISTS (
        SELECT 1 FROM json_each(s.citekeyler) c
        JOIN kaynak k ON k.citekey = c.value
        JOIN json_each(k.kunye, '$.alanlar') a ON a.value = ?
    ))
"""


def _indeks(app):
    return Indeks(app.state.vt, app.state.vault)


@asynccontextmanager
async def _yasam(app):
    await run_in_threadpool(onbellek.baslat, _indeks(app))
    yield


router = APIRouter(lifespan=_yasam)
router.include_router(gelen_router)


class BaglantiHedefleri(BaseModel):
    model_config = ConfigDict(extra="forbid")
    idler: list[Annotated[str, StringConstraints(max_length=255)]] = Field(max_length=500)


def _suzme(tip, q, proje_id):
    aranan = arama_bicimi(q or "")
    return tip, tip, aranan, aranan, proje_id, proje_id


def _ozet(satir):
    return {
        **{alan: satir[alan] for alan in OZET_ALANLARI},
        "esanlamlar": json.loads(satir["esanlamlar"]),
        "kaynak_sayisi": len(json.loads(satir["citekeyler"])),
    }


def _olay(satir):
    if satir["zaman"] is None:
        return None
    return {
        **{alan: satir[alan] for alan in ("id", "tip", "yol", "baslik", "ozet")},
        **json.loads(satir["zaman"]),
    }


def _harf_dogrula(harf):
    if harf is None:
        return None
    harf, anahtar = turkce_sira(harf)
    if not harf or harf not in ALFABE or len(anahtar) != 1:
        raise Hata(422, "gecersiz_harf", "Türkçe alfabeden bir harf seçin.")
    return harf


def _harita_ozeti(satir, mevcut_idler, donem_idler):
    sayfa_id = satir["id"]
    baglantilar = list(dict.fromkeys(
        hedef for hedef in json.loads(satir["baglantilar"])
        if hedef != sayfa_id and hedef in mevcut_idler
    ))
    frontmatter = json.loads(satir["frontmatter"])
    ham_donemler = frontmatter.get("donemler") if isinstance(frontmatter, dict) else None
    donemler = list(dict.fromkeys(
        donem for donem in (ham_donemler if isinstance(ham_donemler, list) else [])
        if isinstance(donem, str) and donem in donem_idler
    ))
    return {
        **_ozet(satir),
        "harf": satir["harf"],
        "baglantilar": baglantilar,
        "donemler": donemler,
    }


def _yil(deger):
    return None if deger is None else math.floor(deger)


def _donem_listesi(satirlar):
    sonuc = []
    for satir in satirlar:
        frontmatter = json.loads(satir["frontmatter"])
        ust = frontmatter.get("ust_donem") if isinstance(frontmatter, dict) else None
        sonuc.append({
            "id": satir["id"],
            "baslik": satir["baslik"],
            "baslangic": _yil(satir["baslangic_sayi"]),
            # Bitişi yazılmamış dönem (ör. "Soğuk Savaş sonrası") süren dönemdir; dizin bitişi
            # başlangıç yılına eşitler, haritaya açık uçlu verilir.
            "bitis": _yil(satir["bitis_sayi"]) if isinstance(frontmatter, dict)
            and frontmatter.get("bitis") not in (None, "") else None,
            "ust_donem": ust if isinstance(ust, str) else None,
        })
    return sorted(sonuc, key=lambda d: (
        d["baslangic"] is None, d["baslangic"] if d["baslangic"] is not None else 0, d["id"],
    ))


@router.get("/wiki")
def wiki_listesi(
    request: Request, oturum: Oturum, tip: WikiTipi | None = None, q: Arama | None = None,
    harf: Annotated[str | None, Query(min_length=1, max_length=3)] = None,
    proje_id: ProjeKimligi | None = None, durum: WikiDurumu | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50, once: WikiKimligi | None = None,
):
    harf = _harf_dogrula(harf)
    with request.app.state.vt.baglan() as db:
        db.execute("BEGIN")
        sira = ""
        if once is not None:
            imlec = db.execute("SELECT sira FROM wiki_sayfa WHERE id = ?", (once,)).fetchone()
            if imlec is None:
                raise Hata(422, "gecersiz_imlec", "Sonraki sayfayı açmak için listeyi yenileyin.")
            sira = imlec["sira"]
        satirlar = db.execute(f"""
            SELECT s.id, s.tip, s.yol, s.baslik, s.ozet, s.durum, s.guncellendi,
                   s.esanlamlar, s.citekeyler
            FROM wiki_sayfa s WHERE {ORTAK_SUZME}
              AND (? IS NULL OR s.harf = ?) AND (? IS NULL OR s.durum = ?)
              AND (? IS NULL OR (s.sira, s.id) > (?, ?))
            ORDER BY s.sira, s.id LIMIT ?
        """, (*_suzme(tip, q, proje_id), harf, harf, durum, durum, once, sira, once, limit + 1)).fetchall()
        sayfalar = ozet_basliklarini_coz(db, [_ozet(satir) for satir in satirlar[:limit]])
    return {"sayfalar": sayfalar, "sonraki_once": sayfalar[-1]["id"] if len(satirlar) > limit else None}


@router.get("/wiki/harita")
def wiki_harita(
    request: Request, oturum: Oturum, tip: WikiTipi | None = None, q: Arama | None = None,
    harf: Annotated[str | None, Query(min_length=1, max_length=3)] = None,
    proje_id: ProjeKimligi | None = None, durum: WikiDurumu | None = None,
):
    harf = _harf_dogrula(harf)
    with request.app.state.vt.baglan() as db:
        db.execute("BEGIN")
        satirlar = db.execute(f"""
            SELECT s.id, s.tip, s.yol, s.baslik, s.ozet, s.durum, s.guncellendi,
                   s.esanlamlar, s.citekeyler, s.harf, s.baglantilar, s.frontmatter
            FROM wiki_sayfa s WHERE {ORTAK_SUZME}
              AND (? IS NULL OR s.harf = ?) AND (? IS NULL OR s.durum = ?)
            ORDER BY s.sira, s.id
        """, (*_suzme(tip, q, proje_id), harf, harf, durum, durum)).fetchall()
        tum_satirlar = db.execute("""
            SELECT id, tip, baslik, baslangic_sayi, bitis_sayi, frontmatter FROM wiki_sayfa
        """).fetchall()
        donem_satirlari = [satir for satir in tum_satirlar if satir["tip"] == "donem"]
        donem_idler = {satir["id"] for satir in donem_satirlari}
        mevcut_idler = {satir["id"] for satir in tum_satirlar}
        sayfalar = ozet_basliklarini_coz(db, [
            _harita_ozeti(satir, mevcut_idler, donem_idler) for satir in satirlar
        ])
        donem_listesi = _donem_listesi(donem_satirlari)
    return {"sayfalar": sayfalar, "donem_listesi": donem_listesi}


def _kaynaklar(db, citekeyler):
    satirlar = db.execute("""
        SELECT k.citekey, k.kunye
        FROM json_each(?) c JOIN kaynak k ON k.citekey = c.value
        ORDER BY c.key
    """, (citekeyler,)).fetchall()
    sonuc = []
    for satir in satirlar:
        kunye = json.loads(satir["kunye"])
        sonuc.append({"citekey": satir["citekey"], "baslik": kunye.get("baslik"),
                      "yazarlar": kunye.get("yazarlar") or [], "yil": kunye.get("yil")})
    return sonuc


@router.get("/wiki/sayfa")
def wiki_sayfa(yol: Annotated[str, Query(max_length=1024)], request: Request, oturum: Oturum):
    indeks = _indeks(request.app)
    if not yol.startswith("wiki/") or not yol.endswith(".md"):
        raise Hata(400, "gecersiz_yol", "Bir ansiklopedi sayfası yolu seçin.")
    indeks.vault.yol(yol)
    with indeks.vt.baglan() as db:
        db.execute("BEGIN")
        satir = db.execute("SELECT * FROM wiki_sayfa WHERE yol = ?", (yol,)).fetchone()
        if satir is None:
            raise Hata(404, "wiki_sayfa_bulunamadi", "Ansiklopedi sayfası bulunamadı.")
        bas = db.execute("SELECT git_bas FROM wiki_onbellek_bas").fetchone()[0]
        geri = db.execute("""
            SELECT id, baslik, tip, yol FROM wiki_sayfa s
            WHERE EXISTS (SELECT 1 FROM json_each(s.baglantilar) WHERE value = ?)
            ORDER BY s.sira, s.id
        """, (satir["id"],)).fetchall()
        ileri = db.execute("""
            SELECT s.id, s.baslik, s.tip, s.yol FROM json_each(?) b
            JOIN wiki_sayfa s ON s.id = b.value ORDER BY b.key
        """, (satir["baglantilar"],)).fetchall()
        kaynaklar = _kaynaklar(db, satir["citekeyler"])
        ozet_kaydi = ozet_basliklarini_coz(db, [_ozet(satir)])[0]
        olay = _olay(satir)
        if olay:
            olay["ozet"] = ozet_kaydi["ozet"]
    metin = indeks._wiki_blob(bas, yol)
    if metin is None:
        raise Hata(404, "wiki_sayfa_bulunamadi", "Ansiklopedi sayfası bulunamadı.")
    _, govde = wiki_bol(metin)
    return {**ozet_kaydi, "frontmatter": json.loads(satir["frontmatter"]), "govde": govde,
            "geri_baglantilar": [dict(s) for s in geri], "baglantilar": [dict(s) for s in ileri],
            "kaynaklar": kaynaklar, "zaman_olaylari": [olay] if olay else []}


@router.post("/wiki/var")
def wiki_var(veri: BaglantiHedefleri, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        satirlar = db.execute("""
            SELECT s.id, s.yol FROM wiki_sayfa s
            WHERE s.id IN (SELECT value FROM json_each(?))
        """, (json.dumps(veri.idler),))
        yollar = {s["id"]: s["yol"] for s in satirlar}
    return {"sayfalar": {id: yollar.get(id) for id in veri.idler}}


@router.get("/zaman")
def zaman_listesi(
    request: Request, oturum: Oturum, baslangic: TarihSiniri | None = None,
    bitis: TarihSiniri | None = None, tip: WikiTipi | None = None, q: Arama | None = None,
    proje_id: ProjeKimligi | None = None, serit: WikiTipi | None = None,
):
    try:
        ilk = zaman.sinir(baslangic) if baslangic is not None else None
        son = zaman.sinir(bitis, bitis=True) if bitis is not None else None
        if ilk is not None and son is not None and ilk > son:
            raise ValueError
    except ValueError as hata:
        raise Hata(422, "gecersiz_tarih", "Zaman çizelgesi için geçerli bir tarih aralığı seçin.") from hata
    with request.app.state.vt.baglan() as db:
        satirlar = db.execute(f"""
            SELECT s.id, s.tip, s.yol, s.baslik, s.ozet, s.zaman
            FROM wiki_sayfa s WHERE {ORTAK_SUZME}
              AND s.zaman IS NOT NULL AND (? IS NULL OR s.tip = ?)
              AND (? IS NULL OR s.bitis_sayi >= ?) AND (? IS NULL OR s.baslangic_sayi <= ?)
            ORDER BY s.baslangic_sayi, s.bitis_sayi, s.sira, s.id
        """, (*_suzme(tip, q, proje_id), serit, serit, ilk, ilk, son, son)).fetchall()
        return ozet_basliklarini_coz(db, [_olay(satir) for satir in satirlar])
