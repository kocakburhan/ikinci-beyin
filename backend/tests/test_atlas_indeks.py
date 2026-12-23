from fastapi.testclient import TestClient

from beyin.kaynak.depo import markdown, vault_yaz
from beyin.kaynak.indeks import Indeks

OLAY = """---
tip: olay
id: sefer
baslik: Sefer
konumlar:
  - {ad: Hata, koordinat: [91, 1], tarih: 1100, tur: diger, kesinlik: kesin, dayanak: [a]}
  - {ad: İlk, koordinat: [1, 2], tarih: -0044, tur: ziyaret, kesinlik: kesin, dayanak: [a]}
  - {ad: Bozuk, koordinat: [1, 2], tarih: 1450-13, tur: diger, kesinlik: kesin, dayanak: [a]}
  - {ad: Son, koordinat: [3, 4], tarih: 115X, tur: merkez, kesinlik: bolge, yaricap_km: 5, dayanak: [b]}
guzergah:
  - {ad: Geçit, koordinat: [5, 6], tarih: "1141-09~/1142?", dayanak: ["[@kitap, s. 3]"]}
---
"""
YOL = "wiki/olaylar/sefer.md"


def test_ilk_acilis_edtf_ve_bozuk_oge(app, caplog):
    vault = app.state.vault
    vault.vault_hazirla()
    vault_yaz(vault, YOL, OLAY)
    vault.commit("İlk sayfa", "ajan")
    with TestClient(app), app.state.vt.baglan() as db:
        ilk, son = db.execute("SELECT * FROM atlas_konum ORDER BY sira")
        assert (ilk["sira"], ilk["tarih"], ilk["baslangic_sayi"]) == (1, "-0044", -44)
        assert son["baslangic_sayi"] == 1150 and 1159 < son["bitis_sayi"] < 1160
        durak = db.execute("SELECT * FROM atlas_guzergah").fetchone()
        assert 1141.6 < durak["baslangic_sayi"] < 1141.8
        assert 1142 < durak["bitis_sayi"] < 1143
    assert "atlas_oge_gecersiz" in caplog.text and "wiki_tarih_okunamadi" in caplog.text


def test_tasima_silme_geri_alma_ve_yalniz_atlas(app, oturumlu):
    vault = app.state.vault
    dizin = Indeks(app.state.vt, vault)

    def guncelle():
        dizin.wiki_indeksle(lambda *_: None)
        with app.state.vt.baglan() as db:
            assert db.execute("SELECT git_bas FROM atlas_indeks_bas").fetchone()[0] == dizin._git_bas()

    vault_yaz(vault, YOL, OLAY)
    vault.commit("Sefer", "ajan")
    guncelle()
    kayit = oturumlu.get("/api/atlas/kayitlar").json()["kayitlar"][0]
    assert kayit["konumlar"][0]["tarih"]["gosterim"] == "MÖ 45"
    assert kayit["konumlar"][1]["tarih"]["belirsiz"]
    durak = kayit["guzergah"][0]
    assert durak["tarih"]["yaklasik"] and durak["tarih"]["belirsiz"]
    assert durak["dayanak"] == ["[@kitap, s. 3]"]
    yeni = "wiki/olaylar/yeni.md"
    vault.yol(YOL).unlink()
    vault_yaz(vault, yeni, OLAY.replace("id: sefer", "id: yeni"))
    vault.commit("Taşı", "ajan")
    guncelle()
    vault.yol(yeni).unlink()
    silme = vault.commit("Kaldır", "ajan")
    guncelle()
    with app.state.vt.baglan() as db:
        for tablo in ("atlas_konum", "atlas_guzergah"):
            assert not db.execute(f"SELECT * FROM {tablo}").fetchall()
    vault.geri_al(silme)
    guncelle()
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT DISTINCT sayfa_id FROM atlas_konum").fetchone()[0] == "yeni"

    yol = "atlas/anlatilar/gezi.md"
    vault_yaz(vault, yol, markdown({
        "id": "gezi", "tip": "anlati", "grup": "g-1", "baslik": "Gezi", "uyeler": ["yeni"],
        "duraklar": [{"metin": "[[yeni]]", "yil": 1141, "odak": {"koordinat": [1, 2], "yakinlik": 5}}],
    }, ""))
    vault.commit("Yalnız anlatı", "ajan")
    dizin.wiki_isi_gerekirse_ekle()
    assert app.state.kuyruk.al()["tur"] == "wiki_indeksle"
    guncelle()
    assert oturumlu.get("/api/atlas/anlatilar/gezi").json()["duraklar"][0]["kayit"] is None
    vault.yol(yol).rename(vault.yol("atlas/anlatilar/baska.md"))
    vault.commit("Anlatıyı taşı", "ajan")
    guncelle()
    assert len(oturumlu.get("/api/atlas/anlatilar").json()) == 1
    vault.yol("atlas/anlatilar/baska.md").unlink()
    vault.commit("Anlatıyı sil", "ajan")
    guncelle()
    assert oturumlu.get("/api/atlas/anlatilar/gezi").status_code == 404
