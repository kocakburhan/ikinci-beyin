from beyin.yazim.koruma import kullanici_alanlarini_koru
from beyin.wiki.metin import wiki_ayir

YOL = "yazim/timar/proje.md"
ILK = "---\nid: timar\ntip: yazim\nasama: 0\natif_stili: isnad\nsablon: sablon/yuklenen.docx\n---\n\n## Amaç ve kapsam\n"


def _hazirla(app):
    vault = app.state.vault
    vault.vault_hazirla()
    dosya = vault.dizin / YOL
    dosya.parent.mkdir(parents=True)
    dosya.write_text(ILK)
    vault.commit("Proje", "sistem")
    return vault, dosya


def test_ajan_atif_stilini_ve_sablonu_degistiremez(app):
    vault, dosya = _hazirla(app)
    dosya.write_text(
        "---\nid: timar\ntip: yazim\nyazim_turu: makale\natif_stili: belirlenecek\nasama: 1\n---\n\n"
        "## Amaç ve kapsam\n\nMali dönüşüm.\n"
    )
    assert kullanici_alanlarini_koru(vault) == [YOL]
    ust, govde = wiki_ayir(dosya.read_text())
    assert ust["atif_stili"] == "isnad"
    assert ust["sablon"] == "sablon/yuklenen.docx"
    assert ust["asama"] == 1 and ust["yazim_turu"] == "makale"
    assert "Mali dönüşüm." in govde


def test_korunan_alanlar_degismediyse_dosyaya_dokunulmaz(app):
    vault, dosya = _hazirla(app)
    yeni = ILK.replace("asama: 0", "asama: 2") + "\nPlan.\n"
    dosya.write_text(yeni)
    assert kullanici_alanlarini_koru(vault) == []
    assert dosya.read_text() == yeni


def test_secim_yapilmamissa_ajan_alani_doldurabilir(app):
    vault = app.state.vault
    vault.vault_hazirla()
    dosya = vault.dizin / YOL
    dosya.parent.mkdir(parents=True)
    dosya.write_text("---\nid: timar\ntip: yazim\nasama: 0\n---\n")
    vault.commit("Proje", "sistem")
    dosya.write_text("---\nid: timar\ntip: yazim\nasama: 0\natif_stili: apa\n---\n")
    assert kullanici_alanlarini_koru(vault) == []
    assert wiki_ayir(dosya.read_text())[0]["atif_stili"] == "apa"
