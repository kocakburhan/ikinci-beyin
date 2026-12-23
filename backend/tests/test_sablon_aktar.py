import shutil

from beyin.vault import Vault
from beyin.vault.sablon_aktar import sablonu_aktar


def _kur(tmp_path, kaynak_sablon):
    sablon = tmp_path / "sablon"
    shutil.copytree(kaynak_sablon, sablon, symlinks=True)
    vault = Vault(tmp_path / "vault", sablon)
    vault.vault_hazirla()
    return vault, sablon


def test_yeni_vault_degismez(tmp_path, app):
    vault, _ = _kur(tmp_path, app.state.vault.sablon)
    assert sablonu_aktar(vault) is None
    assert len(vault.gecmis()) == 1


def test_sistem_dosyasi_guncellenir_yeni_dosya_eklenir(tmp_path, app):
    vault, sablon = _kur(tmp_path, app.state.vault.sablon)
    (sablon / "AGENTS.md").write_text("yeni kurallar\n")
    yeni_beceri = sablon / ".agents/skills/deneme-beceri/SKILL.md"
    yeni_beceri.parent.mkdir(parents=True)
    yeni_beceri.write_text("beceri\n")
    kimlik = sablonu_aktar(vault)
    assert kimlik
    assert (vault.dizin / "AGENTS.md").read_text() == "yeni kurallar\n"
    assert (vault.dizin / ".agents/skills/deneme-beceri/SKILL.md").read_text() == "beceri\n"
    son = vault.gecmis(limit=1)[0]
    assert son["yazar"] == "sistem" and son["commit"] == kimlik
    assert sablonu_aktar(vault) is None


def test_kullanici_ya_da_ajan_degistirdiyse_dokunulmaz(tmp_path, app):
    vault, sablon = _kur(tmp_path, app.state.vault.sablon)
    (vault.dizin / "AGENTS.md").write_text("kişisel düzenleme\n")
    vault.commit("Elle", "kullanici")
    (vault.dizin / ".agents/SEMA.md").write_text("ajan düzenledi\n")
    vault.commit("Ajan", "ajan")
    (sablon / "AGENTS.md").write_text("yeni\n")
    (sablon / ".agents/SEMA.md").write_text("yeni şema\n")
    assert sablonu_aktar(vault) is None
    assert (vault.dizin / "AGENTS.md").read_text() == "kişisel düzenleme\n"
    assert (vault.dizin / ".agents/SEMA.md").read_text() == "ajan düzenledi\n"


def test_yonetilmeyen_dosyalara_dokunulmaz_ve_atlas_dizinleri_olusur(tmp_path, app):
    vault, sablon = _kur(tmp_path, app.state.vault.sablon)
    shutil.rmtree(vault.dizin / "atlas")
    vault.commit("Atlas silindi", "sistem")
    (sablon / "profil/ben.md").write_text("şablon profil\n")
    onceki = (vault.dizin / "profil/ben.md").read_text()
    assert sablonu_aktar(vault)
    assert (vault.dizin / "atlas/anlatilar").is_dir() and (vault.dizin / "atlas/sorular").is_dir()
    assert (vault.dizin / "profil/ben.md").read_text() == onceki
    assert (vault.dizin / ".claude/skills").is_symlink()
