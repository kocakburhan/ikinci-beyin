from datetime import datetime

import pytest

from beyin.kartlar import zamanlama
from beyin.takvim import zaman
from beyin.takvim.bicim import ayristir

KOK = "/api/takvim"


def istek(client, yontem, yol, kod, **ayarlar):
    cevap = client.request(yontem, KOK + yol, **ayarlar)
    assert cevap.status_code == kod, cevap.text
    return cevap.json() if cevap.content else None


def dosya_yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit("Deneme verisi", "ajan")


def aralik(client, bas="2026-12-14", son="2026-12-20"):
    return istek(client, "GET", "", 200, params={"baslangic": bas, "bitis": son})


def ekle(client, tur, **alanlar):
    return istek(client, "POST", f"/{tur}", 201, json={"baslik": "Takvim öğesi", **alanlar})


def commit_sayisi(vault):
    return int(vault._git(vault.dizin, "rev-list", "--count", "HEAD").stdout)


def son_mesaj(vault):
    return vault._git(vault.dizin, "log", "-1", "--format=%an %s").stdout.decode().strip()


@pytest.fixture
def saat(monkeypatch):
    def ayarla(deger):
        an = datetime.fromisoformat(deger).replace(tzinfo=zaman.ISTANBUL)
        monkeypatch.setattr(zaman, "simdi", lambda: an)
        monkeypatch.setattr(zamanlama, "simdi_utc", lambda: an)
        return an

    ayarla("2026-12-16T10:00")
    return ayarla


def test_toplu_guncelleme_sirasi_koken_ve_tek_commit(oturumlu, app, saat):
    vault = app.state.vault
    dosya_yaz(vault, "takvim/gorevler.md", """---
tip: takvim-gorevleri
---

<!-- gorev:aa0001 durum:acik gun:2026-12-16 saat:10:00 sure:30 yazan:ai koru:evet -->
## Yapay zeka planı

<!-- gorev:aa0002 durum:acik gun:2026-12-17 yazan:ai -->
## Başlığı değişecek

<!-- gorev:aa0003 durum:acik gun:2026-12-18 yazan:kullanici -->
## Tamamlanacak
""")
    onceki = commit_sayisi(vault)
    sonuc = istek(oturumlu, "POST", "/gorevler/toplu", 200, json={"degisiklikler": [
        {"id": "aa0003", "durum": "tamam"},
        {"id": "aa0001", "sure": 45, "saat": None},
        {"id": "aa0002", "baslik": "Yeni başlık"},
    ]})
    assert [g["id"] for g in sonuc] == ["aa0003", "aa0001", "aa0002"]
    assert sonuc[0]["durum"] == "tamam" and sonuc[0]["tamamlandi"] == "2026-12-16"
    assert (sonuc[1]["sure"], sonuc[1]["saat"], sonuc[1]["yazan"]) == (45, None, "ai")
    assert (sonuc[2]["baslik"], sonuc[2]["yazan"]) == ("Yeni başlık", "karma")
    assert all(g["calisilan_dk"] == 0 for g in sonuc)
    assert commit_sayisi(vault) == onceki + 1
    assert son_mesaj(vault) == "kullanici Takvim: 3 görev güncellendi"
    assert "koru:evet" in vault.yol("takvim/gorevler.md").read_text()


@pytest.mark.parametrize(("degisiklikler", "kod"), [
    ([{"id": "aa0001", "sure": 60}, {"id": "ffffff", "sure": 30}], 404),
    ([{"id": "aa0001", "sure": 60}, {"id": "aa0002", "sure": 4}], 422),
    ([{"id": "aa0001", "sure": 60}, {"id": "aa0001", "durum": "tamam"}], 422),
    ([{"id": "aa0001", "oneri": True}], 422),
    ([{"id": "aa0001", "tamamlandi": "2026-12-16"}], 422),
    ([{"id": "AA0001", "sure": 30}], 422),
    ([{"sure": 30}], 422),
    ([], 422),
])
def test_toplu_guncelleme_hepsi_ya_hicbiri(oturumlu, app, saat, degisiklikler, kod):
    vault = app.state.vault
    dosya_yaz(vault, "takvim/gorevler.md", """---
tip: takvim-gorevleri
---

<!-- gorev:aa0001 durum:acik gun:2026-12-16 sure:30 yazan:kullanici -->
## Birinci

<!-- gorev:aa0002 durum:acik gun:2026-12-17 sure:20 yazan:kullanici -->
## İkinci
""")
    onceki_metin = vault.yol("takvim/gorevler.md").read_text()
    onceki_commit = commit_sayisi(vault)
    cevap = istek(oturumlu, "POST", "/gorevler/toplu", kod, json={"degisiklikler": degisiklikler})
    assert cevap["hata"] == ("takvim_ogesi_yok" if kod == 404 else "gecersiz_takvim")
    assert vault.yol("takvim/gorevler.md").read_text() == onceki_metin
    assert commit_sayisi(vault) == onceki_commit


def test_toplu_guncelleme_satir_sinirlari(oturumlu, app, saat):
    vault = app.state.vault
    satirlar = "\n\n".join(f"<!-- gorev:{i:06x} durum:acik -->\n## Görev {i}" for i in range(100))
    dosya_yaz(vault, "takvim/gorevler.md", f"---\ntip: takvim-gorevleri\n---\n\n{satirlar}\n")
    onceki = commit_sayisi(vault)
    girdi = [{"id": f"{i:06x}", "sure": 15} for i in range(100)]
    sonuc = istek(oturumlu, "POST", "/gorevler/toplu", 200, json={"degisiklikler": girdi})
    assert len(sonuc) == 100 and all(g["sure"] == 15 for g in sonuc)
    assert commit_sayisi(vault) == onceki + 1
    assert son_mesaj(vault) == "kullanici Takvim: 100 görev güncellendi"
    metin = vault.yol("takvim/gorevler.md").read_text()
    cevap = istek(oturumlu, "POST", "/gorevler/toplu", 422,
                  json={"degisiklikler": [{"id": f"{i:06x}"} for i in range(101)]})
    assert cevap["hata"] == "gecersiz_takvim"
    cevap = istek(oturumlu, "POST", "/gorevler/toplu", 422,
                  json={"degisiklikler": [{"id": "000000"}], "fazla": 1})
    assert cevap["hata"] == "gecersiz_takvim"
    assert vault.yol("takvim/gorevler.md").read_text() == metin
    assert commit_sayisi(vault) == onceki + 1


def test_toplu_guncelleme_oturum_ve_yazma_basligi_ister(istemci, app):
    assert istemci.post(KOK + "/gorevler/toplu",
                        json={"degisiklikler": [{"id": "aa0001"}]}).status_code == 401
    from beyin.giris import eslestirme_kodu_uret

    assert istemci.post("/api/giris/eslestir", json={"kod": eslestirme_kodu_uret(app.state.vt)}).status_code == 200
    cevap = istemci.post(KOK + "/gorevler/toplu", json={"degisiklikler": [{"id": "aa0001"}]},
                         headers={"X-Beyin": ""})
    assert cevap.status_code == 403


@pytest.mark.parametrize(("tur", "yol", "tur_ad", "temel"), [
    ("gorevler", "takvim/gorevler.md", "gorev", {"gun": "2026-12-16"}),
    ("etkinlikler", "takvim/etkinlikler.md", "etkinlik", {"tarih": "2026-12-16", "baslangic": "10:00"}),
])
def test_hatirlat_gecerli_degerler_ve_dosya_yazimi(oturumlu, app, saat, tur, yol, tur_ad, temel):
    vault = app.state.vault
    oge = ekle(oturumlu, tur, baslik="Hatırlatmalı", hatirlat=30, **temel)
    assert oge["hatirlat"] == 30
    assert "hatirlat:30" in vault.yol(yol).read_text()
    guncel = istek(oturumlu, "PATCH", f"/{tur}/{oge['id']}", 200, json={"hatirlat": 0})
    assert guncel["hatirlat"] == 0
    metin = vault.yol(yol).read_text()
    assert "hatirlat:0" in metin and "hatirlat:30" not in metin
    guncel = istek(oturumlu, "PATCH", f"/{tur}/{oge['id']}", 200, json={"hatirlat": "kapali"})
    assert guncel["hatirlat"] == "kapali"
    metin = vault.yol(yol).read_text()
    assert "hatirlat:kapali" in metin and "hatirlat:0" not in metin
    silinen = istek(oturumlu, "PATCH", f"/{tur}/{oge['id']}", 200, json={"hatirlat": None})
    assert silinen["hatirlat"] is None
    assert "hatirlat" not in vault.yol(yol).read_text()
    for deger in (30, 0, "kapali", None):
        eklenen = ekle(oturumlu, tur, baslik=f"Hatırlatma {deger}", hatirlat=deger, **temel)
        assert eklenen["hatirlat"] == deger
    metin = vault.yol(yol).read_text()
    belge = ayristir(tur_ad, metin)
    assert belge.ogeler[oge["id"]]["hatirlat"] is None
    assert "hatirlat:30" in metin and "hatirlat:0" in metin and "hatirlat:kapali" in metin


@pytest.mark.parametrize(("tur", "yol", "temel"), [
    ("gorevler", "takvim/gorevler.md", {"gun": "2026-12-16"}),
    ("etkinlikler", "takvim/etkinlikler.md", {"tarih": "2026-12-16", "baslangic": "10:00"}),
])
@pytest.mark.parametrize("deger", [-1, 1441, "bazen", True])
def test_hatirlat_gecersiz_degerler_reddedilir(oturumlu, app, saat, tur, yol, temel, deger):
    vault = app.state.vault
    oge = ekle(oturumlu, tur, hatirlat=30, **temel)
    onceki = vault.yol(yol).read_text()
    cevap = istek(oturumlu, "POST", f"/{tur}", 422, json={"baslik": "Hatalı", **temel, "hatirlat": deger})
    assert cevap["hata"] == "gecersiz_takvim"
    cevap = istek(oturumlu, "PATCH", f"/{tur}/{oge['id']}", 422, json={"hatirlat": deger})
    assert cevap["hata"] == "gecersiz_takvim"
    assert vault.yol(yol).read_text() == onceki


def test_tekrarli_etkinlikte_bu_kapsaminda_hatirlatma_tasinir(oturumlu, app, saat):
    vault = app.state.vault
    seri = ekle(oturumlu, "etkinlikler", baslik="Günlük ders", tarih="2026-12-16",
                baslangic="10:00", tekrar="gunluk", hatirlat=30)
    tek = istek(oturumlu, "PATCH", f"/etkinlikler/{seri['id']}?kapsam=bu&gun=2026-12-17", 200,
                json={"baslik": "Tek günlük ders"})
    assert tek["id"] != seri["id"] and tek["hatirlat"] == 30 and tek["tekrar"] is None
    assert tek["tekrar_gunu"] == "2026-12-17"
    ornekler = aralik(oturumlu, "2026-12-16", "2026-12-18")["etkinlikler"]
    assert [(o["tekrar_gunu"], o["id"], o["hatirlat"]) for o in ornekler] == [
        ("2026-12-16", seri["id"], 30),
        ("2026-12-17", tek["id"], 30),
        ("2026-12-18", seri["id"], 30),
    ]
    kapali = istek(oturumlu, "PATCH", f"/etkinlikler/{seri['id']}?kapsam=bu&gun=2026-12-18", 200,
                   json={"baslik": "Kapalı gün", "hatirlat": "kapali"})
    assert kapali["id"] != seri["id"] and kapali["hatirlat"] == "kapali"
    assert kapali["tekrar_gunu"] == "2026-12-18" and kapali["tekrar"] is None
    metin = vault.yol("takvim/etkinlikler.md").read_text()
    belge = ayristir("etkinlik", metin)
    assert belge.ogeler[seri["id"]]["hatirlat"] == 30
    assert belge.ogeler[seri["id"]]["istisna"] == ["2026-12-17", "2026-12-18"]
    assert belge.ogeler[tek["id"]]["hatirlat"] == 30
    assert belge.ogeler[kapali["id"]]["hatirlat"] == "kapali"
    assert "hatirlat:30" in metin and "hatirlat:kapali" in metin


def test_ayarlar_calisma_saatleri(oturumlu, saat):
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    assert (ayar["calisma_baslangic"], ayar["calisma_bitis"]) == ("09:00", "21:00")
    yeni = dict(ayar, calisma_baslangic="08:15", calisma_bitis="17:45")
    assert istek(oturumlu, "PUT", "/ayarlar", 200, json=yeni) == yeni
    assert istek(oturumlu, "GET", "/ayarlar", 200) == yeni
    for bas, bit in [("09:00", "09:00"), ("21:00", "09:00"), ("20:00", "09:00")]:
        cevap = istek(oturumlu, "PUT", "/ayarlar", 422,
                      json={**yeni, "calisma_baslangic": bas, "calisma_bitis": bit})
        assert cevap["hata"] == "gecersiz_ayar"
    for deger in ("9:00", "24:00"):
        cevap = istek(oturumlu, "PUT", "/ayarlar", 422, json={**yeni, "calisma_baslangic": deger})
        assert cevap["hata"] == "gecersiz_ayar"
    assert istek(oturumlu, "GET", "/ayarlar", 200) == yeni
