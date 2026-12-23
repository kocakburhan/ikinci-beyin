import sqlite3
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from beyin import db as db_modulu
from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.main import create_app


def test_gocler_yarismada_tekrarlanabilir_ve_yabanci_anahtar_aktif(tmp_path):
    vt = Veritabani(tmp_path / "veri" / "app.db")
    with ThreadPoolExecutor(max_workers=4) as calisanlar:
        list(calisanlar.map(lambda _: vt.gocleri_uygula(), range(8)))
    with vt.baglan(yaz=True) as db:
        assert [r[0] for r in db.execute("SELECT surum FROM schema_version ORDER BY surum")] == [
            1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
        ]
        assert db.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert db.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        with pytest.raises(sqlite3.IntegrityError):
            db.execute("INSERT INTO sohbet (proje_id, ad, harness, son_etkinlik) VALUES ('yok','Test','codex',0)")


def test_0016_sohbet_verilerini_baglantilari_ve_sayaci_korur(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    gocler = Path(db_modulu.__file__).with_name("goc")
    with vt.baglan() as db:
        db.execute("""
            CREATE TABLE schema_version (
                surum INTEGER PRIMARY KEY, uygulandi INTEGER NOT NULL DEFAULT (unixepoch())
            )
        """)
        for dosya in sorted(gocler.glob("*.sql"))[:15]:
            db.executescript(dosya.read_text())
            db.execute("INSERT INTO schema_version (surum) VALUES (?)", (int(dosya.name[:4]),))
        db.executescript("""
            INSERT INTO proje VALUES ('ders', 'Ders', 'ders', 0, 1, 1);
            INSERT INTO sohbet VALUES (11, 'ders', 'Tarih', 'codex', 'oturum', 1, 'codex');
            INSERT INTO sohbet VALUES (20, 'ders', 'Silindi', 'codex', NULL, 1, NULL);
            DELETE FROM sohbet WHERE id = 20;
            INSERT INTO mesaj (id, sohbet_id, rol, icerik, zaman) VALUES
                (31, 11, 'kullanici', 'Soru', 5), (32, 11, 'asistan', 'Yanıt', 6);
            INSERT INTO sohbet_turu (sohbet_id, kullanici_mesaj_id, asistan_mesaj_id, durum, olusturuldu)
                VALUES (11, 31, 32, 'tamamlandi', 5);
            INSERT INTO degisiklik_karti ("commit", durum, mesaj_id, olusturuldu)
                VALUES ('abc', 'bekliyor', 32, 6);
        """)
    vt.gocleri_uygula()
    with vt.baglan(yaz=True) as db:
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        sohbet = db.execute("SELECT * FROM sohbet WHERE id = 11").fetchone()
        assert tuple(sohbet) == (11, "ders", "Tarih", "codex", "oturum", 6, "codex", None, None, None, None, None)
        assert db.execute("SELECT asistan_mesaj_id FROM sohbet_turu WHERE sohbet_id = 11").fetchone()[0] == 32
        assert db.execute('SELECT mesaj_id FROM degisiklik_karti WHERE "commit" = ?', ("abc",)).fetchone()[0] == 32
        assert "sohbet_proje" in {satir["name"] for satir in db.execute("PRAGMA index_list(sohbet)")}
        genel = db.execute(
            "INSERT INTO sohbet (ad, harness, son_etkinlik) VALUES ('Genel', 'codex', 1)"
        ).lastrowid
        assert genel == 21
        db.execute("INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'kullanici', 'Yeni', 10)", (genel,))
        assert db.execute("SELECT son_etkinlik FROM sohbet WHERE id = ?", (genel,)).fetchone()[0] == 10
        with pytest.raises(sqlite3.IntegrityError):
            db.execute("DELETE FROM sohbet WHERE id = 11")


def test_saglik_ve_tutarli_hatalar(istemci, app):
    assert istemci.get("/api/saglik").json() == {"vault": "hazir", "veritabani": "hazir"}
    for cevap, kod in [(istemci.get("/api/yok"), 404), (istemci.put("/api/saglik"), 405),
                       (istemci.post("/api/giris/eslestir", json={}), 422)]:
        assert cevap.status_code == kod
        assert set(cevap.json()) == {"hata", "mesaj"}
        assert cevap.headers["cache-control"] == "no-store"
    (app.state.vault.dizin / ".git/HEAD").unlink()
    cevap = istemci.get("/api/saglik")
    assert cevap.status_code == 503
    assert cevap.json()["vault"] == "hata"
    assert cevap.json()["veritabani"] == "hazir"


def test_yerel_ayarlar(tmp_path, monkeypatch):
    monkeypatch.setenv("BEYIN_VERI_DIZINI", str(tmp_path / "veri"))
    monkeypatch.setenv("BEYIN_VAULT_DIZINI", str(tmp_path / "vault"))
    monkeypatch.setenv("BEYIN_ORIGIN", "http://localhost:5173")
    monkeypatch.setenv("BEYIN_RP_ID", "localhost")
    with pytest.raises(ValueError):
        Ayarlar()
    monkeypatch.setenv("BEYIN_GELISTIRME_MODU", "true")
    app = create_app()
    from beyin.giris import eslestirme_kodu_uret

    with TestClient(app, base_url=app.state.ayarlar.origin) as client:
        kod = eslestirme_kodu_uret(app.state.vt)
        cevap = client.post("/api/giris/eslestir", headers={"X-Beyin": "1"}, json={"kod": kod})
        assert cevap.status_code == 200
        assert "Secure" not in cevap.headers["set-cookie"]
        assert client.get("/api/oturum").status_code == 200


def test_goc_baska_surumle_hata_verir(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    vt.gocleri_uygula()
    with vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO schema_version (surum) VALUES (9999)")
    with pytest.raises(RuntimeError):
        vt.gocleri_uygula()


def test_0019_bildirim_kuyrugunu_ve_tercihleri_korur(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    gocler = Path(db_modulu.__file__).with_name("goc")
    with vt.baglan() as db:
        db.execute("CREATE TABLE schema_version (surum INTEGER PRIMARY KEY)")
        for dosya in sorted(gocler.glob("*.sql"))[:18]:
            db.executescript(dosya.read_text())
            db.execute("INSERT INTO schema_version (surum) VALUES (?)", (int(dosya.name[:4]),))
        db.executescript("""
            INSERT INTO cihaz (id, ad, olusturuldu) VALUES (12, 'Tablet', 1);
            INSERT INTO oturum (belirtec_ozeti, cihaz_id, son_kullanim, bitis) VALUES (x'ab', 12, 1, 600);
            UPDATE bildirim_tercih SET tekrar = 1, tekrar_saati = '17:00';
            INSERT INTO bildirim_abonelik (id, cihaz_id, endpoint, p256dh, auth)
            VALUES (5, 12, 'örnek', 'örnek', 'örnek');
            INSERT INTO bildirim_gonderim (id, abonelik_id, tur, hedef, deneme, sonraki_deneme, bitis) VALUES
                (17, 5, 'sinav', '/projeler/tarih/sinav', 2, 300, 600),
                (25, 5, 'kaynak', '/kutuphane', 0, 300, 600);
            DELETE FROM bildirim_gonderim WHERE id = 25;
        """)
    vt.gocleri_uygula()
    with vt.baglan(yaz=True) as db:
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        assert tuple(db.execute("SELECT tekrar, tekrar_saati, takvim FROM bildirim_tercih").fetchone()) == (
            1, "17:00", 1,
        )
        assert tuple(db.execute("SELECT * FROM bildirim_gonderim").fetchone()) == (
            17, 5, "sinav", "/projeler/tarih/sinav", 2, 300, 600, None, None,
        )
        yeni = db.execute("""
            INSERT INTO bildirim_gonderim (abonelik_id, tur, hedef, sonraki_deneme, bitis, metin)
            VALUES (5, 'takvim', '/takvim', 300, 600, 'Hatırlatma')
        """).lastrowid
        assert yeni == 26
        db.execute("DELETE FROM oturum WHERE cihaz_id = 12")
        assert not db.execute("SELECT * FROM bildirim_gonderim").fetchall()
