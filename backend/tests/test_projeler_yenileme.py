from datetime import UTC, datetime
from hashlib import sha256
import json
import re
from time import time

from beyin.giris import eslestirme_kodu_uret


def proje_ekle(client, pid, tur="ders", ad=None):
    cevap = client.post("/api/projeler", json={"id": pid, "ad": ad or pid, "tur": tur})
    assert cevap.status_code == 201, cevap.text
    return cevap.json()


def bugun():
    return datetime.fromtimestamp(int(time()), UTC).date().isoformat()


def test_sabitleme_guncellendi_ve_yanitlar(oturumlu, app):
    cevap = oturumlu.post("/api/projeler", json={"id": "osmanli", "ad": "Osmanlı", "tur": "ders"})
    assert cevap.status_code == 201, cevap.text
    assert cevap.json()["sabit"] is False

    with app.state.vt.baglan(yaz=True) as db:
        db.execute("UPDATE proje SET guncellendi = 1000 WHERE id = 'osmanli'")

    yanit = oturumlu.patch("/api/projeler/osmanli", json={"sabit": True})
    assert yanit.status_code == 200, yanit.text
    assert yanit.json()["sabit"] is True
    assert yanit.json()["guncellendi"] == 1000
    assert oturumlu.get("/api/projeler/osmanli").json()["sabit"] is True
    liste = oturumlu.get("/api/projeler").json()
    assert liste[0]["sabit"] is True and liste[0]["guncellendi"] == 1000

    # Arşivleme sabitlemeyi silmez, güncellenme zamanını değiştirir.
    arsiv = oturumlu.patch("/api/projeler/osmanli", json={"arsivli": True})
    assert arsiv.status_code == 200, arsiv.text
    assert arsiv.json()["arsivli"] is True and arsiv.json()["sabit"] is True
    assert arsiv.json()["guncellendi"] != 1000
    oturumlu.patch("/api/projeler/osmanli", json={"arsivli": False, "sabit": True})

    # Ad ile birlikte sabit değişimi ad kuralıyla birlikte uygulanır.
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("UPDATE proje SET guncellendi = 1000 WHERE id = 'osmanli'")
    birlikte = oturumlu.patch("/api/projeler/osmanli", json={"ad": "Yeni Osmanlı", "sabit": False})
    assert birlikte.status_code == 200, birlikte.text
    assert (birlikte.json()["ad"], birlikte.json()["sabit"]) == ("Yeni Osmanlı", False)
    assert birlikte.json()["guncellendi"] != 1000
    kart = (app.state.vault.dizin / "dersler/osmanli/_alan.md").read_text(encoding="utf-8")
    assert 'baslik: "Yeni Osmanlı"' in kart
    assert f"guncellendi: {bugun()}" in kart

    for deger in (1, "true", None, [True]):
        gecersiz = oturumlu.patch("/api/projeler/osmanli", json={"sabit": deger})
        assert gecersiz.status_code == 422, (deger, gecersiz.text)


def test_liste_sohbetleri_ve_dosya_sayisi(oturumlu, app):
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    proje_ekle(oturumlu, "bos", "genel", "Boş")
    sohbetler = {}
    for ad in ("a", "b", "c", "d"):
        cevap = oturumlu.post("/api/projeler/tarih/sohbetler", json={"ad": ad, "harness": "codex"})
        assert cevap.status_code == 201, cevap.text
        sohbetler[ad] = cevap.json()
    with app.state.vt.baglan(yaz=True) as db:
        for ad, zaman in {"a": 100, "b": 300, "c": 200, "d": 200}.items():
            db.execute("UPDATE sohbet SET son_etkinlik = ? WHERE id = ?", (zaman, sohbetler[ad]["id"]))

    vault = app.state.vault
    ana = vault.dizin / "dersler/tarih"
    (ana / "notlar/Ders notu.md").write_text("---\nbaslik: Not\n---\nMetin", encoding="utf-8")
    (ana / "notlar/alt").mkdir()
    (ana / "notlar/alt/harita.pdf").write_bytes(b"%PDF-1.7")
    (ana / "notlar/.gizli.md").write_text("Gizli", encoding="utf-8")
    (ana / "notlar/rastgele.exe").write_text("Başka biçim", encoding="utf-8")
    (ana / "ders.md").write_text("# Ders", encoding="utf-8")
    kaynak_yolu = vault.dizin / "kaynaklar/kitap/kaynak.md"
    kaynak_yolu.parent.mkdir(parents=True)
    kunye = {"baslik": "Kitap", "tur": "kitap", "alanlar": ["tarih"]}
    kaynak_yolu.write_text(
        "---\nbaslik: Kitap\ntur: kitap\nalanlar: [tarih]\n---\nÖzet\n", encoding="utf-8",
    )
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO kaynak (citekey, tur, durum, kunye) VALUES ('kitap', 'kitap', 'hazir', ?)",
                   (json.dumps(kunye),))
    vault.commit("Dosya örnekleri eklendi", "kullanici")
    (ana / "notlar/sonradan.md").write_text("Henüz kayıtlı değil", encoding="utf-8")

    dosyalar = oturumlu.get("/api/projeler/tarih/dosyalar")
    assert dosyalar.status_code == 200, dosyalar.text
    dosya_yaniti = dosyalar.json()
    assert len(dosya_yaniti["dosyalar"]) == 3
    assert len(dosya_yaniti["kaynaklar"]) == 1

    projeler = {p["id"]: p for p in oturumlu.get("/api/projeler").json()}
    tarih = projeler["tarih"]
    assert tarih["dosya_sayisi"] == len(dosya_yaniti["dosyalar"]) == 3
    assert tarih["sohbet_sayisi"] == 4
    assert [s["id"] for s in tarih["sohbetler"]] == [
        sohbetler[ad]["id"] for ad in ("b", "d", "c", "a")
    ]
    assert all(set(s) == {"id", "ad", "son_etkinlik", "harita"} for s in tarih["sohbetler"])
    assert tarih["sohbetler"][0] == {
        "id": sohbetler["b"]["id"], "ad": "b", "son_etkinlik": 300, "harita": None,
    }
    assert tarih["sohbetler"][1]["id"] == sohbetler["d"]["id"]
    assert tarih["son_sohbetler"] == tarih["sohbetler"][:3]
    bos = projeler["bos"]
    assert bos["sohbetler"] == [] and bos["dosya_sayisi"] == 0
    assert bos["son_sohbet"] is None and bos["sohbet_sayisi"] == 0


def test_hafiza_getir_kaydet_surum_ve_commit(oturumlu, app):
    proje_ekle(oturumlu, "osmanli", "genel", "Osmanlı")
    vault = app.state.vault
    kart = vault.dizin / "projeler/osmanli/_alan.md"
    eski = re.sub(r"^guncellendi: .*$", "guncellendi: 2020-01-01",
                  kart.read_text(encoding="utf-8"), count=1, flags=re.M)
    kart.write_text(eski, encoding="utf-8")
    vault.commit("Kart tarihi eskitildi", "ajan")
    _, _, govde = eski.partition("\n---\n")

    cevap = oturumlu.get("/api/projeler/osmanli/hafiza")
    assert cevap.status_code == 200, cevap.text
    hafiza = cevap.json()
    assert hafiza == {"metin": govde, "surum": sha256(kart.read_bytes()).hexdigest()}

    yeni_metin = "Yeni hafıza\n\n- Bir madde"
    kaydet = oturumlu.put("/api/projeler/osmanli/hafiza", json={
        "metin": yeni_metin, "surum": hafiza["surum"],
    })
    assert kaydet.status_code == 200, kaydet.text
    yeni = kaydet.json()
    assert yeni["metin"] == yeni_metin
    assert yeni["surum"] == sha256(kart.read_bytes()).hexdigest() != hafiza["surum"]
    yeni_kart = kart.read_text(encoding="utf-8")
    for satir in ("---", "id: alan-osmanli", "tip: alan", "alan_turu: genel",
                  'baslik: "Osmanlı"', 'hedef: ""', "esanlamlar: []", "etiketler: []",
                  "durum: taslak", "olusturan: kullanici"):
        assert satir in yeni_kart
    assert "guncellendi: 2020-01-01" not in yeni_kart
    assert f"guncellendi: {bugun()}" in yeni_kart
    assert yeni_kart.endswith(yeni_metin)
    assert oturumlu.get("/api/projeler/osmanli/hafiza").json() == yeni

    son = vault.gecmis(limit=1)[0]
    assert son["mesaj"] == "Proje hafızası güncellendi (osmanli)"
    assert son["yazar"] == "kullanici"
    assert [d["yol"] for d in vault.degisiklik_ozeti(son["commit"])["dosyalar"]] == [
        "projeler/osmanli/_alan.md",
    ]

    eski_commit = son["commit"]
    hata = oturumlu.put("/api/projeler/osmanli/hafiza", json={
        "metin": "Bozulmasın", "surum": hafiza["surum"],
    })
    assert hata.status_code == 409
    assert hata.json()["hata"] == "proje_hafizasi_degismis"
    assert kart.read_text(encoding="utf-8") == yeni_kart
    assert vault.gecmis(limit=1)[0]["commit"] == eski_commit

    uzun = oturumlu.put("/api/projeler/osmanli/hafiza", json={
        "metin": "a" * 20001, "surum": yeni["surum"],
    })
    assert uzun.status_code == 422
    assert kart.read_text(encoding="utf-8") == yeni_kart


def test_hafiza_kart_yok_islemde_ve_oturumsuz(oturumlu, istemci, app):
    proje_ekle(oturumlu, "kartsiz", "genel", "Kartsız")
    kart = app.state.vault.dizin / "projeler/kartsiz/_alan.md"
    kart.unlink()
    for cevap in (
        oturumlu.get("/api/projeler/kartsiz/hafiza"),
        oturumlu.put("/api/projeler/kartsiz/hafiza", json={"metin": "x", "surum": "0" * 64}),
    ):
        assert cevap.status_code == 409, cevap.text
        assert cevap.json()["hata"] == "proje_karti_yok"

    proje_ekle(oturumlu, "islemde", "genel", "İşlemde")
    islem_karti = (app.state.vault.dizin / "projeler/islemde/_alan.md").read_text(encoding="utf-8")
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("""
            INSERT INTO proje_vault_islemi VALUES ('islemde', 'adlandir', ?, ?, 'İşlemde', 0, 1)
        """, (islem_karti, islem_karti))
    for cevap in (
        oturumlu.get("/api/projeler/islemde/hafiza"),
        oturumlu.put("/api/projeler/islemde/hafiza", json={"metin": "x", "surum": "0" * 64}),
    ):
        assert cevap.status_code == 409, cevap.text
        assert cevap.json()["hata"] == "proje_islemde"
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("DELETE FROM proje_vault_islemi WHERE proje_id = 'islemde'")

    kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
    assert istemci.post("/api/giris/eslestir", json={"kod": kod}).status_code == 200
    proje_ekle(istemci, "gizli", "genel", "Gizli")
    istemci.cookies.clear()
    assert istemci.get("/api/projeler/gizli/hafiza").status_code == 401
    cevap = istemci.put("/api/projeler/gizli/hafiza", json={"metin": "x", "surum": "0" * 64})
    assert cevap.status_code == 401


def test_silme_takvim_baglantilarini_kaldirir_ve_kelime_hedefini_siler(oturumlu, app):
    proje_ekle(oturumlu, "tez", "yazim", "Tez")
    proje_ekle(oturumlu, "diger", "yazim", "Diğer")

    def takvim_ekle(tur, **alanlar):
        cevap = oturumlu.post(f"/api/takvim/{tur}", json={"baslik": "Öğe", **alanlar})
        assert cevap.status_code == 201, cevap.text
        return cevap.json()

    hedef_ay = {"donem": "ay", "baslangic": "2026-12-01", "bitis": "2026-12-31"}
    gorev_tez = takvim_ekle("gorevler", baslik="Tez görevi", proje="tez", gun="2026-12-16")
    etkinlik_tez = takvim_ekle("etkinlikler", baslik="Tez etkinliği", proje="tez", tarih="2026-12-16")
    kelime_tez = takvim_ekle("hedefler", baslik="Kelime hedefi", olcu="kelime", hedef_deger=100,
                             proje="tez", **hedef_ay)
    kart_tez = takvim_ekle("hedefler", baslik="Kart hedefi", olcu="kart", hedef_deger=10,
                           proje="tez", **hedef_ay)
    gorev_diger = takvim_ekle("gorevler", baslik="Diğer görev", proje="diger", gun="2026-12-17")
    etkinlik_diger = takvim_ekle("etkinlikler", baslik="Diğer etkinlik", proje="diger", tarih="2026-12-17")
    kelime_diger = takvim_ekle("hedefler", baslik="Diğer kelime", olcu="kelime", hedef_deger=50,
                               proje="diger", **hedef_ay)
    gorev_projesiz = takvim_ekle("gorevler", baslik="Projesiz", gun="2026-12-18")

    sil = oturumlu.request("DELETE", "/api/projeler/tez", json={"ad": "Tez"})
    assert sil.status_code == 204, sil.text
    assert oturumlu.get("/api/projeler/tez").status_code == 404

    gorunum = oturumlu.get("/api/takvim", params={"baslangic": "2026-12-14", "bitis": "2026-12-20"})
    assert gorunum.status_code == 200, gorunum.text
    veri = gorunum.json()
    gorevler = {g["id"]: g for g in veri["gorevler"]}
    assert gorevler[gorev_tez["id"]]["baslik"] == "Tez görevi"
    assert gorevler[gorev_tez["id"]]["proje"] is None
    assert gorevler[gorev_diger["id"]]["proje"] == "diger"
    assert gorevler[gorev_projesiz["id"]]["proje"] is None

    etkinlikler = {e["id"]: e for e in veri["etkinlikler"]}
    assert etkinlikler[etkinlik_tez["id"]]["proje"] is None
    assert etkinlikler[etkinlik_diger["id"]]["proje"] == "diger"

    hedefler = {h["id"]: h for h in veri["hedefler"]}
    assert kelime_tez["id"] not in hedefler
    assert hedefler[kart_tez["id"]]["proje"] is None
    assert hedefler[kelime_diger["id"]]["proje"] == "diger"

    vault = app.state.vault
    son = vault.gecmis(limit=1)[0]
    assert son["mesaj"] == "Proje silindi (tez)"
    yollar = {d["yol"] for d in vault.degisiklik_ozeti(son["commit"])["dosyalar"]}
    assert {"takvim/gorevler.md", "takvim/etkinlikler.md", "takvim/hedefler.md"} <= yollar
    assert any(yol.startswith("yazim/tez/") for yol in yollar)
