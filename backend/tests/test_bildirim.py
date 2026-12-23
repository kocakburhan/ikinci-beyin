import json
from datetime import datetime
from time import time

import pytest
from requests import Response

from beyin.bildirim import worker
from beyin.bildirim.olaylar import kaynak_islendi, kuyruga_al
from beyin.bildirim.vapid import anahtar_uret, kodla
from beyin.giris import eslestirme_kodu_uret

TABAN = "/api/bildirim"


def abone_ol(app, istemci, uc="tablet", bitis=None):
    anahtar, _ = anahtar_uret()
    app.state.ayarlar.vapid_acik_anahtar = anahtar
    veri = {
        "endpoint": "https://fcm.googleapis.com/fcm/send/" + uc,
        "expirationTime": bitis,
        "keys": {"p256dh": anahtar, "auth": kodla(bytes(16))},
    }
    assert istemci.post(TABAN + "/abonelik", json=veri).status_code == 204
    return veri


def test_oturum_ve_abonelik_dogrulama(app, istemci):
    assert istemci.get(TABAN + "/tercihler").status_code == 401
    assert istemci.delete(TABAN + "/abonelik").status_code == 401
    assert istemci.post("/api/giris/eslestir", json={"kod": eslestirme_kodu_uret(app.state.vt)}).is_success
    veri = abone_ol(app, istemci)
    assert istemci.post(TABAN + "/abonelik", json=veri).status_code == 204
    for endpoint in (
        "https://fcm.googleapis.com.evil.example/push",
        "https://fcm.googleapis.com@localhost/push",
        "https://localhost/push",
        "http://fcm.googleapis.com/fcm/send/tablet",
        "https://fcm.googleapis.com:444/push",
    ):
        assert istemci.post(TABAN + "/abonelik", json=dict(veri, endpoint=endpoint)).status_code == 422
    assert istemci.post(TABAN + "/abonelik", json=dict(veri, expirationTime=1000)).status_code == 422
    assert istemci.post(TABAN + "/abonelik", json=dict(veri, keys={"auth": "a", "p256dh": "b"})).status_code == 422
    assert istemci.get(TABAN + "/tercihler").json()["cihaz_abone"] is True


def test_tercihler_ortak_abonelik_ve_cikis_cihaza_ozel(app, oturumlu):
    abone_ol(app, oturumlu)
    tablet_id = oturumlu.get("/api/oturum").json()["id"]
    assert oturumlu.post("/api/giris/eslestir", json={"kod": eslestirme_kodu_uret(app.state.vt)}).is_success
    assert oturumlu.get(TABAN + "/tercihler").json()["cihaz_abone"] is False
    abone_ol(app, oturumlu, "telefon")
    tercihler = dict(degisiklik=False, kaynak=True, sinav=True, tekrar=True, tekrar_saati="08:15")
    assert oturumlu.put(TABAN + "/tercihler", json=dict(tercihler, tekrar_saati="24:00")).status_code == 422
    assert oturumlu.put(TABAN + "/tercihler", json=tercihler).is_success
    assert oturumlu.delete(TABAN + "/abonelik").status_code == 204
    assert oturumlu.get(TABAN + "/tercihler").json()["cihaz_abone"] is False
    abone_ol(app, oturumlu, "telefon")
    assert oturumlu.post("/api/cikis").status_code == 204
    with app.state.vt.baglan() as db:
        assert [r[0] for r in db.execute("SELECT cihaz_id FROM bildirim_abonelik")] == [tablet_id]


def test_tetikleyiciler_ve_gecerli_kira(app, oturumlu):
    abone_ol(app, oturumlu)
    kuyruk = app.state.kuyruk
    vt = app.state.vt
    kaynak_isi = kuyruk.ekle("ajan_kaynak_isle", {})
    assert kuyruk.al()["id"] == kaynak_isi
    with vt.baglan(yaz=True) as db:
        kuyruga_al(db, "degisiklik", "/degisiklikler", int(time()))
        kaynak_islendi(db, "kaynak 1", kaynak_isi, int(time()))
        kaynak_islendi(db, "kaynak 1", kaynak_isi, int(time()))
    assert kuyruk.bitir(kaynak_isi, 1)

    sinav_id = kuyruk.ekle("ajan_sinav_degerlendir", {"proje_id": "tarih", "dosya": "deneme 1.md"})
    assert kuyruk.al()["id"] == sinav_id
    assert not kuyruk.bitir(sinav_id, 2)
    assert kuyruk.bitir(sinav_id, 1)
    assert not kuyruk.bitir(sinav_id, 1)
    baska_id = kuyruk.ekle("ajan_sinav_hazirla", {"proje_id": "tarih"})
    assert kuyruk.al()["id"] == baska_id
    assert kuyruk.bitir(baska_id, 1)
    with vt.baglan() as db:
        assert [tuple(r) for r in db.execute("SELECT tur, hedef FROM bildirim_gonderim ORDER BY id")] == [
            ("degisiklik", "/degisiklikler"), ("kaynak", "/kutuphane?kaynak=kaynak%201"), ("sinav", "/projeler/tarih/sinav/deneme%201.md"),
        ]

    ayar = dict(degisiklik=False, kaynak=True, tekrar=False, sinav=True, tekrar_saati="19:00")
    assert oturumlu.put(TABAN + "/tercihler", json=ayar).status_code == 200
    with vt.baglan(yaz=True) as db:
        kuyruga_al(db, "degisiklik", "/degisiklikler", int(time()))
        assert db.execute("SELECT COUNT(*) FROM bildirim_gonderim WHERE tur = 'degisiklik'").fetchone()[0] == 0


def test_tercihlerde_bilgi_ve_israr(app, oturumlu):
    abone_ol(app, oturumlu)
    tercihler = oturumlu.get(TABAN + "/tercihler").json()
    assert tercihler["bilgi"] is True
    assert tercihler["israr"] == "israrli"

    temel = dict(degisiklik=True, kaynak=True, sinav=True, tekrar=True, tekrar_saati="19:00")
    assert oturumlu.put(TABAN + "/tercihler", json=dict(temel, israr="aceleci")).status_code == 422
    cevap = oturumlu.put(TABAN + "/tercihler", json=dict(temel, bilgi=False, israr="sakin"))
    assert cevap.status_code == 200, cevap.text
    assert cevap.json()["bilgi"] is False
    assert cevap.json()["israr"] == "sakin"

    # Yeni alanlar gönderilmezse önceki değer korunur.
    cevap = oturumlu.put(TABAN + "/tercihler", json=temel)
    assert cevap.json()["bilgi"] is False
    assert cevap.json()["israr"] == "sakin"


def test_israr_saatte_ve_kart_varken_tek_kez(app, oturumlu):
    from beyin.bildirim import israr
    from beyin.kartlar.zamanlama import ISTANBUL

    def yerel(saat, dakika=0):
        return datetime(2026, 12, 22, saat, dakika, tzinfo=ISTANBUL)

    abone_ol(app, oturumlu)
    vt = app.state.vt
    with vt.baglan(yaz=True) as db:
        db.execute("UPDATE bildirim_tercih SET tekrar = 1, bilgi = 0, israr = 'sakin', tekrar_saati = '19:00'")

    def kuyruktaki_adet():
        with vt.baglan() as db:
            return db.execute("SELECT COUNT(*) FROM bildirim_gonderim WHERE tur = 'tekrar'").fetchone()[0]

    israr.kontrol_et(vt, app.state.vault, yerel(18, 59), lambda: pytest.fail("Henüz hatırlatma saati gelmedi."))
    israr.kontrol_et(vt, app.state.vault, yerel(19), lambda: 0)
    assert kuyruktaki_adet() == 0
    israr.kontrol_et(vt, app.state.vault, yerel(19), lambda: 1)
    israr.kontrol_et(vt, app.state.vault, yerel(19), lambda: pytest.fail("Bugünün hatırlatması zamanlandı."))
    assert kuyruktaki_adet() == 1


@pytest.mark.parametrize("durum", [201, 404, 410, 429, 503])
def test_gonderim_sonucu_ve_kilit_ekrani_icerigi(app, oturumlu, monkeypatch, durum):
    abone_ol(app, oturumlu)
    vt = app.state.vt
    with vt.baglan(yaz=True) as db:
        kuyruga_al(db, "kaynak", "/kutuphane?kaynak=tarih", int(time()))

    def sahte_push(abonelik, **kwargs):
        assert abonelik["endpoint"].endswith("/tablet")
        assert kwargs["timeout"] == 8
        assert kwargs["vapid_claims"] == {"sub": "mailto:ornek@example.com"}
        assert json.loads(kwargs["data"]) == {
            "tur": "kaynak", "metin": "Bir kaynak işlendi.", "hedef": "/kutuphane?kaynak=tarih",
        }
        cevap = Response()
        cevap.status_code = durum
        if durum >= 400:
            raise worker.WebPushException("sahte yanıt", response=cevap)
        return cevap

    monkeypatch.setattr(worker, "webpush", sahte_push)
    assert worker.siradakini_gonder(vt, "sahte-anahtar", "mailto:ornek@example.com", None)
    assert not worker.siradakini_gonder(vt, "sahte-anahtar", "mailto:ornek@example.com", None)
    with vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM bildirim_abonelik").fetchone()[0] == int(durum not in (404, 410))
        assert db.execute("SELECT COUNT(*) FROM bildirim_gonderim").fetchone()[0] == int(durum in (429, 503))


def test_suresi_doldugu_bilinen_abonelik_ag_cagrisi_yapmaz(app, oturumlu, monkeypatch):
    abone_ol(app, oturumlu)
    vt = app.state.vt
    zaman = int(time())
    with vt.baglan(yaz=True) as db:
        kuyruga_al(db, "kaynak", "/kutuphane", zaman)
        db.execute("UPDATE bildirim_abonelik SET bitis = ?", (zaman,))
    monkeypatch.setattr(worker, "webpush", lambda *a, **kw: pytest.fail("Ağ çağrısı gerçekleşti."))
    assert not worker.siradakini_gonder(vt, "", "", None)
    assert oturumlu.get(TABAN + "/tercihler").json()["cihaz_abone"] is False


def test_vapid_anahtari_komutu_ve_sifreli_gonderim(app, oturumlu, capsys, monkeypatch):
    from beyin import yonetim

    monkeypatch.setattr("sys.argv", ["beyin.yonetim", "vapid-anahtari"])
    yonetim.main()
    anahtarlar = dict(satir.split("=", 1) for satir in capsys.readouterr().out.splitlines())
    veri = abone_ol(app, oturumlu)
    vt = app.state.vt
    with vt.baglan(yaz=True) as db:
        kuyruga_al(db, "kaynak", "/kutuphane", int(time()))

    class SahteIstemci:
        def post(self, endpoint, *, data, headers, timeout):
            assert endpoint == veri["endpoint"]
            assert headers["authorization"].startswith("vapid t=")
            assert headers["authorization"].endswith(",k=" + anahtarlar["BEYIN_VAPID_ACIK_ANAHTAR"])
            assert headers["content-encoding"] == "aes128gcm"
            assert b"Bir kaynak" not in data
            assert timeout == 8
            cevap = Response()
            cevap.status_code = 201
            cevap._content = b""
            return cevap

    assert worker.siradakini_gonder(
        vt, anahtarlar["BEYIN_VAPID_OZEL_ANAHTAR"], "mailto:ornek@example.com", SahteIstemci(),
    )
    with vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM bildirim_gonderim").fetchone()[0] == 0


def test_kuyruga_al_ek_veri_temel_alanlari_ezmez(app, oturumlu, monkeypatch):
    abone_ol(app, oturumlu)
    vt = app.state.vt
    with vt.baglan(yaz=True) as db:
        kuyruga_al(
            db, "takvim", "/takvim", int(time()), metin="Asıl metin",
            veri={"tur": "sahte", "metin": "Sahte", "hedef": "/sahte", "baslik": "Özel başlık", "eylemler": ["ac"]},
        )

    gonderilen = []

    def sahte_push(*args, **kwargs):
        gonderilen.append(json.loads(kwargs["data"]))
        cevap = Response()
        cevap.status_code = 201
        return cevap

    monkeypatch.setattr(worker, "webpush", sahte_push)
    # Takvim bildirimleri sessiz saatlerde bekletilir; test günün saatinden bağımsız olsun.
    monkeypatch.setattr(worker, "sessiz_mi", lambda *_: False)
    assert worker.siradakini_gonder(vt, "sahte-anahtar", "mailto:ornek@example.com", None)
    assert gonderilen == [{
        "tur": "takvim", "metin": "Asıl metin", "hedef": "/takvim", "baslik": "Özel başlık", "eylemler": ["ac"],
    }]
