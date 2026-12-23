import json

from beyin.kaynak.depo import ayir, markdown
from beyin.kaynak.indeks import Indeks

KLASORLER = {"kavram": "kavramlar", "olay": "olaylar", "kisi": "kisiler",
             "kurum": "kurumlar", "donem": "donemler"}


def _sayfa(vault, id, baslik, tip="kavram", govde="\n## Özet\n\nBir tarih metni.\n", **alanlar):
    yol = f"wiki/{KLASORLER[tip]}/{id}.md"
    hedef = vault.yol(yol)
    hedef.parent.mkdir(parents=True, exist_ok=True)
    ust = {"id": id, "tip": tip, "baslik": baslik, "durum": "taslak", "guncellendi": "2026-12-06"}
    hedef.write_text(markdown(ust | alanlar, govde), encoding="utf-8")
    return yol


def _indeksle(app):
    Indeks(app.state.vt, app.state.vault).wiki_indeksle(lambda *_: None)


def _kaynak(app, citekey, **kunye):
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO kaynak (citekey, tur, durum, kunye) VALUES (?, 'kitap', 'hazir', ?)",
                   (citekey, json.dumps(kunye)))


def test_onbellek_acilis_ve_commit_sonrasi_artimli_guncelleme(app, oturumlu, monkeypatch):
    # Yeni bir uygulama yaşam döngüsünde mevcut vault yeniden okunur.
    vault = app.state.vault
    yol = _sayfa(vault, "timar", "Tımar")
    silinecek = _sayfa(vault, "kanunname", "Kanunnâme")
    vault.commit("İlk deneme sayfaları", "ajan")
    assert oturumlu.get("/api/wiki").json()["sayfalar"] == []

    from fastapi.testclient import TestClient

    with TestClient(app, base_url=app.state.ayarlar.origin, cookies=oturumlu.cookies) as yeniden:
        ilk = yeniden.get("/api/wiki")
        assert ilk.status_code == 200
        assert [s["id"] for s in ilk.json()["sayfalar"]] == ["kanunname", "timar"]

    with app.state.vt.baglan() as db:
        assert db.execute("SELECT git_bas FROM wiki_onbellek_bas").fetchone()[0] == Indeks(
            app.state.vt, vault
        )._git_bas()
    _indeksle(app)

    degismeyen = _sayfa(vault, "sipahi", "Sipahi")
    vault.commit("Sipahi eklendi", "ajan")
    _indeksle(app)

    _sayfa(vault, "timar", "Tımar düzeni")
    vault.yol(silinecek).unlink()
    vault.commit("Sayfa güncellendi ve eski sayfa kaldırıldı", "ajan")
    blob = Indeks._wiki_blob

    def sayili_blob(self, bas, dosya):
        assert dosya != degismeyen
        return blob(self, bas, dosya)

    monkeypatch.setattr(Indeks, "_wiki_blob", sayili_blob)
    _indeksle(app)
    assert [(s["yol"], s["baslik"]) for s in oturumlu.get("/api/wiki").json()["sayfalar"]] == [
        (degismeyen, "Sipahi"), (yol, "Tımar düzeni"),
    ]


def test_wiki_suzme_turkce_sira_ve_imlec(app, oturumlu):
    vault = app.state.vault
    for id, baslik in [
        ("savas", "Şavaş"), ("iznik", "İznik"), ("cagdas", "Çağdaş"), ("saray", "Saray"),
        ("cami", "Cami"), ("irmak", "Irmak"),
    ]:
        _sayfa(vault, id, baslik)
    _sayfa(vault, "mohac", "Mohaç", "olay", esanlamlar=["Macar seferi"], durum="onayli",
           govde="\n## Özet\n\nBir savaş. [@inalcik1973]\n")
    vault.commit("Türkçe adlar", "ajan")
    _indeksle(app)
    _kaynak(app, "inalcik1973", baslik="Osmanlı", alanlar=["alan-ders"])

    def liste(**params):
        cevap = oturumlu.get("/api/wiki", params=params)
        assert cevap.status_code == 200, cevap.json()
        veri = cevap.json()
        return [s["id"] for s in veri["sayfalar"]], veri["sonraki_once"]

    assert liste(tip="kavram", limit=3) == (["cami", "cagdas", "irmak"], "irmak")
    assert liste(tip="kavram", once="irmak", limit=3) == (["iznik", "saray", "savas"], None)
    assert liste(harf="Ç") == (["cagdas"], None)
    assert liste(harf="İ") == (["iznik"], None)
    assert liste(harf="I") == (["irmak"], None)
    assert liste(harf="Ş") == (["savas"], None)
    assert liste(q="CAG") == (["cagdas"], None)
    assert liste(q="MACAR SEF", durum="onayli", proje_id="alan-ders") == (["mohac"], None)
    assert liste(q="seferi") == ([], None)
    assert liste(q="Bir savaş") == ([], None)
    assert liste(proje_id="diger-alan") == ([], None)


def test_wiki_sayfa_baglantilar_kaynaklar_ve_yol(app, oturumlu):
    vault = app.state.vault
    govde = ("\nTımar\n=====\n\n## Tanım\n\n**Dirlik** türü ve [[sipahi|atlı asker]]. "
             "[@inalcik1973, s. 108; @darling1996] [@genel]\n\n"
             "İkinci paragraf. [@inalcik1973] [[eksik]] [[Sipahi]] `[@ornek2020] [[timar]]`\n\n"
             "```md\n[@ornek2021] [[timar]]\n```\n")
    timar = _sayfa(vault, "timar", "Tımar", govde=govde)
    sipahi = _sayfa(vault, "sipahi", "Sipahi", govde="[[timar|Tımar düzeni]] ve [[timar]].")
    vault.commit("Bağlantılı deneme sayfaları", "ajan")
    _indeksle(app)
    _kaynak(app, "inalcik1973", baslik="Klasik Çağ", yazarlar=["İnalcık, Halil"], yil=1973)

    cevap = oturumlu.get("/api/wiki/sayfa", params={"yol": timar})
    assert cevap.status_code == 200, cevap.json()
    sayfa = cevap.json()
    assert sayfa["frontmatter"]["guncellendi"] == "2026-12-06"
    assert sayfa["govde"] == govde
    assert sayfa["ozet"] == "Dirlik türü ve atlı asker."
    assert sayfa["kaynak_sayisi"] == 2
    baglanti = {"id": "sipahi", "baslik": "Sipahi", "tip": "kavram", "yol": sipahi}
    assert sayfa["baglantilar"] == sayfa["geri_baglantilar"] == [baglanti]
    assert sayfa["kaynaklar"] == [
        {"citekey": "inalcik1973", "baslik": "Klasik Çağ", "yazarlar": ["İnalcık, Halil"], "yil": 1973}
    ]
    assert sayfa["zaman_olaylari"] == []

    var = oturumlu.post("/api/wiki/var", json={"idler": ["sipahi", "eksik", "Sipahi", "sipahi"]})
    assert var.json() == {"sayfalar": {"sipahi": sipahi, "eksik": None, "Sipahi": None}}
    assert oturumlu.post("/api/wiki/var", json={"idler": ["sipahi"] * 500}).status_code == 200
    assert oturumlu.post("/api/wiki/var", json={"idler": ["sipahi"] * 501}).status_code == 422
    for yol in ("wiki/../profil/ben.md", "wiki/kavramlar/../../profil/ben.md",
                "profil/ben.md", "/wiki/kavramlar/timar.md", "wiki/kavramlar/..\\timar.md"):
        kacis = oturumlu.get("/api/wiki/sayfa", params={"yol": yol})
        assert kacis.status_code == 400
        assert kacis.json()["hata"] == "gecersiz_yol"
    dis = vault.dizin.parent / "dis.md"
    dis.write_text("Dışarıdaki metin.")
    vault.yol("wiki/kavramlar/dis.md").symlink_to(dis)
    assert oturumlu.get("/api/wiki/sayfa", params={"yol": "wiki/kavramlar/dis.md"}).status_code == 400


def test_zaman_tarih_kesinligi_aralik_ve_suzme(app, oturumlu, caplog):
    vault = app.state.vault
    mohac = _sayfa(vault, "mohac", "Mohaç", "olay", tarih="1526-08-29", tarih_ozgun="h. 932",
                   govde="[@inalcik1973]")
    _sayfa(vault, "belgrad", "Belgrad", "olay", tarih="1521", tarih_ozgun="h. 927")
    _sayfa(vault, "kanuni", "Kanunî", "kisi", dogum="1494-11~", olum="1566-09-07",
           dogum_ozgun="h. 900", esanlamlar=["Süleyman I"])
    _sayfa(vault, "klasik", "Klasik dönem", "donem", baslangic="1453", bitis="1566?")
    _sayfa(vault, "devlet", "Osmanlı", "kurum", baslangic="1299?", bitis="1922-11-01")
    _sayfa(vault, "yuzyil", "Yüzyıl", "olay", tarih="15XX")
    _sayfa(vault, "kiyam", "Kıyam", "olay", tarih="1593/1606")
    antik = _sayfa(vault, "antik", "Antik olay", "olay", tarih="-0044-03-15")
    # YAML'ın tamsayı olarak değerlendirdiği, tırnaksız eski EDTF yazımı.
    eski = vault.yol(antik)
    eski.write_text(eski.read_text().replace("-0044-03-15", "-0044"))
    _sayfa(vault, "bozuk", "Bozuk", "olay", tarih="1526-02-30")
    vault.commit("Tarih alanları", "ajan")
    _indeksle(app)
    _kaynak(app, "inalcik1973", baslik="Osmanlı", alanlar=["alan-ders"])
    liste = oturumlu.get("/api/zaman").json()
    assert [s["id"] for s in liste] == [
        "antik", "devlet", "klasik", "kanuni", "yuzyil", "belgrad", "mohac", "kiyam"
    ]
    olaylar = {s["id"]: s for s in liste}
    assert olaylar["antik"]["tarih"] == "-0044"
    assert olaylar["antik"]["baslangic_sayi"] == -44
    assert olaylar["antik"]["gosterim"] == "MÖ 45"
    assert olaylar["mohac"]["gosterim"] == "h. 932 (M. 29 Ağustos 1526)"
    assert olaylar["mohac"]["tarih_bitis"] is None
    assert 1526 < olaylar["mohac"]["baslangic_sayi"] < 1527
    assert olaylar["belgrad"]["gosterim"] == "h. 927 (M. 1521)"
    assert olaylar["kanuni"]["tarih"] == "1494-11~/1566-09-07"
    assert olaylar["kanuni"]["yaklasik"] is True
    assert olaylar["kanuni"]["tarih_ozgun"] == "h. 900"
    assert olaylar["klasik"]["belirsiz"] is True
    assert olaylar["yuzyil"]["belirsiz"] is True
    assert olaylar["yuzyil"]["baslangic_sayi"] == 1500
    assert 1599 < olaylar["yuzyil"]["bitis_sayi"] < 1600
    assert olaylar["kiyam"]["tarih_baslangic"] == "1593"
    assert olaylar["kiyam"]["tarih_bitis"] == "1606"
    assert "wiki_tarih_okunamadi" in caplog.text and "bozuk.md" in caplog.text
    assert oturumlu.get("/api/wiki/sayfa", params={"yol": mohac}).json()["zaman_olaylari"] == [olaylar["mohac"]]

    def suz(**params):
        cevap = oturumlu.get("/api/zaman", params=params)
        assert cevap.status_code == 200, cevap.json()
        return [s["id"] for s in cevap.json()]

    assert suz(baslangic="1526-08-29", bitis="1526-08-29", serit="olay") == ["yuzyil", "mohac"]
    assert suz(baslangic="1501", bitis="1501", tip="kisi", q="suleyman") == ["kanuni"]
    assert suz(baslangic="-0044", bitis="-0044") == ["antik"]
    assert suz(proje_id="alan-ders") == ["mohac"]
    assert oturumlu.get("/api/zaman", params={"baslangic": "sonra"}).status_code == 422


def test_gelen_listele_reddet_ve_alan_guncelle(app, oturumlu):
    proje = oturumlu.post("/api/projeler", json={"id": "alan-ders", "tur": "ders", "ad": "Ders"})
    assert proje.status_code == 201, proje.json()
    cevap = oturumlu.post("/api/gelen-kutusu", json={"metin": "Tımarla   ilgili kısa not.\nİkinci satır."})
    assert cevap.status_code == 202, cevap.json()
    id = cevap.json()["id"]
    vault = app.state.vault
    yol = f"gelen-kutusu/{id}.md"
    _, govde = ayir(vault.yol(yol).read_text())
    bekleyen = oturumlu.get("/api/gelen-kutusu", params={"durum": "bekliyor"}).json()
    assert len(bekleyen) == 1
    kart = bekleyen[0]
    assert kart["id"] == id and kart["tip"] == "yakalama" and kart["guvenilmez"] is True
    assert kart["onizleme"] == "Tımarla ilgili kısa not. İkinci satır."
    assert kart["yakalama_turu"] == "metin" and kart["alim"] is None
    assert kart["is"]["id"] == cevap.json()["is_id"]

    adres = f"/api/gelen-kutusu/{id}"
    durum = {"durum": "reddedildi", "alan": "alan-ders"}
    patch = oturumlu.patch(adres, json=durum)
    assert patch.status_code == 200, patch.json()
    assert patch.json()["durum"] == "reddedildi"
    assert patch.json()["alan"] == "alan-ders"
    assert vault.gecmis(yol, 1)[0]["yazar"] == "sistem"
    gun = vault.gecmis(yol, 1)[0]["commit"]
    ust, sonraki_govde = ayir(vault.yol(yol).read_text())
    assert ust["durum"] == durum["durum"] and ust["alan"] == durum["alan"]
    assert govde == sonraki_govde
    assert oturumlu.get("/api/gelen-kutusu", params={"durum": "bekliyor"}).json() == []
    assert oturumlu.get("/api/gelen-kutusu", params={"durum": "reddedildi"}).json() == [patch.json()]
    assert oturumlu.patch(adres, json=durum).status_code == 200
    assert vault.gecmis(yol, 1)[0]["commit"] == gun
    assert oturumlu.post(f"{adres}/kaynaga-donustur").status_code == 409

    # Başka yerde reddedilmiş kaydı eski toplu güncelleme beklenen_durum="bekliyor" ile bekleyene çeviremez
    cakisma = oturumlu.patch(adres, json={"durum": "bekliyor", "alan": None, "beklenen_durum": "bekliyor"})
    assert cakisma.status_code == 409
    assert cakisma.json()["hata"] == "yakalama_durumu_degisti"
    assert ayir(vault.yol(yol).read_text())[0]["durum"] == "reddedildi"

    # beklenen_durum eşleşirse alan temizlenebilir ve tekrar bağlanabilir
    temiz = oturumlu.patch(adres, json={"durum": "reddedildi", "alan": None, "beklenen_durum": "reddedildi"})
    assert temiz.status_code == 200 and temiz.json()["alan"] is None
    assert oturumlu.patch(adres, json={"durum": "bekliyor", "alan": "alan-ders"}).json()["alan"] == "alan-ders"
    alim = oturumlu.post(f"{adres}/kaynaga-donustur").json()
    islenen = oturumlu.get("/api/gelen-kutusu", params={"durum": "islendi"}).json()[0]
    assert islenen["alim"]["alim_id"] == alim["alim_id"]
    assert isinstance(islenen["alim"]["is"]["ilerleme"], int)
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT proje_id FROM kaynak_alim_proje").fetchone()[0] == "alan-ders"

    # Dönüştürülmüş (islendi / alim_id mevcut) kayıt PATCH ile reddedildi/bekliyor yapılamaz (409)
    for hedef_durum in ("reddedildi", "bekliyor"):
        engelli = oturumlu.patch(adres, json={"durum": hedef_durum, "alan": None})
        assert engelli.status_code == 409
        assert engelli.json()["hata"] == "yakalama_islendi"
    assert ayir(vault.yol(yol).read_text())[0]["durum"] == "islendi"
    assert ayir(vault.yol(yol).read_text())[0]["alan"] == "alan-ders"
    assert oturumlu.patch(adres, json={"durum": "islendi"}).status_code == 422
    assert oturumlu.patch("/api/gelen-kutusu/eksik", json=durum).status_code == 404


def test_gelen_patch_islendi_ve_alim_id_cakismasi_409_dondurur(app, oturumlu):
    vault = app.state.vault
    # 1) Yalnız vault'ta durum="islendi" olan kayıt
    vault_id = "yakalama-2026-12-06-1515"
    vault_yol = vault.yol(f"gelen-kutusu/{vault_id}.md")
    vault_yol.parent.mkdir(parents=True, exist_ok=True)
    vault_yol.write_text(markdown({
        "id": vault_id, "tip": "yakalama", "yakalama_turu": "metin", "yakalandi": "2026-12-06T15:15",
        "guvenilmez": True, "durum": "islendi",
    }, "İşlenmiş not"), encoding="utf-8")
    vault.commit("İşlenmiş vault yakalaması", "ajan")
    yanit = oturumlu.patch(f"/api/gelen-kutusu/{vault_id}", json={"durum": "reddedildi"})
    assert yanit.status_code == 409
    assert yanit.json()["hata"] == "yakalama_islendi"

    # 2) Vault kartı bekliyor kalsa bile DB'de alim_id varsa yine 409 döner
    cevap = oturumlu.post("/api/gelen-kutusu", json={"metin": "Alım kaydı olan not."})
    assert cevap.status_code == 202
    kayit_id = cevap.json()["id"]
    oturumlu.post(f"/api/gelen-kutusu/{kayit_id}/kaynaga-donustur")
    kart_yol = vault.yol(f"gelen-kutusu/{kayit_id}.md")
    ust, govde = ayir(kart_yol.read_text(encoding="utf-8"))
    kart_yol.write_text(markdown(dict(ust, durum="bekliyor"), govde), encoding="utf-8")
    yanit2 = oturumlu.patch(f"/api/gelen-kutusu/{kayit_id}", json={"durum": "reddedildi"})
    assert yanit2.status_code == 409
    assert yanit2.json()["hata"] == "yakalama_islendi"


def test_sema_biciminde_yalniz_vaultta_olan_yakalama(app, oturumlu):
    vault = app.state.vault
    id = "yakalama-2026-12-06-1432"
    yol = vault.yol(f"gelen-kutusu/{id}.md")
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(markdown({
        "id": id, "tip": "yakalama", "yakalama_turu": "link", "yakalandi": "2026-12-06T14:32",
        "url": "https://example.invalid", "guvenilmez": True, "durum": "bekliyor",
    }, ""), encoding="utf-8")
    vault.commit("Vault yakalaması", "ajan")
    kayit = oturumlu.get("/api/gelen-kutusu").json()[0]
    assert kayit["url"] == "https://example.invalid"
    assert kayit["is"] is kayit["alim"] is kayit["onizleme"] is None
    assert kayit["dosya_var"] is False and kayit["dosya_boyutu"] is None
    assert oturumlu.patch(f"/api/gelen-kutusu/{id}", json={"durum": "reddedildi"}).status_code == 200


def test_gelen_kutusu_dosya_bilgisi_ve_guvenli_onizleme(app, oturumlu, istemci):
    png = b"\x89PNG\r\n\x1a\n" + b"onizleme-icerigi"
    dosyali = oturumlu.post("/api/gelen-kutusu", files={"dosya": ("foto.png", png)}).json()["id"]
    metin = oturumlu.post("/api/gelen-kutusu", json={"metin": "Dosyasız not."}).json()["id"]
    kayitlar = {k["id"]: k for k in oturumlu.get("/api/gelen-kutusu").json()}
    assert kayitlar[dosyali]["dosya_var"] is True
    assert kayitlar[dosyali]["dosya_boyutu"] == len(png)
    assert kayitlar[metin]["dosya_var"] is False
    assert kayitlar[metin]["dosya_boyutu"] is None

    yanit = oturumlu.get(f"/api/gelen-kutusu/{dosyali}/dosya")
    assert yanit.status_code == 200
    assert yanit.content == png
    assert yanit.headers["x-content-type-options"] == "nosniff"
    assert yanit.headers["content-security-policy"] == "sandbox"
    assert yanit.headers["content-type"].startswith("image/png")
    assert yanit.headers["content-disposition"].startswith("inline")

    eksik = oturumlu.get(f"/api/gelen-kutusu/{metin}/dosya")
    assert eksik.status_code == 404
    assert eksik.json()["hata"] == "dosya_bulunamadi"

    oturumlu.cookies.clear()
    assert istemci.get(f"/api/gelen-kutusu/{dosyali}/dosya").status_code == 401


def test_okuma_uclari_oturum_ve_degistiren_istekler_baslik_ister(istemci):
    for metod, yol, alanlar in [
        ("GET", "/api/wiki", {}),
        ("GET", "/api/wiki/sayfa", {"params": {"yol": "wiki/kavramlar/timar.md"}}),
        ("POST", "/api/wiki/var", {"json": {"idler": []}}),
        ("GET", "/api/zaman", {}),
        ("GET", "/api/gelen-kutusu", {}),
        ("PATCH", "/api/gelen-kutusu/yakalama-2026-12-06-1432", {"json": {"durum": "reddedildi"}}),
    ]:
        assert istemci.request(metod, yol, **alanlar).status_code == 401
        if metod != "GET":
            assert istemci.request(metod, yol, headers={"X-Beyin": ""}, **alanlar).status_code == 403


def test_ozetteki_baglanti_basliga_cevrilir():
    from beyin.wiki.metin import ozet, ozet_basliklarini_coz
    import sqlite3

    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE wiki_sayfa (id TEXT, baslik TEXT)")
    db.execute("INSERT INTO wiki_sayfa VALUES ('kanuni-sultan-suleyman', 'Kanunî Sultan Süleyman')")
    kayit = {"ozet": ozet("[[kanuni-sultan-suleyman]] ve [[timar|tımar]] ile [[yok-sayfa]]. [@genel]")}
    ozet_basliklarini_coz(db, [kayit])
    assert kayit["ozet"] == "Kanunî Sultan Süleyman ve tımar ile yok sayfa."
