import base64
import io

from PIL import Image

from beyin.sohbet.gorseller import dizin, yetimleri_sil

from test_kaynak_gorsel import _png
from test_sohbet_cekirdegi import baglan, duzenek, istekler, kadar, sohbet_ac  # noqa: F401


def _ekle(client, yol, icerik=None, ad="harita.png"):
    return client.post(yol + "/gorseller", files={"dosya": (ad, icerik or _png())})


def _gonder(client, yol, icerik, gorseller):
    cevap = client.post(yol + "/mesajlar", json={"icerik": icerik, "gorseller": gorseller})
    assert cevap.status_code == 202, cevap.text
    return cevap.json()


def test_sohbet_gorseli_metin_tanima_olmadan_modele_gider(duzenek):  # noqa: F811
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    cevap = _ekle(client, yol)
    assert cevap.status_code == 201, cevap.text
    gorsel = cevap.json()
    assert gorsel["kutuphane"] is None and gorsel["adres"] == f"/api/sohbet-gorselleri/{gorsel['id']}"

    # Gönderilmeden kütüphane kararı verilemez.
    assert client.post(gorsel["adres"] + "/kutuphane", json={"ekle": False}).status_code == 409

    with baglan(client, yol) as ws:
        kayit = _gonder(client, yol, "", [gorsel["id"]])
        kadar(ws, "tur_bitti", kayit["tur_id"])

    girdi = istekler(iz, "turn/start")[-1]["params"]["input"]
    assert girdi[0]["text"] == "Ekteki görsele bak."
    assert len(girdi) == 2 and girdi[1]["type"] == "image"
    veri = base64.b64decode(girdi[1]["url"].split(",", 1)[1])
    assert Image.open(io.BytesIO(veri)).size == (400, 300)

    mesajlar = client.get(yol + "/mesajlar").json()["mesajlar"]
    kullanici = next(m for m in mesajlar if m["rol"] == "kullanici")
    assert kullanici["icerik"] == "" and [g["id"] for g in kullanici["gorseller"]] == [gorsel["id"]]
    assert all(m["gorseller"] == [] for m in mesajlar if m["rol"] != "kullanici")

    goruntu = client.get(gorsel["adres"])
    assert goruntu.status_code == 200 and goruntu.headers["content-type"] == "image/png"
    assert goruntu.headers["content-security-policy"] == "sandbox"

    # Aynı görsel ikinci bir mesaja bağlanamaz.
    cevap = client.post(yol + "/mesajlar", json={"icerik": "tekrar", "gorseller": [gorsel["id"]]})
    assert cevap.status_code == 409
    assert client.get(yol + "/mesajlar").json()["mesajlar"][0]["id"] == mesajlar[0]["id"]


def test_kutuphane_karari_hayir_ve_evet(duzenek):  # noqa: F811
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    ilk, ikinci = _ekle(client, yol).json(), _ekle(client, yol, _png(renk="black"), ad="ferman.jpg").json()
    with baglan(client, yol) as ws:
        kayit = _gonder(client, yol, "Bunlar ne?", [ilk["id"], ikinci["id"]])
        kadar(ws, "tur_bitti", kayit["tur_id"])
    assert len(istekler(iz, "turn/start")[-1]["params"]["input"]) == 3

    hayir = client.post(ilk["adres"] + "/kutuphane", json={"ekle": False}).json()
    assert hayir["kutuphane"] == "hayir" and hayir["alim_id"] is None

    evet = client.post(ikinci["adres"] + "/kutuphane", json={"ekle": True})
    assert evet.status_code == 200, evet.text
    assert evet.json()["kutuphane"] == "eklendi" and evet.json()["alim_id"]
    alim = client.get(f"/api/kaynaklar/alim/{evet.json()['alim_id']}").json()
    assert alim["durum"] == "donustur"
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT proje_id FROM kaynak_alim_proje").fetchone()[0] == "osmanli"

    # Karar bir kez verilir; ikinci istek ikinci bir alım açmaz.
    tekrar = client.post(ikinci["adres"] + "/kutuphane", json={"ekle": True}).json()
    assert tekrar["alim_id"] == evet.json()["alim_id"]
    assert client.post(ilk["adres"] + "/kutuphane", json={"ekle": True}).json()["kutuphane"] == "hayir"
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM kaynak_alim").fetchone()[0] == 1


def test_gecersiz_gorseller_reddedilir(duzenek):  # noqa: F811
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    diger = sohbet_ac(client, ad="Başka")
    assert _ekle(client, yol, b"%PDF-1.4\n", ad="belge.pdf").status_code == 415
    assert _ekle(client, yol, b"\x89PNG\r\n\x1a\nbozuk", ad="bozuk.png").status_code == 415
    assert _ekle(client, "/api/sohbetler/999999").status_code == 404

    baskasinin = _ekle(client, diger).json()
    assert client.post(yol + "/mesajlar", json={"icerik": "x", "gorseller": [baskasinin["id"]]}).status_code == 409
    assert client.post(yol + "/mesajlar", json={"icerik": "", "gorseller": []}).status_code == 422
    assert client.post(yol + "/mesajlar", json={"icerik": "x", "gorseller": list(range(1, 12))}).status_code == 422


def test_sohbet_silinince_gorsel_kayitlari_ve_dosyalari_temizlenir(duzenek):  # noqa: F811
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    gorsel = _ekle(client, yol).json()
    assert client.delete(yol).status_code == 204
    assert client.get(gorsel["adres"]).status_code == 404
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM sohbet_gorseli").fetchone()[0] == 0
    assert len(list(dizin(app.state.ayarlar).iterdir())) == 1
    yetimleri_sil(app.state.ayarlar, app.state.vt, en_az_yas=-10)
    assert list(dizin(app.state.ayarlar).iterdir()) == []
