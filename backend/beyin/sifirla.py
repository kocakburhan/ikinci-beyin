"""Uygulamayı ilk kurulum hâline döndürür (test oturumlarından sonra, kullanıcıya vermeden önce).

Silinenler: uygulama veritabanı, yüklenen kaynak dosyaları, işlem klasörleri,
yazım çıktıları, site sürümleri ve çalışma kasası (şablondan yeniden kurulur).
Korunanlar: sunucu ayarları (.env), ajan girişleri, yedekler ve yedek durumu.
Servisler durdurulmuş olmalı ve son bir saat içinde başarılı yedek alınmış olmalıdır.
"""
import json
import shutil
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.vault import Vault

ONAY_METNI = "SIFIRLA"
YEDEK_EN_ESKI = timedelta(hours=1)
SILINECEK_KLASORLER = ("kaynak-dosyalari", "kaynak-calisma", "yazim-ciktilari")
DB_DOSYALARI = ("app.db", "app.db-wal", "app.db-shm", "app.db-journal")


class SifirlamaHatasi(Exception):
    pass


def son_yedek_zamani(veri_dizini: Path) -> datetime | None:
    yol = veri_dizini / "yedek-durumu.json"
    if yol.is_symlink() or not yol.is_file():
        return None
    try:
        veri = json.loads(yol.read_text(encoding="utf-8"))
        return datetime.strptime(veri["son_basarili"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (OSError, ValueError, KeyError, TypeError):
        return None


def _sil(yol: Path) -> None:
    if yol.is_symlink() or yol.is_file():
        yol.unlink()
    elif yol.is_dir():
        shutil.rmtree(yol)


def sifirla(ayarlar: Ayarlar, *, onay: str, yedeksiz: bool = False, simdi: datetime | None = None) -> list[str]:
    if onay != ONAY_METNI:
        raise SifirlamaHatasi(f"Onay için --onay {ONAY_METNI} yazılmalı.")
    veri = ayarlar.veri_dizini
    if not yedeksiz:
        zaman = son_yedek_zamani(veri)
        simdi = simdi or datetime.now(timezone.utc)
        if zaman is None or simdi - zaman > YEDEK_EN_ESKI:
            raise SifirlamaHatasi("Son bir saat içinde başarılı yedek yok; önce yedek alın.")

    yapilanlar = []
    for ad in DB_DOSYALARI:
        if (veri / ad).exists() or (veri / ad).is_symlink():
            _sil(veri / ad)
            yapilanlar.append(ad)
    for ad in SILINECEK_KLASORLER:
        if (veri / ad).exists() or (veri / ad).is_symlink():
            _sil(veri / ad)
            yapilanlar.append(ad)
    site = veri / "site"
    if site.is_dir() and not site.is_symlink():
        # Klasörün kendisi site sunucusuna bağlı; yalnızca içi boşaltılır.
        for oge in site.iterdir():
            _sil(oge)
        yapilanlar.append("site")

    vault_dizini = ayarlar.vault_dizini
    if vault_dizini.exists() or vault_dizini.is_symlink():
        with tempfile.TemporaryDirectory(dir=vault_dizini.parent, prefix=".eski-vault-") as gecici:
            vault_dizini.rename(Path(gecici) / "vault")
            Vault(vault_dizini, ayarlar.vault_sablon_dizini).vault_hazirla()
    else:
        Vault(vault_dizini, ayarlar.vault_sablon_dizini).vault_hazirla()
    yapilanlar.append("vault")

    Veritabani(ayarlar.db_yolu).gocleri_uygula()
    return yapilanlar
