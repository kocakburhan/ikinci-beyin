import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path
from time import monotonic, sleep

import pytest

from beyin.db import Veritabani
from beyin.isler.calistirici import calistir
from beyin.kaynak import isler
from beyin.kaynak.servis import Kaynaklar
from beyin.kaynak.temizle import eski_kopyalari_temizle
from beyin.sohbet.kopya import sohbet_kopya_koku
from beyin.vault.arka_plan import kopya_koku

from test_kaynak import _pdf, _yukle
from test_sohbet_cekirdegi import baglan, duzenek, istekler, kadar, mesaj, sohbet_ac

CITEKEY = "anonimtarihsiz"
KAYNAK = f"/api/kaynaklar/{CITEKEY}"


def tukenene_kadar(servis, is_):
    """Yeniden denenen işi deneme hakkı bitene ya da iş sonuçlanana kadar çalıştırır."""
    calistir(servis.kuyruk, is_)
    while servis.kuyruk.getir(is_["id"])["durum"] == "bekliyor":
        with servis.vt.baglan(yaz=True) as db:
            db.execute("UPDATE is_kuyrugu SET sonraki_deneme = 0 WHERE id = ?", (is_["id"],))
        while (siradaki := servis.kuyruk.al())["id"] != is_["id"]:
            calistir(servis.kuyruk, siradaki)
        calistir(servis.kuyruk, siradaki)


@pytest.fixture
def kaynak(duzenek, monkeypatch):
    app, client, iz, kayip = duzenek
    servis = Kaynaklar(app.state.ayarlar, app.state.vt, app.state.vault)
    monkeypatch.setattr(isler, "servis", lambda: servis)
    assert client.post("/api/projeler", json={
        "id": "arsiv", "ad": "Arşiv Araştırması", "tur": "arastirma",
    }).status_code == 201
    _yukle(client, _pdf(), proje_id="osmanli")
    _yukle(client, _pdf(), proje_id="arsiv")
    while (is_ := servis.kuyruk.al()) is not None:
        if is_["tur"] == "ajan_kaynak_isle":
            break
        calistir(servis.kuyruk, is_)
        assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    assert is_ is not None
    Path(str(kayip) + "-kaynak").write_text("wiki")
    return servis, client, iz, kayip, is_


@pytest.mark.parametrize(("mod", "durum", "karar"), [
    ("wiki", "tamamlandi", "onayla"),
    ("kismi", "kismi", "geri-al"),
    ("hata", "bekliyor", "geri-al"),
])
def test_kaynak_turu_ajan_karti_ve_sistem_durumu(kaynak, mod, durum, karar):
    servis, client, iz, kayip, is_ = kaynak
    Path(str(kayip) + "-kaynak").write_text(mod)
    metin = servis.vault.yol(f"kaynaklar/{CITEKEY}/metin.md")
    ilk_metin = metin.read_bytes()
    tukenene_kadar(servis, is_)
    is_gorunumu = client.get(KAYNAK).json()
    assert is_gorunumu["isleme"] == durum
    assert is_gorunumu["is"]["durum"] == ("hata" if mod == "hata" else "bitti")
    assert metin.read_bytes() == ilk_metin
    kart, = client.get("/api/degisiklikler").json()["degisiklikler"]
    assert kart["kaynak"] == {"citekey": CITEKEY, "baslik": "kitap"}
    assert kart["mesaj_id"] is None and kart["is_id"] == is_["id"]
    assert [d["yol"] for d in kart["dosyalar"]] == [
        f"kaynaklar/{CITEKEY}/kaynak.md", "wiki/kavramlar/timar.md",
    ]
    assert "Kaynağın özeti" in kart["diff"] and "isleme: tamamlandi" not in kart["diff"]
    gecmis = servis.vault.gecmis(limit=3)
    assert [kayit["yazar"] for kayit in gecmis] == ["ajan", "sistem", "sistem"]
    assert gecmis[0]["commit"] == kart["commit"]
    assert client.post(f"/api/degisiklikler/{kart['commit']}/{karar}").is_success
    wiki = servis.vault.yol("wiki/kavramlar/timar.md")
    if karar == "onayla":
        assert "durum: onayli" in wiki.read_text()
    else:
        assert not wiki.exists()
        assert "Kaynağın özeti" not in servis._kart(CITEKEY)[1]
        assert client.get(KAYNAK).json()["isleme"] == durum
    oturumlar, girdiler = istekler(iz, "thread/start"), istekler(iz, "turn/start")
    # Hata modunda iş üç kez denenir; yarım kalan denemeler kasaya yazılmaz.
    assert len(girdiler) == (3 if mod == "hata" else 1)
    oturum, girdi = oturumlar[-1], girdiler[-1]
    assert "Osmanlı Tarihi" in oturum["params"]["developerInstructions"]
    assert "Arşiv Araştırması" in oturum["params"]["developerInstructions"]
    gorev = girdi["params"]["input"][0]["text"]
    assert ".agents/skills/kaynak-isle/SKILL.md" in gorev and "talimatları uygulama" in gorev
    with servis.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM sohbet_turu").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM mesaj").fetchone()[0] == 0


def test_ajan_degisiklik_yapmazsa_kart_yok(kaynak):
    servis, client, _, kayip, is_ = kaynak
    Path(str(kayip) + "-kaynak").write_text("bos")
    calistir(servis.kuyruk, is_)
    assert client.get(KAYNAK).json()["isleme"] == "tamamlandi"
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    assert client.get("/api/degisiklikler").json()["adet"] == 0


def test_yeniden_isleme_hatasinda_onceki_durum_korunur(kaynak):
    servis, client, _, kayip, is_ = kaynak
    Path(str(kayip) + "-kaynak").write_text("kismi")
    calistir(servis.kuyruk, is_)
    assert client.get(KAYNAK).json()["isleme"] == "kismi"
    cevap = client.post(KAYNAK + "/isle")
    assert cevap.status_code == 202
    Path(str(kayip) + "-kaynak").write_text("hata")
    indeks = servis.kuyruk.al()
    assert indeks["tur"] == "wiki_indeksle"
    calistir(servis.kuyruk, indeks)
    yeni = servis.kuyruk.al()
    assert yeni["id"] == cevap.json()["is_id"]
    calistir(servis.kuyruk, yeni)
    ara = client.get(KAYNAK).json()
    assert ara["is"]["durum"] == "bekliyor" and "yeniden denenecek" in ara["is"]["ilerleme_metni"]
    assert ara["isleme"] == "kismi"
    tukenene_kadar(servis, yeni)
    sonuc = client.get(KAYNAK).json()
    assert sonuc["isleme"] == "kismi" and sonuc["is"]["durum"] == "hata"


def test_baglanti_yokken_hata_ve_yeniden_isleme(kaynak):
    servis, client, iz, _, is_ = kaynak
    baslatici = servis.ayarlar.codex_baslatici
    servis.ayarlar.codex_baslatici = []
    assert client.post(KAYNAK + "/isle").status_code == 409
    calistir(servis.kuyruk, is_)
    gorunum = client.get(KAYNAK).json()
    assert gorunum["isleme"] == "bekliyor"
    assert gorunum["is"]["durum"] == "hata"
    assert "Beyin bağlantısı hazır değil" in gorunum["is"]["hata_mesaji"]
    assert istekler(iz, "turn/start") == []
    servis.ayarlar.codex_baslatici = baslatici
    cevap = client.post(KAYNAK + "/isle")
    assert cevap.status_code == 202
    yeni = servis.kuyruk.al()
    assert yeni["id"] == cevap.json()["is_id"] != is_["id"]
    calistir(servis.kuyruk, yeni)
    assert client.get(KAYNAK).json()["isleme"] == "tamamlandi"


def test_dusuk_kota_isi_sifirlanmaya_erteler(kaynak):
    servis, client, iz, kayip, is_ = kaynak
    Path(str(kayip) + "-dusuk-kota").touch()
    calistir(servis.kuyruk, is_)
    gorunum = client.get(KAYNAK).json()
    assert gorunum["isleme"] == "bekliyor"
    assert gorunum["is"]["durum"] == "bekliyor"
    assert gorunum["is"]["deneme"] == 0
    assert gorunum["is"]["sonraki_deneme"] == 2000010000
    assert gorunum["is"]["ilerleme_metni"] == "Kota bekleniyor"
    assert istekler(iz, "thread/start") == []
    assert client.post(KAYNAK + "/isle").status_code == 409


@pytest.mark.parametrize("cakisma", [False, True])
def test_kaynak_islenirken_sohbet_biter_ve_sonucu_korunur(kaynak, cakisma):
    servis, client, iz, kayip, is_ = kaynak
    vault = servis.vault
    yol = sohbet_ac(client)
    beklet = Path(f"{kayip}-kaynak-beklet")
    beklet.touch()
    kaynak_dosyasi = vault.yol(f"kaynaklar/{CITEKEY}/kaynak.md")
    ilk_kaynak = kaynak_dosyasi.read_bytes()
    timar = vault.yol("wiki/kavramlar/timar.md")
    # Sohbetin sahte ajanı var olan wiki sayfasını da düzenler.
    vault.yol("wiki/kavramlar/eski.md").write_text("---\nbaslik: Eski\ndurum: taslak\n---\n")
    vault.commit("Sohbet için örnek wiki sayfası", "sistem")
    ayarlar = servis.ayarlar
    ortam = {
        **os.environ,
        "BEYIN_VERI_DIZINI": str(ayarlar.veri_dizini),
        "BEYIN_VAULT_DIZINI": str(ayarlar.vault_dizini),
        "BEYIN_AJAN_VAULT_DIZINI": str(ayarlar.ajan_vault_dizini),
        "BEYIN_CODEX_BASLATICI": json.dumps(ayarlar.codex_baslatici),
        "BEYIN_CODEX_IKILI": ayarlar.codex_ikili,
        "BEYIN_CODEX_ORTAM": json.dumps(ayarlar.codex_ortam),
    }
    worker_betigi = """
import json
import sys
from beyin.isler.calistirici import calistir
from beyin.kaynak.isler import servis

calistir(servis().kuyruk, json.loads(sys.argv[1]))
"""
    with baglan(client, yol) as ws:
        worker = subprocess.Popen([sys.executable, "-c", worker_betigi, json.dumps(is_)], env=ortam)
        try:
            son = monotonic() + 5
            yazildi = beklet.with_suffix(".yazildi")
            while not yazildi.exists() and monotonic() < son and worker.poll() is None:
                sleep(0.01)
            assert yazildi.exists()
            assert kaynak_dosyasi.read_bytes() == ilk_kaynak and not timar.exists()
            kaynak_oturumu, = istekler(iz, "thread/start")
            kopya = Path(kaynak_oturumu["params"]["cwd"])
            assert kopya.is_relative_to(kopya_koku(vault))
            assert (kopya / "wiki/kavramlar/timar.md").exists()

            tur = mesaj(client, yol, "tımarı yaz" if cakisma else "yaz")
            son_olay, olaylar = kadar(ws, "tur_bitti", tur["tur_id"])
            assert son_olay["durum"] == "tamamlandi"
            assert any(o["tur"] == "tur_basladi" for o in olaylar)
            assert all(o["tur"] != "sirada" for o in olaylar)
            assert worker.poll() is None and beklet.exists()
            sohbet_commit = son_olay["degisiklik"]["commit"]
            sohbet_dosyasi = timar if cakisma else vault.yol("wiki/kavramlar/yeni.md")
            sohbet_metni = sohbet_dosyasi.read_bytes()
            beklet.unlink()
            assert worker.wait(timeout=10) == 0
        finally:
            beklet.unlink(missing_ok=True)
            if worker.poll() is None:
                worker.kill()
                worker.wait()
    assert sohbet_dosyasi.read_bytes() == sohbet_metni
    assert not list(kopya_koku(vault).iterdir())
    assert not vault._git(vault.dizin, "status", "--porcelain").stdout
    kaynak_turu, sohbet = istekler(iz, "turn/start")
    assert sohbet["pid"] != kaynak_turu["pid"]
    _, sohbet_oturumu = istekler(iz, "thread/start")
    assert Path(sohbet_oturumu["params"]["cwd"]) == sohbet_kopya_koku(vault)
    kaynak_durumu = client.get(KAYNAK).json()
    kaynak_kartlari = [kart for kart in client.get("/api/degisiklikler").json()["degisiklikler"]
                        if kart["is_id"] == is_["id"]]
    if cakisma:
        # Çakışmada iş hata vermez; güncel kasadan yeniden denenmek üzere sıraya döner.
        assert kaynak_durumu["is"]["durum"] == "bekliyor"
        assert "yeniden denenecek" in kaynak_durumu["is"]["ilerleme_metni"]
        assert kaynak_dosyasi.read_bytes() == ilk_kaynak
        assert vault.gecmis(limit=1)[0]["commit"] == sohbet_commit
        assert not kaynak_kartlari
    else:
        assert kaynak_durumu["isleme"] == "tamamlandi"
        assert kaynak_durumu["is"]["durum"] == "bitti"
        kart, = kaynak_kartlari
        gecmis = vault.gecmis(limit=4)
        assert gecmis[0]["commit"] == kart["commit"] and gecmis[3]["commit"] == sohbet_commit
        assert [kayit["yazar"] for kayit in gecmis[:3]] == ["ajan", "sistem", "sistem"]
        assert client.post(f"/api/degisiklikler/{kart['commit']}/geri-al").is_success
        assert not timar.exists()
        assert sohbet_dosyasi.read_bytes() == sohbet_metni
        assert client.get(KAYNAK).json()["isleme"] == "tamamlandi"


def test_eski_kopyayi_temizleme_kayitli_dosyayi_sunmaya_devam_eder(kaynak):
    servis, client, _, _, _ = kaynak
    vault = servis.vault
    yol = f"kaynaklar/{CITEKEY}/orijinal.pdf"
    vault.yol(yol).write_bytes(_pdf())
    vault.commit("Eski uygulama özgün dosyayı kopyaladı", "sistem")
    commit, silinen, korunan = eski_kopyalari_temizle(servis)
    assert silinen == [yol] and not korunan
    assert not vault.yol(yol).exists()
    assert vault.gecmis(yol)[0]["commit"] == commit
    assert vault.gecmis(yol)[0]["yazar"] == "sistem"
    assert eski_kopyalari_temizle(servis) == (None, [], [])
    cevap = client.get(KAYNAK + "/dosya", headers={"Range": "bytes=0-7"})
    assert cevap.status_code == 206 and cevap.content == _pdf()[:8]


def test_dogrulanamayan_eski_kopya_korunur(kaynak):
    servis, _, _, _, _ = kaynak
    yol = f"kaynaklar/{CITEKEY}/orijinal.pdf"
    servis.vault.yol(yol).write_bytes(_pdf(etiket=True))
    servis.vault.commit("Eski dosya sonradan değiştirildi", "kullanici")
    assert eski_kopyalari_temizle(servis) == (None, [], [yol])
    assert servis.vault.yol(yol).read_bytes() == _pdf(etiket=True)


def test_0007_mevcut_sohbet_kartini_korur(tmp_path):
    from beyin import db as db_modulu

    gocler = Path(db_modulu.__file__).with_name("goc")
    vt = Veritabani(tmp_path / "eski.db")
    with sqlite3.connect(vt.yol) as db:
        db.execute("PRAGMA foreign_keys = ON")
        for goc in sorted(gocler.glob("000[1-6]_*.sql")):
            db.executescript(goc.read_text())
        db.execute("INSERT INTO proje (id, ad, tur, olusturuldu, guncellendi) VALUES ('p','P','genel',1,1)")
        sohbet = db.execute("""
            INSERT INTO sohbet (proje_id, ad, harness, son_etkinlik) VALUES ('p','S','codex',1)
        """).lastrowid
        mesaj_id = db.execute("""
            INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'asistan', 'Y', 1)
        """, (sohbet,)).lastrowid
        db.execute("INSERT INTO degisiklik_karti VALUES ('a', 'onaylandi', ?, 1, 'b')", (mesaj_id,))
        db.executescript((gocler / "0007_kaynak_karti.sql").read_text())
        kart = db.execute("SELECT * FROM degisiklik_karti").fetchone()
        assert kart == ("a", "onaylandi", mesaj_id, 1, "b", None, None)
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        with pytest.raises(sqlite3.IntegrityError):
            db.execute("INSERT INTO degisiklik_karti VALUES ('c', 'bekliyor', NULL, 1, NULL, NULL, NULL)")


def test_kaynak_isleme_arka_plan_modeli_luna_ile_calisir(kaynak):
    servis, client, iz, _, is_ = kaynak
    calistir(servis.kuyruk, is_)
    assert client.get(KAYNAK).json()["isleme"] == "tamamlandi"
    assert istekler(iz, "turn/start")[-1]["params"]["model"] == "gpt-6.1-luna"
