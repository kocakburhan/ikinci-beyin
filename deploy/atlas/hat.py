"""Tarih Atlası tam derleme hattı (siyasi + etiketler + zemin + glifler + admin-1).

Tüm indirilen/yerel kaynakların SHA-256 özetlerini ``kaynak-ozeti.json`` içine
yazar; ``dizin.json`` dosyasını atomik olarak en son yazar.
Yerel girdilerle (``--agsiz`` / ``--zemin-dizini`` / ``--font-dizini``) tamamen
ağsız çalışır.
"""

from __future__ import annotations

import argparse
import json
import logging
from pathlib import Path
from typing import Any

from glifler import glifleri_uret
from siyasi import VARSAYILAN_GITHUB_URL, hatti_calistir as siyasi_hatti_calistir
from zemin import (
    NATURAL_EARTH_KAYNAKLARI,
    kabartma_uret,
    kara_su_uret,
    kaynak_temin_et,
    sehirler_uret,
)

LOG = logging.getLogger(__name__)

TAM_ATIF_METNI = "Sınırlar: Cliopatria (Seshat), CC BY 4.0 · Zemin: Natural Earth"


def dizin_sozlesme_dogrula(dizin: dict[str, Any]) -> list[str]:
    """``dizin.json`` içeriğinin ``SinirVerisiDizini`` sözleşmesine uygunluğunu denetler.

    Hata yoksa boş liste döner.
    """
    hatalar: list[str] = []
    for alan in ("surum", "atif", "etiketler", "glifler"):
        if not isinstance(dizin.get(alan), str) or not dizin[alan].strip():
            hatalar.append(f"Eksik veya boş alan: {alan}")

    siyasi = dizin.get("siyasi")
    dilimler = dizin.get("siyasi_dilimler")
    if not (isinstance(siyasi, str) and siyasi.strip()):
        if not (isinstance(dilimler, list) and len(dilimler) > 0):
            hatalar.append("siyasi veya siyasi_dilimler dolu olmalıdır")
        else:
            for i, d in enumerate(dilimler):
                if not isinstance(d, dict):
                    hatalar.append(f"siyasi_dilimler[{i}] nesne değil")
                    continue
                if not isinstance(d.get("baslangic"), int) or not isinstance(
                    d.get("bitis"), int
                ):
                    hatalar.append(f"siyasi_dilimler[{i}] baslangic/bitis tamsayı değil")
                if not isinstance(d.get("adres"), str) or not d["adres"].strip():
                    hatalar.append(f"siyasi_dilimler[{i}] adres boş")

    zemin = dizin.get("zemin")
    if not isinstance(zemin, dict):
        hatalar.append("zemin bir nesne olmalıdır")
    else:
        for alt in ("kabartma", "kara", "sehirler"):
            if not isinstance(zemin.get(alt), str) or not zemin[alt].strip():
                hatalar.append(f"Eksik veya boş alan: zemin.{alt}")

    glifler = dizin.get("glifler", "")
    if isinstance(glifler, str) and (
        "{fontstack}" not in glifler or "{range}.pbf" not in glifler
    ):
        hatalar.append("glifler şablonu {fontstack} ve {range}.pbf içermelidir")

    return hatalar


def _mevcut_zemin_ve_glifler(
    cikti_dizini: Path, adres_oneki: str
) -> tuple[dict[str, str], str] | None:
    """Mevcut ``dizin.json`` içindeki zemin ve glif dosyaları diskte duruyorsa döner."""
    dizin_yolu = cikti_dizini / "dizin.json"
    if not dizin_yolu.is_file():
        return None
    try:
        mevcut = json.loads(dizin_yolu.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(mevcut, dict):
        return None

    zemin = mevcut.get("zemin")
    glifler = mevcut.get("glifler")
    if not isinstance(zemin, dict) or not isinstance(glifler, str):
        return None

    zemin_adresleri: dict[str, str] = {}
    for anahtar in ("kabartma", "kara", "sehirler"):
        adres = zemin.get(anahtar)
        if not isinstance(adres, str) or not adres.startswith(adres_oneki):
            return None
        goreli = adres[len(adres_oneki) :]
        if not goreli or "/" in goreli or not (cikti_dizini / goreli).is_file():
            return None
        zemin_adresleri[anahtar] = adres

    if not glifler.startswith(adres_oneki):
        return None
    glif_goreli = glifler[len(adres_oneki) :]
    glif_dizin = glif_goreli.split("/", 1)[0]
    if not glif_dizin or not (cikti_dizini / glif_dizin).is_dir():
        return None

    return zemin_adresleri, glifler


def tam_hatti_calistir(
    *,
    kaynak: str,
    cikti_dizini: Path,
    duzeltme_yolu: Path | None = None,
    yer_koord_yolu: Path | None = None,
    zemin_dizini: Path | None = None,
    font_dizini: Path | None = None,
    onbellek_dizini: Path | None = None,
    agsiz: bool = False,
    sadece_siyasi: bool = False,
    dilim_yili: int = 0,
    dilim_modu: str = "dengeli",
    max_zoom: int = 8,
    kabartma_max_zoom: int = 6,
    webp_kalite: int = 80,
    adres_oneki: str = "/atlas-veri/",
) -> dict[str, Any]:
    """Zemin + glifler + admin-1 + siyasi/etiketler tam hattını çalıştırır.

    ``sadece_siyasi=True`` ise ve mevcut ``dizin.json`` içindeki zemin/glif
    çıktıları diskte duruyorsa yalnızca siyasi + etiket katmanları yeniden
    üretilir (hızlı yol).
    """
    cikti_dizini.mkdir(parents=True, exist_ok=True)
    onbellek = onbellek_dizini or (cikti_dizini / ".onbellek")
    ne_onbellek = onbellek / "natural-earth"
    font_onbellek = onbellek / "fonts"

    mevcut_sabit = (
        _mevcut_zemin_ve_glifler(cikti_dizini, adres_oneki) if sadece_siyasi else None
    )
    if mevcut_sabit is not None:
        zemin_adresleri, glifler_adresi = mevcut_sabit
        admin1_yol, admin1_ozet = kaynak_temin_et(
            "admin1_10m",
            kaynak_tanimlari=NATURAL_EARTH_KAYNAKLARI,
            yerel_dizin=zemin_dizini,
            onbellek_dizini=ne_onbellek,
            agsiz=agsiz,
        )
        ek_kaynaklar: dict[str, Any] = {
            "natural_earth": {"admin1_10m": admin1_ozet},
            "hizli_yol": True,
        }
        LOG.info("Mevcut zemin ve glifler korunuyor (--sadece-siyasi hızlı yolu).")
    else:
        if sadece_siyasi:
            LOG.info("Mevcut zemin/glif çıktıları eksik; tam derlemeye düşülüyor.")
        # 1. Natural Earth kaynaklarını temin et ve SHA-256'larını kaydet
        ne_yollar: dict[str, Path] = {}
        ne_ozetler: dict[str, Any] = {}
        for anahtar in NATURAL_EARTH_KAYNAKLARI:
            yol, ozet = kaynak_temin_et(
                anahtar,
                kaynak_tanimlari=NATURAL_EARTH_KAYNAKLARI,
                yerel_dizin=zemin_dizini,
                onbellek_dizini=ne_onbellek,
                agsiz=agsiz,
            )
            ne_yollar[anahtar] = yol
            ne_ozetler[anahtar] = ozet

        # 2. Kabartma raster PMTiles (z0–z6, WebP)
        kabartma_bilgi = kabartma_uret(
            ne_yollar["kabartma_sr_hr"],
            cikti_dizini,
            max_zoom=kabartma_max_zoom,
            webp_kalite=webp_kalite,
        )

        # 3. Kara ve su vektör PMTiles (kara, gol, nehir)
        kara_bilgi = kara_su_uret(
            kara_50m=ne_yollar["kara_50m"],
            kara_10m=ne_yollar["kara_10m"],
            gol_50m=ne_yollar["gol_50m"],
            gol_10m=ne_yollar["gol_10m"],
            nehir_50m=ne_yollar["nehir_50m"],
            nehir_10m=ne_yollar["nehir_10m"],
            cikti_dizini=cikti_dizini,
            max_zoom=max_zoom,
        )

        # 4. Şehirler vektör PMTiles (sehirler)
        sehirler_bilgi = sehirler_uret(
            ne_yollar["sehirler_10m"],
            cikti_dizini,
            max_zoom=max_zoom,
        )

        # 5. MapLibre PBF glifleri (Literata + Nunito)
        glif_bilgi, font_ozetler = glifleri_uret(
            cikti_dizini=cikti_dizini,
            onbellek_dizini=font_onbellek,
            yerel_font_dizini=font_dizini,
            agsiz=agsiz,
        )

        zemin_adresleri = {
            "kabartma": f"{adres_oneki}{kabartma_bilgi['dosya']}",
            "kara": f"{adres_oneki}{kara_bilgi['dosya']}",
            "sehirler": f"{adres_oneki}{sehirler_bilgi['dosya']}",
        }
        glifler_adresi = f"{adres_oneki}{glif_bilgi['dizin']}/{{fontstack}}/{{range}}.pbf"
        admin1_yol = ne_yollar["admin1_10m"]

        ek_kaynaklar = {
            "natural_earth": ne_ozetler,
            "fonts": font_ozetler,
            "uretilen": {
                "kabartma": kabartma_bilgi,
                "kara": kara_bilgi,
                "sehirler": sehirler_bilgi,
                "glifler": glif_bilgi,
            },
        }

    # 6. Siyasi + etiketler (admin-1 ile düzeltme desteği) + atomik dizin.json
    dizin = siyasi_hatti_calistir(
        kaynak=kaynak,
        cikti_dizini=cikti_dizini,
        duzeltme_yolu=duzeltme_yolu,
        yer_koord_yolu=yer_koord_yolu,
        admin1_yolu=admin1_yol,
        dilim_yili=dilim_yili,
        dilim_modu=dilim_modu,
        max_zoom=max_zoom,
        onbellek_dizini=onbellek,
        adres_oneki=adres_oneki,
        zemin_adresleri=zemin_adresleri,
        glifler_adresi=glifler_adresi,
        atif_metni=TAM_ATIF_METNI,
        ek_kaynaklar=ek_kaynaklar,
        dizin_yaz=True,
    )

    hatalar = dizin_sozlesme_dogrula(dizin)
    if hatalar:
        raise RuntimeError(f"dizin.json sözleşme hatası: {'; '.join(hatalar)}")

    LOG.info("Tam atlas hattı tamamlandı. Sürüm: %s", dizin["surum"])
    return dizin


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"
    )
    parser = argparse.ArgumentParser(
        description="Tarih Atlası tam veri derleyicisi (siyasi, zemin, glifler, admin-1)"
    )
    parser.add_argument(
        "--kaynak",
        default=VARSAYILAN_GITHUB_URL,
        help="Yerel cliopatria.geojson/.zip yolu veya GitHub URL'si",
    )
    parser.add_argument("--cikti", required=True, type=Path, help="Çıktı dizini")
    parser.add_argument("--duzeltmeler", type=Path, default=None)
    parser.add_argument("--yer-koordinatlari", type=Path, default=None)
    parser.add_argument(
        "--zemin-dizini",
        type=Path,
        default=None,
        help="Yerel Natural Earth .zip dosyalarının bulunduğu dizin",
    )
    parser.add_argument(
        "--font-dizini",
        type=Path,
        default=None,
        help="Yerel Google Fonts .ttf dosyalarının bulunduğu dizin",
    )
    parser.add_argument("--onbellek", type=Path, default=None)
    parser.add_argument(
        "--agsiz",
        action="store_true",
        help="Ağdan indirme yapma; yalnızca yerel girdi ve önbellek kullan",
    )
    parser.add_argument(
        "--sadece-siyasi",
        action="store_true",
        help="Mevcut zemin ve glifleri koruyarak yalnızca siyasi + etiketleri yeniden üret",
    )
    parser.add_argument(
        "--dilim-modu", choices=("dengeli", "tek", "sabit"), default="dengeli"
    )
    parser.add_argument("--dilim-yili", type=int, default=0)
    parser.add_argument("--max-zoom", type=int, default=8)
    parser.add_argument("--kabartma-max-zoom", type=int, default=6)
    parser.add_argument("--webp-kalite", type=int, default=80)
    parser.add_argument("--adres-oneki", default="/atlas-veri/")
    args = parser.parse_args(argv)

    dizin = tam_hatti_calistir(
        kaynak=args.kaynak,
        cikti_dizini=args.cikti,
        duzeltme_yolu=args.duzeltmeler,
        yer_koord_yolu=args.yer_koordinatlari,
        zemin_dizini=args.zemin_dizini,
        font_dizini=args.font_dizini,
        onbellek_dizini=args.onbellek,
        agsiz=args.agsiz,
        sadece_siyasi=args.sadece_siyasi,
        dilim_yili=args.dilim_yili,
        dilim_modu=args.dilim_modu,
        max_zoom=args.max_zoom,
        kabartma_max_zoom=args.kabartma_max_zoom,
        webp_kalite=args.webp_kalite,
        adres_oneki=args.adres_oneki,
    )
    print(json.dumps(dizin, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
