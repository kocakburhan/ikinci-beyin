import json
import sqlite3
import subprocess
from datetime import datetime, timedelta, timezone

import pytest

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.sifirla import SifirlamaHatasi, sifirla
from beyin.vault import Vault

SIMDI = datetime(2026, 12, 9, 12, 0, tzinfo=timezone.utc)


@pytest.fixture
def ortam(tmp_path):
    ayarlar = Ayarlar(veri_dizini=tmp_path / "veri", vault_dizini=tmp_path / "kasa" / "vault")
    ayarlar.vault_dizini.parent.mkdir()
    vt = Veritabani(ayarlar.db_yolu)
    vt.gocleri_uygula()
    with sqlite3.connect(ayarlar.db_yolu) as baglanti:
        baglanti.execute("CREATE TABLE test_izi (x)")
    for ad in ("kaynak-dosyalari/a/kitap.pdf", "yazim-ciktilari/1.pdf", "site/surumler/1/index.html"):
        (ayarlar.veri_dizini / ad).parent.mkdir(parents=True, exist_ok=True)
        (ayarlar.veri_dizini / ad).write_text("test")
    Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini).vault_hazirla()
    (ayarlar.vault_dizini / "test-sayfasi.md").write_text("test")
    return ayarlar


def yedek_yaz(ayarlar, zaman):
    (ayarlar.veri_dizini / "yedek-durumu.json").write_text(json.dumps(
        {"son_basarili": zaman.strftime("%Y-%m-%dT%H:%M:%SZ"), "sonuc": "basarili"}))


def test_onaysiz_ve_yedeksiz_sifirlamaz(ortam):
    with pytest.raises(SifirlamaHatasi):
        sifirla(ortam, onay="evet", simdi=SIMDI)
    with pytest.raises(SifirlamaHatasi):
        sifirla(ortam, onay="SIFIRLA", simdi=SIMDI)
    yedek_yaz(ortam, SIMDI - timedelta(hours=2))
    with pytest.raises(SifirlamaHatasi):
        sifirla(ortam, onay="SIFIRLA", simdi=SIMDI)
    assert (ortam.vault_dizini / "test-sayfasi.md").exists()
    assert (ortam.veri_dizini / "kaynak-dosyalari").exists()


def test_veriyi_ve_kasayi_ilk_hale_dondurur_yedek_durumunu_korur(ortam):
    yedek_yaz(ortam, SIMDI - timedelta(minutes=5))
    sifirla(ortam, onay="SIFIRLA", simdi=SIMDI)

    veri = ortam.veri_dizini
    assert not (veri / "kaynak-dosyalari").exists()
    assert not (veri / "yazim-ciktilari").exists()
    assert (veri / "site").is_dir() and not any((veri / "site").iterdir())
    assert (veri / "yedek-durumu.json").exists()
    with sqlite3.connect(ortam.db_yolu) as baglanti:
        tablolar = {r[0] for r in baglanti.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "test_izi" not in tablolar and "passkey_kullanici" in tablolar

    kasa = ortam.vault_dizini
    assert not (kasa / "test-sayfasi.md").exists()
    assert Vault(kasa, ortam.vault_sablon_dizini).hazir_mi()
    gecmis = subprocess.run(["git", "-C", str(kasa), "log", "--oneline"], capture_output=True, text=True).stdout
    assert len(gecmis.strip().splitlines()) == 1
    assert not [p for p in kasa.parent.iterdir() if p.name.startswith(".eski-vault-")]
