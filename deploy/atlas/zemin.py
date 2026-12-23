"""Tarih Atlası fiziki zemin ve şehirler üreticisi (TARIH-ATLASI-SOZLESMELER.md §5).

Tüm zemin kaynakları Natural Earth (kamu malı, https://www.naturalearthdata.com/about/terms-of-use/):
- Kabartma (`zemin.kabartma`): 10m Shaded Relief (`SR_HR.zip`) -> z0-z6 WebP raster PMTiles
- Kara ve su (`zemin.kara`): 50m (z0-z4) + 10m (z5-z8) land, lakes, rivers_lake_centerlines
  -> tek vektör PMTiles (`kara`, `gol`, `nehir`)
- Şehirler (`zemin.sehirler`): 10m Populated Places (`ne_10m_populated_places.zip`)
  -> vektör PMTiles (`sehirler`: `ad`, `ad_tr`?, `wd`, `geonames`?, `nufus`, `minz`)
- Admin-1: 10m Admin 1 States, Provinces (`ne_10m_admin_1_states_provinces.zip`)
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import sqlite3
import subprocess
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

from PIL import Image

from siyasi import ndjson_yaz, sha256_dosya, tippecanoe_calistir

LOG = logging.getLogger(__name__)

NATURAL_EARTH_LISANS_URL = "https://www.naturalearthdata.com/about/terms-of-use/"
NATURAL_EARTH_LISANS = "Public Domain (Natural Earth)"

NATURAL_EARTH_KAYNAKLARI: dict[str, dict[str, str]] = {
    "kabartma_sr_hr": {
        "dosya": "SR_HR.zip",
        "url": "https://naciscdn.org/naturalearth/10m/raster/SR_HR.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "kara_50m": {
        "dosya": "ne_50m_land.zip",
        "url": "https://naciscdn.org/naturalearth/50m/physical/ne_50m_land.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "kara_10m": {
        "dosya": "ne_10m_land.zip",
        "url": "https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "gol_50m": {
        "dosya": "ne_50m_lakes.zip",
        "url": "https://naciscdn.org/naturalearth/50m/physical/ne_50m_lakes.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "gol_10m": {
        "dosya": "ne_10m_lakes.zip",
        "url": "https://naciscdn.org/naturalearth/10m/physical/ne_10m_lakes.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "nehir_50m": {
        "dosya": "ne_50m_rivers_lake_centerlines.zip",
        "url": "https://naciscdn.org/naturalearth/50m/physical/ne_50m_rivers_lake_centerlines.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "nehir_10m": {
        "dosya": "ne_10m_rivers_lake_centerlines.zip",
        "url": "https://naciscdn.org/naturalearth/10m/physical/ne_10m_rivers_lake_centerlines.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "sehirler_10m": {
        "dosya": "ne_10m_populated_places.zip",
        "url": "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_populated_places.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
    "admin1_10m": {
        "dosya": "ne_10m_admin_1_states_provinces.zip",
        "url": "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_1_states_provinces.zip",
        "lisans": NATURAL_EARTH_LISANS,
        "lisans_url": NATURAL_EARTH_LISANS_URL,
    },
}

_WEBMERCATOR_SINIR = 20037508.342789244


def kaynak_temin_et(
    anahtar: str,
    *,
    kaynak_tanimlari: dict[str, dict[str, str]] | None = None,
    yerel_dizin: Path | None = None,
    onbellek_dizini: Path,
    agsiz: bool = False,
) -> tuple[Path, dict[str, Any]]:
    """Yerel dizinden, önbellekten ya da ağdan veri dosyasını temin eder ve SHA-256 hesaplar."""
    tanimlar = kaynak_tanimlari or NATURAL_EARTH_KAYNAKLARI
    tanim = tanimlar[anahtar]
    dosya_adi = tanim["dosya"]
    url = tanim["url"]

    onbellek_dizini.mkdir(parents=True, exist_ok=True)
    yerel_aday = (yerel_dizin / dosya_adi) if yerel_dizin else None
    onbellek_aday = onbellek_dizini / dosya_adi

    if yerel_aday and yerel_aday.is_file():
        secilen = yerel_aday
        kaynak_turu = "yerel"
    elif onbellek_aday.is_file():
        secilen = onbellek_aday
        kaynak_turu = "onbellek"
    elif agsiz:
        raise FileNotFoundError(
            f"Ağsız modda gerekli kaynak bulunamadı: {dosya_adi} "
            f"(aranan: {yerel_aday}, {onbellek_aday})"
        )
    else:
        LOG.info("İndiriliyor [%s]: %s", anahtar, url)
        gecici = onbellek_dizini / f".{dosya_adi}.tmp"
        urllib.request.urlretrieve(url, gecici)
        gecici.replace(onbellek_aday)
        secilen = onbellek_aday
        kaynak_turu = "indirilen"

    ozet = {
        "dosya": dosya_adi,
        "url": url,
        "lisans": tanim["lisans"],
        "lisans_url": tanim["lisans_url"],
        "kaynak_turu": kaynak_turu,
        "boyut_bayt": secilen.stat().st_size,
        "sha256": sha256_dosya(secilen),
    }
    return secilen, ozet


def _icerik_ozetli_tasi(gecici_dosya: Path, cikti_dizini: Path, on_ek: str) -> str:
    ozet = sha256_dosya(gecici_dosya)[:12]
    hedef_ad = f"{on_ek}-{ozet}.pmtiles"
    hedef_yol = cikti_dizini / hedef_ad
    gecici_dosya.replace(hedef_yol)
    return hedef_ad


def _ogr_ozellikleri_oku(kaynak_yolu: Path) -> list[dict[str, Any]]:
    """Shapefile/zip/geojson kaynağını ``ogr2ogr`` ile GeoJSON Feature listesi olarak okur."""
    ogr_girdi = (
        f"/vsizip/{kaynak_yolu}"
        if kaynak_yolu.suffix.lower() == ".zip"
        else str(kaynak_yolu)
    )
    komut = ["ogr2ogr", "-f", "GeoJSONSeq", "/vsistdout/", ogr_girdi]
    proc = subprocess.run(
        komut,
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    ozellikler: list[dict[str, Any]] = []
    for satir in proc.stdout.splitlines():
        satir = satir.strip().lstrip("\x1e")
        if not satir:
            continue
        ozellikler.append(json.loads(satir))
    return ozellikler


def _temiz_metin(deger: Any) -> str:
    if deger is None:
        return ""
    metin = str(deger).strip()
    if metin.lower() in {"null", "none", "-99", "-99.0"}:
        return ""
    return metin


def _temiz_int(deger: Any) -> int | None:
    if deger is None or isinstance(deger, bool):
        return None
    try:
        sayi = int(round(float(deger)))
    except (TypeError, ValueError):
        return None
    if sayi < 0:
        return None
    return sayi


def sehir_minz_hesapla(nufus: int) -> int:
    """Nüfusa göre şehir etiketinin görünmeye başlayacağı ``minz`` değerini hesaplar."""
    if nufus >= 3_000_000:
        return 2
    if nufus >= 1_000_000:
        return 3
    if nufus >= 300_000:
        return 4
    if nufus >= 100_000:
        return 5
    if nufus >= 30_000:
        return 6
    return 7


def sehir_ozelligi_uret(
    props: dict[str, Any], geom_json: dict[str, Any]
) -> dict[str, Any] | None:
    """Natural Earth Populated Places kaydını sözleşmeye uygun ``sehirler`` özelliğine çevirir.

    Özellikler (TARIH-ATLASI-SOZLESMELER.md §5):
    - ``ad``: kaynak adı (`NAME`)
    - ``ad_tr``: yalnızca kaynakta (`NAME_TR`) varsa eklenir (uydurma yok)
    - ``wd``: Wikidata Q-kimliği (`WIKIDATAID`, yoksa ``""``)
    - ``geonames``: pozitif tam sayı GeoNames kimliği (`GEONAMESID`, yoksa alan eklenmez)
    - ``nufus``: nüfus (`POP_MAX`, yoksa 0)
    - ``minz``: nüfusa göre yakınlık eşiği
    """
    if not geom_json:
        return None
    ad = _temiz_metin(props.get("NAME") or props.get("name"))
    if not ad:
        return None

    ad_tr = _temiz_metin(props.get("NAME_TR") or props.get("name_tr"))
    wd = _temiz_metin(props.get("WIKIDATAID") or props.get("wikidataid"))
    geonames = _temiz_int(props.get("GEONAMESID") or props.get("geonamesid"))
    if geonames == 0:
        geonames = None
    nufus = _temiz_int(props.get("POP_MAX") or props.get("pop_max")) or 0
    minz = sehir_minz_hesapla(nufus)

    cikti_props: dict[str, Any] = {
        "ad": ad,
        "wd": wd,
        "nufus": nufus,
        "minz": minz,
    }
    if ad_tr:
        cikti_props["ad_tr"] = ad_tr
    if geonames is not None:
        cikti_props["geonames"] = geonames

    return {
        "type": "Feature",
        "geometry": geom_json,
        "properties": cikti_props,
    }


def sehirler_uret(
    kaynak_yolu: Path,
    cikti_dizini: Path,
    *,
    max_zoom: int = 8,
) -> dict[str, Any]:
    """Natural Earth populated places -> ``sehirler-<ozet>.pmtiles`` üretir."""
    cikti_dizini.mkdir(parents=True, exist_ok=True)
    ham_ozellikler = _ogr_ozellikleri_oku(kaynak_yolu)

    sehir_ozellikleri: list[dict[str, Any]] = []
    ad_tr_sayisi = 0
    wd_sayisi = 0
    gn_sayisi = 0
    for oz in ham_ozellikler:
        donusmus = sehir_ozelligi_uret(
            oz.get("properties") or {}, oz.get("geometry") or {}
        )
        if donusmus is None:
            continue
        p = donusmus["properties"]
        if "ad_tr" in p:
            ad_tr_sayisi += 1
        if p.get("wd"):
            wd_sayisi += 1
        if "geonames" in p:
            gn_sayisi += 1
        sehir_ozellikleri.append(donusmus)

    with tempfile.TemporaryDirectory(prefix="atlas-sehir-", dir=cikti_dizini) as tmp:
        tmp_yol = Path(tmp)
        ndjson_yol = tmp_yol / "sehirler.ndjson"
        ndjson_yaz(ndjson_yol, sehir_ozellikleri)
        pm_gecici = tmp_yol / "sehirler.pmtiles"
        tippecanoe_calistir(
            ndjson_yol,
            pm_gecici,
            katman="sehirler",
            min_zoom=0,
            max_zoom=max_zoom,
            ek_bayraklar=[
                "--no-feature-limit",
                "--no-tile-size-limit",
                "-r1",
            ],
        )
        dosya_ad = _icerik_ozetli_tasi(pm_gecici, cikti_dizini, "sehirler")

    boyut = (cikti_dizini / dosya_ad).stat().st_size
    LOG.info(
        "Şehirler üretildi: %s (%d şehir, ad_tr=%d, wd=%d, geonames=%d, %.2f MB)",
        dosya_ad,
        len(sehir_ozellikleri),
        ad_tr_sayisi,
        wd_sayisi,
        gn_sayisi,
        boyut / (1024 * 1024),
    )
    return {
        "dosya": dosya_ad,
        "boyut_bayt": boyut,
        "sehir_sayisi": len(sehir_ozellikleri),
        "ad_tr_sayisi": ad_tr_sayisi,
        "wd_sayisi": wd_sayisi,
        "geonames_sayisi": gn_sayisi,
    }


def _su_ozelligi_uret(
    oz: dict[str, Any],
    *,
    katman: str,
    minzoom: int,
    maxzoom: int,
    ad_zorunlu_degil: bool = True,
) -> dict[str, Any] | None:
    geom = oz.get("geometry")
    if not geom:
        return None
    props = oz.get("properties") or {}
    cikti_props: dict[str, Any] = {}
    if katman in {"gol", "nehir"}:
        ad = _temiz_metin(props.get("name") or props.get("NAME") or props.get("name_en"))
        ad_tr = _temiz_metin(props.get("name_tr") or props.get("NAME_TR"))
        olcek = _temiz_int(props.get("scalerank") or props.get("SCALERANK"))
        if ad:
            cikti_props["ad"] = ad
        elif not ad_zorunlu_degil:
            cikti_props["ad"] = ""
        if ad_tr:
            cikti_props["ad_tr"] = ad_tr
        cikti_props["olcek"] = olcek if olcek is not None else 0

    return {
        "type": "Feature",
        "tippecanoe": {
            "layer": katman,
            "minzoom": minzoom,
            "maxzoom": maxzoom,
        },
        "geometry": geom,
        "properties": cikti_props,
    }


def kara_su_uret(
    *,
    kara_50m: Path,
    kara_10m: Path,
    gol_50m: Path,
    gol_10m: Path,
    nehir_50m: Path,
    nehir_10m: Path,
    cikti_dizini: Path,
    max_zoom: int = 8,
) -> dict[str, Any]:
    """Natural Earth 50m (z0–z4) + 10m (z5–z8) kara/göl/nehir -> tek ``kara-<ozet>.pmtiles``."""
    cikti_dizini.mkdir(parents=True, exist_ok=True)
    dusuk_max = min(4, max_zoom)
    yuksek_min = min(5, max_zoom)

    girdiler = [
        (kara_50m, "kara", 0, dusuk_max),
        (kara_10m, "kara", yuksek_min, max_zoom),
        (gol_50m, "gol", 0, dusuk_max),
        (gol_10m, "gol", yuksek_min, max_zoom),
        (nehir_50m, "nehir", 0, dusuk_max),
        (nehir_10m, "nehir", yuksek_min, max_zoom),
    ]

    tum_ozellikler: list[dict[str, Any]] = []
    sayac: dict[str, int] = {"kara": 0, "gol": 0, "nehir": 0}
    for yol, katman, z_min, z_max in girdiler:
        if z_min > z_max:
            continue
        ham = _ogr_ozellikleri_oku(yol)
        for oz in ham:
            yeni = _su_ozelligi_uret(oz, katman=katman, minzoom=z_min, maxzoom=z_max)
            if yeni is not None:
                tum_ozellikler.append(yeni)
                sayac[katman] += 1

    with tempfile.TemporaryDirectory(prefix="atlas-kara-", dir=cikti_dizini) as tmp:
        tmp_yol = Path(tmp)
        ndjson_yol = tmp_yol / "kara_su.ndjson"
        ndjson_yaz(ndjson_yol, tum_ozellikler)
        pm_gecici = tmp_yol / "kara.pmtiles"
        komut = [
            "tippecanoe",
            "-o",
            str(pm_gecici),
            "--force",
            "--read-parallel",
            "-Z0",
            f"-z{max_zoom}",
            "--no-tile-size-limit",
            "--no-feature-limit",
            "--detect-shared-borders",
            "--simplification=2",
            str(ndjson_yol),
        ]
        LOG.info("Komut: %s", " ".join(komut))
        subprocess.run(komut, check=True)
        dosya_ad = _icerik_ozetli_tasi(pm_gecici, cikti_dizini, "kara")

    boyut = (cikti_dizini / dosya_ad).stat().st_size
    LOG.info(
        "Kara/su üretildi: %s (kara=%d, gol=%d, nehir=%d, %.2f MB)",
        dosya_ad,
        sayac["kara"],
        sayac["gol"],
        sayac["nehir"],
        boyut / (1024 * 1024),
    )
    return {
        "dosya": dosya_ad,
        "boyut_bayt": boyut,
        "ozellik_sayilari": sayac,
    }


def _mbtiles_webp_donustur(
    mbtiles_yolu: Path, *, max_zoom: int, kalite: int = 80
) -> int:
    """MBTiles içindeki PNG karolarını WebP'ye dönüştürür ve metadata'yı günceller."""
    bag = sqlite3.connect(str(mbtiles_yolu))
    try:
        satirlar = bag.execute(
            "SELECT zoom_level, tile_column, tile_row, tile_data FROM tiles"
        ).fetchall()
        guncel: list[tuple[bytes, int, int, int]] = []
        for z, x, y, veri in satirlar:
            with Image.open(io.BytesIO(veri)) as img:
                # Shaded Relief gri tonlamalı; RGB/L olarak WebP'ye kaydet
                hedef_img = img.convert("RGB") if img.mode not in ("RGB", "L") else img
                tampon = io.BytesIO()
                hedef_img.save(tampon, format="WEBP", quality=kalite, method=4)
                guncel.append((tampon.getvalue(), z, x, y))

        with bag:
            bag.executemany(
                "UPDATE tiles SET tile_data = ? "
                "WHERE zoom_level = ? AND tile_column = ? AND tile_row = ?",
                guncel,
            )
            bag.execute(
                "INSERT OR REPLACE INTO metadata (name, value) VALUES ('format', 'webp')"
            )
            bag.execute(
                "INSERT OR REPLACE INTO metadata (name, value) VALUES ('minzoom', '0')"
            )
            bag.execute(
                "INSERT OR REPLACE INTO metadata (name, value) VALUES ('maxzoom', ?)",
                (str(max_zoom),),
            )
        bag.execute("VACUUM")
        return len(guncel)
    finally:
        bag.close()


def kabartma_uret(
    kaynak_yolu: Path,
    cikti_dizini: Path,
    *,
    max_zoom: int = 6,
    webp_kalite: int = 80,
) -> dict[str, Any]:
    """Natural Earth Shaded Relief (SR_HR.zip veya .tif) -> z0–z6 WebP raster PMTiles."""
    cikti_dizini.mkdir(parents=True, exist_ok=True)
    hedef_piksel = 256 * (2**max_zoom)

    with tempfile.TemporaryDirectory(prefix="atlas-kabartma-", dir=cikti_dizini) as tmp:
        tmp_yol = Path(tmp)
        if kaynak_yolu.suffix.lower() == ".zip":
            with zipfile.ZipFile(kaynak_yolu, "r") as zf:
                tif_adlari = [
                    n for n in zf.namelist() if n.lower().endswith((".tif", ".tiff"))
                ]
                if not tif_adlari:
                    raise ValueError(f"Zip içinde .tif bulunamadı: {kaynak_yolu}")
                ham_tif = tmp_yol / "kaynak_kabartma.tif"
                with zf.open(tif_adlari[0]) as src, ham_tif.open("wb") as dst:
                    for parca in iter(lambda: src.read(1024 * 1024), b""):
                        dst.write(parca)
        else:
            ham_tif = kaynak_yolu

        # 1. EPSG:3857 tam dünya Web Mercator ızgarasına dönüştür (z6 -> 16384x16384)
        wm_tif = tmp_yol / "kabartma_3857.tif"
        subprocess.run(
            [
                "gdalwarp",
                "-overwrite",
                "-t_srs",
                "EPSG:3857",
                "-te",
                str(-_WEBMERCATOR_SINIR),
                str(-_WEBMERCATOR_SINIR),
                str(_WEBMERCATOR_SINIR),
                str(_WEBMERCATOR_SINIR),
                "-ts",
                str(hedef_piksel),
                str(hedef_piksel),
                "-r",
                "bilinear",
                "-co",
                "COMPRESS=DEFLATE",
                "-co",
                "TILED=YES",
                str(ham_tif),
                str(wm_tif),
            ],
            check=True,
        )

        # 2. MBTiles (z=max_zoom) + gdaladdo ile z0..max_zoom-1 piramidi
        mbtiles_yol = tmp_yol / "kabartma.mbtiles"
        subprocess.run(
            [
                "gdal_translate",
                "-of",
                "MBTILES",
                "-co",
                "TILE_FORMAT=PNG",
                "-co",
                "BLOCKSIZE=256",
                "-co",
                "ZOOM_LEVEL_STRATEGY=AUTO",
                str(wm_tif),
                str(mbtiles_yol),
            ],
            check=True,
        )
        if max_zoom > 0:
            overview_seviyeleri = [str(2**k) for k in range(1, max_zoom + 1)]
            subprocess.run(
                ["gdaladdo", "-r", "average", str(mbtiles_yol), *overview_seviyeleri],
                check=True,
            )

        png_boyut = mbtiles_yol.stat().st_size

        # 3. Karoları WebP'ye dönüştür
        karo_sayisi = _mbtiles_webp_donustur(
            mbtiles_yol, max_zoom=max_zoom, kalite=webp_kalite
        )
        webp_mbtiles_boyut = mbtiles_yol.stat().st_size

        # 4. MBTiles -> PMTiles
        pm_gecici = tmp_yol / "kabartma.pmtiles"
        subprocess.run(
            ["pmtiles", "convert", str(mbtiles_yol), str(pm_gecici)],
            check=True,
        )
        dosya_ad = _icerik_ozetli_tasi(pm_gecici, cikti_dizini, "kabartma")

    boyut = (cikti_dizini / dosya_ad).stat().st_size
    LOG.info(
        "Kabartma üretildi: %s (z0-z%d, %d karo, %dx%d px, PNG MBTiles=%.2f MB -> WebP PMTiles=%.2f MB)",
        dosya_ad,
        max_zoom,
        karo_sayisi,
        hedef_piksel,
        hedef_piksel,
        png_boyut / (1024 * 1024),
        boyut / (1024 * 1024),
    )
    return {
        "dosya": dosya_ad,
        "boyut_bayt": boyut,
        "png_mbtiles_bayt": png_boyut,
        "webp_mbtiles_bayt": webp_mbtiles_boyut,
        "karo_sayisi": karo_sayisi,
        "min_zoom": 0,
        "max_zoom": max_zoom,
        "cozunurluk_px": hedef_piksel,
        "format": "webp",
        "webp_kalite": webp_kalite,
    }
