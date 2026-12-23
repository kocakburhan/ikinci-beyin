"""İmaj derleme aşamasında atlas kaynaklarını indirir ve SHA-256 doğrular.

Çalışma zamanında ağ erişimi olmadığı için Cliopatria, Natural Earth ve
Google Fonts (Literata, Nunito) dosyaları imaj içinde ``/kaynak`` altına
yerleştirilir.
"""

from __future__ import annotations

import hashlib
import os
import sys
import urllib.request
from pathlib import Path

KAYNAKLAR: tuple[tuple[str, str, str], ...] = (
    (
        "cliopatria.geojson.zip",
        "https://github.com/Seshat-Global-History-Databank/cliopatria/raw/main/cliopatria.geojson.zip",
        "20d8e38baf8ea958d149883bc9b8e10f72c703bfdc79cb655b4fe16534c2f003",
    ),
    (
        "SR_HR.zip",
        "https://naciscdn.org/naturalearth/10m/raster/SR_HR.zip",
        "b2619fff2fc73c17152983c066adfaa25c4b626916b822bad2fae8bcd9be41a5",
    ),
    (
        "ne_50m_land.zip",
        "https://naciscdn.org/naturalearth/50m/physical/ne_50m_land.zip",
        "0b8e670cf80dce9cbebe2a193bc44ba5602758c22e1fa603980553646d7ff162",
    ),
    (
        "ne_10m_land.zip",
        "https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip",
        "e547d749445eaa0964aba76738090ec88f5e63c4585122170f98c67a7ea922dc",
    ),
    (
        "ne_50m_lakes.zip",
        "https://naciscdn.org/naturalearth/50m/physical/ne_50m_lakes.zip",
        "f28d42c286d96b57a17aac2cbeb432f8c65532c20063495711fbc64e24666df3",
    ),
    (
        "ne_10m_lakes.zip",
        "https://naciscdn.org/naturalearth/10m/physical/ne_10m_lakes.zip",
        "0803a06f9c3cb4671d89b68c48b142aad9366ba40f665245e12a913fbc61722a",
    ),
    (
        "ne_50m_rivers_lake_centerlines.zip",
        "https://naciscdn.org/naturalearth/50m/physical/ne_50m_rivers_lake_centerlines.zip",
        "c607d9d7e7702827a7996fff6dc17b87a338c5ed3b52d12c402e0c9669cc7b56",
    ),
    (
        "ne_10m_rivers_lake_centerlines.zip",
        "https://naciscdn.org/naturalearth/10m/physical/ne_10m_rivers_lake_centerlines.zip",
        "ded71b01870855ccfe19b51f2ec14c9bb48fae23c0e9f3c11974d426433b5c38",
    ),
    (
        "ne_10m_populated_places.zip",
        "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_populated_places.zip",
        "cd149186f03d2603e0410da399b980a4357d0ac32d3a2305a49ed3dffcc41d7b",
    ),
    (
        "ne_10m_admin_1_states_provinces.zip",
        "https://naciscdn.org/naturalearth/10m/cultural/ne_10m_admin_1_states_provinces.zip",
        "efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05",
    ),
    (
        "Literata[opsz,wght].ttf",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/literata/Literata%5Bopsz%2Cwght%5D.ttf",
        "b41138c9373112f32abb589cc22e8674b06ed4048b0c513be922bdd26f274440",
    ),
    (
        "Literata-Italic[opsz,wght].ttf",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/literata/Literata-Italic%5Bopsz%2Cwght%5D.ttf",
        "d483dfaeba9cbf4ce71d32a52ee65df82f7e35b15fff8d1011cdb242d1fcd465",
    ),
    (
        "Nunito[wght].ttf",
        "https://raw.githubusercontent.com/google/fonts/main/ofl/nunito/Nunito%5Bwght%5D.ttf",
        "bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207",
    ),
)


def sha256_hesapla(yol: Path) -> str:
    ozet = hashlib.sha256()
    with yol.open("rb") as f:
        for parca in iter(lambda: f.read(1024 * 1024), b""):
            ozet.update(parca)
    return ozet.hexdigest()


def indir_ve_dogrula(hedef_dizin: Path) -> None:
    hedef_dizin.mkdir(parents=True, exist_ok=True)
    satirlar: list[str] = []
    for dosya, url, beklenen in KAYNAKLAR:
        hedef = hedef_dizin / dosya
        if not hedef.is_file():
            print(f"İndiriliyor: {dosya}", flush=True)
            gecici = hedef_dizin / f".{dosya}.tmp"
            with urllib.request.urlopen(url, timeout=180) as yanit, gecici.open("wb") as cikti:
                while True:
                    parca = yanit.read(1024 * 1024)
                    if not parca:
                        break
                    cikti.write(parca)
            gecici.replace(hedef)
        gercek = sha256_hesapla(hedef)
        if gercek != beklenen:
            hedef.unlink(missing_ok=True)
            raise SystemExit(
                f"SHA-256 uyuşmazlığı ({dosya}): beklenen={beklenen}, gerçek={gercek}"
            )
        os.chmod(hedef, 0o644)
        satirlar.append(f"{gercek}  {dosya}")
    (hedef_dizin / "SHA256SUMS").write_text("\n".join(satirlar) + "\n", encoding="utf-8")
    os.chmod(hedef_dizin / "SHA256SUMS", 0o644)


if __name__ == "__main__":
    hedef = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/kaynak")
    indir_ve_dogrula(hedef)
