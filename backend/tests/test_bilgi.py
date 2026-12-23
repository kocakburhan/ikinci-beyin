from datetime import datetime
from urllib.parse import quote

import pytest

from beyin.bilgi import api as bilgi_api
from beyin.kartlar.zamanlama import ISTANBUL

TABAN = "/api/eksik-bilgiler"


@pytest.fixture
def sabit_saat(monkeypatch):
    def ayarla(deger):
        an = datetime.fromisoformat(deger).replace(tzinfo=ISTANBUL)
        monkeypatch.setattr(bilgi_api, "simdi_utc", lambda: an)
        return an

    ayarla("2026-12-22T10:00")
    return ayarla


def dosya_yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit("Deneme verisi", "ajan")


def proje_ekle(client, pid, tur, ad):
    cevap = client.post("/api/projeler", json={"id": pid, "ad": ad, "tur": tur})
    assert cevap.status_code == 201, cevap.text


def liste(client):
    cevap = client.get(TABAN)
    assert cevap.status_code == 200, cevap.text
    return cevap.json()


def ogeler(client):
    return {oge["anahtar"]: oge for oge in liste(client)["ogeler"]}


def yol(anahtar):
    return TABAN + "/" + quote(anahtar, safe="")


def doldur(client, anahtar, degerler):
    return client.post(yol(anahtar), json={"degerler": degerler})


def test_bos_kasada_profil_eksikleri(oturumlu, app, sabit_saat):
    sonuc = liste(oturumlu)
    anahtarlar = {oge["anahtar"] for oge in sonuc["ogeler"]}
    assert anahtarlar == {"profil:calisma-tarzi", "profil:okul"}
    assert sonuc["toplam"] == 2
    assert sonuc["onemli"] == 1

    calisma = ogeler(oturumlu)["profil:calisma-tarzi"]
    assert calisma["onem"] == 1
    assert [alan["ad"] for alan in calisma["alanlar"]] == [
        "gunluk_sure", "verimli_saat", "ogrenme_bicimi",
    ]
    assert all(alan["zorunlu"] for alan in calisma["alanlar"])
    assert calisma["proje_id"] is None and calisma["adres"] is None

    okul = ogeler(oturumlu)["profil:okul"]
    assert okul["onem"] == 2
    assert [alan["ad"] for alan in okul["alanlar"]] == ["universite", "sinif"]
    assert set(okul) == {
        "anahtar", "onem", "baslik", "neden", "sure", "proje_id", "proje_adi", "alanlar", "adres",
    }
    for oge in sonuc["ogeler"]:
        assert oge["neden"].endswith(".") and oge["neden"].count(".") == 1


def test_ders_sinav_kapsam_bicim_hafta_ve_hoca(oturumlu, app, sabit_saat):
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    dosya_yaz(app.state.vault, "dersler/tarih/ders.md", """---
id: tarih
tip: ders
ozel_alan: korunur
sinavlar:
  - {tur: vize, tarih: 2027-01-14}
  - {tur: final, tarih: 2027-01-28, kapsam: Tümü, bicim: karma}
haftalar: []
---
## Değerlendirme

Sınavlar klasik soru ağırlıklıdır.

## Hocanın vurguları

## Notlar

Not gövdesi korunur.
""")
    bulunan = ogeler(oturumlu)
    assert "ders:tarih:sinav" not in bulunan
    assert bulunan["ders:tarih:kapsam:vize:2027-01-14"]["onem"] == 1
    assert bulunan["ders:tarih:bicim:vize:2027-01-14"]["onem"] == 2
    assert bulunan["ders:tarih:haftalar"]["adres"] == "/projeler/tarih/haftalar"
    assert bulunan["ders:tarih:haftalar"]["alanlar"] == []
    assert "ders:tarih:hoca-vurgu" in bulunan

    cevap = doldur(oturumlu, "ders:tarih:kapsam:vize:2027-01-14", {"kapsam": "Hafta 1-7"})
    assert cevap.status_code == 200, cevap.text
    assert "ders:tarih:kapsam:vize:2027-01-14" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    metin = app.state.vault.yol("dersler/tarih/ders.md").read_text(encoding="utf-8")
    assert "ozel_alan: korunur" in metin
    assert "Not gövdesi korunur." in metin
    assert "Hafta 1-7" in metin
    assert "final" in metin and "Tümü" in metin
    assert app.state.vault.gecmis("dersler/tarih/ders.md")[0]["yazar"] == "kullanici"

    tekrar = doldur(oturumlu, "ders:tarih:kapsam:vize:2027-01-14", {"kapsam": "Hafta 1-7"})
    assert tekrar.status_code == 409
    assert tekrar.json()["hata"] == "bilgi_dolu"

    assert doldur(oturumlu, "ders:tarih:bicim:vize:2027-01-14", {"bicim": "sozlu"}).status_code == 422
    assert doldur(oturumlu, "ders:tarih:bicim:vize:2027-01-14", {}).status_code == 422
    assert doldur(
        oturumlu, "ders:tarih:bicim:vize:2027-01-14", {"bicim": "test", "fazla": "x"}
    ).status_code == 422
    assert doldur(oturumlu, "ders:tarih:bicim:vize:2027-01-14", {"bicim": "test"}).status_code == 200

    cevap = doldur(oturumlu, "ders:tarih:hoca-vurgu", {"vurgular": "Tımar sistemi sınavda ayrıntılı sorulacak."})
    assert cevap.status_code == 200, cevap.text
    metin = app.state.vault.yol("dersler/tarih/ders.md").read_text(encoding="utf-8")
    assert "Tımar sistemi sınavda" in metin
    assert "Sınavlar klasik soru ağırlıklıdır." in metin
    assert "Not gövdesi korunur." in metin
    assert "ders:tarih:hoca-vurgu" not in ogeler(oturumlu)


def test_ders_sinav_ekleme_govdeyi_ve_bilinmeyen_alani_korur(oturumlu, app, sabit_saat):
    proje_ekle(oturumlu, "osmanli", "ders", "Osmanlı Tarihi")
    dosya_yaz(app.state.vault, "dersler/osmanli/ders.md", """---
id: osmanli
tip: ders
bilinmeyen: deger
---
## Notlar

Gövde burada.
""")
    sinav = ogeler(oturumlu)["ders:osmanli:sinav"]
    assert [alan["ad"] for alan in sinav["alanlar"]] == ["tur", "tarih", "bicim", "kapsam"]
    bicim = next(alan for alan in sinav["alanlar"] if alan["ad"] == "bicim")
    assert bicim["secenekler"] == ["klasik", "test", "karma"]

    cevap = doldur(oturumlu, "ders:osmanli:sinav", {
        "tur": "vize", "tarih": "2027-01-14", "bicim": "klasik", "kapsam": "Hafta 1-7",
    })
    assert cevap.status_code == 200, cevap.text
    assert "ders:osmanli:sinav" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    metin = app.state.vault.yol("dersler/osmanli/ders.md").read_text(encoding="utf-8")
    assert "bilinmeyen: deger" in metin
    assert "Gövde burada." in metin
    assert "vize" in metin and "2027-01-14" in metin and "Hafta 1-7" in metin


def test_yazim_eksikleri_ve_proje_md_korunumu(oturumlu, app, sabit_saat):
    proje_ekle(oturumlu, "tez", "yazim", "Tez")
    dosya_yaz(app.state.vault, "yazim/tez/proje.md", """---
id: tez
tip: yazim
asama: 2
ozel: kalir
---
## Amaç ve kapsam

Amaç metni.
""")
    bulunan = ogeler(oturumlu)
    assert bulunan["yazim:tez:teslim"]["onem"] == 1
    assert bulunan["yazim:tez:soru"]["onem"] == 2
    assert bulunan["yazim:tez:atif"]["adres"] == "/projeler/tez/yazim"
    assert bulunan["yazim:tez:atif"]["alanlar"] == []

    assert doldur(oturumlu, "yazim:tez:teslim", {"teslim": "2027-06-01"}).status_code == 200
    assert doldur(oturumlu, "yazim:tez:soru", {"arastirma_sorusu": "Tımar nasıl dönüştü?"}).status_code == 200
    metin = app.state.vault.yol("yazim/tez/proje.md").read_text(encoding="utf-8")
    assert "ozel: kalir" in metin
    assert "Amaç metni." in metin
    assert "teslim: 2027-06-01" in metin
    assert "Tımar nasıl dönüştü?" in metin
    assert app.state.vault.gecmis("yazim/tez/proje.md")[0]["yazar"] == "kullanici"
    assert "yazim:tez:teslim" not in ogeler(oturumlu)
    assert "yazim:tez:soru" not in ogeler(oturumlu)
    # Adres öğesine değer yazılmaz.
    assert doldur(oturumlu, "yazim:tez:atif", {"atif_stili": "isnad"}).status_code == 422


def test_yazim_soru_ilk_asamada_gosterilmez(oturumlu, app, sabit_saat):
    proje_ekle(oturumlu, "erken", "yazim", "Erken tez")
    dosya_yaz(app.state.vault, "yazim/erken/proje.md", "---\nid: erken\ntip: yazim\nasama: 0\n---\n\n## Amaç ve kapsam\n")
    bulunan = ogeler(oturumlu)
    assert "yazim:erken:soru" not in bulunan
    assert "yazim:erken:teslim" in bulunan
    assert "yazim:erken:atif" in bulunan


def test_profil_bilgileri_yazilir(oturumlu, app, sabit_saat):
    assert doldur(oturumlu, "profil:okul", {"universite": "İstanbul Üniversitesi"}).status_code == 422
    cevap = doldur(oturumlu, "profil:okul", {
        "universite": "İstanbul Üniversitesi", "sinif": "3",
    })
    assert cevap.status_code == 200, cevap.text
    assert "profil:okul" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    ben = app.state.vault.yol("profil/ben.md").read_text(encoding="utf-8")
    assert "ad: Deniz" in ben
    assert "İstanbul Üniversitesi" in ben
    assert "# Ben" in ben

    cevap = doldur(oturumlu, "profil:calisma-tarzi", {
        "gunluk_sure": "Günde 2 saat",
        "verimli_saat": "Sabah 9-11",
        "ogrenme_bicimi": "Önce anlatım, sonra soru çözme.",
    })
    assert cevap.status_code == 200, cevap.text
    assert "profil:calisma-tarzi" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    dosya = app.state.vault.yol("profil/calisma-tarzi.md").read_text(encoding="utf-8")
    assert "Günde 2 saat" in dosya
    assert "Sabah 9-11" in dosya
    assert "Önce anlatım, sonra soru çözme." in dosya


def test_oturumsuz_istek_reddedilir(istemci):
    assert istemci.get(TABAN).status_code == 401
    assert istemci.post(TABAN + "/profil:okul/ertele").status_code == 401


def test_okul_tek_eksik_alanla_doldurulur(oturumlu, app, sabit_saat):
    dosya_yaz(app.state.vault, "profil/ben.md", """---
id: profil-ben
tip: profil
baslik: Ben
ad: Deniz
universite: ODTÜ
---
# Ben
Metin korunur.
""")
    okul = ogeler(oturumlu)["profil:okul"]
    assert [alan["ad"] for alan in okul["alanlar"]] == ["universite", "sinif"]
    cevap = doldur(oturumlu, "profil:okul", {"sinif": "2"})
    assert cevap.status_code == 200, cevap.text
    assert "profil:okul" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    ben = app.state.vault.yol("profil/ben.md").read_text(encoding="utf-8")
    assert "universite: ODTÜ" in ben
    assert "sinif: '2'" in ben
    assert "Metin korunur." in ben


def test_erteleme_sureleri_ve_bilmiyorum(oturumlu, app, sabit_saat):
    simdi = sabit_saat("2026-12-22T10:00")
    baslangic = int(simdi.timestamp())

    cevap = oturumlu.post(yol("profil:calisma-tarzi") + "/ertele")
    assert cevap.status_code == 200, cevap.text
    assert "profil:calisma-tarzi" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    with app.state.vt.baglan() as db:
        satir = db.execute(
            "SELECT ertelendi, gecersiz FROM eksik_bilgi WHERE anahtar = 'profil:calisma-tarzi'"
        ).fetchone()
    assert tuple(satir) == (baslangic + 6 * 3600, 0)

    sabit_saat("2026-12-22T15:00")
    assert "profil:calisma-tarzi" not in ogeler(oturumlu)
    sabit_saat("2026-12-22T16:01")
    assert "profil:calisma-tarzi" in ogeler(oturumlu)

    cevap = oturumlu.post(yol("profil:okul") + "/ertele")
    assert cevap.status_code == 200, cevap.text
    with app.state.vt.baglan() as db:
        satir = db.execute(
            "SELECT ertelendi FROM eksik_bilgi WHERE anahtar = 'profil:okul'"
        ).fetchone()
    assert satir[0] == int(datetime.fromisoformat("2026-12-22T16:01").replace(tzinfo=ISTANBUL).timestamp()) + 24 * 3600

    cevap = oturumlu.post(yol("profil:okul") + "/bilmiyorum")
    assert cevap.status_code == 200, cevap.text
    assert "profil:okul" not in {o["anahtar"] for o in cevap.json()["ogeler"]}
    sabit_saat("2027-02-01T10:00")
    assert "profil:okul" not in ogeler(oturumlu)


def test_gecersiz_anahtar_ve_arsivli_ders(oturumlu, app, sabit_saat):
    assert oturumlu.post(TABAN + "/foo:bar/ertele").status_code == 404
    assert doldur(oturumlu, "foo:bar", {"x": "y"}).status_code == 404
    assert oturumlu.post(yol("ders:yok:sinav") + "/ertele").status_code == 409

    proje_ekle(oturumlu, "arsivli", "ders", "Arşivli ders")
    assert "ders:arsivli:sinav" in ogeler(oturumlu)
    cevap = oturumlu.patch("/api/projeler/arsivli", json={"arsivli": True})
    assert cevap.status_code == 200, cevap.text
    assert not any(anahtar.startswith("ders:arsivli:") for anahtar in ogeler(oturumlu))


def test_kaynak_kunye_ve_atlas_sorular(oturumlu, app, sabit_saat):
    dosya_yaz(app.state.vault, "kaynaklar/inalcik1973/kaynak.md", """---
id: inalcik1973
tip: kaynak
citekey: inalcik1973
baslik: Osmanlı İmparatorluğu
kunye_eksik: true
---
## Özet
""")
    dosya_yaz(app.state.vault, "kaynaklar/tam1973/kaynak.md", """---
id: tam1973
tip: kaynak
citekey: tam1973
baslik: Tam kaynak
kunye_eksik: false
---
""")
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO atlas_soru (id, yol, hedef_anahtari, ozet, durum, olusturuldu) "
            "VALUES ('soru-1', 'atlas/sorular/soru-1.md', 'hedef-1', 'Açık soru', 'acik', 1)"
        )
    bulunan = ogeler(oturumlu)
    kunye = bulunan["kaynak:inalcik1973:kunye"]
    assert kunye["onem"] == 3
    assert kunye["adres"] == "/kutuphane?kaynak=inalcik1973"
    assert kunye["alanlar"] == []
    assert "kaynak:tam1973:kunye" not in bulunan
    assert "Osmanlı İmparatorluğu" in kunye["baslik"]

    atlas = bulunan["atlas:sorular"]
    assert atlas["onem"] == 3 and atlas["adres"] == "/atlas"

    assert doldur(oturumlu, "kaynak:inalcik1973:kunye", {"baslik": "Yeni"}).status_code == 422
    cevap = oturumlu.post(yol("kaynak:inalcik1973:kunye") + "/bilmiyorum")
    assert cevap.status_code == 200, cevap.text
    assert "kaynak:inalcik1973:kunye" not in ogeler(oturumlu)


def test_cok_sayida_eksik_kunye_tek_satirda_toplanir(oturumlu, app, sabit_saat):
    for ad in ("a1973", "b1974", "c1975"):
        dosya_yaz(app.state.vault, f"kaynaklar/{ad}/kaynak.md",
                  f"---\nid: {ad}\ntip: kaynak\ncitekey: {ad}\nkunye_eksik: true\n---\n")
    kunyeler = [o for a, o in ogeler(oturumlu).items() if a.startswith("kaynak:")]
    assert [o["anahtar"] for o in kunyeler] == ["kaynak:kunyeler"]
    assert kunyeler[0]["baslik"].startswith("3 kaynağın")
    assert kunyeler[0]["adres"] == "/kutuphane?sekme=kunye_eksik"
    assert oturumlu.post(yol("kaynak:kunyeler") + "/ertele").status_code == 200
    assert not [a for a in ogeler(oturumlu) if a.startswith("kaynak:")]


def test_sayi_yazilmis_bilgi_dolu_sayilir_ve_ayracli_sinav_turu_kaydedilir(oturumlu, app, sabit_saat):
    vault = app.state.vault
    assert oturumlu.post("/api/projeler", json={"id": "tarih", "ad": "Tarih", "tur": "ders"}).status_code == 201
    for yol, metin in {
        "profil/ben.md": "---\ntip: profil\nuniversite: Ankara\nsinif: 3\n---\n",
        "dersler/tarih/ders.md": "---\ntip: ders\nsinavlar:\n  - {tur: ara/telafi sınavı, tarih: 2099-01-05, bicim: sözlü}\n---\n",
    }.items():
        hedef = vault.yol(yol)
        hedef.parent.mkdir(parents=True, exist_ok=True)
        hedef.write_text(metin)
    vault.commit("Deneme", "ajan")
    ogeler = {o["anahtar"] for o in oturumlu.get("/api/eksik-bilgiler").json()["ogeler"]}
    assert "profil:okul" not in ogeler
    assert not any(":bicim:" in a for a in ogeler)
    anahtar, = [a for a in ogeler if ":kapsam:" in a]
    cevap = oturumlu.post(f"/api/eksik-bilgiler/{quote(anahtar, safe='')}", json={"degerler": {"kapsam": "Hafta 1-3"}})
    assert cevap.status_code == 200, cevap.text
    assert "Hafta 1-3" in vault.yol("dersler/tarih/ders.md").read_text()


def test_yalniz_tarihle_sinav_eklenir_bozuk_dosyaya_yazilmaz(oturumlu, app, sabit_saat):
    vault = app.state.vault
    for pid in ("tarih", "bozuk"):
        assert oturumlu.post("/api/projeler", json={"id": pid, "ad": pid, "tur": "ders"}).status_code == 201
    veri = {"degerler": {"tur": "vize", "tarih": "2099-01-05"}}
    cevap = oturumlu.post(f"/api/eksik-bilgiler/{quote('ders:tarih:sinav', safe='')}", json=veri)
    assert cevap.status_code == 200, cevap.text
    kalan = {o["anahtar"] for o in cevap.json()["ogeler"]}
    assert "ders:tarih:kapsam:vize:2099-01-05" in kalan and "ders:tarih:sinav" not in kalan
    yol = vault.yol("dersler/bozuk/ders.md")
    yol.parent.mkdir(parents=True, exist_ok=True)
    bozuk = "---\ntip: ders\nsinavlar: [kapanmamış\n---\nGövde\n"
    yol.write_text(bozuk)
    vault.commit("Bozuk", "ajan")
    assert oturumlu.post(f"/api/eksik-bilgiler/{quote('ders:bozuk:sinav', safe='')}", json=veri).status_code == 422
    assert yol.read_text() == bozuk
