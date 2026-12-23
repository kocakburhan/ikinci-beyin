from concurrent.futures import ThreadPoolExecutor

import pytest

from beyin.http import Hata
from beyin.vault import Vault


def test_vault_hazirla_commit_ozet_gecmis_ve_geri_al(app):
    vault = app.state.vault
    with ThreadPoolExecutor(max_workers=2) as calisanlar:
        list(calisanlar.map(lambda _: vault.vault_hazirla(), range(2)))
    assert vault.hazir_mi()
    assert (vault.dizin / ".claude/skills").is_symlink()
    assert len(vault.gecmis()) == 1
    assert vault.gecmis()[0]["yazar"] == "sistem"
    for yol, icerik in (("not.md", "İlk not\n"), ("ikili.bin", b"\x00ikili")):
        dosya = vault.dizin / yol
        if isinstance(icerik, str):
            dosya.write_text(icerik)
        else:
            dosya.write_bytes(icerik)
    kimlik = vault.commit("İki dosya eklendi", "kullanici")
    assert vault.commit("Boş", "ajan") is None
    assert vault.gecmis("not.md") == [{
        **vault.gecmis()[0], "commit": kimlik, "yazar": "kullanici", "mesaj": "İki dosya eklendi",
    }]
    ozet = vault.degisiklik_ozeti(kimlik)
    assert ozet["dosyalar"] == [
        {"yol": "ikili.bin", "ekleme": None, "silme": None},
        {"yol": "not.md", "ekleme": 1, "silme": 0},
    ]
    assert "+İlk not" in ozet["diff"]
    geri_alma = vault.geri_al(kimlik)
    assert not (vault.dizin / "not.md").exists()
    assert vault.gecmis(limit=1)[0]["commit"] == geri_alma
    assert {"yol": "not.md", "ekleme": 0, "silme": 1} in vault.degisiklik_ozeti(geri_alma)["dosyalar"]


def test_vault_geri_alma_cakismasi_temiz_iptal(app):
    vault = app.state.vault
    vault.vault_hazirla()
    dosya = vault.dizin / "not.md"
    dosya.write_text("bir\n")
    vault.commit("Bir", "ajan")
    dosya.write_text("iki\n")
    kimlik = vault.commit("İki", "ajan")
    dosya.write_text("üç\n")
    son = vault.commit("Üç", "kullanici")
    with pytest.raises(Hata, match="güvenli") as hata:
        vault.geri_al(kimlik)
    assert hata.value.durum == 409
    assert dosya.read_text() == "üç\n"
    assert vault.gecmis(limit=1)[0]["commit"] == son
    assert vault.commit("Boş", "sistem") is None
    assert not (vault.dizin / ".git/REVERT_HEAD").exists()


def test_var_olan_vault_degistirilmez_ve_yol_kacisi_engellenir(tmp_path):
    kok = tmp_path / "vault"
    kok.mkdir()
    (kok / "not.md").write_text("eldeki not")
    vault = Vault(kok, tmp_path / "olmayan-sablon")
    vault.vault_hazirla()
    assert list(kok.iterdir()) == [kok / "not.md"]
    dis = tmp_path / "dis"
    dis.mkdir()
    (kok / "bag").symlink_to(dis, target_is_directory=True)
    for yol in ("../dis", str(dis), "a/../../dis", "bag", "bag/yeni.md", ".git/config", "C:/d", "a\\b"):
        with pytest.raises(Hata) as hata:
            vault.yol(yol)
        assert hata.value.kod == "gecersiz_yol"
    assert vault.yol("yeni/dosya.md").is_relative_to(kok)
