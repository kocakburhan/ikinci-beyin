from pathlib import Path

from beyin.harness.codex import arac_aciklamasi

KASA = Path("/vault")


def test_dosya_yazimi_sade_sayfa_adiyla_gosterilir():
    oge = {"type": "fileChange", "changes": [{"path": "/vault/wiki/kavramlar/timar-sistemi.md"}]}
    assert arac_aciklamasi(oge, KASA) == "Yazıyor: Ansiklopedi · Timar sistemi"
    oge = {"type": "fileChange", "changes": [{"path": "dersler/osmanli/_alan.md"}]}
    assert arac_aciklamasi(oge, KASA) == "Yazıyor: Ders · Proje kartı"
    oge = {"type": "fileChange", "changes": [{"path": "yazim/makale/iltizam.md"}]}
    assert arac_aciklamasi(oge, KASA) == "Yazıyor: Yazım · İltizam"


def test_teknik_yol_gosterilmez():
    for yol in ("/vault/.git/config", "/etc/passwd", "kaynaklar/a/metin.md"):
        oge = {"type": "fileChange", "changes": [{"path": yol}]}
        assert arac_aciklamasi(oge, KASA) == "Dosyaları güncelliyor"
    assert arac_aciklamasi({"type": "commandExecution", "commandActions": []}, KASA) == "Notlarını inceliyor"


def test_sayfanin_kendi_basligi_ve_bolum_numarasi(tmp_path):
    bolum = tmp_path / "yazim/timar/bolumler"
    bolum.mkdir(parents=True)
    (bolum / "01-giris.md").write_text("---\ntip: bolum\nbaslik: Giriş\nsira: 1\n---\n")
    (bolum / "02-mali-mantik.md").write_text("---\ntip: bolum\n---\n")
    def degisim(yol):
        return arac_aciklamasi({"type": "fileChange", "changes": [{"path": str(tmp_path / yol)}]}, tmp_path)
    assert degisim("yazim/timar/bolumler/01-giris.md") == "Yazıyor: Yazım · Giriş"
    assert degisim("yazim/timar/bolumler/02-mali-mantik.md") == "Yazıyor: Yazım · Mali mantik"


def test_degisiklik_kartinda_sayfa_basligi(app):
    from beyin.sohbet.kartlar import kart_verisi
    vault = app.state.vault
    vault.vault_hazirla()
    dosya = vault.dizin / "wiki/kavramlar/timar-sistemi.md"
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text("---\ntip: kavram\nbaslik: Tımar sistemi\n---\nMetin\n")
    commit = vault.commit("Sayfa", "ajan")
    dosyalar = {d["yol"]: d for d in kart_verisi(vault, commit)["dosyalar"]}
    assert dosyalar["wiki/kavramlar/timar-sistemi.md"]["baslik"] == "Tımar sistemi"
