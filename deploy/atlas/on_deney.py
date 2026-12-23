"""Tarih Atlası P4a ön deney betiği.

Gerçek Cliopatria verisiyle:
1. Tek PMTiles (z0–z8) — özellik düşürmesiz ve 500 KB karo sınırlı
2. 500 yıllık zaman dilimli PMTiles (z0–z8)
ölçümlerini yapar:
- Toplam PMTiles dosya boyutu
- z0–z3 en büyük 10 karo boyutu (sıkıştırılmış MVT bayt)
- 1141 yılında dünya görünümü için inen bayt (z2 tüm karolar)
- Küçük devletlerin (alan < 20.000 km²) z5'te görünürlük kaybı
"""

from __future__ import annotations

import json
import logging
import sqlite3
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from siyasi import (
    cliopatria_oku,
    dilim_araliklari_uret,
    etiket_ozelligi_uret,
    ndjson_yaz,
    noktalari_dogrula,
    renkleri_ata,
    siyasi_ozelligi_uret,
)

LOG = logging.getLogger(__name__)


def _mbtiles_ve_pmtiles_uret(
    girdi_ndjson: Path,
    mbtiles_yolu: Path,
    pmtiles_yolu: Path,
    *,
    katman: str,
    ek_bayraklar: list[str],
) -> None:
    komut = [
        "tippecanoe",
        "-o",
        str(mbtiles_yolu),
        "--force",
        "--quiet",
        "--read-parallel",
        "-l",
        katman,
        "-Z0",
        "-z8",
        *ek_bayraklar,
        str(girdi_ndjson),
    ]
    subprocess.run(komut, check=True)
    subprocess.run(
        ["pmtiles", "convert", str(mbtiles_yolu), str(pmtiles_yolu)],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def _z5_karo_coz(args: tuple[str, int, int]) -> set[tuple[str, int, int]]:
    mbtiles_str, x, y_xyz = args
    dec = subprocess.run(
        ["tippecanoe-decode", mbtiles_str, "5", str(x), str(y_xyz)],
        capture_output=True,
        text=True,
    )
    if dec.returncode != 0 or not dec.stdout.strip():
        return set()
    try:
        veri = json.loads(dec.stdout)
    except json.JSONDecodeError:
        return set()
    gorunen: set[tuple[str, int, int]] = set()
    for oge in veri.get("features", []):
        tip = oge.get("type")
        if tip == "FeatureCollection":
            for oz in oge.get("features", []):
                pr = oz.get("properties") or {}
                if "ad" in pr and "bas" in pr and "son" in pr:
                    gorunen.add((pr["ad"], int(pr["bas"]), int(pr["son"])))
        elif tip == "Feature":
            pr = oge.get("properties") or {}
            if "ad" in pr and "bas" in pr and "son" in pr:
                gorunen.add((pr["ad"], int(pr["bas"]), int(pr["son"])))
    return gorunen


def _arsiv_olc(
    mbtiles_yolu: Path,
    pmtiles_yolu: Path,
    kucuk_anahtarlar: set[tuple[str, int, int]],
) -> dict[str, Any]:
    toplam_bayt = pmtiles_yolu.stat().st_size

    conn = sqlite3.connect(str(mbtiles_yolu))
    try:
        z0_z3_satirlar = conn.execute(
            "SELECT zoom_level, tile_column, tile_row, LENGTH(tile_data) "
            "FROM tiles WHERE zoom_level BETWEEN 0 AND 3"
        ).fetchall()
        z5_satirlar = conn.execute(
            "SELECT tile_column, tile_row FROM tiles WHERE zoom_level = 5"
        ).fetchall()
    finally:
        conn.close()

    # MBTiles TMS y -> XYZ y
    karolar: list[tuple[int, int, int, int]] = [
        (z, x, (1 << z) - 1 - y_tms, bayt)
        for z, x, y_tms, bayt in z0_z3_satirlar
    ]
    karolar_sirali = sorted(karolar, key=lambda t: t[3], reverse=True)
    z2_toplam = sum(b for z, _, _, b in karolar if z == 2)

    z5_isler = [
        (str(mbtiles_yolu), x, (1 << 5) - 1 - y_tms)
        for x, y_tms in z5_satirlar
    ]
    z5_gorunen: set[tuple[str, int, int]] = set()
    with ThreadPoolExecutor(max_workers=8) as havuz:
        for parca in havuz.map(_z5_karo_coz, z5_isler):
            z5_gorunen.update(parca)

    kucuk_gorunen = len(kucuk_anahtarlar & z5_gorunen)
    kucuk_toplam = len(kucuk_anahtarlar)
    kayip = kucuk_toplam - kucuk_gorunen
    kayip_orani = (kayip / kucuk_toplam * 100.0) if kucuk_toplam else 0.0
    return {
        "dosya": pmtiles_yolu.name,
        "toplam_bayt": toplam_bayt,
        "toplam_mb": round(toplam_bayt / (1024 * 1024), 2),
        "z0_z3_en_buyuk_10": [
            {"z": z, "x": x, "y": y, "bayt": b, "kb": round(b / 1024, 1)}
            for z, x, y, b in karolar_sirali[:10]
        ],
        "z0_z3_maks_kb": round(karolar_sirali[0][3] / 1024, 1) if karolar_sirali else 0.0,
        "z2_tum_karolar_bayt": z2_toplam,
        "z2_tum_karolar_kb": round(z2_toplam / 1024, 1),
        "kucuk_devlet_toplam": kucuk_toplam,
        "kucuk_devlet_z5_gorunen": kucuk_gorunen,
        "kucuk_devlet_z5_kayip": kayip,
        "kucuk_devlet_z5_kayip_yuzde": round(kayip_orani, 2),
    }


def calistir(geojson_yolu: Path, rapor_json: Path) -> dict[str, Any]:
    t0 = time.time()
    kayitlar = cliopatria_oku(geojson_yolu)
    renkler, cakisma = renkleri_ata(kayitlar)
    t_hazir = time.time() - t0
    LOG.info("Hazırlık %.1fs sürdü.", t_hazir)

    kucuk_anahtarlar = {
        (k.ad, k.bas, k.son)
        for k in kayitlar
        if k.alan_km2 is not None and k.alan_km2 < 20_000.0
    }

    with tempfile.TemporaryDirectory(prefix="atlas-ondeney-") as tmp:
        tmp_yol = Path(tmp)

        siyasi_oz = [siyasi_ozelligi_uret(k, renkler[k.ad]) for k in kayitlar]
        siyasi_ndjson = tmp_yol / "siyasi.ndjson"
        ndjson_yaz(siyasi_ndjson, siyasi_oz)

        LOG.info("Senaryo A: Tek PMTiles (özellik düşürmesiz)...")
        mb_a = tmp_yol / "siyasi-tek-sinirsiz.mbtiles"
        pm_a = tmp_yol / "siyasi-tek-sinirsiz.pmtiles"
        _mbtiles_ve_pmtiles_uret(
            siyasi_ndjson,
            mb_a,
            pm_a,
            katman="siyasi",
            ek_bayraklar=[
                "--no-tile-size-limit",
                "--no-feature-limit",
                "--detect-shared-borders",
                "--simplification=4",
                "--no-tiny-polygon-reduction",
            ],
        )
        olc_tek_sinirsiz = _arsiv_olc(mb_a, pm_a, kucuk_anahtarlar)
        LOG.info(
            "Senaryo A bitti: %.2f MB, maks z0-z3: %.1f KB, z2: %.1f KB, z5 kayıp: %d/%d",
            olc_tek_sinirsiz["toplam_mb"],
            olc_tek_sinirsiz["z0_z3_maks_kb"],
            olc_tek_sinirsiz["z2_tum_karolar_kb"],
            olc_tek_sinirsiz["kucuk_devlet_z5_kayip"],
            olc_tek_sinirsiz["kucuk_devlet_toplam"],
        )

        LOG.info("Senaryo B: Tek PMTiles (500 KB karo sınırlı)...")
        mb_b = tmp_yol / "siyasi-tek-500kb.mbtiles"
        pm_b = tmp_yol / "siyasi-tek-500kb.pmtiles"
        _mbtiles_ve_pmtiles_uret(
            siyasi_ndjson,
            mb_b,
            pm_b,
            katman="siyasi",
            ek_bayraklar=[
                "--drop-densest-as-needed",
                "--detect-shared-borders",
                "--simplification=4",
                "--no-tiny-polygon-reduction",
                "--maximum-tile-bytes=500000",
            ],
        )
        olc_tek_sinirli = _arsiv_olc(mb_b, pm_b, kucuk_anahtarlar)
        LOG.info(
            "Senaryo B bitti: %.2f MB, maks z0-z3: %.1f KB, z2: %.1f KB, z5 kayıp: %d/%d",
            olc_tek_sinirli["toplam_mb"],
            olc_tek_sinirli["z0_z3_maks_kb"],
            olc_tek_sinirli["z2_tum_karolar_kb"],
            olc_tek_sinirli["kucuk_devlet_z5_kayip"],
            olc_tek_sinirli["kucuk_devlet_toplam"],
        )

        LOG.info("Senaryo C: 500 yıllık dilimler (özellik düşürmesiz)...")
        min_yil = min(k.bas for k in kayitlar)
        max_yil = max(k.son for k in kayitlar)
        dilimler_sonuc: list[dict[str, Any]] = []
        dilim_toplam_bayt = 0
        en_buyuk_dilim_karosu: dict[str, Any] = {"kb": 0.0}
        dilim_1141: dict[str, Any] | None = None

        for d_bas, d_son in dilim_araliklari_uret(min_yil, max_yil, 500):
            dk = [k for k in kayitlar if k.bas <= d_son and k.son >= d_bas]
            if not dk:
                continue
            oz = [siyasi_ozelligi_uret(k, renkler[k.ad]) for k in dk]
            nd = tmp_yol / f"d_{d_bas}_{d_son}.ndjson"
            ndjson_yaz(nd, oz)
            mb = tmp_yol / f"d_{d_bas}_{d_son}.mbtiles"
            pm = tmp_yol / f"d_{d_bas}_{d_son}.pmtiles"
            _mbtiles_ve_pmtiles_uret(
                nd,
                mb,
                pm,
                katman="siyasi",
                ek_bayraklar=[
                    "--no-tile-size-limit",
                    "--no-feature-limit",
                    "--detect-shared-borders",
                    "--simplification=4",
                    "--no-tiny-polygon-reduction",
                ],
            )
            dilim_kucuk = {
                (k.ad, k.bas, k.son)
                for k in dk
                if k.alan_km2 is not None and k.alan_km2 < 20_000.0
            }
            olc = _arsiv_olc(mb, pm, dilim_kucuk)
            olc["baslangic"] = d_bas
            olc["bitis"] = d_son
            olc["kayit_sayisi"] = len(dk)
            dilim_toplam_bayt += olc["toplam_bayt"]
            if olc["z0_z3_maks_kb"] > en_buyuk_dilim_karosu["kb"]:
                en_buyuk_dilim_karosu = {
                    "dilim": f"{d_bas}..{d_son}",
                    "kb": olc["z0_z3_maks_kb"],
                    "karo": (
                        olc["z0_z3_en_buyuk_10"][0]
                        if olc["z0_z3_en_buyuk_10"]
                        else None
                    ),
                }
            if d_bas <= 1141 <= d_son:
                dilim_1141 = olc
            dilimler_sonuc.append(olc)

        # Etiketler PMTiles boyutu
        etiket_oz = [etiket_ozelligi_uret(k) for k in kayitlar]
        etiket_nd = tmp_yol / "etiketler.ndjson"
        ndjson_yaz(etiket_nd, etiket_oz)
        etiket_mb = tmp_yol / "etiketler.mbtiles"
        etiket_pm = tmp_yol / "etiketler.pmtiles"
        _mbtiles_ve_pmtiles_uret(
            etiket_nd,
            etiket_mb,
            etiket_pm,
            katman="etiketler",
            ek_bayraklar=["--no-feature-limit", "--no-tile-size-limit", "-r1"],
        )
        etiket_bayt = etiket_pm.stat().st_size

    dogrulama = noktalari_dogrula(
        kayitlar,
        [
            ("Merv", 37.66, 61.83),
            ("Bağdat", 33.3, 44.4),
            ("İstanbul", 41.01, 28.97),
            ("Mohaç", 45.99, 18.68),
            ("Delhi", 28.6, 77.2),
        ],
        [1141, 1200, 1526],
    )

    sonuc = {
        "kayit_sayisi": len(kayitlar),
        "devlet_sayisi": len(renkler),
        "renk_cakismasi": cakisma,
        "hazirlik_sn": round(t_hazir, 1),
        "etiketler_pmtiles_mb": round(etiket_bayt / (1024 * 1024), 2),
        "tek_sinirsiz": olc_tek_sinirsiz,
        "tek_500kb": olc_tek_sinirli,
        "dilim_500": {
            "dilim_sayisi": len(dilimler_sonuc),
            "toplam_bayt": dilim_toplam_bayt,
            "toplam_mb": round(dilim_toplam_bayt / (1024 * 1024), 2),
            "en_buyuk_z0_z3_karo": en_buyuk_dilim_karosu,
            "dilim_1141": dilim_1141,
            "dilimler": [
                {
                    "baslangic": d["baslangic"],
                    "bitis": d["bitis"],
                    "kayit_sayisi": d["kayit_sayisi"],
                    "toplam_mb": d["toplam_mb"],
                    "z0_z3_maks_kb": d["z0_z3_maks_kb"],
                    "z2_tum_karolar_kb": d["z2_tum_karolar_kb"],
                    "kucuk_devlet_z5_kayip": d["kucuk_devlet_z5_kayip"],
                    "kucuk_devlet_toplam": d["kucuk_devlet_toplam"],
                }
                for d in dilimler_sonuc
            ],
        },
        "dogrulama": dogrulama,
    }
    rapor_json.write_text(
        json.dumps(sonuc, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(sonuc, ensure_ascii=False, indent=2))
    return sonuc


if __name__ == "__main__":
    import sys

    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"
    )
    girdi = Path(sys.argv[1])
    cikti = Path(sys.argv[2])
    calistir(girdi, cikti)
