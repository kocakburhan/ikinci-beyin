from beyin.kaynak.depo import ayir, markdown, oku, vault_yaz
from beyin.kaynak.vurgular import vurgulari_ayristir, vurgulari_bicimle


def _kaynak_hazirla(app, citekey="inalcik1973"):
    vault = app.state.vault
    yol = f"kaynaklar/{citekey}/kaynak.md"
    icerik = markdown(
        {"id": citekey, "tip": "kaynak", "citekey": citekey, "baslik": "Osmanlı İmparatorluğu"},
        "\n## Özet\n",
    )
    vault_yaz(vault, yol, icerik)
    vault.commit(f"{citekey} kaynağı eklendi", "sistem")


def test_oturum_gerekir(istemci, app):
    _kaynak_hazirla(app)
    assert istemci.get("/api/kaynaklar/inalcik1973/vurgular").status_code == 401
    assert istemci.post("/api/kaynaklar/inalcik1973/vurgular", json={"alinti": "Deneme"}).status_code == 401


def test_olmayan_veya_gecersiz_kaynak(oturumlu):
    assert oturumlu.get("/api/kaynaklar/yok1999/vurgular").status_code == 404
    assert oturumlu.get("/api/kaynaklar/GECERSIZ!/vurgular").status_code == 400
    assert oturumlu.post("/api/kaynaklar/yok1999/vurgular", json={"alinti": "Metin"}).status_code == 404


def test_vurgu_yasam_dongusu_ve_vault_dosyasi(oturumlu, app):
    _kaynak_hazirla(app)
    vault = app.state.vault

    # Başlangıçta dosya yok, boş liste döner.
    bos = oturumlu.get("/api/kaynaklar/inalcik1973/vurgular")
    assert bos.status_code == 200
    assert bos.json() == []

    # Yeni vurgu ekle (notlu, sayfalı, önek/sonek ile).
    ekle = oturumlu.post(
        "/api/kaynaklar/inalcik1973/vurgular",
        json={
            "alinti": "Tımar sistemi vergi gelirini askerî hizmete bağlar.",
            "sayfa": "s. 45",
            "renk": "fistik",
            "not_metni": "Vize sorusu için önemli.\nİltizamla karşılaştır.",
            "onek": "Klasik dönemde ",
            "sonek": " Bu düzen 16. yüzyılda",
        },
    )
    assert ekle.status_code == 201, ekle.json()
    v1 = ekle.json()
    assert v1["id"].startswith("v-")
    assert v1["sayfa"] == "s. 45"
    assert v1["renk"] == "fistik"
    assert v1["alinti"] == "Tımar sistemi vergi gelirini askerî hizmete bağlar."
    assert v1["not_metni"] == "Vize sorusu için önemli.\nİltizamla karşılaştır."
    assert v1["onek"] == "Klasik dönemde"
    assert v1["sonek"] == "Bu düzen 16. yüzyılda"
    assert len(v1["tarih"]) == 10

    # Vault dosyası biçimini ve git commit'ini doğrula.
    dosya = vault.yol("kaynaklar/inalcik1973/vurgular.md")
    assert dosya.is_file()
    ham = oku(dosya)
    ust, _ = ayir(ham)
    assert ust == {
        "id": "inalcik1973-vurgular",
        "tip": "kaynak-vurgular",
        "kaynak": "inalcik1973",
    }
    assert f"## {v1['id']}" in ham
    assert "- sayfa: s. 45" in ham
    assert "- renk: fistik" in ham
    assert "> Tımar sistemi vergi gelirini askerî hizmete bağlar." in ham
    assert "Not: Vize sorusu için önemli.\nİltizamla karşılaştır." in ham

    gecmis = vault.gecmis("kaynaklar/inalcik1973/vurgular.md", limit=5)
    assert len(gecmis) == 1
    assert gecmis[0]["yazar"] == "kullanici"

    # İkinci vurgu (sayfasız, notsuz, varsayılan renk).
    ekle2 = oturumlu.post(
        "/api/kaynaklar/inalcik1973/vurgular",
        json={"alinti": "İkinci satır\nçok satırlı alıntı"},
    )
    assert ekle2.status_code == 201
    v2 = ekle2.json()
    assert v2["sayfa"] is None
    assert v2["renk"] == "pembe"
    assert v2["not_metni"] is None

    # Listeleme her iki vurguyu eksiksiz döndürür.
    liste = oturumlu.get("/api/kaynaklar/inalcik1973/vurgular")
    assert liste.status_code == 200
    assert [v["id"] for v in liste.json()] == [v1["id"], v2["id"]]
    assert liste.json()[1]["alinti"] == "İkinci satır\nçok satırlı alıntı"

    # Rengi güncelle (not korunur).
    g1 = oturumlu.patch(
        f"/api/kaynaklar/inalcik1973/vurgular/{v1['id']}",
        json={"renk": "seftali"},
    )
    assert g1.status_code == 200
    assert g1.json()["renk"] == "seftali"
    assert g1.json()["not_metni"] == "Vize sorusu için önemli.\nİltizamla karşılaştır."

    # Notu temizle (renk korunur).
    g2 = oturumlu.patch(
        f"/api/kaynaklar/inalcik1973/vurgular/{v1['id']}",
        json={"not_metni": ""},
    )
    assert g2.status_code == 200
    assert g2.json()["renk"] == "seftali"
    assert g2.json()["not_metni"] is None

    # Geçersiz renk / null renk reddedilir.
    assert oturumlu.patch(
        f"/api/kaynaklar/inalcik1973/vurgular/{v1['id']}",
        json={"renk": "mor"},
    ).status_code == 422
    assert oturumlu.patch(
        f"/api/kaynaklar/inalcik1973/vurgular/{v1['id']}",
        json={"renk": None},
    ).status_code == 422

    # Silme işlemi + git commit + geri alma testi.
    sil = oturumlu.delete(f"/api/kaynaklar/inalcik1973/vurgular/{v1['id']}")
    assert sil.status_code == 204
    son_liste = oturumlu.get("/api/kaynaklar/inalcik1973/vurgular").json()
    assert [v["id"] for v in son_liste] == [v2["id"]]

    # Silme commit'i geri alınınca vurgu geri gelir.
    son_commit = vault.gecmis("kaynaklar/inalcik1973/vurgular.md", limit=1)[0]["commit"]
    vault.geri_al(son_commit)
    geri_liste = oturumlu.get("/api/kaynaklar/inalcik1973/vurgular").json()
    assert [v["id"] for v in geri_liste] == [v1["id"], v2["id"]]


def test_olmayan_vurgu_hatalari(oturumlu, app):
    _kaynak_hazirla(app)
    assert oturumlu.patch("/api/kaynaklar/inalcik1973/vurgular/v-000000", json={"renk": "sari"}).status_code == 404
    assert oturumlu.delete("/api/kaynaklar/inalcik1973/vurgular/v-000000").status_code == 404
    assert oturumlu.delete("/api/kaynaklar/inalcik1973/vurgular/gecersiz").status_code == 400


def test_ayristirma_ve_bicimleme_gidip_gelme():
    vurgular = [
        {
            "id": "v-a1b2c3",
            "sayfa": "s. 12",
            "renk": "sari",
            "tarih": "2026-12-10",
            "alinti": "Birinci satır\nİkinci satır",
            "not_metni": "İlk not satırı\nİkinci not satırı",
            "onek": "öncesi",
            "sonek": "sonrası",
        },
        {
            "id": "v-d4e5f6",
            "sayfa": None,
            "renk": "pembe",
            "tarih": "2026-12-10",
            "alinti": "Tek satır alıntı",
            "not_metni": None,
            "onek": None,
            "sonek": None,
        },
    ]
    metin = vurgulari_bicimle("ornek2026", vurgular)
    assert vurgulari_ayristir(metin) == vurgular
