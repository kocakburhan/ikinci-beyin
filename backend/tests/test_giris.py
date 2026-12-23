import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from webauthn.helpers import bytes_to_base64url

from beyin import giris


def eslestir(client, kod, cihaz_adi=None):
    return client.post("/api/giris/eslestir", json={"kod": kod, "cihaz_adi": cihaz_adi})


def test_eslestirme_komutu_link_uretir(istemci, app):
    ortam = {k: v for k, v in os.environ.items() if not k.startswith("BEYIN_")}
    ortam["BEYIN_VERI_DIZINI"] = str(app.state.ayarlar.veri_dizini)
    ortam["BEYIN_VAULT_DIZINI"] = str(app.state.ayarlar.vault_dizini)
    sonuc = subprocess.run(
        [sys.executable, "-m", "beyin.yonetim", "eslestirme-linki", "--cihaz-adi", "Tablet"],
        env=ortam, check=True, capture_output=True, text=True,
    )
    adres, kod = sonuc.stdout.strip().split("#", 1)
    assert adres == "https://beyin.example.com/eslestir"
    assert eslestir(istemci, kod).json()["ad"] == "Tablet"


def test_eslestirme_kodu_tek_kullanim_ve_hash(istemci, app):
    kod = giris.eslestirme_kodu_uret(app.state.vt, "Telefon")
    with app.state.vt.baglan() as db:
        kayit = db.execute("SELECT * FROM eslestirme").fetchone()
        assert kayit["kod_ozeti"] == giris.ozet(kod)
        assert kayit["bitis"] == pytest.approx(giris.simdi() + 86400, abs=2)
    cevap = eslestir(istemci, kod)
    assert cevap.status_code == 200
    assert cevap.json()["ad"] == "Telefon"
    assert eslestir(istemci, kod).status_code == 401


def test_eslestirme_yarismasi(istemci, app):
    kod = giris.eslestirme_kodu_uret(app.state.vt)

    def dene(_):
        # Aynı açık ASGI uygulamasına, ayrı istemcilerle istek gönderilir.
        client = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
        return eslestir(client, kod).status_code

    with ThreadPoolExecutor(max_workers=2) as calisanlar:
        assert sorted(calisanlar.map(dene, range(2))) == [200, 401]


def test_eslestirme_suresi_ve_artarak_kilitlenme(istemci, app, monkeypatch):
    saat = [1_000_000]
    monkeypatch.setattr(giris, "simdi", lambda: saat[0])
    kod = giris.eslestirme_kodu_uret(app.state.vt)
    saat[0] += 86400
    assert eslestir(istemci, kod).status_code == 401
    for _ in range(3):
        assert eslestir(istemci, "yanlis").status_code == 401
    cevap = eslestir(istemci, "yanlis")
    assert cevap.status_code == 429
    assert cevap.headers["retry-after"] == "900"
    yeni_kod = giris.eslestirme_kodu_uret(app.state.vt)
    assert eslestir(istemci, yeni_kod).status_code == 429
    saat[0] += 900
    for _ in range(4):
        assert eslestir(istemci, "yanlis").status_code == 401
    assert eslestir(istemci, "yanlis").headers["retry-after"] == "1800"
    saat[0] += 1800
    assert eslestir(istemci, yeni_kod).status_code == 200
    with app.state.vt.baglan() as db:
        sayilar = dict(db.execute("SELECT sonuc, count(*) FROM giris_olayi GROUP BY sonuc"))
        assert sayilar == {"basarisiz": 10, "basarili": 1, "kilitli": 1}


def test_oturum_cerez_yenileme_iptal_ve_cikis(istemci, app, monkeypatch):
    saat = [1_000_000]
    monkeypatch.setattr(giris, "simdi", lambda: saat[0])
    cevap = eslestir(istemci, giris.eslestirme_kodu_uret(app.state.vt), "Tablet")
    cerez = cevap.headers["set-cookie"]
    for bayrak in ("HttpOnly", "Secure", "SameSite=strict", "Max-Age=31536000", "Path=/api"):
        assert bayrak in cerez
    token = istemci.cookies.get(giris.CEREZ)
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT belirtec_ozeti FROM oturum").fetchone()[0] == giris.ozet(token)
    diger = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
    cihaz_id = eslestir(diger, giris.eslestirme_kodu_uret(app.state.vt), "Telefon").json()["id"]
    saat[0] += 600
    yenileme = istemci.get("/api/oturum")
    assert yenileme.json()["bitis"] == saat[0] + giris.YIL
    assert "Max-Age=31536000" in yenileme.headers["set-cookie"]
    assert len(istemci.get("/api/oturumlar").json()) == 2
    assert istemci.delete(f"/api/oturumlar/{cihaz_id}").status_code == 204
    assert diger.get("/api/oturum").status_code == 401
    assert len(istemci.get("/api/oturumlar").json()) == 1
    cevap = istemci.post("/api/cikis")
    assert cevap.status_code == 204
    assert "Max-Age=0" in cevap.headers["set-cookie"]
    assert istemci.get("/api/oturum").status_code == 401


def test_csrf_oturumsuz_ve_oturumlu(oturumlu, app):
    oturumlu.headers.pop("X-Beyin")
    kod = giris.eslestirme_kodu_uret(app.state.vt)
    assert eslestir(oturumlu, kod).status_code == 403
    assert oturumlu.delete("/api/giris/yedek-sifre").status_code == 403
    assert oturumlu.post("/api/cikis").status_code == 403
    assert oturumlu.get("/api/oturum").status_code == 200
    oturumlu.headers["X-Beyin"] = "1"
    assert eslestir(oturumlu, kod).status_code == 200


def test_yedek_sifre_argon2id_ve_kilit(oturumlu, app, monkeypatch):
    saat = [1_000_000]
    monkeypatch.setattr(giris, "simdi", lambda: saat[0])
    url = "/api/giris/yedek-sifre"
    sifre = "bir sınama şifresi"
    assert oturumlu.put(url, json={"sifre": "kisa"}).status_code == 422
    assert oturumlu.put(url, json={"sifre": sifre}).status_code == 204
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT ozet FROM yedek_sifre").fetchone()[0].startswith("$argon2id$")
    diger = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
    assert diger.put(url, json={"sifre": sifre}).status_code == 401

    def gir(deger):
        return diger.post("/api/giris/sifre", json={"sifre": deger, "cihaz_adi": "Telefon"})

    assert [gir("yanlış").status_code for _ in range(5)] == [401, 401, 401, 401, 429]
    assert gir(sifre).status_code == 429
    saat[0] += 901
    assert gir(sifre).status_code == 200
    assert diger.get("/api/oturum").json()["ad"] == "Telefon"
    assert oturumlu.delete(url).status_code == 409
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO passkey (id, acik_anahtar, sayac, olusturuldu) VALUES (?, ?, ?, ?)",
                   (b"anahtar", b"acik", 0, giris.simdi()))
    assert oturumlu.delete(url).status_code == 204
    assert gir(sifre).status_code == 401


def credential(challenge, tur, user_handle=None):
    client_data = bytes_to_base64url(json.dumps({
        "type": tur, "challenge": challenge, "origin": "https://beyin.example.com",
    }).encode())
    kimlik = bytes_to_base64url(b"test-anahtari")
    return {
        "id": kimlik, "rawId": kimlik, "type": "public-key",
        "response": {"clientDataJSON": client_data, "authenticatorData": "YQ",
                     "signature": "YQ", "userHandle": user_handle},
    }


def test_passkey_kayit_giris_ve_challenge_tekrari(oturumlu, app, monkeypatch):
    def kaydi_dogrula(**args):
        assert args["expected_rp_id"] == "example.com"
        assert args["expected_origin"] == "https://beyin.example.com"
        return SimpleNamespace(credential_id=b"test-anahtari", credential_public_key=b"anahtar", sign_count=0)

    def girisi_dogrula(**args):
        assert args["credential_public_key"] == b"anahtar"
        assert args["credential_current_sign_count"] == 0
        return SimpleNamespace(credential_id=b"test-anahtari", new_sign_count=1)

    monkeypatch.setattr(giris, "verify_registration_response", kaydi_dogrula)
    monkeypatch.setattr(giris, "verify_authentication_response", girisi_dogrula)
    secenekler = oturumlu.post("/api/giris/passkey/kayit/baslat").json()
    assert secenekler["rp"]["id"] == "example.com"
    assert secenekler["authenticatorSelection"]["residentKey"] == "preferred"
    assert secenekler["authenticatorSelection"]["userVerification"] == "preferred"
    kayit = {"credential": credential(secenekler["challenge"], "webauthn.create")}
    bitir = "/api/giris/passkey/kayit/bitir"
    diger = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
    assert diger.post("/api/giris/passkey/kayit/baslat").status_code == 401
    eslestir(diger, giris.eslestirme_kodu_uret(app.state.vt))
    assert diger.post(bitir, json=kayit).status_code == 400
    assert oturumlu.post(bitir, json=kayit).status_code == 204
    assert oturumlu.post(bitir, json=kayit).status_code == 400
    anahtar = oturumlu.get("/api/giris/anahtarlar").json()[0]
    assert anahtar["ad"] == oturumlu.get("/api/oturum").json()["ad"]
    assert anahtar["son_kullanim"] is None
    diger.cookies.clear()
    baslat = diger.post("/api/giris/passkey/baslat").json()
    assert baslat["userVerification"] == "preferred"
    assert baslat["rpId"] == "example.com"
    assert not baslat.get("allowCredentials")
    dogrulama = {"credential": credential(baslat["challenge"], "webauthn.get", secenekler["user"]["id"]),
                 "cihaz_adi": "Telefon"}
    zaman = giris.simdi() + 2
    monkeypatch.setattr(giris, "simdi", lambda: zaman)
    assert diger.post("/api/giris/passkey/bitir", json=dogrulama).status_code == 200
    assert diger.get("/api/oturum").json()["ad"] == "Telefon"
    assert oturumlu.get("/api/giris/anahtarlar").json() == [dict(anahtar, son_kullanim=zaman)]
    assert diger.post("/api/giris/passkey/bitir", json=dogrulama).status_code == 401
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT sayac FROM passkey").fetchone()[0] == 1


def test_passkey_hatasi_challenge_tuketir_ve_suresi_dolar(oturumlu, app, monkeypatch):
    saat = [1_000_000]
    monkeypatch.setattr(giris, "simdi", lambda: saat[0])
    path = "/api/giris/passkey/kayit"
    baslat = oturumlu.post(path + "/baslat").json()
    # Eksik attestationObject gerçek doğrulayıcı tarafından reddedilir.
    veri = {"credential": credential(baslat["challenge"], "webauthn.create")}
    assert oturumlu.post(path + "/bitir", json=veri).status_code == 400
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM passkey_challenge").fetchone()[0] == 0
    baslat = oturumlu.post(path + "/baslat").json()
    saat[0] += giris.CHALLENGE_OMRU
    monkeypatch.setattr(giris, "verify_registration_response", lambda **kwargs: pytest.fail("Süresi doldu."))
    veri = {"credential": credential(baslat["challenge"], "webauthn.create")}
    assert oturumlu.post(path + "/bitir", json=veri).status_code == 400


def test_giris_anahtarlarini_yonetme(oturumlu, app):
    yol = "/api/giris/anahtarlar"
    anahtar_yolu = f"{yol}/616e6168746172"
    diger = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
    assert diger.get(yol).status_code == 401
    assert diger.patch(anahtar_yolu, json={"ad": "Tablet"}).status_code == 401
    assert diger.delete(anahtar_yolu).status_code == 401

    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO passkey (id, acik_anahtar, sayac, olusturuldu) VALUES (?, ?, ?, ?)",
                   (b"anahtar", b"acik", 0, 123))
    assert oturumlu.get(yol).json() == [
        {"id": "616e6168746172", "ad": "Giriş anahtarı", "olusturuldu": 123, "son_kullanim": None},
    ]
    assert oturumlu.patch(anahtar_yolu, json={"ad": " "}).status_code == 422
    assert oturumlu.patch(anahtar_yolu, json={"ad": " Tablet "}).status_code == 204
    assert oturumlu.get(yol).json()[0]["ad"] == "Tablet"
    assert oturumlu.delete(anahtar_yolu).status_code == 409
    assert oturumlu.put("/api/giris/yedek-sifre", json={"sifre": "örnek yedek şifre"}).status_code == 204
    assert oturumlu.delete(anahtar_yolu).status_code == 204
    assert oturumlu.get(yol).json() == []
    assert oturumlu.delete(anahtar_yolu).status_code == 404
    assert oturumlu.get("/api/oturum").status_code == 200


def test_ayarlardan_eslestirme_baglantisi(oturumlu, app, monkeypatch):
    saat = [giris.simdi()]
    monkeypatch.setattr(giris, "simdi", lambda: saat[0])
    yol = "/api/giris/eslestirme-baglantisi"
    diger = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
    assert diger.post(yol, json={}).status_code == 401
    assert diger.post(yol + "/iptal", json={"kod": "örnek"}).status_code == 401

    cevap = oturumlu.post(yol, json={"cihaz_adi": " Bilgisayar "})
    assert cevap.status_code == 201
    assert cevap.headers["cache-control"] == "no-store"
    adres, kod = cevap.json()["baglanti"].split("#")
    assert adres == f"{app.state.ayarlar.origin}/eslestir"
    assert cevap.json()["bitis"] == saat[0] + 1800
    with app.state.vt.baglan() as db:
        assert db.execute(
            "SELECT kod_ozeti FROM eslestirme WHERE ureten_cihaz_id IS NOT NULL"
        ).fetchone()[0] == giris.ozet(kod)
    assert eslestir(diger, kod, "Tarayıcı adı").json()["ad"] == "Bilgisayar"
    assert eslestir(diger, kod).status_code == 401
    oturumlar = oturumlu.get("/api/oturumlar").json()
    assert any(c["ad"] == "Bilgisayar" and not c["bu_cihaz"] for c in oturumlar)

    iptal_edilecek = oturumlu.post(yol, json={}).json()["baglanti"].split("#")[1]
    assert diger.post(yol + "/iptal", json={"kod": iptal_edilecek}).status_code == 404
    assert oturumlu.post(yol + "/iptal", json={"kod": iptal_edilecek}).status_code == 204
    assert eslestir(diger, iptal_edilecek).status_code == 401

    sureli = oturumlu.post(yol, json={}).json()["baglanti"].split("#")[1]
    saat[0] += 1800
    assert eslestir(diger, sureli).status_code == 401
    assert oturumlu.post(yol + "/iptal", json={"kod": sureli}).status_code == 404


def test_eslestirme_baglantisi_saatlik_sinir(oturumlu, app, monkeypatch):
    saat = [giris.simdi()]
    monkeypatch.setattr(giris, "simdi", lambda: saat[0])
    diger = TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"})
    assert eslestir(diger, giris.eslestirme_kodu_uret(app.state.vt)).status_code == 200
    yol = "/api/giris/eslestirme-baglantisi"
    for no in range(10):
        istemci = oturumlu if no % 2 == 0 else diger
        assert istemci.post(yol, json={}).status_code == 201

    saat[0] += 3599
    cevap = diger.post(yol, json={})
    assert cevap.status_code == 429
    assert cevap.headers["retry-after"] == "1"
    saat[0] += 1
    assert oturumlu.post(yol, json={}).status_code == 201
