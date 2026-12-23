import json

import pytest
from fastapi.testclient import TestClient

from beyin.ayarlar import Ayarlar
from beyin.giris import eslestirme_kodu_uret
from beyin.main import create_app
from beyin.sohbet import servis


@pytest.fixture
def istemci(tmp_path, monkeypatch):
    monkeypatch.setenv("BEYIN_E2E_SAHTE_MODEL", "1")
    monkeypatch.setattr(servis, "SESSIZLIK_SURESI", 0.5)
    ayarlar = Ayarlar(
        _env_file=None, origin="http://localhost:4173", rp_id="localhost", gelistirme_modu=True,
        veri_dizini=tmp_path / "veri", vault_dizini=tmp_path / "vault",
        sahte_senaryo=tmp_path / "senaryo.json", anlam_modeli="",
    )
    # Her olay arası 0,3 sn: toplam süre sessizlik sınırını aşar ama hiçbir ara aşmaz.
    ayarlar.sahte_senaryo.write_text(json.dumps({"adimlar": [
        {"eslesme": "Uzun", "gecikme_ms": 300,
         "arac_adimlari": ["Bir", "İki", "Üç", "Dört"], "metin_parcalari": ["Bitti"]},
        {"eslesme": "Takıl", "gecikme_ms": 3000, "metin_parcalari": ["Gelmemeli"]},
    ]}), encoding="utf-8")
    app = create_app(ayarlar)
    with TestClient(app, base_url=ayarlar.origin, headers={"X-Beyin": "1"}) as client:
        kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
        assert client.post("/api/giris/eslestir", json={"kod": kod}).is_success
        assert client.post("/api/projeler", json={
            "id": "osmanli", "ad": "Osmanlı Tarihi", "tur": "ders",
        }).status_code == 201
        yield client


def tur_sonu(client, icerik):
    cevap = client.post("/api/projeler/osmanli/sohbetler", json={"ad": icerik, "harness": "codex"})
    yol = f"/api/sohbetler/{cevap.json()['id']}"
    with client.websocket_connect("ws://localhost:4173" + yol + "/akis") as ws:
        kayit = client.post(yol + "/mesajlar", json={"icerik": icerik})
        assert kayit.status_code == 202, kayit.text
        for _ in range(30):
            olay = ws.receive_json()
            if olay["tur"] == "tur_bitti" and olay["tur_id"] == kayit.json()["tur_id"]:
                return olay
    pytest.fail("tur_bitti gelmedi")


def test_ilerleyen_tur_sessizlik_suresinden_uzun_surse_de_kesilmez(istemci):
    bitis = tur_sonu(istemci, "Uzun")
    assert bitis["durum"] == "tamamlandi"
    assert bitis["metin"] == "Bitti"


def test_ilerleme_gostermeyen_tur_sessizlikte_kesilir(istemci):
    bitis = tur_sonu(istemci, "Takıl")
    assert bitis["durum"] == "kesildi"
