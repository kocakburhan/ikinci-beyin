def test_profil_oturumsuz_reddedilir(istemci):
    assert istemci.get("/api/profil").status_code == 401
    assert istemci.put("/api/profil", json={"ad": "Deniz"}).status_code == 401


def test_profil_sablondaki_ad_okunur_ve_guncellenir(oturumlu, app):
    assert oturumlu.get("/api/profil").json() == {"ad": "Deniz"}

    cevap = oturumlu.put("/api/profil", json={"ad": "  Deniz   Nur "})
    assert cevap.status_code == 200
    assert cevap.json() == {"ad": "Deniz Nur"}
    assert oturumlu.get("/api/profil").json() == {"ad": "Deniz Nur"}

    vault = app.state.vault
    metin = vault.yol("profil/ben.md").read_text(encoding="utf-8")
    assert "ad: Deniz Nur" in metin
    assert '"Deniz Nur" diye hitap et' in metin
    son = vault._git(vault.dizin, "log", "-1", "--format=%s").stdout.decode().strip()
    assert son == "Ad güncellendi"


def test_profil_gecersiz_ad(oturumlu):
    for ad in ["", "   ", "R2D2", "a" * 41]:
        cevap = oturumlu.put("/api/profil", json={"ad": ad})
        assert cevap.status_code == 422, ad
    assert oturumlu.get("/api/profil").json() == {"ad": "Deniz"}
