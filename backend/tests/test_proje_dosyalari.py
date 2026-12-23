import json

from beyin.kaynak.depo import markdown
from beyin.proje_dosyalari import LISTE_SINIRI


def proje_olustur(oturumlu, id, tur="ders"):
    cevap = oturumlu.post("/api/projeler", json={"id": id, "ad": id, "tur": tur})
    assert cevap.status_code == 201, cevap.json()


def test_dosyalar_kayitli_surumu_okur_ve_proje_disina_cikmaz(oturumlu, app):
    for id in ("osmanli", "osmanli-2"):
        proje_olustur(oturumlu, id)
    vault = app.state.vault
    proje = vault.dizin / "dersler/osmanli"
    notlar = proje / "notlar"
    (notlar / ".gizli").mkdir()
    (notlar / ".gizli/icerik.md").write_text("Gizli klasör")
    (notlar / ".gizli.md").write_text("Gizli not")
    (notlar / "rastgele.exe").write_text("Başka biçim")
    (notlar / "Ders notu.md").write_text("---\nbaslik: Dirlik\n---\n\nKayıtlı metin")
    (notlar / "harita.pdf").write_bytes(b"%PDF-1.7")
    (proje / "sinavlar/deneme-2026.md").write_text("# Deneme")
    (vault.dizin / "dersler/osmanli-2/notlar/baska.md").write_text("Başka proje")
    (notlar / "bag.md").symlink_to("../../osmanli-2/notlar/baska.md")
    (notlar / "dizin-bagi").symlink_to("../../osmanli-2/notlar")
    vault.commit("Dosya örnekleri eklendi", "kullanici")

    (notlar / "Ders notu.md").write_text("Kaydedilmemiş düzenleme")
    (notlar / "yeni.md").write_text("Kaydedilmemiş not")
    adres = "/api/projeler/osmanli"
    cevap = oturumlu.get(f"{adres}/dosyalar")
    assert cevap.status_code == 200, cevap.json()
    dosyalar = {dosya["yol"]: dosya for dosya in cevap.json()["dosyalar"]}
    assert set(dosyalar) == {"notlar/Ders notu.md", "notlar/harita.pdf", "sinavlar/deneme-2026.md"}
    assert dosyalar["notlar/Ders notu.md"]["baslik"] == "Dirlik"
    assert dosyalar["notlar/Ders notu.md"]["hedef"] == "/projeler/osmanli/not?yol=notlar%2FDers+notu.md"
    assert dosyalar["sinavlar/deneme-2026.md"]["hedef"] == "/projeler/osmanli/sinav/deneme-2026"

    not_yaniti = oturumlu.get(f"{adres}/dosya", params={"yol": "notlar/Ders notu.md"})
    assert not_yaniti.json()["metin"].endswith("Kayıtlı metin")
    assert not_yaniti.json()["ad"] == "Dirlik"
    # Not araması kasa kökünden yol verir; aynı dosya açılır.
    kokten = oturumlu.get(f"{adres}/dosya", params={"yol": "dersler/osmanli/notlar/Ders notu.md"})
    assert kokten.json()["metin"].endswith("Kayıtlı metin")
    belge = oturumlu.get(dosyalar["notlar/harita.pdf"]["hedef"])
    assert belge.content == b"%PDF-1.7"
    assert belge.headers["content-disposition"] == "attachment; filename*=UTF-8''harita.pdf"

    for yol in (
        "../osmanli-2/notlar/baska.md", "notlar/../../osmanli-2/notlar/baska.md",
        "/dersler/osmanli-2/notlar/baska.md", "notlar/baska.md",
        "notlar/.gizli.md", "notlar/.gizli/icerik.md", "notlar/bag.md",
        "notlar/dizin-bagi/baska.md", "notlar/yeni.md", "notlar/rastgele.exe",
        r"notlar\..\baska.md", "_alan.md", "dersler/osmanli-2/notlar/baska.md",
        "dersler/osmanli/../osmanli-2/notlar/baska.md",
    ):
        assert oturumlu.get(f"{adres}/dosya", params={"yol": yol}).status_code == 404, yol
    assert oturumlu.get("/api/projeler/bilinmeyen/dosyalar").status_code == 404


def test_kaynak_bagi_son_kayitli_kunyeden_okunur(oturumlu, app):
    proje_olustur(oturumlu, "osmanli")
    proje_olustur(oturumlu, "baska")
    vault = app.state.vault
    kartlar = {
        "yeni-kunye": ["osmanli"],
        "eski-kunye": ["alan-osmanli", "baska"],
        "diger-kunye": ["baska"],
        "baglantili-dosya": ["osmanli"],
    }
    with app.state.vt.baglan(yaz=True) as db:
        for citekey, alanlar in kartlar.items():
            kunye = {"baslik": citekey, "tur": "kitap", "alanlar": alanlar, "isleme": "islendi"}
            yol = vault.dizin / "kaynaklar" / citekey / "kaynak.md"
            yol.parent.mkdir(parents=True, exist_ok=True)
            if citekey == "baglantili-dosya":
                yol.symlink_to("../yeni-kunye/kaynak.md")
            else:
                yol.write_text(markdown(kunye, "Özet"))
            db.execute("INSERT INTO kaynak(citekey, tur, durum, kunye) VALUES (?, 'kitap', 'hazir', ?)",
                       (citekey, json.dumps(kunye)))
    vault.commit("Kaynak örnekleri eklendi", "kullanici")
    (vault.dizin / "kaynaklar/diger-kunye/kaynak.md").write_text(
        markdown({"baslik": "Diğer", "tur": "kitap", "alanlar": ["osmanli"]}, ""))
    sonuc = oturumlu.get("/api/projeler/osmanli/dosyalar").json()
    assert sonuc["dosyalar"] == []
    assert [kaynak["citekey"] for kaynak in sonuc["kaynaklar"]] == ["eski-kunye", "yeni-kunye"]
    assert sonuc["kaynaklar"][0] == {
        "citekey": "eski-kunye", "baslik": "eski-kunye", "tur": "kitap", "isleme": "islendi",
        "durum": "hazir", "islenen_bolumler": [], "kismi_nedeni": None,
        "is_durumu": None, "hedef": "/kutuphane?kaynak=eski-kunye",
    }

    proje_olustur(oturumlu, "alan-osmanli")
    kaynaklar = oturumlu.get("/api/projeler/osmanli/dosyalar").json()["kaynaklar"]
    assert [kaynak["citekey"] for kaynak in kaynaklar] == ["yeni-kunye"]
    kaynaklar = oturumlu.get("/api/projeler/alan-osmanli/dosyalar").json()["kaynaklar"]
    assert [kaynak["citekey"] for kaynak in kaynaklar] == ["eski-kunye"]


def test_bos_liste_ve_adet_siniri(oturumlu, app):
    proje_olustur(oturumlu, "genel", "genel")
    adres = "/api/projeler/genel/dosyalar"
    assert oturumlu.get(adres).json() == {"dosyalar": [], "kaynaklar": [], "sinir_asildi": False}
    vault = app.state.vault
    for i in range(LISTE_SINIRI + 1):
        (vault.dizin / f"projeler/genel/notlar/{i:03}.md").write_text("Bir not")
    vault.commit("Çok sayıda not eklendi", "kullanici")
    sonuc = oturumlu.get(adres).json()
    assert len(sonuc["dosyalar"]) == LISTE_SINIRI
    assert sonuc["sinir_asildi"] is True


def test_yazim_ve_icerik_baglantilari(oturumlu, app):
    proje_olustur(oturumlu, "makale", "yazim")
    proje_olustur(oturumlu, "seri", "icerik")
    vault = app.state.vault
    (vault.dizin / "yazim/makale/bolumler/01-giris.md").write_text("# Giriş")
    (vault.dizin / "icerik/seri/taslaklar/gonderi.md").write_text("---\ntip: icerik\nseri: seri\n---\n# Gönderi")
    vault.commit("Yazım ve içerik dosyaları eklendi", "kullanici")
    yazim = oturumlu.get("/api/projeler/makale/dosyalar").json()["dosyalar"][0]
    icerik = oturumlu.get("/api/projeler/seri/dosyalar").json()["dosyalar"][0]
    assert yazim["hedef"] == "/projeler/makale/yazim"
    assert icerik["hedef"] == "/projeler/seri/icerik?taslak=gonderi.md"


def test_basliksiz_dosya_adi_sade_gosterilir():
    from beyin.proje_dosyalari import okunur_ad

    assert okunur_ad("kartlar") == "Kartlar"
    assert okunur_ad("deneme-2026-12-08") == "Deneme sınavı · 8 Aralık 2026"
    assert okunur_ad("cikmis-2025-vize") == "Çıkmış sınav · 2025 vize"
    assert okunur_ad("01-giris") == "Giris"
    assert okunur_ad("literatur-matrisi") == "Literatür matrisi"
    assert okunur_ad("timar-notlari") == "Timar notlari"


def test_kismi_kaynagin_nedeni_ve_bolumleri_gelir(oturumlu, app):
    proje_olustur(oturumlu, "osmanli")
    vault = app.state.vault
    kunye = {"baslik": "Uzun kitap", "tur": "kitap", "alanlar": ["osmanli"], "isleme": "kismi",
             "islenen_bolumler": ["1-80", 120], "kismi_nedeni": "  Kaynak 240 sayfa; 1-80 işlendi.  "}
    yol = vault.dizin / "kaynaklar" / "uzun" / "kaynak.md"
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(markdown(kunye, "Özet"))
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO kaynak(citekey, tur, durum, kunye) VALUES ('uzun', 'kitap', 'hazir', ?)",
                   (json.dumps(kunye),))
    vault.commit("Kısmi kaynak", "kullanici")
    kaynak = oturumlu.get("/api/projeler/osmanli/dosyalar").json()["kaynaklar"][0]
    assert kaynak["islenen_bolumler"] == ["1-80", "120"]
    assert kaynak["kismi_nedeni"] == "Kaynak 240 sayfa; 1-80 işlendi."
