from unittest.mock import AsyncMock

from beyin import baglam
from beyin.harness import HarnessHatasi
from beyin.harness.modeller import Model, varsayilan_model

from test_sohbet_cekirdegi import baglan, duzenek, istekler, kadar, mesaj, sohbet_ac


def test_canli_model_listesi_filtre_sira_onbellek_ve_son_basarili_liste(duzenek, monkeypatch):
    app, client, iz, _ = duzenek
    zaman = 100
    monkeypatch.setattr("beyin.harness.modeller.monotonic", lambda: zaman)
    yol = "/api/beyin/modeller"
    cevap = client.get(yol).json()
    assert [model["id"] for model in cevap["modeller"]] == [
        "gpt-6.1-luna", "gpt-6.10-sol", "gpt-6.2-astra",
    ]
    assert [model["aile"] for model in cevap["modeller"]] == ["luna", "sol", "astra"]
    assert cevap["modeller"][1] == {
        "id": "gpt-6.10-sol", "ad": "GPT-6.10-SOL", "aile": "sol",
        "effortlar": ["low", "medium", "high", "xhigh"],
        "aciklama": "Description for gpt-6.10-sol",
    }
    assert cevap["varsayilan"] == {"model": "gpt-6.2-astra", "effort": "medium"}
    assert [istek["params"]["cursor"] for istek in istekler(iz, "model/list")] == [None, "ikinci"]
    zaman += 3599
    assert client.get(yol).json() == cevap
    assert len(istekler(iz, "model/list")) == 2

    katalog = app.state.sohbetler.harness.modeller
    kesinti = AsyncMock(side_effect=HarnessHatasi("Bağlantı kesildi."))
    monkeypatch.setattr(katalog, "getir", kesinti)
    zaman += 1
    assert client.get(yol).json() == cevap
    kesinti.assert_awaited_once()
    zaman += 3600
    katalog.son_basarili = None
    yedek = client.get(yol).json()
    assert [m["id"] for m in yedek["modeller"]] == ["gpt-6-luna", "gpt-6.2-sol", "gpt-6.2-astra"]
    assert yedek["varsayilan"] == {"model": "gpt-6.2-astra", "effort": "medium"}


def test_varsayilan_model_astra_yoksa_sol():
    sol = Model("gpt-6.2-sol", "Sol", "sol", ("medium",), "")
    astra = Model("gpt-6.3-astra", "Astra", "astra", ("medium",), "")
    assert varsayilan_model({"sol": sol, "astra": astra}) is astra
    assert varsayilan_model({"sol": sol}) is sol


def test_model_ve_effort_post_patch_dogrulamasi_ve_tur_parametreleri(duzenek):
    _, client, iz, _ = duzenek
    proje = "/api/projeler/osmanli/sohbetler"
    for url, alanlar in ((proje, {"harness": "codex"}), ("/api/sohbetler", {})):
        for model, effort in (("gpt-6.2-sol", "medium"), ("gpt-7-sol", "medium"), (23, "medium"),
                              ("gpt-6.1-luna", "low"), ("gpt-6.10-sol", "ultra")):
            cevap = client.post(url, json={"ad": "Geçersiz", "model": model, "effort": effort, **alanlar})
            assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_model"
    cevap = client.post(proje, json={"ad": "Tarih", "harness": "codex", "effort": "xhigh"})
    assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_model"
    cevap = client.post(proje, json={"ad": "Tarih", "harness": "codex", "effort": "max"})
    assert cevap.status_code == 201
    ilk = cevap.json()
    assert ilk["model"] is None and ilk["effort"] == "max" and ilk["baglam_yuzde"] is None
    yol = f"/api/sohbetler/{ilk['id']}"

    cevap = client.patch(yol, json={"model": "gpt-6.1-luna", "effort": "low"})
    assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_model"
    assert client.get(yol).json() == ilk
    with baglan(client, yol) as ws:
        kadar(ws, "tur_bitti", mesaj(client, yol, "İlk soru")["tur_id"])
        cevap = client.patch(yol, json={"ad": "Yeni ad", "model": "gpt-6.10-sol", "effort": "xhigh"})
        assert cevap.is_success
        assert client.get(proje).json()[0] == cevap.json()
        kadar(ws, "tur_bitti", mesaj(client, yol, "İkinci soru")["tur_id"])
        cevap = client.patch(yol, json={"model": None, "effort": None})
        assert cevap.is_success and cevap.json()["ad"] == "Yeni ad"
        kadar(ws, "tur_bitti", mesaj(client, yol, "Üçüncü soru")["tur_id"])

    baslangic, = istekler(iz, "thread/start")
    assert baslangic["params"]["model"] == "gpt-6.2-astra"
    assert baslangic["params"]["config"] == {"model_reasoning_effort": "max"}
    turlar = [istek["params"] for istek in istekler(iz, "turn/start")]
    assert [(p["model"], p["effort"]) for p in turlar] == [
        ("gpt-6.2-astra", "max"), ("gpt-6.10-sol", "xhigh"), ("gpt-6.2-astra", "medium"),
    ]
    assert len({p["threadId"] for p in turlar}) == 1


def test_baglam_bildirimi_ve_yardimci_adimi_akista_ve_kayitta(duzenek):
    _, client, _, _ = duzenek
    yol = sohbet_ac(client)
    assert client.get(yol).json()["baglam_yuzde"] is None
    with baglan(client, yol) as ws:
        tur = mesaj(client, yol, "Bağlam")["tur_id"]
        _, akis = kadar(ws, "tur_bitti", tur)
        assert [olay for olay in akis if olay["tur"] == "baglam"] == [
            {"tur": "baglam", "tur_id": tur, "yuzde": 42},
        ]
        assert client.get(yol).json()["baglam_yuzde"] == 42
        adim = "Yardımcı: Kronolojiyi kontrol et"
        adimlar = [olay["metin"] for olay in akis if olay["tur"] == "arac_adimi"]
        assert adimlar == ["Notlarında arıyor", adim, "Yardımcı: Kaynak taraması"]
        assert adimlar == client.get(yol + "/mesajlar").json()["mesajlar"][0]["ek_veriler"]["adimlar"]
        tur = mesaj(client, yol, "Bağlam bilinmiyor")["tur_id"]
        olay, _ = kadar(ws, "baglam", tur)
        assert olay["yuzde"] is None
        kadar(ws, "tur_bitti", tur)
    assert client.get(yol).json()["baglam_yuzde"] is None


def test_genel_sohbet_listesi_paketi_gecmisi_ve_geri_alma(duzenek):
    app, client, iz, kayip = duzenek
    proje_yolu = sohbet_ac(client)
    liste = "/api/sohbetler?tur=genel"
    assert client.get(liste).json() == []
    for id, ad in (("roma", "Roma Projesi"), ("arsiv", "Arşiv Projesi")):
        assert client.post("/api/projeler", json={"id": id, "ad": ad, "tur": "genel"}).is_success
    assert client.patch("/api/projeler/arsiv", json={"arsivli": True}).is_success
    vault = app.state.vault
    (vault.dizin / "profil/kurallar.md").write_text("Kalıcı bir çalışma kuralı")
    kaynak = vault.dizin / "kaynaklar/romali2020"
    kaynak.mkdir()
    (kaynak / "kaynak.md").write_text("---\nalanlar: [alan-arsiv]\n---\n")
    (kaynak / "metin.md").write_text("Roma hakkında proje dışı alıntı.")
    (vault.dizin / "wiki/kavramlar/roma.md").write_text("Roma hakkındaki wiki alıntısı.")
    eski = client.post("/api/sohbetler", json={"ad": "İlk genel"}).json()
    yeni = client.post("/api/sohbetler", json={
        "ad": "İkinci genel", "model": "gpt-6.1-luna", "effort": "high",
    }).json()
    assert yeni["proje_id"] is None and yeni["harness"] == app.state.ayarlar.ana_harness
    assert [sohbet["id"] for sohbet in client.get(liste).json()] == [yeni["id"], eski["id"]]
    yol = f"/api/sohbetler/{eski['id']}"
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("UPDATE sohbet SET son_etkinlik = 0 WHERE id = ?", (yeni["id"],))
    with baglan(client, yol) as ws:
        kadar(ws, "tur_bitti", mesaj(client, yol, "Roma hakkında konuşalım.")["tur_id"])
        kayip.touch()
        kadar(ws, "tur_bitti", mesaj(client, yol, "Roma hakkında devam edelim.")["tur_id"])
        bitis, _ = kadar(ws, "tur_bitti", mesaj(client, yol, "geri alınacak")["tur_id"])
    assert client.get(liste).json()[0]["id"] == eski["id"]
    assert client.get(proje_yolu).json()["proje_id"] == "osmanli"
    paket = istekler(iz, "thread/start")[1]["params"]["developerInstructions"]
    for metin in ("Bu bir genel sohbettir", "yalnızca `gunluk/`", "Kalıcı bir çalışma kuralı", "Roma Projesi",
                  "Osmanlı Tarihi", "proje dışı alıntı", "wiki alıntısı", "Roma hakkında konuşalım."):
        assert metin in paket
    assert "Arşiv Projesi" not in paket and "### Oturum özeti" not in paket
    commit = bitis["degisiklik"]["commit"]
    assert "genel sohbet" in vault._git(vault.dizin, "show", "-s", "--format=%s", commit).stdout.decode()
    kart, = client.get("/api/degisiklikler").json()["degisiklikler"]
    assert kart["proje_id"] is None and kart["sohbet_id"] == eski["id"]
    assert client.post(f"/api/degisiklikler/{commit}/geri-al").is_success
    assert not (vault.dizin / "wiki/kavramlar/silinecek.md").exists()


def test_genel_paket_kartlar_arasinda_butceyi_paylastirir(duzenek):
    app, _, _, _ = duzenek
    vault = app.state.vault
    projeler = [{"id": f"proje-{i}", "tur": "genel"} for i in range(18)]
    for proje in projeler:
        id = proje["id"]
        klasor = vault.dizin / "projeler" / id
        klasor.mkdir(parents=True)
        (klasor / "_alan.md").write_text(f"İçerik {id}\n" + "örnek " * 1000)
    paket = baglam.genel_paket(vault, projeler, "", [])
    assert len(paket) <= baglam.BUTCE
    for proje in projeler:
        id = proje["id"]
        assert f"### Etkin proje kartı ({id})\nİçerik {id}" in paket
    kart_bolumu = paket.split("### Etkin proje kartı", 1)[1]
    assert kart_bolumu.count("… devamı") == len(projeler)
