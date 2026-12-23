import pytest
from fastapi.testclient import TestClient

from beyin.ayarlar import Ayarlar
from beyin.giris import eslestirme_kodu_uret
from beyin.main import create_app


@pytest.fixture
def app(tmp_path):
    return create_app(Ayarlar(veri_dizini=tmp_path / "veri", vault_dizini=tmp_path / "vault"))


@pytest.fixture
def istemci(app):
    with TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"}) as client:
        yield client


@pytest.fixture
def oturumlu(istemci, app):
    kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
    cevap = istemci.post("/api/giris/eslestir", json={"kod": kod})
    assert cevap.status_code == 200, cevap.json()
    return istemci
