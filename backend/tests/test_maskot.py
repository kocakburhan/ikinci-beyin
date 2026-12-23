import pytest


def test_maskot_oturumsuz_reddedilir(istemci):
    assert istemci.get("/api/maskot").status_code == 401
    assert istemci.put("/api/maskot", json={"ad": "Pıtırcık"}).status_code == 401


def test_maskot_adi_baslangicta_yok_kaydedilir_ve_silinir(oturumlu):
    assert oturumlu.get("/api/maskot").json() == {"ad": None}

    cevap = oturumlu.put("/api/maskot", json={"ad": "  Pıtırcık   Hanım "})
    assert cevap.status_code == 200
    assert cevap.json() == {"ad": "Pıtırcık Hanım"}
    assert oturumlu.get("/api/maskot").json() == {"ad": "Pıtırcık Hanım"}

    assert oturumlu.put("/api/maskot", json={"ad": "   "}).json() == {"ad": None}
    assert oturumlu.get("/api/maskot").json() == {"ad": None}

    oturumlu.put("/api/maskot", json={"ad": "Çıtır"})
    assert oturumlu.put("/api/maskot", json={"ad": None}).json() == {"ad": None}


@pytest.mark.parametrize("ad", ["Mrs. O'Neil-Ç", "Şeker", "Ayşe’nin"])
def test_maskot_gecerli_adlar(oturumlu, ad):
    assert oturumlu.put("/api/maskot", json={"ad": ad}).json() == {"ad": ad}


@pytest.mark.parametrize("ad", ["a" * 21, "R2D2", "<b>", "-Tire", "emoji 🐤", "a_b"])
def test_maskot_gecersiz_adlar(oturumlu, ad):
    cevap = oturumlu.put("/api/maskot", json={"ad": ad})
    assert cevap.status_code == 422
    assert cevap.json()["hata"] == "gecersiz_ad"
    assert cevap.json()["mesaj"]
    assert oturumlu.get("/api/maskot").json() == {"ad": None}


def test_maskot_fazla_alan_reddedilir(oturumlu):
    assert oturumlu.put("/api/maskot", json={"ad": "Civ", "renk": "sari"}).status_code == 422
