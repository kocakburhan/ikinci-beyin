"""Tarih Atlası MapLibre glif (PBF) üreticisi (TARIH-ATLASI-SOZLESMELER.md §5).

Kaynaklar (Google Fonts resmi deposu, SIL Open Font License 1.1):
- Literata: https://github.com/google/fonts/tree/main/ofl/literata
- Nunito:   https://github.com/google/fonts/tree/main/ofl/nunito

Variable TTF dosyalarından `fonttools` ile statik ağırlıklar üretilir:
- Literata Regular (opsz=14, wght=400)
- Literata Italic (opsz=14, wght=400)
- Literata SemiBold (opsz=14, wght=600)
- Nunito Regular (wght=400)
- Nunito SemiBold (wght=600)
- Nunito Bold (wght=700)

Ardından `build_pbf_glyphs` (stadiamaps/sdf_font_tools) ile MapLibre uyumlu
`{fontstack}/{range}.pbf` dosyaları üretilir ve zorunlu Unicode aralıkları
(`0-255`, `256-511` Türkçe karakterler, `7680-8191`) doğrulanır.
"""

from __future__ import annotations

import hashlib
import logging
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

from zemin import kaynak_temin_et

LOG = logging.getLogger(__name__)

FONT_KAYNAKLARI: dict[str, dict[str, str]] = {
    "literata_roman": {
        "dosya": "Literata[opsz,wght].ttf",
        "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/literata/Literata%5Bopsz%2Cwght%5D.ttf",
        "lisans": "SIL Open Font License 1.1",
        "lisans_url": "https://github.com/google/fonts/blob/main/ofl/literata/OFL.txt",
    },
    "literata_italic": {
        "dosya": "Literata-Italic[opsz,wght].ttf",
        "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/literata/Literata-Italic%5Bopsz%2Cwght%5D.ttf",
        "lisans": "SIL Open Font License 1.1",
        "lisans_url": "https://github.com/google/fonts/blob/main/ofl/literata/OFL.txt",
    },
    "nunito_roman": {
        "dosya": "Nunito[wght].ttf",
        "url": "https://raw.githubusercontent.com/google/fonts/main/ofl/nunito/Nunito%5Bwght%5D.ttf",
        "lisans": "SIL Open Font License 1.1",
        "lisans_url": "https://github.com/google/fonts/blob/main/ofl/nunito/OFL.txt",
    },
}

# (kaynak_anahtari, aile, alt_aile, eksenler)
HEDEF_YAZI_TIPLERI: list[tuple[str, str, str, dict[str, float]]] = [
    ("literata_roman", "Literata", "Regular", {"opsz": 14.0, "wght": 400.0}),
    ("literata_italic", "Literata", "Italic", {"opsz": 14.0, "wght": 400.0}),
    ("literata_roman", "Literata", "SemiBold", {"opsz": 14.0, "wght": 600.0}),
    ("nunito_roman", "Nunito", "Regular", {"wght": 400.0}),
    ("nunito_roman", "Nunito", "SemiBold", {"wght": 600.0}),
    ("nunito_roman", "Nunito", "Bold", {"wght": 700.0}),
]

ZORUNLU_ARALIKLAR: tuple[str, ...] = (
    "0-255.pbf",
    "256-511.pbf",
    "7680-7935.pbf",
    "7936-8191.pbf",
)


def _name_tablosunu_ayarla(font: TTFont, aile: str, alt_aile: str) -> None:
    """Statik TTF'nin `name` tablosunu tek bir belirgin aile+ağırlık adına ayarlar."""
    tam_ad = f"{aile} {alt_aile}"
    ps_ad = f"{aile}-{alt_aile}".replace(" ", "")
    name_table = font["name"]

    hedef_degerler = {
        1: aile,
        2: alt_aile,
        4: tam_ad,
        6: ps_ad,
        16: aile,
        17: alt_aile,
    }
    for name_id, deger in hedef_degerler.items():
        # Mevcut platform/dil kayıtlarını temizle, standart Windows Unicode + Mac Roman yaz
        name_table.removeNames(nameID=name_id)
        name_table.setName(deger, name_id, 3, 1, 0x0409)
        name_table.setName(deger, name_id, 1, 0, 0)


def statik_ttf_uret(
    variable_ttf: Path,
    cikti_ttf: Path,
    *,
    aile: str,
    alt_aile: str,
    eksenler: dict[str, float],
) -> Path:
    """Variable TTF'den belirli eksen değerlerinde statik TTF dosyası üretir."""
    font = TTFont(str(variable_ttf))
    if "fvar" in font:
        font = instantiateVariableFont(font, eksenler, inplace=True)
    _name_tablosunu_ayarla(font, aile, alt_aile)
    cikti_ttf.parent.mkdir(parents=True, exist_ok=True)
    font.save(str(cikti_ttf))
    font.close()
    return cikti_ttf


def _dizin_ozeti(dizin: Path) -> tuple[str, int, int]:
    """Dizindeki tüm `.pbf` dosyalarının deterministik SHA-256 özetini, dosya sayısını ve toplam baytı döner."""
    ozet = hashlib.sha256()
    toplam_bayt = 0
    dosya_sayisi = 0
    for yol in sorted(p for p in dizin.rglob("*.pbf") if p.is_file()):
        goreli = yol.relative_to(dizin).as_posix()
        veri = yol.read_bytes()
        ozet.update(goreli.encode("utf-8"))
        ozet.update(b"\0")
        ozet.update(veri)
        ozet.update(b"\0")
        toplam_bayt += len(veri)
        dosya_sayisi += 1
    return ozet.hexdigest(), dosya_sayisi, toplam_bayt


def glifleri_uret(
    *,
    cikti_dizini: Path,
    onbellek_dizini: Path,
    yerel_font_dizini: Path | None = None,
    agsiz: bool = False,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Literata ve Nunito için MapLibre PBF gliflerini üretir.

    Döner: ``(sonuc_ozeti, kaynak_sha256_ozetleri)``.
    """
    cikti_dizini.mkdir(parents=True, exist_ok=True)

    kaynak_yollari: dict[str, Path] = {}
    kaynak_ozetleri: dict[str, Any] = {}
    for anahtar in FONT_KAYNAKLARI:
        yol, ozet = kaynak_temin_et(
            anahtar,
            kaynak_tanimlari=FONT_KAYNAKLARI,
            yerel_dizin=yerel_font_dizini,
            onbellek_dizini=onbellek_dizini,
            agsiz=agsiz,
        )
        kaynak_yollari[anahtar] = yol
        kaynak_ozetleri[anahtar] = ozet

    with tempfile.TemporaryDirectory(prefix="atlas-glif-", dir=cikti_dizini) as tmp:
        tmp_yol = Path(tmp)
        statik_dizin = tmp_yol / "statik-ttf"
        pbf_dizin = tmp_yol / "pbf"
        statik_dizin.mkdir()
        pbf_dizin.mkdir()

        for anahtar, aile, alt_aile, eksenler in HEDEF_YAZI_TIPLERI:
            hedef_ttf = statik_dizin / f"{aile}-{alt_aile}.ttf"
            statik_ttf_uret(
                kaynak_yollari[anahtar],
                hedef_ttf,
                aile=aile,
                alt_aile=alt_aile,
                eksenler=eksenler,
            )

        komut = ["build_pbf_glyphs", str(statik_dizin), str(pbf_dizin)]
        LOG.info("Komut: %s", " ".join(komut))
        subprocess.run(komut, check=True)

        fontstack_adlari = sorted(p.name for p in pbf_dizin.iterdir() if p.is_dir())
        if not fontstack_adlari:
            raise RuntimeError("build_pbf_glyphs hiç fontstack dizini üretmedi.")

        # Zorunlu Unicode aralıklarını doğrula
        eksikler: list[str] = []
        for stack in fontstack_adlari:
            for aralik in ZORUNLU_ARALIKLAR:
                dosya = pbf_dizin / stack / aralik
                if not dosya.is_file() or dosya.stat().st_size == 0:
                    eksikler.append(f"{stack}/{aralik}")
        if eksikler:
            raise RuntimeError(
                f"Zorunlu glif aralıkları eksik veya boş: {', '.join(eksikler)}"
            )

        ozet_hex, dosya_sayisi, toplam_bayt = _dizin_ozeti(pbf_dizin)
        hedef_dizin_adi = f"glifler-{ozet_hex[:12]}"
        hedef_yol = cikti_dizini / hedef_dizin_adi
        if hedef_yol.exists():
            shutil.rmtree(hedef_yol)
        shutil.move(str(pbf_dizin), str(hedef_yol))

    LOG.info(
        "Glifler üretildi: %s (%d fontstack: %s, %d PBF, %.2f MB)",
        hedef_dizin_adi,
        len(fontstack_adlari),
        ", ".join(fontstack_adlari),
        dosya_sayisi,
        toplam_bayt / (1024 * 1024),
    )
    sonuc = {
        "dizin": hedef_dizin_adi,
        "fontstackler": fontstack_adlari,
        "dosya_sayisi": dosya_sayisi,
        "toplam_bayt": toplam_bayt,
        "zorunlu_araliklar": list(ZORUNLU_ARALIKLAR),
    }
    return sonuc, kaynak_ozetleri
