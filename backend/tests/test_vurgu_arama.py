from beyin.kaynak.depo import markdown, vault_yaz


def _kaynak_hazirla(app, citekey, baslik, alanlar=None):
    vault = app.state.vault
    kart = {"id": citekey, "tip": "kaynak", "citekey": citekey, "baslik": baslik}
    if alanlar is not None:
        kart["alanlar"] = alanlar
    vault_yaz(vault, f"kaynaklar/{citekey}/kaynak.md", markdown(kart, "\n## Özet\n"))
    vault.commit(f"{citekey} kaynağı eklendi", "sistem")


def _vurgu_ekle(oturumlu, citekey, **veri):
    cevap = oturumlu.post(f"/api/kaynaklar/{citekey}/vurgular", json=veri)
    assert cevap.status_code == 201, cevap.json()
    return cevap.json()


def test_vurgu_arama_filtreler_ve_siralama(oturumlu, app):
    _kaynak_hazirla(app, "inalcik1973", "Osmanlı İmparatorluğu", ["timar"])
    _kaynak_hazirla(app, "berkes1978", "Türkiye'de Çağdaşlaşma", [])
    ilk = _vurgu_ekle(oturumlu, "inalcik1973", alinti="Tımar sistemi vergi gelirini bağlar.",
                     renk="pembe", sayfa="s. 12", not_metni="ŞIK bir izlek")
    ikinci = _vurgu_ekle(oturumlu, "inalcik1973", alinti="İltizam düzeni genişledi.",
                         renk="sari", not_metni="Tımar ile karşılaştır")
    _vurgu_ekle(oturumlu, "berkes1978", alinti="Tanzimat ile değişim",
                renk="pembe", not_metni="Yeni izlek")

    tum = oturumlu.get("/api/vurgular")
    assert tum.status_code == 200, tum.json()
    assert tum.json().keys() == {"vurgular"}
    # Aynı tarih: son eklenen önce gelir.
    assert [v["id"] for v in tum.json()["vurgular"]] == [
        tum.json()["vurgular"][0]["id"], ikinci["id"], ilk["id"],
    ]
    assert tum.json()["vurgular"][0]["citekey"] == "berkes1978"

    # Türkçe harf duyarsız arama: I/İ/ı ve ş sadeleşir; alıntı ve not aranır.
    timar = oturumlu.get("/api/vurgular", params={"q": "TIMAR"}).json()["vurgular"]
    assert {v["id"] for v in timar} == {ilk["id"], ikinci["id"]}
    sik = oturumlu.get("/api/vurgular", params={"q": "sık"}).json()["vurgular"]
    assert [v["id"] for v in sik] == [ilk["id"]]

    renkli = oturumlu.get("/api/vurgular", params={"renk": "sari"}).json()["vurgular"]
    assert [v["id"] for v in renkli] == [ikinci["id"]]

    proje = oturumlu.get("/api/vurgular", params={"proje_id": "timar"}).json()["vurgular"]
    assert {v["id"] for v in proje} == {ilk["id"], ikinci["id"]}
    assert all(v["kaynak_basligi"] == "Osmanlı İmparatorluğu" for v in proje)

    sinirli = oturumlu.get("/api/vurgular", params={"limit": 1}).json()["vurgular"]
    assert len(sinirli) == 1
    assert sinirli[0]["citekey"] == "berkes1978"
    assert set(sinirli[0]) == {
        "citekey", "kaynak_basligi", "id", "sayfa", "renk", "tarih", "alinti", "not_metni",
    }


def test_vurgu_arama_oturum_gerekir(istemci, app):
    _kaynak_hazirla(app, "inalcik1973", "Osmanlı")
    assert istemci.get("/api/vurgular").status_code == 401
