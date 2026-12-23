"""Wiki önbelleğiyle aynı Git görünümünden türetilen atlas dizini."""

import logging
import re
import sqlite3
from datetime import UTC, datetime
from pathlib import PurePosixPath
from typing import Annotated, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.kaynak.depo import _YAML, ayir, json_yaz
from beyin.wiki import zaman
from beyin.wiki.metin import KIMLIK, KLASOR_TIPLERI, kirp, wiki_bol

Metin = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Enlem = Annotated[float, Field(ge=-90, le=90, strict=True)]
Boylam = Annotated[float, Field(ge=-180, le=180, strict=True)]
Koordinat = tuple[Enlem, Boylam]
HATALAR = (ValueError, TypeError, KeyError, OverflowError, RecursionError, yaml.YAMLError, Hata)


class _AtlasYAML(_YAML):
    def construct_mapping(self, node, deep=False):
        # İç içe -0044 gibi EDTF değerleri sekizlik tamsayıya dönüşmesin.
        if isinstance(node, yaml.MappingNode):
            for anahtar, deger in node.value:
                if anahtar.value == "tarih" and deger.tag == "tag:yaml.org,2002:int":
                    deger.tag = "tag:yaml.org,2002:str"
        return super().construct_mapping(node, deep)


class Durak(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    ad: Metin
    koordinat: Koordinat
    tarih: Metin
    dayanak: list[Metin] = Field(min_length=1)
    yer: Metin | None = None


class Konum(Durak):
    tur: Literal["dogum", "olum", "yonetim-merkezi", "ikamet", "siginma", "ziyaret",
                 "savas-alani", "kusatma", "kurulus", "merkez", "diger"]
    kesinlik: Literal["kesin", "yaklasik", "bolge"]
    yaricap_km: float | None = Field(None, gt=0, strict=True)


class Odak(BaseModel):
    koordinat: Koordinat
    yakinlik: float = Field(ge=2, le=10, strict=True)


class AnlatiDuragi(BaseModel):
    metin: Metin
    kayit: Metin | None = None
    yil: float = Field(strict=True, allow_inf_nan=False)
    odak: Odak


class Hedef(BaseModel):
    sayfa: Metin | None = None
    alan: Metin | None = None
    koordinat: Koordinat | None = None
    yil: float | None = Field(None, strict=True, allow_inf_nan=False)


class Soru(BaseModel):
    tip: Literal["atlas-soru"]
    id: Metin
    hedef: Hedef
    hedef_anahtari: Metin
    durum: Literal["acik", "cevaplandi", "onemsiz"]
    olusturuldu: str | int


def soru_oku(metin):
    ust, govde = ayir(metin)
    soru = Soru.model_validate(ust)
    h = soru.hedef
    if (bool(h.sayfa and h.alan) == bool(h.koordinat and h.yil is not None)
            or (h.sayfa is None) != (h.alan is None)
            or (h.koordinat is None) != (h.yil is None)):
        raise ValueError("Soru hedefi geçersiz.")
    bolumler = re.search(
        r"^##[ \t]+Soru[ \t]*\r?\n(.*?)^##[ \t]+Denenen kaynaklar[ \t]*\r?$"
        r"(.*?)(?:^##[ \t]+Cevap[ \t]*\r?$(.*)|\Z)", govde, re.MULTILINE | re.DOTALL,
    )
    if not bolumler or not bolumler[1].strip():
        raise ValueError("Soru metni eksik.")
    if re.search(r"(?m)^##[ \t]+Cevap[ \t]*\r?$", govde[:bolumler.start(2)]):
        raise ValueError("Cevap bölümü soru veya kaynaklardan önce gelemez.")
    kaynaklar = [satir.strip().removeprefix("- ").removeprefix("* ")
                 for satir in bolumler[2].splitlines() if satir.strip()]
    return {
        "id": soru.id, "ozet": kirp(bolumler[1]), "soru": bolumler[1].strip(),
        "denenen_kaynaklar": kaynaklar, "hedef": h.model_dump(mode="json"),
        "durum": soru.durum, "cevap": (bolumler[3] or "").strip() or None,
        "olusturuldu": str(soru.olusturuldu),
    }


def _zaman(metin):
    if metin.isdigit():
        return int(metin)
    tarih = datetime.fromisoformat(metin)
    if tarih.tzinfo is None:
        tarih = tarih.replace(tzinfo=UTC)
    return int(tarih.timestamp())


def _ogeler(ust, alan, model, yol):
    liste = ust.get(alan, [])
    if not isinstance(liste, list):
        kaydet(logging.WARNING, "atlas_liste_gecersiz", yol=yol, alan=alan)
        return
    for sira, ham in enumerate(liste):
        try:
            oge = model.model_validate(ham)
        except HATALAR:
            kaydet(logging.WARNING, "atlas_oge_gecersiz", yol=yol, alan=alan, sira=sira)
            continue
        yield sira, oge


def _wiki(yol, metin):
    ust = yaml.load(wiki_bol(metin)[0], Loader=_AtlasYAML)
    if not isinstance(ust, dict) or ust.get("tip") not in ("olay", "kisi", "yer", "kurum"):
        return
    for alan, model in (("konumlar", Konum), ("guzergah", Durak)):
        if alan == "guzergah" and ust["tip"] != "olay":
            continue
        for sira, oge in _ogeler(ust, alan, model, yol):
            tarih = zaman.olay({"tip": "olay", "tarih": oge.tarih}, yol)
            if tarih is None:
                continue
            ortak = (ust["id"], sira, oge.ad)
            zamanli = (*oge.koordinat, oge.tarih, tarih["baslangic_sayi"], tarih["bitis_sayi"])
            dayanak = json_yaz(oge.dayanak)
            if isinstance(oge, Konum):
                yield "atlas_konum", (*ortak, oge.yer, *zamanli, oge.tur, oge.kesinlik,
                                      oge.yaricap_km, dayanak)
            else:
                yield "atlas_guzergah", (*ortak, *zamanli, dayanak)


class Anlati(BaseModel):
    tip: Literal["anlati"]
    id: Metin
    baslik: Metin
    grup: Metin
    uyeler: list[Metin] = Field(min_length=1)


def _belge(yol, metin, onceki):
    ust, _ = ayir(metin)
    if yol.startswith("atlas/anlatilar/"):
        a = Anlati.model_validate(ust)
        duraklar = [d.model_dump() for _, d in _ogeler(ust, "duraklar", AnlatiDuragi, yol)]
        yillar = [d["yil"] for d in duraklar]
        return "atlas_anlati", (a.id, yol, a.baslik, a.grup, json_yaz(a.uyeler),
                                json_yaz(duraklar), min(yillar), max(yillar))
    s = soru_oku(metin)
    if not KIMLIK.fullmatch(s["id"]) or PurePosixPath(yol).stem != s["id"]:
        raise ValueError("Soru kimliği dosya adıyla eşleşmiyor.")
    eski = onceki.get(s["id"], {})
    return "atlas_soru", (
        s["id"], yol, ust["hedef_anahtari"], s["ozet"], s["durum"], eski.get("bildirildi"),
        _zaman(s["olusturuldu"]), eski.get("cevaplandi") if s["durum"] != "acik" else None,
    )


def guncelle(indeks, bas):
    """Çağıran kasa kilidini tutar. Dosyalar yazma işlemini açmadan önce okunur."""
    with indeks.vt.baglan() as db:
        onceki = db.execute("SELECT git_bas FROM atlas_indeks_bas").fetchone()[0]
        if onceki == bas:
            return
        sayfalar = {r[0] for r in db.execute("SELECT yol FROM wiki_sayfa")}
        sorular = {r["id"]: dict(r) for r in db.execute("SELECT * FROM atlas_soru")}
    artimli, yollar = indeks._degisen_yollar(onceki, bas)
    silinenler, belgeler, satirlar = set(), [], []
    for yol in yollar:
        dosya = PurePosixPath(yol)
        wiki = len(dosya.parts) == 3 and dosya.parts[0] == "wiki" and dosya.parts[1] in KLASOR_TIPLERI
        if wiki:
            silinenler.add(dosya.stem)
            if yol not in sayfalar:
                continue
        elif re.fullmatch(r"atlas/(?:anlatilar|sorular)/[^/]+\.md", yol):
            belgeler.append(yol)
        else:
            continue
        metin = indeks._wiki_blob(bas, yol)
        if metin is None:
            continue
        try:
            if wiki:
                satirlar.extend(_wiki(yol, metin))
            else:
                satirlar.append(_belge(yol, metin, sorular))
        except HATALAR as hata:
            kaydet(logging.WARNING, "atlas_dosya_gecersiz", yol=yol, istisna=type(hata).__name__)
    with indeks.vt.baglan(yaz=True) as db:
        for tablo, alan, anahtarlar in (
            ("atlas_konum", "sayfa_id", silinenler), ("atlas_guzergah", "sayfa_id", silinenler),
            ("atlas_anlati", "yol", belgeler), ("atlas_soru", "yol", belgeler),
        ):
            if artimli:
                db.executemany(f"DELETE FROM {tablo} WHERE {alan} = ?", ((k,) for k in anahtarlar))
            else:
                db.execute(f"DELETE FROM {tablo}")
        for tablo, veri in satirlar:
            try:
                yerler = ",".join("?" for _ in veri)
                db.execute(f"INSERT INTO {tablo} VALUES ({yerler})", veri)
            except (sqlite3.IntegrityError, OverflowError):
                kaydet(logging.WARNING, "atlas_kayit_gecersiz", tablo=tablo)
        db.execute("UPDATE atlas_indeks_bas SET git_bas = ?", (bas,))
