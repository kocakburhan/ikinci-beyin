"""Cliopatria siyasi sınırlar + etiket katmanı üreticisi.

Girdi: yerel ``cliopatria.geojson`` / ``cliopatria.geojson.zip`` yolu ya da
GitHub sürüm URL'si. Yerel girdi verildiğinde tamamen ağsız çalışır.

Çıktı katmanları (TARIH-ATLASI-SOZLESMELER.md §5):
- ``siyasi``: poligonlar — ``ad``, ``wd``, ``bas``, ``son``, ``renk`` (0–11)
  (düzeltmeden gelen belirsiz alanlarda ek ``belirsiz: true``)
- ``etiketler``: noktalar — ``ad``, ``bas``, ``son``, ``aci``, ``onem``,
  ``olcek``, ``minz``
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import math
import subprocess
import tempfile
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any

import pyproj
import yaml
from shapely.geometry import MultiPolygon, Point, Polygon, mapping, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import transform
from shapely.strtree import STRtree

from duzeltme import (
    SiyasiKayit,
    _poligon_temizle,
    admin1_geometrilerini_yukle,
    cliopatria_yili_to_astronomik,
    duzeltmeleri_uygula,
    duzeltmeleri_yukle,
)

LOG = logging.getLogger(__name__)

VARSAYILAN_GITHUB_URL = (
    "https://github.com/Seshat-Global-History-Databank/cliopatria/raw/main/"
    "cliopatria.geojson.zip"
)
ATIF_METNI = "Sınırlar: Cliopatria (Seshat), CC BY 4.0"
RENK_SAYISI = 12

_WGS84 = pyproj.CRS("EPSG:4326")
_ESIT_ALAN = pyproj.CRS("EPSG:6933")
_ALANA_CEVIR = pyproj.Transformer.from_crs(
    _WGS84, _ESIT_ALAN, always_xy=True
).transform


def sha256_dosya(yol: Path) -> str:
    """Dosyanın SHA-256 özetini onaltılık dize olarak döner."""
    ozet = hashlib.sha256()
    with yol.open("rb") as f:
        for parca in iter(lambda: f.read(1024 * 1024), b""):
            ozet.update(parca)
    return ozet.hexdigest()


def kaynagi_hazirla(
    kaynak: str, onbellek_dizini: Path
) -> tuple[Path, dict[str, str]]:
    """Yerel dosya ya da URL'den ``cliopatria.geojson`` dosyasını hazırlar.

    Döner: ``(geojson_yolu, sha256_bilgileri)``.
    """
    onbellek_dizini.mkdir(parents=True, exist_ok=True)
    ozetler: dict[str, str] = {"kaynak": kaynak}

    if kaynak.startswith(("http://", "https://")):
        hedef_zip = onbellek_dizini / "cliopatria.geojson.zip"
        LOG.info("Cliopatria indiriliyor: %s", kaynak)
        urllib.request.urlretrieve(kaynak, hedef_zip)
        ozetler["indirilen_sha256"] = sha256_dosya(hedef_zip)
        kaynak_yol = hedef_zip
    else:
        kaynak_yol = Path(kaynak)
        if not kaynak_yol.is_file():
            raise FileNotFoundError(f"Cliopatria kaynağı bulunamadı: {kaynak}")
        ozetler["girdi_sha256"] = sha256_dosya(kaynak_yol)

    if kaynak_yol.suffix.lower() == ".zip":
        with zipfile.ZipFile(kaynak_yol, "r") as zf:
            geojson_adlari = [
                n for n in zf.namelist() if n.lower().endswith(".geojson")
            ]
            if not geojson_adlari:
                raise ValueError(f"Zip içinde .geojson bulunamadı: {kaynak_yol}")
            hedef_geojson = onbellek_dizini / "cliopatria.geojson"
            with zf.open(geojson_adlari[0]) as src, hedef_geojson.open("wb") as dst:
                for parca in iter(lambda: src.read(1024 * 1024), b""):
                    dst.write(parca)
        ozetler["geojson_sha256"] = sha256_dosya(hedef_geojson)
        return hedef_geojson, ozetler

    ozetler["geojson_sha256"] = ozetler.get("girdi_sha256") or sha256_dosya(kaynak_yol)
    return kaynak_yol, ozetler


def cliopatria_oku(geojson_yolu: Path) -> list[SiyasiKayit]:
    """Cliopatria GeoJSON'undan yalnızca ``Type == POLITY`` satırlarını okur."""
    with geojson_yolu.open("r", encoding="utf-8") as f:
        veri = json.load(f)

    kayitlar: list[SiyasiKayit] = []
    atlanan_tur = 0
    atlanan_geom = 0
    for ozellik in veri.get("features", []):
        props = ozellik.get("properties") or {}
        if props.get("Type") != "POLITY":
            atlanan_tur += 1
            continue
        geom_raw = ozellik.get("geometry")
        if not geom_raw:
            atlanan_geom += 1
            continue
        geom = _poligon_temizle(shape(geom_raw))
        if geom is None:
            atlanan_geom += 1
            continue

        bas = cliopatria_yili_to_astronomik(int(props["FromYear"]))
        son = cliopatria_yili_to_astronomik(int(props["ToYear"]))
        if bas > son:
            bas, son = son, bas
        alan_ham = props.get("Area")
        alan_km2 = float(alan_ham) if alan_ham is not None else None
        kayitlar.append(
            SiyasiKayit(
                ad=str(props.get("Name") or "").strip(),
                wd=str(props.get("Wikidata") or "").strip(),
                bas=bas,
                son=son,
                geom=geom,
                alan_km2=alan_km2,
            )
        )

    LOG.info(
        "Cliopatria okundu: %d POLITY kaydı (atlanan tür: %d, boş geometri: %d)",
        len(kayitlar),
        atlanan_tur,
        atlanan_geom,
    )
    return kayitlar


def alan_km2_hesapla(geom: BaseGeometry) -> float:
    """WGS84 geometrinin EPSG:6933 eşit alan izdüşümündeki alanını (km²) döner."""
    try:
        proj = transform(_ALANA_CEVIR, geom)
        return max(0.0, proj.area / 1_000_000.0)
    except Exception:
        # Yedek: yaklaşık derece->km²
        lat = geom.centroid.y
        return max(0.0, geom.area * (111.32 ** 2) * max(0.1, math.cos(math.radians(lat))))


def renkleri_ata(
    kayitlar: list[SiyasiKayit], renk_sayisi: int = RENK_SAYISI
) -> tuple[dict[str, int], int]:
    """Her devlete (``ad``) yıllar boyunca sabit, komşularından farklı 0–11 renk atar.

    Döner: ``(devlet_renk_sozlugu, cakisan_komsu_cifti_sayisi)``.
    """
    devletler = sorted({k.ad for k in kayitlar})
    if not devletler:
        return {}, 0

    komsular: dict[str, set[str]] = {d: set() for d in devletler}
    geoms = [k.geom for k in kayitlar]
    agac = STRtree(geoms)

    # Önce hızlı bbox sorgusu, ardından ad ve yıl örtüşmesi süzgeci, en son kesin intersects
    for i, ki in enumerate(kayitlar):
        adaylar = agac.query(ki.geom)
        for j in adaylar.tolist():
            if j <= i:
                continue
            kj = kayitlar[j]
            if ki.ad == kj.ad or kj.ad in komsular[ki.ad]:
                continue
            if ki.bas > kj.son or ki.son < kj.bas:
                continue
            if ki.geom.intersects(kj.geom):
                komsular[ki.ad].add(kj.ad)
                komsular[kj.ad].add(ki.ad)

    # DSATUR açgözlü renklendirme (deterministik sıra + ad tabanlı başlangıç dengesi)
    renkler: dict[str, int] = {}
    komsu_renkleri: dict[str, set[int]] = {d: set() for d in devletler}
    derece = {d: len(komsular[d]) for d in devletler}
    atanmamis = set(devletler)

    while atanmamis:
        secilen = max(
            atanmamis,
            key=lambda d: (len(komsu_renkleri[d]), derece[d], d),
        )
        atanmamis.remove(secilen)

        kullanilan = komsu_renkleri[secilen]
        # Renkleri 0..11 arasında dengeli dağıtmak için deterministik kaydırma
        baslangic = int.from_bytes(
            hashlib.md5(secilen.encode("utf-8")).digest()[:2], "big"
        ) % renk_sayisi
        adaylar = [(baslangic + o) % renk_sayisi for o in range(renk_sayisi)]

        bulunan = next((r for r in adaylar if r not in kullanilan), None)
        if bulunan is None:
            # Tüm 12 renk doluysa en az çakışan rengi seç
            sayac = defaultdict(int)
            for komsu in komsular[secilen]:
                if komsu in renkler:
                    sayac[renkler[komsu]] += 1
            bulunan = min(adaylar, key=lambda r: sayac[r])

        renkler[secilen] = bulunan
        for komsu in komsular[secilen]:
            if komsu in atanmamis:
                komsu_renkleri[komsu].add(bulunan)

    cakisma = 0
    for d, komsu_kumesi in komsular.items():
        for k in komsu_kumesi:
            if d < k and renkler[d] == renkler[k]:
                cakisma += 1

    LOG.info(
        "Renklendirme tamam: %d devlet, %d komşuluk kenarı, %d çakışma",
        len(devletler),
        sum(len(v) for v in komsular.values()) // 2,
        cakisma,
    )
    return renkler, cakisma


def _en_buyuk_poligon(geom: BaseGeometry) -> Polygon:
    if isinstance(geom, Polygon):
        return geom
    if isinstance(geom, MultiPolygon):
        return max(geom.geoms, key=lambda p: p.area)
    poligonlar = [p for p in getattr(geom, "geoms", []) if isinstance(p, Polygon)]
    if poligonlar:
        return max(poligonlar, key=lambda p: p.area)
    raise ValueError(f"Poligon bulunamadı: {geom.geom_type}")


def _etiket_noktasi_ve_aci(poly: Polygon) -> tuple[Point, float]:
    """Poligonun kesinlikle içinde bir nokta ve uzun eksen yönü (derece) döner."""
    merkez = poly.centroid
    nokta = merkez if poly.contains(merkez) else poly.representative_point()

    cos_lat = max(0.15, math.cos(math.radians(nokta.y)))
    olcekli = transform(lambda x, y, z=None: (x * cos_lat, y), poly)
    kutu = olcekli.minimum_rotated_rectangle

    aci = 0.0
    if isinstance(kutu, Polygon):
        koord = list(kutu.exterior.coords)
        if len(koord) >= 4:
            dx1 = koord[1][0] - koord[0][0]
            dy1 = koord[1][1] - koord[0][1]
            dx2 = koord[2][0] - koord[1][0]
            dy2 = koord[2][1] - koord[1][1]
            uz1 = math.hypot(dx1, dy1)
            uz2 = math.hypot(dx2, dy2)
            uzun = max(uz1, uz2)
            kisa = max(min(uz1, uz2), 1e-9)
            if uzun / kisa >= 1.35:
                dx, dy = (dx1, dy1) if uz1 >= uz2 else (dx2, dy2)
                # Soldan sağa okunur yön
                if dx < 0:
                    dx, dy = -dx, -dy
                # MapLibre text-rotate saat yönünde pozitif
                aci_ham = -math.degrees(math.atan2(dy, dx))
                aci = max(-65.0, min(65.0, round(aci_ham, 1)))
    return nokta, aci


def _onem_olcek_minz(alan_km2: float) -> tuple[float, float, int]:
    """Alan (km²) değerinden ``onem`` (0–1), ``olcek`` ve ``minz`` türetir."""
    log_alan = math.log10(max(alan_km2, 100.0))
    onem = max(0.0, min(1.0, (log_alan - 2.0) / 5.4))
    onem = round(onem, 3)
    olcek = round(0.75 + 0.85 * onem, 2)

    if alan_km2 >= 1_500_000:
        minz = 1
    elif alan_km2 >= 400_000:
        minz = 2
    elif alan_km2 >= 100_000:
        minz = 3
    elif alan_km2 >= 25_000:
        minz = 4
    elif alan_km2 >= 5_000:
        minz = 5
    else:
        minz = 6
    return onem, olcek, minz


def etiket_ozelligi_uret(kayit: SiyasiKayit) -> dict[str, Any]:
    """Tek bir siyasi kayıt için ``etiketler`` GeoJSON nokta özelliği üretir."""
    en_buyuk = _en_buyuk_poligon(kayit.geom)
    nokta, aci = _etiket_noktasi_ve_aci(en_buyuk)
    alan = kayit.alan_km2 if kayit.alan_km2 is not None else alan_km2_hesapla(kayit.geom)
    onem, olcek, minz = _onem_olcek_minz(alan)
    return {
        "type": "Feature",
        "geometry": {
            "type": "Point",
            "coordinates": [round(nokta.x, 4), round(nokta.y, 4)],
        },
        "properties": {
            "ad": kayit.ad,
            "bas": kayit.bas,
            "son": kayit.son,
            "aci": aci,
            "onem": onem,
            "olcek": olcek,
            "minz": minz,
        },
    }


def siyasi_ozelligi_uret(kayit: SiyasiKayit, renk: int) -> dict[str, Any]:
    """Tek bir siyasi kayıt için ``siyasi`` GeoJSON özelliği üretir."""
    props: dict[str, Any] = {
        "ad": kayit.ad,
        "wd": kayit.wd,
        "bas": kayit.bas,
        "son": kayit.son,
        "renk": renk,
    }
    if kayit.belirsiz:
        props["belirsiz"] = True
    return {
        "type": "Feature",
        "geometry": mapping(kayit.geom),
        "properties": props,
    }


def ndjson_yaz(yol: Path, ozellikler: list[dict[str, Any]]) -> None:
    """GeoJSONSeq (satır başına bir Feature) yazar."""
    with yol.open("w", encoding="utf-8") as f:
        for ozellik in ozellikler:
            f.write(json.dumps(ozellik, ensure_ascii=False, separators=(",", ":")))
            f.write("\n")


def tippecanoe_calistir(
    girdi_ndjson: Path,
    cikti_pmtiles: Path,
    *,
    katman: str,
    min_zoom: int = 0,
    max_zoom: int = 8,
    ek_bayraklar: list[str] | None = None,
) -> None:
    """``tippecanoe`` ile PMTiles vektör karo arşivi üretir."""
    komut = [
        "tippecanoe",
        "-o",
        str(cikti_pmtiles),
        "--force",
        "--read-parallel",
        "-l",
        katman,
        f"-Z{min_zoom}",
        f"-z{max_zoom}",
    ]
    if ek_bayraklar:
        komut.extend(ek_bayraklar)
    komut.append(str(girdi_ndjson))
    LOG.info("Komut: %s", " ".join(komut))
    subprocess.run(komut, check=True)


VARSAYILAN_DENGELI_DILIMLER: list[tuple[int, int]] = [
    (-3399, -1),
    (0, 999),
    (1000, 1499),
    (1500, 1749),
    (1750, 1899),
    (1900, 2024),
]


def dilim_araliklari_uret(
    min_yil: int,
    max_yil: int,
    dilim_genisligi: int,
    dilim_modu: str = "dengeli",
) -> list[tuple[int, int]]:
    """Zaman dilimi aralıklarını üretir.

    - ``dilim_modu == "tek"`` -> tek arşiv ``[(min_yil, max_yil)]``
    - ``dilim_modu == "dengeli"`` -> ön deneyde doğrulanan 6 yoğunluk-dengeli dilim
    - ``dilim_genisligi > 0`` -> sabit genişlikte dilimler (ör. 500 yıl)
    """
    if dilim_modu == "tek":
        return [(min_yil, max_yil)]
    if dilim_modu == "dengeli" and dilim_genisligi <= 0:
        sonuc: list[tuple[int, int]] = []
        for a, b in VARSAYILAN_DENGELI_DILIMLER:
            if b < min_yil or a > max_yil:
                continue
            sonuc.append((max(a, min_yil), min(b, max_yil)))
        if sonuc:
            if sonuc[0][0] > min_yil:
                sonuc[0] = (min_yil, sonuc[0][1])
            if sonuc[-1][1] < max_yil:
                sonuc[-1] = (sonuc[-1][0], max_yil)
            return sonuc
        return [(min_yil, max_yil)]
    if dilim_genisligi <= 0:
        return [(min_yil, max_yil)]
    bas = (min_yil // dilim_genisligi) * dilim_genisligi
    araliklar: list[tuple[int, int]] = []
    while bas <= max_yil:
        son = bas + dilim_genisligi - 1
        araliklar.append((max(bas, min_yil), min(son, max_yil)))
        bas += dilim_genisligi
    return araliklar


def noktalari_dogrula(
    kayitlar: list[SiyasiKayit],
    noktalar: list[tuple[str, float, float]],
    yillar: list[int],
) -> list[dict[str, Any]]:
    """Verilen (ad, enlem, boylam) noktalarının belirtilen yıllarda hangi devletlere düştüğünü bulur."""
    agac = STRtree([k.geom for k in kayitlar])
    sonuclar: list[dict[str, Any]] = []
    for yer_ad, enlem, boylam in noktalar:
        pt = Point(boylam, enlem)
        aday_indeksler = agac.query(pt, predicate="intersects").tolist()
        satir: dict[str, Any] = {"yer": yer_ad, "enlem": enlem, "boylam": boylam}
        for yil in yillar:
            eslesen = sorted(
                {
                    kayitlar[idx].ad
                    for idx in aday_indeksler
                    if kayitlar[idx].bas <= yil <= kayitlar[idx].son
                    and kayitlar[idx].geom.covers(pt)
                }
            )
            satir[str(yil)] = eslesen
        sonuclar.append(satir)
    return sonuclar


def _icerik_ozetli_tasi(gecici_dosya: Path, cikti_dizini: Path, on_ek: str) -> str:
    """Dosyayı ``<on_ek>-<sha256[:12]>.pmtiles`` adıyla çıktı dizinine taşır."""
    ozet = sha256_dosya(gecici_dosya)[:12]
    hedef_ad = f"{on_ek}-{ozet}.pmtiles"
    hedef_yol = cikti_dizini / hedef_ad
    gecici_dosya.replace(hedef_yol)
    return hedef_ad


def hatti_calistir(
    *,
    kaynak: str,
    cikti_dizini: Path,
    duzeltme_yolu: Path | None = None,
    yer_koord_yolu: Path | None = None,
    admin1_yolu: Path | None = None,
    dilim_yili: int = 0,
    dilim_modu: str = "dengeli",
    max_zoom: int = 8,
    onbellek_dizini: Path | None = None,
    adres_oneki: str = "/atlas-veri/",
    zemin_adresleri: dict[str, str] | None = None,
    glifler_adresi: str = "",
    atif_metni: str = ATIF_METNI,
    ek_kaynaklar: dict[str, Any] | None = None,
    dizin_yaz: bool = True,
) -> dict[str, Any]:
    """Tam siyasi + etiketler derleme hattını çalıştırır ve ``dizin.json`` üretir."""
    cikti_dizini.mkdir(parents=True, exist_ok=True)
    onbellek = onbellek_dizini or (cikti_dizini / ".onbellek")
    geojson_yolu, kaynak_ozet = kaynagi_hazirla(kaynak, onbellek)
    kayitlar = cliopatria_oku(geojson_yolu)

    if duzeltme_yolu and duzeltme_yolu.is_file():
        duzeltmeler = duzeltmeleri_yukle(duzeltme_yolu)
        yer_koord: dict[str, tuple[float, float]] | None = None
        if yer_koord_yolu and yer_koord_yolu.is_file():
            ham_yer = yaml.safe_load(yer_koord_yolu.read_text(encoding="utf-8")) or {}
            yer_koord = {
                str(k): (float(v[0]), float(v[1])) for k, v in ham_yer.items()
            }
        bolge_geoms = None
        if admin1_yolu and admin1_yolu.is_file():
            gerekli_kodlar = {
                str(kod).strip()
                for d in duzeltmeler
                if str(d.get("durum", "")).strip() == "dogrulandi"
                for kod in ((d.get("kapsam") or {}).get("bolge") or [])
                if str(kod).strip()
            }
            if gerekli_kodlar:
                bolge_geoms = admin1_geometrilerini_yukle(
                    admin1_yolu, kodlar=gerekli_kodlar
                )
        kayitlar = duzeltmeleri_uygula(
            kayitlar,
            duzeltmeler,
            yer_koordinatlari=yer_koord,
            bolge_geometrileri=bolge_geoms,
        )

    renkler, cakisma = renkleri_ata(kayitlar)

    tek_arsiv = dilim_modu == "tek" and dilim_yili <= 0
    if tek_arsiv:
        siyasi_bayraklar = [
            "--drop-densest-as-needed",
            "--detect-shared-borders",
            "--simplification=4",
            "--no-tiny-polygon-reduction",
            "--maximum-tile-bytes=500000",
        ]
    else:
        # Dengeli/dilimli modda her karo < 300 KB; özellik düşürme gerekmez
        siyasi_bayraklar = [
            "--no-tile-size-limit",
            "--no-feature-limit",
            "--detect-shared-borders",
            "--simplification=4",
            "--no-tiny-polygon-reduction",
        ]
    etiket_bayraklar = [
        "--no-feature-limit",
        "--no-tile-size-limit",
        "-r1",
    ]

    with tempfile.TemporaryDirectory(prefix="atlas-derle-", dir=cikti_dizini) as tmp:
        tmp_yol = Path(tmp)

        # Etiket katmanı (tek PMTiles — noktalar ~2.6 MB)
        etiket_ozellikleri = [etiket_ozelligi_uret(k) for k in kayitlar]
        etiket_ndjson = tmp_yol / "etiketler.ndjson"
        ndjson_yaz(etiket_ndjson, etiket_ozellikleri)
        etiket_gecici = tmp_yol / "etiketler.pmtiles"
        tippecanoe_calistir(
            etiket_ndjson,
            etiket_gecici,
            katman="etiketler",
            min_zoom=0,
            max_zoom=max_zoom,
            ek_bayraklar=etiket_bayraklar,
        )
        etiket_ad = _icerik_ozetli_tasi(etiket_gecici, cikti_dizini, "etiketler")

        # Siyasi katman (tek ya da zaman dilimli)
        siyasi_adres = ""
        siyasi_dilimler: list[dict[str, Any]] | None = None

        if tek_arsiv:
            siyasi_ozellikleri = [
                siyasi_ozelligi_uret(k, renkler[k.ad]) for k in kayitlar
            ]
            siyasi_ndjson = tmp_yol / "siyasi.ndjson"
            ndjson_yaz(siyasi_ndjson, siyasi_ozellikleri)
            siyasi_gecici = tmp_yol / "siyasi.pmtiles"
            tippecanoe_calistir(
                siyasi_ndjson,
                siyasi_gecici,
                katman="siyasi",
                min_zoom=0,
                max_zoom=max_zoom,
                ek_bayraklar=siyasi_bayraklar,
            )
            siyasi_ad = _icerik_ozetli_tasi(siyasi_gecici, cikti_dizini, "siyasi")
            siyasi_adres = f"{adres_oneki}{siyasi_ad}"
        else:
            min_yil = min(k.bas for k in kayitlar)
            max_yil = max(k.son for k in kayitlar)
            siyasi_dilimler = []
            for d_bas, d_son in dilim_araliklari_uret(
                min_yil, max_yil, dilim_yili, dilim_modu=dilim_modu
            ):
                dilim_kayitlari = [
                    k for k in kayitlar if k.bas <= d_son and k.son >= d_bas
                ]
                if not dilim_kayitlari:
                    continue
                ozellikler = [
                    siyasi_ozelligi_uret(k, renkler[k.ad]) for k in dilim_kayitlari
                ]
                ndjson_yol = tmp_yol / f"siyasi_{d_bas}_{d_son}.ndjson"
                ndjson_yaz(ndjson_yol, ozellikler)
                pm_yol = tmp_yol / f"siyasi_{d_bas}_{d_son}.pmtiles"
                tippecanoe_calistir(
                    ndjson_yol,
                    pm_yol,
                    katman="siyasi",
                    min_zoom=0,
                    max_zoom=max_zoom,
                    ek_bayraklar=siyasi_bayraklar,
                )
                etiket_ek = f"siyasi-{d_bas}_{d_son}"
                dosya_ad = _icerik_ozetli_tasi(pm_yol, cikti_dizini, etiket_ek)
                siyasi_dilimler.append(
                    {
                        "baslangic": d_bas,
                        "bitis": d_son,
                        "adres": f"{adres_oneki}{dosya_ad}",
                    }
                )

    zemin_blok = dict(
        zemin_adresleri or {"kabartma": "", "kara": "", "sehirler": ""}
    )
    # Sürüm: çıktı dosya adlarının SHA-256 özeti
    surum_girdisi = json.dumps(
        {
            "kaynak_sha256": kaynak_ozet.get("geojson_sha256", ""),
            "siyasi": siyasi_adres,
            "siyasi_dilimler": siyasi_dilimler,
            "etiketler": f"{adres_oneki}{etiket_ad}",
            "zemin": zemin_blok,
            "glifler": glifler_adresi,
        },
        sort_keys=True,
    ).encode("utf-8")
    surum = hashlib.sha256(surum_girdisi).hexdigest()[:12]

    dizin: dict[str, Any] = {
        "surum": surum,
        "atif": atif_metni,
        "siyasi": siyasi_adres,
        "etiketler": f"{adres_oneki}{etiket_ad}",
        "zemin": zemin_blok,
        "glifler": glifler_adresi,
    }
    if siyasi_dilimler is not None:
        dizin["siyasi_dilimler"] = siyasi_dilimler

    # Kaynak meta bilgisi ayrı dosyaya (dizin.json sözleşmesini bozmamak için)
    meta_icerik: dict[str, Any] = {
        "kaynak": kaynak_ozet,
        "kayit_sayisi": len(kayitlar),
        "devlet_sayisi": len(renkler),
        "renk_cakismasi": cakisma,
        "dilim_yili": dilim_yili,
    }
    if ek_kaynaklar:
        meta_icerik["ek_kaynaklar"] = ek_kaynaklar

    if dizin_yaz:
        meta_yol = cikti_dizini / "kaynak-ozeti.json"
        meta_yol.write_text(
            json.dumps(meta_icerik, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        # dizin.json atomik olarak EN SON yazılır
        dizin_gecici = cikti_dizini / ".dizin.json.tmp"
        dizin_gecici.write_text(
            json.dumps(dizin, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        dizin_gecici.replace(cikti_dizini / "dizin.json")
    return dizin


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"
    )
    parser = argparse.ArgumentParser(
        description="Tarih Atlası siyasi sınırlar ve etiketler derleyicisi"
    )
    parser.add_argument(
        "--kaynak",
        default=VARSAYILAN_GITHUB_URL,
        help="Yerel cliopatria.geojson/.zip yolu veya GitHub URL'si",
    )
    parser.add_argument(
        "--cikti",
        required=True,
        type=Path,
        help="Çıktı dizini (PMTiles + dizin.json)",
    )
    parser.add_argument(
        "--duzeltmeler",
        type=Path,
        default=None,
        help="İsteğe bağlı sinir-duzeltmeleri.yaml yolu",
    )
    parser.add_argument(
        "--yer-koordinatlari",
        type=Path,
        default=None,
        help="İsteğe bağlı yer id -> [enlem, boylam] YAML/JSON eşlemesi",
    )
    parser.add_argument(
        "--admin1",
        type=Path,
        default=None,
        help="İsteğe bağlı Natural Earth 10m admin-1 zip/shp/geojson yolu",
    )
    parser.add_argument(
        "--dilim-modu",
        choices=("dengeli", "tek", "sabit"),
        default="dengeli",
        help="dengeli = 6 yoğunluk-dengeli dilim (varsayılan); tek = tek arşiv; sabit = --dilim-yili ile",
    )
    parser.add_argument(
        "--dilim-yili",
        type=int,
        default=0,
        help=">0 ise sabit yıllık dilim genişliği (ör. 500)",
    )
    parser.add_argument("--max-zoom", type=int, default=8)
    parser.add_argument(
        "--adres-oneki",
        default="/atlas-veri/",
        help="dizin.json içindeki adres öneki",
    )
    parser.add_argument(
        "--onbellek",
        type=Path,
        default=None,
        help="İndirilen/açılan kaynak önbellek dizini",
    )
    args = parser.parse_args(argv)

    dizin = hatti_calistir(
        kaynak=args.kaynak,
        cikti_dizini=args.cikti,
        duzeltme_yolu=args.duzeltmeler,
        yer_koord_yolu=args.yer_koordinatlari,
        admin1_yolu=args.admin1,
        dilim_yili=args.dilim_yili,
        dilim_modu=args.dilim_modu,
        max_zoom=args.max_zoom,
        onbellek_dizini=args.onbellek,
        adres_oneki=args.adres_oneki,
    )
    LOG.info("Tamamlandı. Sürüm: %s", dizin["surum"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
