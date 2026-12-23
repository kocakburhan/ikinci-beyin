import io
import tarfile

import pytest

from beyin.isler.calistirici import calistir
from beyin.site import isler
from beyin.site.arsiv import arsivi_ac, cikti_arsivle


def sahte_derleyici(girdi, cikti):
    with tarfile.open(fileobj=girdi) as kaynak:
        adlar = kaynak.getnames()
        assert "tema/astro.config.mjs" in adlar
        assert "ozel.md" not in adlar
        metin = kaynak.extractfile("icerik/tr/sayfalar/hakkimda.md").read()
    with tarfile.open(fileobj=cikti, mode="w") as hedef:
        for ad, icerik in {"index.html": metin, "en/index.html": b"English", "dosyalar/cv.pdf": b"%PDF"}.items():
            uye = tarfile.TarInfo(ad)
            uye.size = len(icerik)
            hedef.addfile(uye, io.BytesIO(icerik))


@pytest.fixture
def isci(app, monkeypatch):
    ayarlar = app.state.ayarlar
    monkeypatch.setenv("BEYIN_VERI_DIZINI", str(ayarlar.veri_dizini))
    monkeypatch.setenv("BEYIN_VAULT_DIZINI", str(ayarlar.vault_dizini))
    monkeypatch.setattr(isler, "derleyiciye_gonder", sahte_derleyici)

    def calistir_is():
        kuyruk = app.state.kuyruk
        is_ = kuyruk.al()
        assert is_["tur"] == "site_derle"
        calistir(kuyruk, is_)
        return kuyruk.getir(is_["id"])

    return calistir_is


def test_onizleme_kayitli_anlik_goruntuyu_sunar_ve_yayin_acik_onay_ister(oturumlu, app, isci):
    vault = app.state.vault
    kok = app.state.ayarlar.veri_dizini / "site"
    site = "/api/site"
    ilk = oturumlu.get(f"{site}/durum").json()
    assert ilk["canli"] is None and ilk["bekleyen_degisiklik"]

    cevap = oturumlu.post(f"{site}/onizleme")
    assert cevap.status_code == 202
    is_id = cevap.json()["is_id"]
    son_is = oturumlu.get(f"{site}/durum").json()["son_is"]
    surum = son_is["surum"]
    assert son_is["is_id"] == is_id
    assert oturumlu.post(f"{site}/yayinla", json={"surum": surum}).status_code == 404

    vault.yol("ozel.md").write_text("Özel not")
    vault.yol("site/icerik/tr/sayfalar/hakkimda.md").write_text("Yeni içerik")
    vault.commit("Site ve özel not", "kullanici")
    assert isci()["durum"] == "bitti"
    assert not (kok / "canli").exists()
    assert oturumlu.get(f"{site}/surumler").json() == []

    onizleme = f"{site}/onizleme/{surum}"
    cevap = oturumlu.get(onizleme + "/")
    assert "Merhaba, ben Deniz Örnek" in cevap.text
    assert "script-src 'none'" in cevap.headers["Content-Security-Policy"]
    assert "sandbox allow-same-origin" in cevap.headers["Content-Security-Policy"]
    assert onizleme + "/" in cevap.headers["Content-Security-Policy"]
    assert cevap.headers["cache-control"] == "no-store"
    assert cevap.headers["x-robots-tag"].startswith("noindex")
    assert oturumlu.get(onizleme + "/en", follow_redirects=False).status_code == 307
    assert oturumlu.get(onizleme + "/en/").text == "English"
    assert "attachment" in oturumlu.get(onizleme + "/dosyalar/cv.pdf").headers["content-disposition"]
    assert oturumlu.get(onizleme + "/%2E%2E/yayin.kilit").status_code == 404

    assert oturumlu.post(f"{site}/yayinla", json={"surum": surum}, headers={"X-Beyin": "0"}).status_code == 403
    assert oturumlu.post(f"{site}/yayinla", json={"surum": surum}).status_code == 200
    durum = oturumlu.get(f"{site}/durum").json()
    assert durum["canli"]["surum"] == surum and durum["bekleyen_degisiklik"]
    assert "Merhaba, ben Deniz Örnek" in (kok / "canli/icerik/index.html").read_text()

    oturumlu.cookies.clear()
    for yol in ["/durum", "/surumler", f"/onizleme/{surum}/"]:
        assert oturumlu.get(site + yol).status_code == 401
    for yol in ["/yayinla", "/geri-al", "/onizleme"]:
        assert oturumlu.post(site + yol, json={"surum": surum}).status_code == 401


def test_geri_al_yalniz_yayinlanmis_surume_doner_ve_ozel_degisiklik_sayilmaz(oturumlu, app, isci):
    site = "/api/site"

    def derle():
        assert oturumlu.post(f"{site}/onizleme").status_code == 202
        assert isci()["durum"] == "bitti"
        return oturumlu.get(f"{site}/durum").json()["son_onizleme"]["surum"]

    ilk = derle()
    assert oturumlu.post(f"{site}/yayinla", json={"surum": ilk}).status_code == 200
    vault = app.state.vault
    vault.yol("ozel.md").write_text("Özel not")
    vault.commit("Site dışı değişiklik", "kullanici")
    durum = oturumlu.get(f"{site}/durum").json()
    assert not durum["bekleyen_degisiklik"] and durum["onizleme_guncel"]

    vault.yol("site/icerik/tr/sayfalar/hakkimda.md").write_text("İkinci sürüm")
    vault.commit("Site değişikliği", "kullanici")
    ikinci = derle()
    assert oturumlu.post(f"{site}/geri-al", json={"surum": ikinci}).status_code == 409
    assert oturumlu.post(f"{site}/yayinla", json={"surum": ikinci}).status_code == 200
    kayit = oturumlu.post(f"{site}/geri-al", json={"surum": ilk}).json()
    assert [r["surum"] for r in oturumlu.get(f"{site}/surumler").json()] == [ilk, ikinci]
    assert oturumlu.get(f"{site}/durum").json()["canli"] == kayit
    kok = app.state.ayarlar.veri_dizini / "site"
    assert "Merhaba, ben Deniz Örnek" in (kok / "canli/icerik/index.html").read_text()
    assert (kok / "surumler" / ikinci / "index.html").read_text() == "İkinci sürüm"


def test_vault_baglantisi_derlenmez_ve_canliya_ulasmaz(oturumlu, app, isci):
    vault = app.state.vault
    (vault.dizin / "site" / "baglanti").symlink_to("../AGENTS.md")
    vault.commit("Bağlantı içeren site", "kullanici")
    assert oturumlu.post("/api/site/onizleme").status_code == 202
    assert isci()["durum"] == "hata"
    durum = oturumlu.get("/api/site/durum").json()
    assert durum["son_onizleme"] is None and durum["canli"] is None


@pytest.mark.parametrize("ad,tur", [("../dis", tarfile.REGTYPE), ("bag", tarfile.SYMTYPE), ("bag", tarfile.LNKTYPE)])
def test_arsiv_dizin_disi_yollari_ve_baglantilari_reddeder(tmp_path, ad, tur):
    veri = io.BytesIO()
    with tarfile.open(fileobj=veri, mode="w") as arsiv:
        uye = tarfile.TarInfo(ad)
        uye.type = tur
        uye.linkname = "/etc/passwd"
        arsiv.addfile(uye)
    veri.seek(0)
    with pytest.raises(ValueError):
        arsivi_ac(veri, tmp_path)


def test_cikti_boyutu_ve_baglantilari_reddedilir(tmp_path, monkeypatch):
    from beyin.site import arsiv

    (tmp_path / "index.html").write_bytes(b"anasayfa")
    (tmp_path / "baglanti").symlink_to("index.html")
    with pytest.raises(ValueError, match="Geçersiz site çıktısı"):
        cikti_arsivle(tmp_path, io.BytesIO())
    (tmp_path / "baglanti").unlink()
    monkeypatch.setattr(arsiv, "BOYUT_SINIRI", 2)
    with pytest.raises(ValueError, match="sınırı"):
        cikti_arsivle(tmp_path, io.BytesIO())
