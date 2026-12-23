import json
import subprocess

import pytest
from fastapi.testclient import TestClient

from beyin.http import Hata
from beyin.main import create_app


@pytest.mark.parametrize(("tur", "kok", "dizinler"), [
    ("genel", "projeler", ["notlar"]),
    ("ders", "dersler", ["notlar", "sinavlar"]),
    ("arastirma", "arastirmalar", ["notlar"]),
    ("yazim", "yazim", ["notlar", "bolumler", "sablon"]),
    ("icerik", "icerik", ["notlar", "taslaklar", "yayinlananlar"]),
])
def test_proje_karti_alt_dizinleri_ve_commit(oturumlu, app, tur, kok, dizinler):
    vault = app.state.vault
    veri = {"id": "osmanli-tarihi", "ad": 'Osmanlı Tarihi: "II" # 📚', "tur": tur}
    cevap = oturumlu.post("/api/projeler", json=veri)
    assert cevap.status_code == 201, cevap.json()
    assert cevap.json()["arsivli"] is False
    dosya = vault.dizin / kok / veri["id"] / "_alan.md"
    kart = dosya.read_text()
    assert "id: alan-osmanli-tarihi\ntip: alan" in kart
    assert f"alan_turu: {tur}" in kart
    assert 'baslik: "Osmanlı Tarihi: \\"II\\" # 📚"' in kart
    for bolum in ("Şu anki durum", "Açık sorular", "Bu alanın kuralları", "Son oturum"):
        assert f"## {bolum}" in kart
    for dizin in dizinler:
        assert (dosya.parent / dizin / ".gitkeep").is_file()
    son = vault.gecmis(limit=1)[0]
    assert son["yazar"] == "sistem"
    assert f"+alan_turu: {tur}" in vault.degisiklik_ozeti(son["commit"])["diff"]
    assert oturumlu.post("/api/projeler", json=veri).status_code == 409
    assert oturumlu.get(f"/api/projeler/{veri['id']}").json()["ad"] == veri["ad"]
    assert oturumlu.get("/api/projeler").json() == [
        dict(cevap.json(), sohbet_sayisi=0, son_sohbet=None, son_sohbetler=[], sohbetler=[], dosya_sayisi=0),
    ]


def test_proje_adlandirma_arsivleme_ve_sayfali_mesajlar(oturumlu, app):
    proje = {"id": "osmanli", "ad": "Osmanlı", "tur": "genel"}
    assert oturumlu.post("/api/projeler", json=proje).status_code == 201
    kart = app.state.vault.dizin / "projeler/osmanli/_alan.md"
    with kart.open("a") as dosya:
        dosya.write("Var olan oturum özeti\n")
    app.state.vault.commit("Son oturum", "ajan")
    cevap = oturumlu.patch("/api/projeler/osmanli", json={"ad": "Yeni ad", "arsivli": True})
    assert cevap.json()["arsivli"] is True
    assert cevap.json()["ad"] == "Yeni ad"
    assert 'baslik: "Yeni ad"' in kart.read_text()
    assert "Var olan oturum özeti" in kart.read_text()
    assert oturumlu.patch("/api/projeler/osmanli", json={"arsivli": False}).json()["arsivli"] is False
    assert oturumlu.patch("/api/projeler/osmanli", json={"ad": None}).status_code == 422

    sohbetler = "/api/projeler/osmanli/sohbetler"
    sohbet = oturumlu.post(sohbetler, json={"ad": "Tımar", "harness": "codex"}).json()
    assert sohbet["harness_thread_id"] is None
    assert oturumlu.get(sohbetler).json() == [sohbet]
    sohbet_yolu = f"/api/sohbetler/{sohbet['id']}"
    assert oturumlu.get(sohbet_yolu).json() == sohbet
    assert oturumlu.get("/api/sohbetler/999999").status_code == 404
    assert oturumlu.patch(sohbet_yolu, json={"ad": "Tımar ve İltizam"}).json()["ad"] == "Tımar ve İltizam"
    mesajlar = sohbet_yolu + "/mesajlar"
    zaman = sohbet["son_etkinlik"] + 10
    with app.state.vt.baglan(yaz=True) as db:
        for sira in range(5):
            db.execute("""
                INSERT INTO mesaj (sohbet_id, rol, icerik, ek_veriler, zaman)
                VALUES (?, 'asistan', ?, ?, ?)
            """, (sohbet["id"], f"**{sira}**", json.dumps({"sira": sira}), zaman + sira))
    sayfa1 = oturumlu.get(mesajlar, params={"limit": 2}).json()
    sayfa2 = oturumlu.get(mesajlar, params={"once": sayfa1["sonraki_once"], "limit": 2}).json()
    sayfa3 = oturumlu.get(mesajlar, params={"once": sayfa2["sonraki_once"], "limit": 2}).json()
    assert [m["ek_veriler"]["sira"] for sayfa in (sayfa1, sayfa2, sayfa3) for m in sayfa["mesajlar"]] == [4, 3, 2, 1, 0]
    assert sayfa3["sonraki_once"] is None
    assert oturumlu.get(sohbetler).json()[0]["son_etkinlik"] == zaman + 4


def test_proje_yalniz_kendi_dosyalarini_commite_ekler(oturumlu, app):
    vault = app.state.vault
    (vault.dizin / "bagimsiz.md").write_text("ayrı değişiklik")
    subprocess.run(["git", "add", "bagimsiz.md"], cwd=vault.dizin, check=True)
    assert oturumlu.post("/api/projeler", json={"id": "x", "ad": "X", "tur": "genel"}).status_code == 201
    son = vault.gecmis(limit=1)[0]["commit"]
    assert {d["yol"] for d in vault.degisiklik_ozeti(son)["dosyalar"]} == {
        "projeler/x/_alan.md", "projeler/x/notlar/.gitkeep",
    }
    assert subprocess.check_output(
        ["git", "diff", "--cached", "--name-only"], cwd=vault.dizin, text=True,
    ).strip() == "bagimsiz.md"


@pytest.mark.parametrize("git_once_tamamlandi", [False, True])
def test_proje_yeniden_baslatmada_yarim_kalan_islemi_tamamlar(oturumlu, app, monkeypatch, git_once_tamamlandi):
    vault = app.state.vault
    onceki_commit = vault._commit

    def kesinti(*args):
        if git_once_tamamlandi:
            onceki_commit(*args)
        raise Hata(503, "test_kesintisi", "Sınama kesintisi.")

    monkeypatch.setattr(vault, "_commit", kesinti)
    veri = {"id": "deneme", "ad": "Deneme", "tur": "genel"}
    assert oturumlu.post("/api/projeler", json=veri).status_code == 503
    assert oturumlu.get("/api/projeler").json() == []
    assert app.state.projeler.bekleyen_kimlikler() == ["deneme"]
    yeni = create_app(app.state.ayarlar)
    with TestClient(yeni, base_url=app.state.ayarlar.origin, cookies=oturumlu.cookies) as client:
        assert client.get("/api/projeler").json()[0]["id"] == "deneme"
        assert yeni.state.projeler.bekleyen_kimlikler() == []
        assert len(yeni.state.vault.gecmis()) == 2


def test_projeler_son_sohbete_gore_siralanir_ve_son_sohbetleri_tasir(oturumlu, app):
    for id in ("eski", "yeni", "sohbetsiz"):
        assert oturumlu.post("/api/projeler", json={"id": id, "ad": id, "tur": "ders"}).status_code == 201
    kimlikler = {}
    for proje, ad in (("eski", "a"), ("eski", "b"), ("eski", "c"), ("eski", "d"), ("yeni", "e")):
        kimlikler[ad] = oturumlu.post(f"/api/projeler/{proje}/sohbetler",
                                      json={"ad": ad, "harness": "codex"}).json()["id"]
    zamanlar = {"a": 100, "b": 400, "c": 300, "d": 200, "e": 500}
    with app.state.vt.baglan(yaz=True) as db:
        for ad, zaman in zamanlar.items():
            db.execute("UPDATE sohbet SET son_etkinlik = ? WHERE id = ?", (zaman, kimlikler[ad]))
        db.execute("UPDATE proje SET guncellendi = 9999999999 WHERE id = 'sohbetsiz'")
    projeler = oturumlu.get("/api/projeler").json()
    assert [p["id"] for p in projeler] == ["yeni", "eski", "sohbetsiz"]
    eski = projeler[1]
    assert eski["sohbet_sayisi"] == 4 and eski["son_sohbet"] == 400
    assert [s["ad"] for s in eski["son_sohbetler"]] == ["b", "c", "d"]
    assert eski["son_sohbetler"][0] == {
        "id": kimlikler["b"], "ad": "b", "son_etkinlik": 400, "harita": None,
    }
    assert projeler[2]["son_sohbetler"] == []


def test_projeler_sohbet_ozetinde_harita_kimligini_tasir(oturumlu):
    proje = {"id": "osmanli", "ad": "Osmanlı", "tur": "ders"}
    assert oturumlu.post("/api/projeler", json=proje).status_code == 201
    harita = oturumlu.post("/api/projeler/osmanli/haritalar", json={"baslik": "Kuruluş"}).json()
    harita_sohbeti = oturumlu.post(
        f"/api/projeler/osmanli/haritalar/{harita['id']}/sohbet"
    ).json()
    siradan = oturumlu.post(
        "/api/projeler/osmanli/sohbetler", json={"ad": "Tımar", "harness": "codex"}
    ).json()
    ozetler = {s["id"]: s for s in oturumlu.get("/api/projeler").json()[0]["sohbetler"]}
    assert ozetler[harita_sohbeti["id"]]["harita"] == harita["id"]
    assert ozetler[harita_sohbeti["id"]]["ad"] == "Harita: Kuruluş"
    assert ozetler[siradan["id"]]["harita"] is None
