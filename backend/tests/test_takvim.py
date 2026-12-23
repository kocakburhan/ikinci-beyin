from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
import os
import subprocess

import pytest

from beyin.baglam import BUTCE
from beyin.kartlar import zamanlama
from beyin.kaynak.indeks import Indeks
from beyin.sohbet.servis import CanliTur
from beyin.takvim import zaman
from beyin.takvim.bicim import ayristir, yaz
from beyin.takvim.worker import kontrol_et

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


@pytest.fixture
def saat(monkeypatch):
    def ayarla(deger):
        an = datetime.fromisoformat(deger).replace(tzinfo=zaman.ISTANBUL)
        monkeypatch.setattr(zaman, "simdi", lambda: an)
        monkeypatch.setattr(zamanlama, "simdi_utc", lambda: an)
        return an

    ayarla("2026-12-16T10:00")
    return ayarla


@pytest.mark.parametrize(("tur", "ad", "alanlar", "adimlar"), [
    ("etkinlik", "etkinlikler", "tarih:2026-12-16 baslangic:23:30 bitis:01:00", ""),
    ("gorev", "gorevler", "durum:acik sure:70", "\n- [x] İlk adım\n- [ ] Son adım"),
    ("hedef", "hedefler", "donem:ay baslangic:2026-12-01 bitis:2026-12-31 olcu:elle hedef_deger:12 ilerleme:3", ""),
])
def test_bicim_gidis_donus_ve_bozuk_blok(tur, ad, alanlar, adimlar):
    bozuk = f"<!-- {tur}:BOZUK -->\n## Bunlar kalsın"
    metin = (f"---\ntip: takvim-{ad}\ngelecek: değer\n---\n\nSerbest metin\n\n"
             f"<!-- {tur}:abc123 {alanlar} yazan:ai oneri yeni:değer isaret -->\n"
             f"## Geçerli öğe\nİki satır.\nAçıklama.{adimlar}\n\n{bozuk}\n")
    belge = ayristir(tur, metin)
    oge = belge.ogeler["abc123"]
    assert oge["baslik"] == "Geçerli öğe" and oge["oneri"]
    assert oge["aciklama"] == "İki satır.\nAçıklama."
    assert belge.ek_alanlar == {"abc123": {"yeni": "değer", "isaret": None}}
    assert len(belge.uyarilar) == 2
    if adimlar:
        assert oge["adimlar"] == [{"metin": "İlk adım", "tamam": True}, {"metin": "Son adım", "tamam": False}]
    kayit = yaz(tur, belge)
    assert bozuk in kayit and "gelecek: değer" in kayit
    assert ayristir(tur, kayit) == belge
    assert yaz(tur, ayristir(tur, kayit)) == kayit


@pytest.mark.parametrize(("tekrar", "ilk", "son", "istisna", "beklenen"), [
    ("gunluk", "2026-01-01", "2026-01-04", "2026-01-03", ["2026-01-01", "2026-01-02", "2026-01-04"]),
    ("haftalik", "2026-01-01", "2026-01-15", "2026-01-08", ["2026-01-01", "2026-01-15"]),
    ("iki-haftalik", "2026-01-01", "2026-01-31", "2026-01-15", ["2026-01-01", "2026-01-29"]),
    ("aylik", "2026-01-31", "2026-05-31", "2026-05-31", ["2026-01-31", "2026-03-31"]),
])
def test_tekrarlari_ac(tekrar, ilk, son, istisna, beklenen):
    belge = ayristir("etkinlik", f"<!-- etkinlik:abc123 tarih:{ilk} tekrar:{tekrar} son:{son} istisna:{istisna} -->\n## Ders")
    ornekler = zaman.etkinlik_ornekleri(belge.ogeler.values(), date.fromisoformat(ilk), date(2026, 6, 1))
    assert [o["tekrar_gunu"] for o in ornekler] == beklenen


def test_aralik_bugun_ve_hafta_ozeti(oturumlu, saat):
    client = oturumlu
    assert len(aralik(client, "2026-01-01", "2026-03-03")["gunler"]) == 62
    for bas, son in [("2026-01-01", "2026-03-04"), ("2026-01-02", "2026-01-01"), ("2026-02-30", "2026-03-01")]:
        assert istek(client, "GET", "", 422, params={"baslangic": bas, "bitis": son})["hata"] == "gecersiz_takvim"
    eski = ekle(client, "gorevler", baslik="Gecikmiş", son_gun="2026-12-15")
    bugun = ekle(client, "gorevler", gun="2026-12-16", sure=45)
    tarihsiz = ekle(client, "gorevler", baslik="Tarihsiz")
    iptal = ekle(client, "gorevler", gun="2026-12-14", sure=30)
    istek(client, "PATCH", f"/gorevler/{iptal['id']}", 200, json={"durum": "iptal"})
    gece = ekle(client, "etkinlikler", tarih="2026-12-15", baslangic="23:30", bitis="01:15")
    ekle(client, "etkinlikler", tarih="2026-12-16", baslangic="23:30")
    ekle(client, "etkinlikler", tarih="2026-12-16")
    gorunum = aralik(client, "2026-12-16", "2026-12-16")
    assert {g["id"] for g in gorunum["gorevler"]} == {eski["id"], bugun["id"], tarihsiz["id"]}
    assert gorunum["etkinlikler"][0]["id"] == gece["id"]
    assert gorunum["gunler"] == [{"gun": "2026-12-16", "planlanan_dk": 150, "calisilan_dk": 0, "tekrar_karti": 0}]
    cevap = istek(client, "GET", "/bugun", 200)
    assert {g["id"] for g in cevap["gorevler"]} == {eski["id"], bugun["id"]}
    assert cevap["aktif_oturum"] is None and cevap["davetler"] == []
    ozet = istek(client, "GET", "/ozet", 200, params={"hafta": "2026-12-16"})
    assert (ozet["baslangic"], ozet["bitis"], ozet["planlanan_dk"]) == ("2026-12-14", "2026-12-20", 210)
    assert (ozet["acik_gorev"], ozet["gecikmis_gorev"], ozet["tamamlanan_gorev"]) == (2, 1, 0)


def test_crud_hatalari_ve_kapsam(oturumlu, app, saat):
    client = oturumlu
    for tur, veri, degisiklik in [
        ("gorevler", {"gun": "2026-12-16", "sure": 30}, {"gun": None, "durum": "tamam"}),
        ("etkinlikler", {"tarih": "2026-12-16", "baslangic": "10:00"}, {"baslangic": None}),
        ("hedefler", {"donem": "hafta", "olcu": "elle", "hedef_deger": 5,
                     "baslangic": "2026-12-14", "bitis": "2026-12-20"}, {"ilerleme": 2}),
    ]:
        ilk = ekle(client, tur, **veri)
        yol = f"/{tur}/{ilk['id']}"
        sonuc = istek(client, "PATCH", yol, 200, json=degisiklik)
        assert all(sonuc[k] == v for k, v in degisiklik.items())
        assert sonuc["yazan"] == "kullanici" and sonuc["oneri"] is False
        if tur == "gorevler":
            assert sonuc["tamamlandi"] == "2026-12-16"
            assert istek(client, "PATCH", yol, 200, json={"durum": "acik"})["tamamlandi"] is None
        assert istek(client, "PATCH", yol, 422, json={"oneri": True})["hata"] == "gecersiz_takvim"
        istek(client, "DELETE", yol, 204)
        assert istek(client, "DELETE", yol, 404)["hata"] == "takvim_ogesi_yok"
    assert istek(client, "POST", "/gorevler", 422, json={"baslik": "Hatalı", "sure": 4})["hata"] == "gecersiz_takvim"
    istek(client, "POST", "/etkinlikler", 422, json={"baslik": "Hatalı", "tarih": "2026-12-16", "baslangic": "25:00"})
    istek(client, "POST", "/hedefler", 422, json={"baslik": "Hatalı", "donem": "ay", "olcu": "elle",
                                                 "baslangic": "2026-12-16", "bitis": "2026-12-17"})
    etkinlik = ekle(client, "etkinlikler", tarih="2026-12-16", tekrar="gunluk")
    yol = f"/etkinlikler/{etkinlik['id']}"
    istek(client, "DELETE", yol + "?kapsam=bu", 422)
    istek(client, "DELETE", yol + "?kapsam=bu&gun=2026-12-15", 404)
    tek = istek(client, "PATCH", yol + "?kapsam=bu&gun=2026-12-17", 200, json={"baslik": "Kütüphanede"})
    assert tek["tekrar_gunu"] == "2026-12-17" and tek["tekrar"] is None and tek["id"] != etkinlik["id"]
    istek(client, "DELETE", yol + "?kapsam=bu&gun=2026-12-18", 204)
    tumu = istek(client, "PATCH", yol + "?kapsam=tumu", 200, json={"baslik": "Seri"})
    assert tumu["istisna"] == ["2026-12-17", "2026-12-18"]
    assert [(e["tekrar_gunu"], e["baslik"]) for e in aralik(client)["etkinlikler"]] == [
        ("2026-12-16", "Seri"), ("2026-12-17", "Kütüphanede"), ("2026-12-19", "Seri"), ("2026-12-20", "Seri")
    ]
    istek(client, "DELETE", yol + "?kapsam=tumu", 204)
    assert [e["id"] for e in aralik(client)["etkinlikler"]] == [tek["id"]]
    vault = app.state.vault
    log = vault._git(vault.dizin, "log", "-1", "--format=%an %s").stdout.decode()
    assert log.startswith("kullanici Takvim: ")


def test_oneri_koken_ve_tasima(oturumlu, app, saat):
    client = oturumlu
    vault = app.state.vault
    dosya_yaz(vault, "takvim/gorevler.md", """---
tip: takvim-gorevleri
---

<!-- gorev:abc111 durum:acik yazan:ai oneri gelecek:koru -->
## Başlık
<!-- gorev:abc222 durum:acik gun:2026-12-15 saat:08:00 oneri_gun:2026-12-17 oneri_saat:14:00 -->
## Taşınacak
<!-- gorev:abc333 durum:acik gun:2026-12-16 oneri_gun:2026-12-19 -->
## Taşınmayacak
<!-- gorev:abc444 durum:acik yazan:ai oneri -->
## Reddedilecek
""")
    dosya_yaz(vault, "takvim/hedefler.md",
              "<!-- hedef:abc555 donem:ay baslangic:2026-12-01 bitis:2026-12-31 olcu:gorev yazan:ai oneri -->\n## Hedef\n")
    assert aralik(client)["oneri_sayisi"] == 5
    assert istek(client, "PATCH", "/gorevler/abc111", 200, json={"sure": 30})["yazan"] == "ai"
    assert istek(client, "PATCH", "/gorevler/abc111", 200, json={"aciklama": "Yeni not"})["yazan"] == "karma"
    istek(client, "POST", "/oneriler/reddet", 204, json={"ogeler": [
        {"tur": "gorev", "id": "abc333"}, {"tur": "gorev", "id": "abc444"}
    ]})
    istek(client, "POST", "/oneriler/onayla", 404, json={"ogeler": [
        {"tur": "gorev", "id": "abc222"}, {"tur": "gorev", "id": "abcdef"}
    ]})
    assert aralik(client)["oneri_sayisi"] == 3
    istek(client, "POST", "/oneriler/onayla", 204, json={"ogeler": [], "tumu": True})
    sonuc = aralik(client)
    gorevler = {g["id"]: g for g in sonuc["gorevler"]}
    assert sonuc["oneri_sayisi"] == 0 and sonuc["hedefler"][0]["yazan"] == "ai"
    assert "abc444" not in gorevler
    assert (gorevler["abc222"]["gun"], gorevler["abc222"]["saat"], gorevler["abc222"]["oneri_saat"]) == (
        "2026-12-17", "14:00", None)
    assert gorevler["abc333"]["gun"] == "2026-12-16" and gorevler["abc333"]["oneri_gun"] is None
    assert "gelecek:koru" in vault.yol("takvim/gorevler.md").read_text()
    dosya_yaz(vault, "takvim/etkinlikler.md",
              "<!-- etkinlik:aabbcc tarih:2026-12-16 yazan:ai oneri -->\n## Öneri\n")
    istek(client, "POST", "/oneriler/reddet", 204, json={"ogeler": [], "tumu": True})
    assert aralik(client)["etkinlikler"] == []


def test_arsiv_yazma_okuma_ve_arama(oturumlu, app, saat):
    vault = app.state.vault
    dosya_yaz(vault, "takvim/gorevler.md", """---
tip: takvim-gorevleri
---

<!-- gorev:a0b0c0 durum:tamam gun:2026-09-16 tamamlandi:2026-09-16 yazan:kullanici koru:evet -->
## Selçuklu yazısı
- [x] Kervansarayları araştır

<!-- gorev:a0b0c1 durum:iptal gun:2026-09-17 -->
## Tam doksan gün

<!-- gorev:a0b0c2 durum:acik gun:2026-01-01 -->
## Eski ama açık
""")
    ekle(oturumlu, "gorevler")
    archive = vault.yol("takvim/arsiv/2026.md")
    assert "koru:evet" in archive.read_text()
    assert "a0b0c0" not in vault.yol("takvim/gorevler.md").read_text()
    assert "a0b0c1" in vault.yol("takvim/gorevler.md").read_text()
    sonuc = aralik(oturumlu, "2026-09-16", "2026-09-16")
    assert {g["id"] for g in sonuc["gorevler"]} >= {"a0b0c0", "a0b0c2"}
    istek(oturumlu, "PATCH", "/gorevler/a0b0c0", 404, json={"baslik": "Arşiv"})
    indeks = Indeks(app.state.vt, vault)
    indeks.wiki_indeksle(lambda *_: None)
    assert [o["yol"] for o in indeks.ara("kervansaray", "not", None)] == ["takvim/arsiv/2026.md"]
    simdi = saat("2026-12-17T03:00")
    kontrol_et(app.state.vt, vault, simdi)
    kontrol_et(app.state.vt, vault, simdi)
    assert "a0b0c1" in archive.read_text()
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM takvim_bildirimi WHERE anahtar LIKE 'arsiv:%'").fetchone()[0] == 1


def test_calisma_tek_aktif_ve_gece_yarisi(oturumlu, app, saat):
    client = oturumlu
    gorev = ekle(client, "gorevler", baslik="Odak", proje="tarih")
    bas = saat("2026-12-16T23:45")
    ilk = istek(client, "POST", "/calisma/basla", 200, json={"gorev_id": gorev["id"]})
    assert ilk == {
        "id": ilk["id"], "baslangic": int(bas.timestamp()), "bitis": None, "gorev_id": gorev["id"],
        "proje_id": "tarih", "gorev_basligi": "Odak", "duraklatildi_an": None, "duraklama_saniye": 0,
    }
    assert istek(client, "GET", "/calisma/aktif", 200) == ilk
    ara = saat("2026-12-17T00:30")
    ikinci = istek(client, "POST", "/calisma/basla", 200, json={"proje_id": "tez"})
    assert ikinci["id"] != ilk["id"]
    saat("2026-12-17T00:45")
    assert istek(client, "POST", "/calisma/bitir", 200, json={"not": "Bölüm tamam"})["id"] == ikinci["id"]
    assert istek(client, "POST", "/calisma/bitir", 409, json={})["hata"] == "calisma_yok"
    with app.state.vt.baglan() as db:
        kayitlar = db.execute('SELECT bitis, "not" FROM calisma_oturumu ORDER BY id').fetchall()
        assert tuple(kayitlar[0]) == (int(ara.timestamp()), None)
        assert kayitlar[1]["not"] == "Bölüm tamam"
    ozet = istek(client, "GET", "/ozet", 200, params={"hafta": "2026-12-17"})
    assert [g["calisilan_dk"] for g in ozet["gunler"]] == [0, 0, 15, 45, 0, 0, 0]
    assert ozet["projeye_gore"] == [{"proje": "tarih", "calisilan_dk": 45}, {"proje": "tez", "calisilan_dk": 15}]
    assert aralik(client)["gorevler"][0]["calisilan_dk"] == 45

    bas = saat("2026-12-17T13:30")
    ucuncu = istek(client, "POST", "/calisma/basla", 200, json={})
    saat("2026-12-18T01:29:59")
    assert istek(client, "GET", "/calisma/aktif", 200)["id"] == ucuncu["id"]
    simdi = saat("2026-12-18T01:30")
    assert istek(client, "GET", "/calisma/aktif", 200) is None
    assert istek(client, "POST", "/calisma/bitir", 409, json={})["hata"] == "calisma_yok"
    kontrol_et(app.state.vt, app.state.vault, simdi)
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT bitis FROM calisma_oturumu WHERE id = ?", (ucuncu["id"],)).fetchone()[0] == (
            int(bas.timestamp()) + 12 * 3600
        )
    assert [g["calisilan_dk"] for g in aralik(client)["gunler"]][2:5] == [15, 675, 90]

    saat("2026-12-18T23:59:30")
    istek(client, "POST", "/calisma/basla", 200, json={})
    saat("2026-12-19T00:00:30")
    istek(client, "POST", "/calisma/bitir", 200, json={})
    ozet = istek(client, "GET", "/ozet", 200, params={"hafta": "2026-12-19"})
    assert ozet["calisilan_dk"] == 781
    assert ozet["gunler"][4]["calisilan_dk"] == 90 and ozet["gunler"][5]["calisilan_dk"] == 0


def test_calisma_duraklat_ve_devam_sureyi_saymaz(oturumlu, app, saat):
    client = oturumlu
    gorev = ekle(client, "gorevler", baslik="Duraklatmalı", proje="tarih")
    saat("2026-12-10T10:00")
    istek(client, "POST", "/calisma/basla", 200, json={"gorev_id": gorev["id"]})

    # 20 dk çalış, 30 dk duraklat, 10 dk daha çalış -> net 30 dk
    d_an = saat("2026-12-10T10:20")
    durakli = istek(client, "POST", "/calisma/duraklat", 200)
    assert durakli["duraklatildi_an"] == int(d_an.timestamp())
    assert durakli["duraklama_saniye"] == 0

    saat("2026-12-10T10:50")
    devamli = istek(client, "POST", "/calisma/devam", 200)
    assert devamli["duraklatildi_an"] is None
    assert devamli["duraklama_saniye"] == 30 * 60

    # İkinci kez duraklatılmışken bitirilirse son duraklama da sayılmamalı (+10 dk çalışma, +15 dk duraklama)
    saat("2026-12-10T11:00")
    istek(client, "POST", "/calisma/duraklat", 200)
    saat("2026-12-10T11:15")
    biten = istek(client, "POST", "/calisma/bitir", 200, json={})
    assert biten["duraklatildi_an"] is None
    assert biten["duraklama_saniye"] == 45 * 60

    assert aralik(client)["gorevler"][0]["calisilan_dk"] == 30
    ozet = istek(client, "GET", "/ozet", 200, params={"hafta": "2026-12-10"})
    assert ozet["calisilan_dk"] == 30
    assert istek(client, "POST", "/calisma/duraklat", 409)["hata"] == "calisma_yok"


def proje_ekle(client, pid, tur, ad):
    cevap = client.post("/api/projeler", json={"id": pid, "ad": ad, "tur": tur})
    assert cevap.status_code == 201, cevap.text


def test_kendiliginden_gelenler_ve_kart_yuku(oturumlu, app, saat):
    vault = app.state.vault
    for pid, tur, ad in [("tarih", "ders", "Tarih"), ("tez", "yazim", "Tez"), ("seri", "icerik", "Seri")]:
        proje_ekle(oturumlu, pid, tur, ad)
    dosya_yaz(vault, "dersler/tarih/ders.md", """---
tip: ders
sinavlar:
  - {tur: vize, tarih: 2026-12-17}
  - {tur: final, tarih: 2026-12-31}
  - {tur: finale, tarih: 2026-02-30}
---\n""")
    dosya_yaz(vault, "yazim/tez/proje.md", "---\ntip: yazim\nteslim: 2026-12-18\n---\n")
    for ad, durum in [("Yeni yayın", "hazir"), ("Eski yayın", "yayinlandi")]:
        dosya_yaz(vault, f"icerik/seri/taslaklar/{ad}.md",
                  f"---\ntip: icerik\nseri: seri\nbaslik: {ad}\nyayin_tarihi: 2026-12-19\nyayin_durumu: {durum}\n---\n")
    kartlar = "---\n".join(f"<!-- kart:{i:06x} -->\n**S:** Kart {i}?\n**C:** Yanıt.\n\n" for i in range(1, 7))
    dosya_yaz(vault, "dersler/tarih/kartlar.md", kartlar)
    vadeler = ["2026-12-15T23:59", "2026-12-16T10:00", "2026-12-16T22:00",
               "2026-12-17T00:00", "2027-01-15T23:59", "2027-01-16T00:00", "2026-12-10T00:00"]
    with app.state.vt.baglan(yaz=True) as db:
        for i, vade in enumerate(vadeler, 1):
            an = datetime.fromisoformat(vade).replace(tzinfo=zaman.ISTANBUL)
            db.execute("INSERT INTO kart_zamanlama VALUES ('tarih', ?, '{}', ?, 'tekrar', NULL)",
                       (f"{i:06x}", int(an.timestamp())))
    gorunum = aralik(oturumlu, "2026-12-15", "2027-01-16")
    assert [(o["tur"], o["tarih"], o["baslik"], o["adres"]) for o in gorunum["kendiliginden"]] == [
        ("sinav", "2026-12-17", "Tarih · Vize", "/projeler/tarih/sinav"),
        ("teslim", "2026-12-18", "Tez · Teslim", "/projeler/tez/yazim"),
        ("yayin", "2026-12-19", "Yeni yayın", "/projeler/seri/icerik"),
        ("sinav", "2026-12-31", "Tarih · Final", "/projeler/tarih/sinav"),
    ]
    assert len(istek(oturumlu, "GET", "/bugun", 200)["kendiliginden"]) == 3
    yuk = {gun["gun"]: gun["tekrar_karti"] for gun in gorunum["gunler"]}
    assert yuk["2026-12-15"] is None and yuk["2027-01-16"] is None
    assert yuk["2026-12-17"] == yuk["2027-01-15"] == 1
    assert yuk["2026-12-16"] == oturumlu.get("/api/kartlar/ozet").json()["vade"] == 2
    saat("2026-12-16T22:00")
    assert istek(oturumlu, "GET", "/bugun", 200)["gun"]["tekrar_karti"] == 3


def test_hedef_ilerleme_olculeri(oturumlu, app, saat, monkeypatch):
    vault = app.state.vault
    proje_ekle(oturumlu, "tez", "yazim", "Tez")
    proje_ekle(oturumlu, "ders", "ders", "Ders")
    bolum = "yazim/tez/bolumler/01-giris.md"
    asil_git = vault._git

    commit_tarihi = "2026-12-13T23:59:59+03:00"

    def tarihli_git(dizin, *args, **kwargs):
        if args[0] != "commit":
            return asil_git(dizin, *args, **kwargs)
        ortam = dict(os.environ, GIT_AUTHOR_DATE=commit_tarihi, GIT_COMMITTER_DATE=commit_tarihi)
        return subprocess.run(
            ["git", "-C", str(dizin), "-c", "user.name=ajan",
             "-c", "user.email=ajan@ikinci-beyin.local", *args],
            env=ortam, check=True, capture_output=True,
        )

    monkeypatch.setattr(vault, "_git", tarihli_git)
    dosya_yaz(vault, bolum, "---\nbaslik: Giriş\n---\nBir iki\n")
    commit_tarihi = "2026-12-14T00:00:00+03:00"
    dosya_yaz(vault, bolum, "---\nbaslik: Giriş\n---\nBir iki üç dört beş\n")
    commit_tarihi = "2026-12-16T10:00:00+03:00"
    ortak = {"donem": "hafta", "baslangic": "2026-12-14", "bitis": "2026-12-20"}
    hedefler = {}
    for olcu, ek in [
        ("gorev", {}), ("kelime", {"proje": "tez", "hedef_deger": 6}),
        ("kart", {"proje": "ders", "hedef_deger": 4}), ("sure", {"proje": "tez", "hedef_deger": 60}),
        ("elle", {"hedef_deger": 2, "ilerleme": 3}),
    ]:
        hedefler[olcu] = ekle(oturumlu, "hedefler", olcu=olcu, **ortak, **ek)
    hedef = hedefler["gorev"]["id"]
    for durum in ("tamam", "iptal", "acik"):
        gorev = ekle(oturumlu, "gorevler", hedef=hedef)
        istek(oturumlu, "PATCH", f"/gorevler/{gorev['id']}", 200, json={"durum": durum})
    with app.state.vt.baglan(yaz=True) as db:
        db.executemany("INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) "
                       "VALUES ('ders', 'abc123', 0, 3, ?)",
                       [("2026-12-14",), ("2026-12-20",), ("2026-12-21",)])
        bas = int(saat("2026-12-16T09:00").timestamp())
        db.execute("INSERT INTO calisma_oturumu (baslangic, bitis, proje_id) VALUES (?, ?, 'tez')", (bas, bas + 1800))
    saat("2026-12-16T10:00")
    assert {h["olcu"]: (h["ilerleme"], h["oran"]) for h in aralik(oturumlu)["hedefler"]} == {
        "gorev": (1, 0.5), "kelime": (3, 0.5), "kart": (2, 0.5), "sure": (30, 0.5), "elle": (3, 1),
    }


def test_ayarlar_oturum_ve_baslik_korumasi(istemci, app, saat):
    assert istemci.get(KOK + "/ayarlar").status_code == 401
    from beyin.giris import eslestirme_kodu_uret

    assert istemci.post("/api/giris/eslestir", json={"kod": eslestirme_kodu_uret(app.state.vt)}).status_code == 200
    assert istemci.put(KOK + "/ayarlar", json={}, headers={"X-Beyin": ""}).status_code == 403
    ayar = istek(istemci, "GET", "/ayarlar", 200)
    assert ayar == {
        "gunluk_sinir_dk": 360, "sabah_ozeti": True, "sabah_saati": "08:30", "aksam_notu": True,
        "aksam_saati": "21:00", "etkinlik_hatirlat_dk": 30, "sessiz_baslangic": "23:00", "sessiz_bitis": "08:00",
        "haftalik_davet": True, "haftalik_davet_saati": "19:00", "aylik_davet": True, "sinav_daveti": True,
        "calisma_baslangic": "09:00", "calisma_bitis": "21:00",
    }
    for alan, deger in [("aksam_saati", "24:00"), ("sessiz_baslangic", "8:00"), ("haftalik_davet", 0),
                       ("gunluk_sinir_dk", 0), ("gunluk_sinir_dk", 1441), ("etkinlik_hatirlat_dk", 9), ("etkinlik_hatirlat_dk", 5.0)]:
        assert istek(istemci, "PUT", "/ayarlar", 422, json={**ayar, alan: deger})["hata"] == "gecersiz_ayar"
    yeni = dict(ayar, etkinlik_hatirlat_dk=None, sabah_ozeti=False, gunluk_sinir_dk=150)
    assert istek(istemci, "PUT", "/ayarlar", 200, json=yeni) == istek(istemci, "GET", "/ayarlar", 200) == yeni


def test_worker_davetler_bildirimler_sessiz_saatler_ve_tercih(oturumlu, app, saat, monkeypatch):
    import json

    from requests import Response

    from beyin.bildirim import worker as push
    from test_bildirim import abone_ol

    vt, vault = app.state.vt, app.state.vault

    def kontrol(an):
        simdi = saat(an)
        kontrol_et(vt, vault, simdi)
        kontrol_et(vt, vault, simdi)
        return int(simdi.timestamp())

    def kuyruk():
        with vt.baglan() as db:
            return [tuple(r) for r in db.execute("SELECT tur, hedef, metin FROM bildirim_gonderim ORDER BY id")]

    abone_ol(app, oturumlu)
    with vt.baglan(yaz=True) as db:
        db.execute("UPDATE oturum SET bitis = 4102444800")
    saat("2026-11-01T05:00")
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sabah_saati="06:00"))
    ekle(oturumlu, "gorevler", gun="2026-11-01")
    ekle(oturumlu, "gorevler", son_gun="2026-10-31")
    ders = ekle(oturumlu, "etkinlikler", baslik="Ders", tarih="2026-11-01", baslangic="19:30")
    ekle(oturumlu, "etkinlikler", baslik="Gece", tarih="2026-11-02", baslangic="00:05")
    dosya = vault.yol("takvim/etkinlikler.md")
    dosya_yaz(vault, "takvim/etkinlikler.md", dosya.read_text() + "\n"
              "<!-- etkinlik:a1b2c3 tarih:2026-11-01 baslangic:19:30 yazan:ai oneri -->\n## Öneri\n")
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    kontrol("2026-11-01T06:00")
    kontrol("2026-11-01T07:59")
    assert kuyruk() == []
    dosya_yaz(vault, "dersler/tarih/ders.md", """---
tip: ders
sinavlar:
  - {tur: vize, tarih: 2026-11-25}
  - {tur: eski, tarih: 2026-10-30}
---\n""")
    ilk_an = kontrol("2026-11-01T08:00")
    assert kuyruk() == [
        ("takvim", "/takvim", "Bugün 1 etkinlik, 1 görev, 0 kart. · 1 geciken"),
        ("takvim", "/takvim?gorunum=bugun", "Tarih vizesine 24 gün var. Çalışma planı çıkarayım mı?"),
    ]
    kontrol("2026-11-01T18:59")
    assert len(kuyruk()) == 2
    kontrol("2026-11-01T19:00")
    assert len(kuyruk()) == 5 and kuyruk()[-1] == (
        "takvim", f"/takvim?gorunum=hafta&tarih=2026-11-01&ac=etkinlik:{ders['id']}", "19:30'da başlıyor · 30 dk sonra",
    )
    davetler = istek(oturumlu, "GET", "/davetler", 200)
    assert {d["tur"] for d in davetler} == {"haftalik", "aylik", "sinav"}
    sinav = next(d for d in davetler if d["tur"] == "sinav")
    assert "25 Kasım" in sinav["hedef_mesaj"]
    istek(oturumlu, "POST", f"/davetler/{sinav['id']}/kapat", 204)
    assert len(istek(oturumlu, "GET", "/davetler", 200)) == 2
    kontrol("2026-11-01T21:00")
    assert kuyruk()[-1] == ("takvim", "/takvim?gorunum=bugun", "Bugün için 1 görev kaldı. Yarına taşıyalım mı?")
    gece = kontrol("2026-11-01T23:50")
    assert len(kuyruk()) == 6
    assert push.gonderilecek_al(vt, gece) is None

    gonderilen = []

    def sahte_push(*args, **kwargs):
        gonderilen.append(json.loads(kwargs["data"]))
        cevap = Response()
        cevap.status_code = 201
        return cevap

    monkeypatch.setattr(push, "webpush", sahte_push)
    monkeypatch.setattr(push, "time", lambda: ilk_an)
    assert push.siradakini_gonder(vt, "anahtar", "iletisim", None)
    assert gonderilen == [dict(tur="takvim", metin="Bugün 1 etkinlik, 1 görev, 0 kart. · 1 geciken", hedef="/takvim")]

    tercih_yolu = "/api/bildirim/tercihler"
    tercih = {k: v for k, v in oturumlu.get(tercih_yolu).json().items() if k not in {"cihaz_abone", "vapid_acik_anahtar"}}
    assert tercih["takvim"] is True
    assert oturumlu.put(tercih_yolu, json=dict(tercih, takvim=False)).json()["takvim"] is False
    del tercih["takvim"]
    assert oturumlu.put(tercih_yolu, json=tercih).json()["takvim"] is False
    kontrol("2026-11-02T08:00")
    kontrol("2026-11-02T21:00")
    assert kuyruk() == []
    with vt.baglan() as db:
        anahtarlar = {r[0] for r in db.execute("SELECT anahtar FROM takvim_bildirimi")}
        assert {"sabah:2026-11-01", "aksam:2026-11-01", "haftalik:2026-W44", "aylik:2026-11",
                "sinav:tarih:vize:2026-11-25"} <= anahtarlar
        assert db.execute("SELECT count(*) FROM sohbet_turu").fetchone()[0] == 0


@pytest.mark.parametrize(("saat", "baslangic", "bitis", "sessiz"), [
    ("22:59", "23:00", "08:00", False), ("23:00", "23:00", "08:00", True),
    ("07:59", "23:00", "08:00", True), ("08:00", "23:00", "08:00", False),
    ("12:00", "12:00", "13:00", True), ("13:00", "12:00", "13:00", False),
    ("12:00", "12:00", "12:00", False),
])
def test_sessiz_saat_sinirlari(saat, baslangic, bitis, sessiz):
    assert zaman.sessiz_mi(saat, baslangic, bitis) is sessiz


def test_tekil_takvim_sohbeti_ve_baglam(oturumlu, app, saat):
    with ThreadPoolExecutor(max_workers=3) as havuz:
        acilanlar = list(havuz.map(lambda _: istek(oturumlu, "POST", "/sohbet", 200), range(3)))
    sohbet = acilanlar[0]
    assert all(s == sohbet for s in acilanlar)
    assert (sohbet["ad"], sohbet["proje_id"], sohbet["ozel"]) == ("Takvim", None, "takvim")
    assert oturumlu.get(f"/api/sohbetler/{sohbet['id']}").json()["ozel"] == "takvim"
    assert oturumlu.get("/api/sohbetler").json() == [sohbet]
    genel = oturumlu.post("/api/sohbetler", json={"ad": "Genel"}).json()
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    proje = oturumlu.post("/api/projeler/tarih/sohbetler", json={"ad": "Proje"}).json()
    assert genel["ozel"] is None and proje["ozel"] is None
    assert oturumlu.patch(f"/api/sohbetler/{genel['id']}", json={"ad": "Yeni"}).json()["ozel"] is None
    ekle(oturumlu, "gorevler", baslik="Gecikmiş iş", gun="2026-12-15", sure=30)
    ekle(oturumlu, "gorevler", baslik="Tarihsiz iş")
    ekle(oturumlu, "etkinlikler", baslik="Yakın etkinlik", tarih="2026-12-19")
    ekle(oturumlu, "etkinlikler", baslik="Uzak etkinlik", tarih="2027-01-08")
    servis = app.state.sohbetler
    servis.kopya.hazirla(0)
    for kayit in (sohbet, genel, proje):
        paket = servis._paket(CanliTur(0, kayit["id"], 0), servis._sohbet(kayit["id"]), "")
        takvim = paket.split("### Takvim\n", 1)[1].split("\n\n### ", 1)[0]
        assert len(paket) <= BUTCE
        assert "Gecikmiş iş" in takvim and "Yakın etkinlik" in takvim and "360 dk" in takvim
        genis = kayit == sohbet
        assert ("takvim-planla/SKILL.md" in takvim) == genis
        assert ("Tarihsiz iş" in takvim) == genis
        assert ("Uzak etkinlik" in takvim) == genis
        if not genis:
            assert len(takvim) <= 1500


def test_sessiz_davet_ve_gece_yarisi_hatirlatmasi(oturumlu, app, saat):
    from test_bildirim import abone_ol

    vt, vault = app.state.vt, app.state.vault
    abone_ol(app, oturumlu)
    with vt.baglan(yaz=True) as db:
        db.execute("UPDATE oturum SET bitis = 4102444800")
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    ayar = dict(ayar, haftalik_davet_saati="06:00", sabah_saati="06:00", aksam_saati="18:00")
    istek(oturumlu, "PUT", "/ayarlar", 200, json=ayar)
    simdi = saat("2026-11-01T06:00")
    # Arşiv kilit beklerken davet kontrolü ilerlemelidir.
    with vault.kilit():
        kontrol_et(vt, vault, simdi)
    assert {d["tur"] for d in istek(oturumlu, "GET", "/davetler", 200)} == {"haftalik", "aylik"}
    with vt.baglan() as db:
        assert not db.execute("SELECT * FROM bildirim_gonderim").fetchall()
        assert not db.execute("SELECT * FROM takvim_bildirimi WHERE anahtar LIKE 'arsiv:%'").fetchall()
    kontrol_et(vt, vault, saat("2026-11-01T08:00"))
    kontrol_et(vt, vault, saat("2026-11-01T18:00"))
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sessiz_baslangic="02:00"))
    ekle(oturumlu, "etkinlikler", baslik="Gece dersi", tarih="2026-11-02", baslangic="00:05")
    kontrol_et(vt, vault, saat("2026-11-01T23:34"))
    kontrol_et(vt, vault, saat("2026-11-01T23:35"))
    with vt.baglan() as db:
        assert [r[0] for r in db.execute("SELECT metin FROM bildirim_gonderim ORDER BY id")] == [
            "Bugün 0 etkinlik, 0 görev, 0 kart.", "00:05'te başlıyor · 30 dk sonra",
        ]
        assert db.execute("SELECT count(*) FROM takvim_bildirimi WHERE anahtar LIKE 'arsiv:%'").fetchone()[0] == 1


def test_oge_yazmalari_guncel_dosyayi_ve_hatali_bloku_korur(oturumlu, app, saat):
    vault = app.state.vault
    yol = "takvim/gorevler.md"
    bozuk = "<!-- gorev:ab12cd durum:acik gun:2026-02-30 -->\n## Hatalı tarih"
    dosya_yaz(vault, yol, f"---\ntip: takvim-gorevleri\n---\n\n{bozuk}\n")
    aciklama = "    Girintili Markdown\n- [ ] Açıklamada kalmalı\n<!-- gorev:abcded durum:acik -->"
    with ThreadPoolExecutor(max_workers=4) as havuz:
        ogeler = list(havuz.map(lambda i: ekle(oturumlu, "gorevler",
                                                baslik=f"Öğe {i}", aciklama=aciklama), range(4)))
    gorunum = aralik(oturumlu)
    assert len(gorunum["uyarilar"]) == 1
    assert {g["id"] for g in ogeler} == {g["id"] for g in gorunum["gorevler"]}
    assert all(g["aciklama"] == aciklama and g["adimlar"] == [] for g in gorunum["gorevler"])
    assert bozuk in vault.yol(yol).read_text()



def test_kasa_mesgulken_takvim_yazimi_kisa_surede_409_doner(monkeypatch, tmp_path):
    import fcntl
    import os
    from types import SimpleNamespace

    from beyin.http import Hata
    from beyin.takvim import api as takvim_api
    from beyin.vault import Vault

    monkeypatch.setattr(takvim_api, "KILIT_BEKLEME_SN", 0.3)
    vault = Vault.__new__(Vault)
    vault.dizin = tmp_path / "vault"
    durum = SimpleNamespace(vault=vault)
    fd = os.open(tmp_path / "vault.kilit", os.O_CREAT | os.O_RDWR)
    fcntl.flock(fd, fcntl.LOCK_EX)
    try:
        with pytest.raises(Hata) as hata:
            with takvim_api._kilit(durum):
                pass
        assert (hata.value.durum, hata.value.kod) == (409, "kasa_mesgul")
    finally:
        os.close(fd)
    with takvim_api._kilit(durum):
        pass


def test_yalnizca_takvim_degisikligi_onay_beklemez():
    from beyin.sohbet.kartlar import yalnizca_takvim

    assert yalnizca_takvim({"dosyalar": [{"yol": "takvim/gorevler.md"}, {"yol": "takvim/etkinlikler.md"}]})
    assert not yalnizca_takvim({"dosyalar": [{"yol": "takvim/gorevler.md"}, {"yol": "wiki/kisiler/x.md"}]})
    assert not yalnizca_takvim({"dosyalar": []})


def test_tekrar_ve_geri_alma_takvim_kart_hedefini_ve_yukunu_tutarli_gunceller(oturumlu, app, saat, monkeypatch):
    from datetime import UTC

    an = saat("2026-12-16T10:00")
    monkeypatch.setattr(zamanlama, "simdi_utc", lambda: an.astimezone(UTC))
    proje_ekle(oturumlu, "ders", "ders", "Ders")
    dosya_yaz(app.state.vault, "dersler/ders/kartlar.md",
              "<!-- kart:aaaaaa -->\n**S:** A\n**C:** A cevabı\n---\n<!-- kart:bbbbbb -->\n**S:** B\n**C:** B cevabı\n")
    ekle(oturumlu, "hedefler", olcu="kart", proje="ders", hedef_deger=4,
         donem="hafta", baslangic="2026-12-14", bitis="2026-12-20")

    def kart_ilerlemesi():
        return next(h["ilerleme"] for h in aralik(oturumlu)["hedefler"] if h["olcu"] == "kart")

    def yuk(gun):
        return next(g["tekrar_karti"] for g in aralik(oturumlu, "2026-12-14", "2027-01-31")["gunler"] if g["gun"] == gun)

    assert kart_ilerlemesi() == 0
    yanit = oturumlu.post("/api/kartlar/ders/aaaaaa/tekrar", json={"derece": 3, "istek_id": "takvim-0001"})
    assert yanit.status_code == 200
    sonraki_gun = yanit.json()["sonraki_gun"]
    assert kart_ilerlemesi() == 1
    assert yuk(sonraki_gun) >= 1

    # Aynı isteğin yinelenmesi hedefi ikinci kez saymaz.
    assert oturumlu.post("/api/kartlar/ders/aaaaaa/tekrar",
                         json={"derece": 3, "istek_id": "takvim-0001"}).json()["yinelenen"] is True
    assert kart_ilerlemesi() == 1

    geri = oturumlu.post("/api/kartlar/geri-al", json={"kayit_id": yanit.json()["kayit_id"]})
    assert geri.status_code == 200
    assert kart_ilerlemesi() == 0
    assert yuk(sonraki_gun) in (None, 0)
    assert oturumlu.get("/api/kartlar/ozet").json()["yeni"] == 2
