from beyin.kaynak.depo import markdown, vault_yaz

YOL = "/api/projeler/timar/yazim/kanitlar"


def _duzenek(oturumlu, app):
    assert oturumlu.post(
        "/api/projeler", json={"id": "timar", "ad": "Tımar", "tur": "yazim"},
    ).is_success
    vault = app.state.vault
    vault_yaz(vault, "kaynaklar/inalcik1973/kaynak.md", markdown(
        {"id": "inalcik1973", "tip": "kaynak", "citekey": "inalcik1973",
         "baslik": "Osmanlı İmparatorluğu", "tur": "kitap"},
        "\n## Özet\n",
    ))
    vault.commit("Kaynak eklendi", "sistem")
    return vault


def _vurgu_ekle(oturumlu, **veri):
    cevap = oturumlu.post("/api/kaynaklar/inalcik1973/vurgular", json=veri)
    assert cevap.status_code == 201, cevap.json()
    return cevap.json()


def test_kanit_ekleme_listeleme_ve_tekrar(oturumlu, app):
    vault = _duzenek(oturumlu, app)
    vurgu = _vurgu_ekle(
        oturumlu, alinti="Tımar sistemi vergi gelirini askerî hizmete bağlar.",
        sayfa="s. 12", renk="fistik",
    )
    diger = _vurgu_ekle(oturumlu, alinti="İltizam düzeni zamanla yaygınlaştı.")

    assert oturumlu.get(YOL).json() == {"kanitlar": []}

    cevap = oturumlu.post(YOL, json={
        "citekey": "inalcik1973", "vurgu_id": vurgu["id"], "aciklama": "Vize için önemli.",
    })
    assert cevap.status_code == 201, cevap.json()
    assert cevap.json() == {
        "citekey": "inalcik1973", "vurgu_id": vurgu["id"],
        "alinti": "Tımar sistemi vergi gelirini askerî hizmete bağlar.",
        "sayfa": "s. 12", "aciklama": "Vize için önemli.", "zaten_var": False,
    }

    dosya = vault.yol("yazim/timar/notlar/kanitlar.md")
    icerik = dosya.read_text(encoding="utf-8")
    assert "> Tımar sistemi vergi gelirini askerî hizmete bağlar." in icerik
    assert "[@inalcik1973, s. 12]" in icerik
    assert "Not: Vize için önemli." in icerik
    gecmis = vault.gecmis("yazim/timar/notlar/kanitlar.md", limit=1)
    assert gecmis[0]["yazar"] == "kullanici"

    # Aynı vurgu ikinci kez eklenmez.
    tekrar = oturumlu.post(YOL, json={
        "citekey": "inalcik1973", "vurgu_id": vurgu["id"], "aciklama": "Farklı açıklama",
    })
    assert tekrar.status_code == 200, tekrar.json()
    assert tekrar.json()["zaten_var"] is True
    assert tekrar.json()["aciklama"] == "Vize için önemli."
    assert dosya.read_text(encoding="utf-8") == icerik

    ikinci = oturumlu.post(YOL, json={"citekey": "inalcik1973", "vurgu_id": diger["id"]})
    assert ikinci.status_code == 201, ikinci.json()
    assert ikinci.json()["sayfa"] is None and ikinci.json()["aciklama"] is None
    assert "[@inalcik1973]" in dosya.read_text(encoding="utf-8")

    liste = oturumlu.get(YOL)
    assert liste.status_code == 200, liste.json()
    assert liste.json() == {"kanitlar": [
        {"citekey": "inalcik1973", "vurgu_id": vurgu["id"],
         "alinti": "Tımar sistemi vergi gelirini askerî hizmete bağlar.",
         "sayfa": "s. 12", "aciklama": "Vize için önemli."},
        {"citekey": "inalcik1973", "vurgu_id": diger["id"],
         "alinti": "İltizam düzeni zamanla yaygınlaştı.",
         "sayfa": None, "aciklama": None},
    ]}


def test_kanit_hatalar(oturumlu, app):
    _duzenek(oturumlu, app)
    vurgu = _vurgu_ekle(oturumlu, alinti="Bir alıntı.")

    assert oturumlu.post(YOL, json={
        "citekey": "GECERSIZ!", "vurgu_id": vurgu["id"],
    }).status_code == 400
    assert oturumlu.post(YOL, json={
        "citekey": "yok1999", "vurgu_id": vurgu["id"],
    }).status_code == 404
    assert oturumlu.post(YOL, json={
        "citekey": "inalcik1973", "vurgu_id": "v-000000",
    }).status_code == 404
    assert oturumlu.post(YOL, json={
        "citekey": "inalcik1973", "vurgu_id": "gecersiz",
    }).status_code == 400
    assert oturumlu.post(YOL, json={
        "citekey": "inalcik1973", "vurgu_id": vurgu["id"], "fazla": 1,
    }).status_code == 422
    assert oturumlu.get("/api/projeler/osmanli/yazim/kanitlar").status_code == 404
