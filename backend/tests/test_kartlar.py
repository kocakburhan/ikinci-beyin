import json
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient
from fsrs import State

from beyin.ayarlar import Ayarlar
from beyin.kartlar import zamanlama
from beyin.kartlar.ayristir import KartOnbellegi, kartlari_ayristir
from beyin.kaynak.depo import markdown
from beyin.kaynak.indeks import Indeks
from beyin.main import create_app


def _ders_olustur(oturumlu, proje_id="osmanli-tarihi-2", ad="Osmanlı Tarihi II", tur="ders"):
    cevap = oturumlu.post("/api/projeler", json={"id": proje_id, "ad": ad, "tur": tur})
    assert cevap.status_code == 201, cevap.json()
    return cevap.json()


def _kartlar_yaz(app, proje_id, icerik, *, commit=True, mesaj="Kartlar güncellendi"):
    yol = app.state.vault.yol(f"dersler/{proje_id}/kartlar.md")
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(icerik, encoding="utf-8")
    if commit:
        app.state.vault.commit(mesaj, "ajan")


def _kart_metni(kartlar):
    return "\n---\n".join(
        f"<!-- kart:{kart_id} -->\n**S:** {soru}\n**C:** {soru} cevabı"
        for kart_id, soru in kartlar
    ) + "\n"


def _wiki_ekle(app, id, baslik, tip="kavram"):
    yol = f"wiki/kavramlar/{id}.md"
    hedef = app.state.vault.yol(yol)
    hedef.parent.mkdir(parents=True, exist_ok=True)
    ust = {"id": id, "tip": tip, "baslik": baslik, "durum": "taslak", "guncellendi": "2026-12-06"}
    hedef.write_text(markdown(ust, "\n## Tanım\n\nKısa açıklama.\n"), encoding="utf-8")
    app.state.vault.commit(f"Wiki {id}", "ajan")
    Indeks(app.state.vt, app.state.vault).wiki_indeksle(lambda *_: None)
    return yol


def test_kart_ayristirma_kurallari():
    metin = """---
id: osmanli-tarihi-2-kartlar
tip: kartlar
ders: osmanli-tarihi-2
---

---
<!-- kart:7f3a2c -->
**S:** Tımar sistemi nedir?
**C:** Hizmet karşılığı verilen dirlik.
Konu: [[timar]] · Kaynak: [@inalcik1973, s. 109]

---
Kimliksiz blok
**S:** Görünmemeli
**C:** Görünmemeli

---
<!-- kart:aa11bb -->
**S:** Boş cevaplı soru?
**C:**

---
<!-- kart:bb22cc -->
**S:**
**C:** Boş sorulu cevap

---
<!-- kart:7f3a2c -->
**S:** Yinelenen kimlik
**C:** Geçersiz sayılmalı

---
<!-- kart:12ab34 -->
**S:** Çok satırlı soru
ikinci satır?
**C:** Birinci cevap satırı
ikinci cevap satırı.
Konu: [[sipahi|Sipahi düzeni]]

---
<!-- kart:56cd78 -->
**S:** Yalnızca kaynaklı soru?
**C:** Kısa cevap.
Kaynak: [@darling1996, s. 42]

---
<!-- kart:90ef12 -->
**S:** Meta satırsız soru?
**C:** Yalın cevap.
"""
    sonuc = kartlari_ayristir("osmanli-tarihi-2", metin)
    assert sonuc.gecersiz == 4
    assert [k.kart_id for k in sonuc.kartlar] == ["7f3a2c", "12ab34", "56cd78", "90ef12"]

    ilk = sonuc.harita["7f3a2c"]
    assert ilk.soru == "Tımar sistemi nedir?"
    assert ilk.cevap == "Hizmet karşılığı verilen dirlik."
    assert ilk.konu_id == "timar"
    assert ilk.kaynak == "[@inalcik1973, s. 109]"

    cok_satirli = sonuc.harita["12ab34"]
    assert cok_satirli.soru == "Çok satırlı soru\nikinci satır?"
    assert cok_satirli.cevap == "Birinci cevap satırı\nikinci cevap satırı."
    assert cok_satirli.konu_id == "sipahi"
    assert cok_satirli.kaynak is None

    kaynakli = sonuc.harita["56cd78"]
    assert kaynakli.konu_id is None
    assert kaynakli.kaynak == "[@darling1996, s. 42]"

    yalin = sonuc.harita["90ef12"]
    assert yalin.konu_id is None
    assert yalin.kaynak is None


def test_frontmattersiz_kartlar_ayristirilir():
    metin = """---
<!-- kart:abcdef -->
**S:** Soru 1
**C:** Cevap 1
---
<!-- kart:123456 -->
**S:** Soru 2
**C:** Cevap 2
"""
    sonuc = kartlari_ayristir("ders-1", metin)
    assert sonuc.gecersiz == 0
    assert [k.kart_id for k in sonuc.kartlar] == ["abcdef", "123456"]


def test_git_head_okuma_ve_onbellek(app, oturumlu, monkeypatch):
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\nid: k\ntip: kartlar\n---\n\n---\n<!-- kart:111111 -->\n**S:** Eski\n**C:** Cevap\n",
        commit=True,
    )
    ilk = oturumlu.get("/api/kartlar/sira").json()
    assert [k["soru"] for k in ilk["kartlar"]] == ["Eski"]

    # Çalışma ağacındaki commit edilmemiş değişiklik görünmez.
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\nid: k\ntip: kartlar\n---\n\n---\n<!-- kart:111111 -->\n**S:** Commit Edilmemiş\n**C:** Cevap\n",
        commit=False,
    )
    cagrilma = 0
    ozgun_blob = KartOnbellegi._blob_oku

    def izli_blob(vault, bas, yol):
        nonlocal cagrilma
        cagrilma += 1
        return ozgun_blob(vault, bas, yol)

    monkeypatch.setattr(KartOnbellegi, "_blob_oku", staticmethod(izli_blob))
    ikinci = oturumlu.get("/api/kartlar/sira").json()
    assert [k["soru"] for k in ikinci["kartlar"]] == ["Eski"]
    assert cagrilma == 0  # HEAD değişmediği için yeniden ayrıştırılmadı.

    app.state.vault.commit("Yeni soru", "ajan")
    ucuncu = oturumlu.get("/api/kartlar/sira").json()
    assert [k["soru"] for k in ucuncu["kartlar"]] == ["Commit Edilmemiş"]
    assert cagrilma == 1


def test_metin_degisince_zamanlama_korunur_ve_silinen_gizlenir(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 10, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:aaaaaa -->\n**S:** Eski soru\n**C:** Eski cevap\n"
        "---\n<!-- kart:bbbbbb -->\n**S:** Silinecek\n**C:** Cevap\n",
    )

    r1 = oturumlu.post("/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar", json={"derece": 4, "sure_ms": 1200})
    assert r1.status_code == 200, r1.json()
    r2 = oturumlu.post("/api/kartlar/osmanli-tarihi-2/bbbbbb/tekrar", json={"derece": 3})
    assert r2.status_code == 200, r2.json()

    # Kart aaaaaa metni değişiyor, bbbbbb siliniyor.
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:aaaaaa -->\n**S:** Güncel soru\n**C:** Güncel cevap\n",
        mesaj="Metin güncellendi ve bbbbbb silindi",
    )

    # bbbbbb kaydı DB'de kalır ama listelerde görünmez.
    with app.state.vt.baglan() as db:
        kayitlar = db.execute("SELECT kart_id FROM kart_zamanlama ORDER BY kart_id").fetchall()
        assert [k["kart_id"] for k in kayitlar] == ["aaaaaa", "bbbbbb"]

    # İleri tarihte yalnızca aaaaaa vade olarak gelir ve yeni metniyle görünür.
    gelecek = simdi + timedelta(days=30)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: gelecek)
    sira = oturumlu.get("/api/kartlar/sira").json()
    assert len(sira["kartlar"]) == 1
    assert sira["kartlar"][0]["kart_id"] == "aaaaaa"
    assert sira["kartlar"][0]["soru"] == "Güncel soru"
    assert sira["kartlar"][0]["cevap"] == "Güncel cevap"
    assert sira["kartlar"][0]["durum"] != "yeni"


def test_ozet_sira_yeni_siniri_ve_istanbul_gun_siniri(tmp_path, monkeypatch):
    ayarlar = Ayarlar(
        veri_dizini=tmp_path / "veri",
        vault_dizini=tmp_path / "vault",
        gunluk_yeni_kart=2,
        tekrar_politikasi="v1",
    )
    app = create_app(ayarlar)
    # 2026-12-08 20:55 UTC = 2026-12-08 23:55 Europe/Istanbul
    t0 = datetime(2026, 12, 8, 20, 55, 0, tzinfo=UTC)
    mevcut_zaman = [t0]
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: mevcut_zaman[0])

    with TestClient(app, base_url=ayarlar.origin, headers={"X-Beyin": "1"}) as istemci:
        from beyin.giris import eslestirme_kodu_uret

        kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
        assert istemci.post("/api/giris/eslestir", json={"kod": kod}).status_code == 200

        _ders_olustur(istemci, "ders-a", "Ders A", "ders")
        _ders_olustur(istemci, "ders-arsiv", "Arşiv Ders", "ders")
        _ders_olustur(istemci, "genel-proje", "Genel", "genel")
        assert istemci.patch("/api/projeler/ders-arsiv", json={"arsivli": True}).status_code == 200

        timar_yol = _wiki_ekle(app, "timar", "Tımar")
        _kartlar_yaz(
            app,
            "ders-a",
            "---\n<!-- kart:000001 -->\n**S:** S1\n**C:** C1\nKonu: [[timar]] · Kaynak: [@inalcik1973]\n"
            "---\n<!-- kart:000002 -->\n**S:** S2\n**C:** C2\nKonu: [[yok-sayfa]]\n"
            "---\n<!-- kart:000003 -->\n**S:** S3\n**C:** C3\n"
            "---\nBozuk blok\n",
        )
        _kartlar_yaz(
            app,
            "ders-arsiv",
            "---\n<!-- kart:999999 -->\n**S:** Arşiv\n**C:** Cevap\n",
        )

        # Özet: arşivli ve genel proje yok; yeni sınırı 2; 1 geçersiz blok.
        ozet = istemci.get("/api/kartlar/ozet").json()
        assert ozet == {
            "vade": 0,
            "yeni": 2,
            "kalan_gunluk_yeni": 2,
            "sonraki_vade": None,
            "dersler": [{
                "proje_id": "ders-a",
                "baslik": "Ders A",
                "vade": 0,
                "yeni": 2,
                "yeni_ham": 3,
                "toplam": 3,
                "gecersiz": 1,
                "sonraki_vade": None,
            }],
        }

        # Sıra: limit=1 ile ilk yeni kart, kalan_yeni=1; konu çözümleri kontrolü.
        sira1 = istemci.get("/api/kartlar/sira", params={"limit": 1}).json()
        assert len(sira1["kartlar"]) == 1
        assert sira1["kartlar"][0]["kart_id"] == "000001"
        assert sira1["kartlar"][0]["konu"] == {"id": "timar", "baslik": "Tımar", "yol": timar_yol}
        assert sira1["kartlar"][0]["kaynak"] == "[@inalcik1973]"
        assert sira1["kartlar"][0]["durum"] == "yeni"
        assert set(sira1["kartlar"][0]["araliklar"]) == {"1", "2", "3", "4"}
        assert sira1["kalan_vade"] == 0
        assert sira1["kalan_yeni"] == 1

        # Olmayan wiki sayfası için konu baslik=None, yol=None.
        sira2 = istemci.get("/api/kartlar/sira", params={"proje_id": "ders-a"}).json()
        assert [k["kart_id"] for k in sira2["kartlar"]] == ["000001", "000002"]
        assert sira2["kartlar"][1]["konu"] == {"id": "yok-sayfa", "baslik": None, "yol": None}
        assert sira2["kalan_yeni"] == 0

        # 2 yeni kartı tekrar et (derece 1 -> 1 dk sonra vade; derece 3 -> 10 dk sonra vade).
        r1 = istemci.post("/api/kartlar/ders-a/000001/tekrar", json={"derece": 3}).json()
        r2 = istemci.post("/api/kartlar/ders-a/000002/tekrar", json={"derece": 1}).json()
        assert r1["aralik_saniye"] > 0
        assert r2["aralik_saniye"] > 0

        # Günlük yeni sınırı doldu (2/2), 000003 bugün gelmez.
        ozet_sonra = istemci.get("/api/kartlar/ozet").json()
        assert ozet_sonra["yeni"] == 0

        # 2026-12-08 21:06 UTC = 2026-12-09 00:06 Europe/Istanbul -> yeni gün!
        # Hem 000002 (en eski vade) hem 000001 vadesi gelmiş; sonra yeni kart 000003 gelir.
        mevcut_zaman[0] = datetime(2026, 12, 8, 21, 6, 0, tzinfo=UTC)
        sira_yeni_gun = istemci.get("/api/kartlar/sira").json()
        assert [k["kart_id"] for k in sira_yeni_gun["kartlar"]] == ["000002", "000001", "000003"]
        assert sira_yeni_gun["kartlar"][0]["durum"] == "ogreniyor"
        assert sira_yeni_gun["kartlar"][2]["durum"] == "yeni"


def test_tekrar_geri_al_ve_hatalar(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:abc123 -->\n**S:** Soru\n**C:** Cevap\n",
    )

    # Geri alınacak tekrar yok -> 409
    bos_geri = oturumlu.post("/api/kartlar/geri-al", json={})
    assert bos_geri.status_code == 409
    assert bos_geri.json()["hata"] == "geri_alinacak_tekrar_yok"

    # Olmayan kart -> 404
    yok = oturumlu.post("/api/kartlar/osmanli-tarihi-2/ffffff/tekrar", json={"derece": 3})
    assert yok.status_code == 404
    assert yok.json()["hata"] == "kart_bulunamadi"

    # Geçersiz kart_id biçimi -> 422
    gecersiz_id = oturumlu.post("/api/kartlar/osmanli-tarihi-2/ZZZZZZ/tekrar", json={"derece": 3})
    assert gecersiz_id.status_code == 422

    # 1) Yeni kart tekrarı -> geri al -> tekrar yeni olur ve günlük yeni sayısı geri döner.
    t1 = oturumlu.post("/api/kartlar/osmanli-tarihi-2/abc123/tekrar", json={"derece": 3, "sure_ms": 500})
    assert t1.status_code == 200
    assert t1.json()["aralik_saniye"] > 0
    assert oturumlu.get("/api/kartlar/ozet").json()["yeni"] == 0

    g1 = oturumlu.post("/api/kartlar/geri-al", json={})
    assert g1.status_code == 200
    assert g1.json()["kart"]["kart_id"] == "abc123"
    assert g1.json()["kart"]["durum"] == "yeni"
    assert oturumlu.get("/api/kartlar/ozet").json()["yeni"] == 1

    # 2) İki tekrar yapıp ikincisini geri al -> birinci tekrarın durumu geri yüklenir.
    ilk_tekrar = oturumlu.post("/api/kartlar/osmanli-tarihi-2/abc123/tekrar", json={"derece": 4}).json()
    assert ilk_tekrar["durum"] == "tekrar"
    with app.state.vt.baglan() as db:
        ilk_kayit = dict(db.execute("SELECT * FROM kart_zamanlama").fetchone())

    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi + timedelta(days=5))
    ikinci_tekrar = oturumlu.post("/api/kartlar/osmanli-tarihi-2/abc123/tekrar", json={"derece": 1}).json()
    assert ikinci_tekrar["durum"] == "tekrar"

    g2 = oturumlu.post("/api/kartlar/geri-al", json={})
    assert g2.status_code == 200
    assert g2.json()["kart"]["durum"] == "tekrar"
    with app.state.vt.baglan() as db:
        geri_kayit = dict(db.execute("SELECT * FROM kart_zamanlama").fetchone())
        assert geri_kayit == ilk_kayit


def test_anki_aktarimi(app, oturumlu):
    _ders_olustur(oturumlu, "osmanli-tarihi-2", "Osmanlı Tarihi II", "ders")
    _ders_olustur(oturumlu, "tez-1", "Tez", "yazim")
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:7f3a2c -->\n"
        "**S:** **Tımar** <sistem> &\tbirinci\nikinci satır\n"
        "**C:** **Dirlik** düzeni\nikinci satır.\n"
        "Konu: [[timar]] · Kaynak: [@inalcik1973, s. 109 <not>]\n"
        "---\n<!-- kart:123456 -->\n"
        "**S:** Yalın soru\n"
        "**C:** Yalın cevap\n",
    )

    cevap = oturumlu.get("/api/kartlar/anki", params={"proje_id": "osmanli-tarihi-2"})
    assert cevap.status_code == 200
    assert cevap.headers["content-disposition"] == 'attachment; filename="osmanli-tarihi-2-kartlar.txt"'
    assert cevap.headers["content-type"].startswith("text/plain")

    satirlar = cevap.text.splitlines()
    assert satirlar[:5] == [
        "#separator:tab",
        "#html:true",
        "#notetype:Basic",
        "#deck:Osmanlı Tarihi II",
        "#tags column:3",
    ]
    assert len(satirlar) == 7

    on1, arka1, etiket1 = satirlar[5].split("\t")
    assert on1 == "<b>Tımar</b> &lt;sistem&gt; &amp;&#9;birinci<br>ikinci satır"
    assert arka1 == "<b>Dirlik</b> düzeni<br>ikinci satır.<br><i>Kaynak: [@inalcik1973, s. 109 &lt;not&gt;]</i>"
    assert etiket1 == "ders::osmanli-tarihi-2 konu::timar"

    on2, arka2, etiket2 = satirlar[6].split("\t")
    assert on2 == "Yalın soru"
    assert arka2 == "Yalın cevap"
    assert etiket2 == "ders::osmanli-tarihi-2"

    # Ders projesi değilse 404 proje_bulunamadi.
    degil = oturumlu.get("/api/kartlar/anki", params={"proje_id": "tez-1"})
    assert degil.status_code == 404
    assert degil.json()["hata"] == "proje_bulunamadi"


def test_oturumsuz_401_ve_xbeyin_403(app, istemci, oturumlu):
    # Oturumsuz istemci ile tüm uçlar 401.
    with TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"}) as anonim:
        assert anonim.get("/api/kartlar/ozet").status_code == 401
        assert anonim.get("/api/kartlar/sira").status_code == 401
        assert anonim.get("/api/kartlar/anki", params={"proje_id": "osmanli-tarihi-2"}).status_code == 401
        assert anonim.post("/api/kartlar/osmanli-tarihi-2/abcdef/tekrar", json={"derece": 3}).status_code == 401
        assert anonim.post("/api/kartlar/geri-al", json={}).status_code == 401

    # X-Beyin olmadan POST 403.
    with TestClient(app, base_url=app.state.ayarlar.origin, cookies=oturumlu.cookies) as basliksiz:
        assert basliksiz.post("/api/kartlar/osmanli-tarihi-2/abcdef/tekrar", json={"derece": 3}).status_code == 403
        assert basliksiz.post("/api/kartlar/geri-al", json={}).status_code == 403


def test_tekrar_istek_id_yinelenen_ve_cakismalar(app, oturumlu, monkeypatch):
    # 2026-12-08 21:30 UTC = 2026-12-09 00:30 Europe/Istanbul
    simdi = datetime(2026, 12, 8, 21, 30, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:aaaaaa -->\n**S:** A\n**C:** A cevabı\n"
        "---\n<!-- kart:bbbbbb -->\n**S:** B\n**C:** B cevabı\n",
    )

    ilk = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar",
        json={"derece": 3, "istek_id": "istek-0001"},
    )
    assert ilk.status_code == 200, ilk.json()
    veri = ilk.json()
    assert veri["yinelenen"] is False
    assert isinstance(veri["kayit_id"], int)
    assert veri["durum"] == "tekrar"
    assert veri["aralik_saniye"] == 172800
    assert veri["sonraki_gun"] == "2026-12-11"
    with app.state.vt.baglan() as db:
        satirlar = db.execute("SELECT * FROM kart_tekrar_gunlugu").fetchall()
        assert len(satirlar) == 1
        satir = satirlar[0]
        assert satir["istek_id"] == "istek-0001"
        assert satir["politika"] == "v2"
        assert satir["model_id"] is None
        assert satir["sonraki_vade"] == int(datetime.fromisoformat(veri["sonraki"]).timestamp())
        assert satir["sonraki_durum"] == "tekrar"
        assert satir["sonraki_vade"] - satir["zaman"] == veri["aralik_saniye"]

    # Aynı istek_id ve aynı kart+derece: saklı sonuç, yeni satır yok.
    # Beklenen değer eski olsa bile önce yinelenen istek döner.
    yinelenen = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar",
        json={"derece": 3, "istek_id": "istek-0001", "beklenen_son_tekrar": None},
    )
    assert yinelenen.status_code == 200, yinelenen.json()
    assert yinelenen.json()["yinelenen"] is True
    for alan in ("sonraki", "aralik_saniye", "durum", "kayit_id", "sonraki_gun"):
        assert yinelenen.json()[alan] == veri[alan]
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 1

    # Aynı istek_id farklı derece ya da farklı kart: 409 istek_cakismasi.
    farkli_derece = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar",
        json={"derece": 1, "istek_id": "istek-0001"},
    )
    assert farkli_derece.status_code == 409
    assert farkli_derece.json()["hata"] == "istek_cakismasi"
    farkli_kart = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/bbbbbb/tekrar",
        json={"derece": 3, "istek_id": "istek-0001"},
    )
    assert farkli_kart.status_code == 409
    assert farkli_kart.json()["hata"] == "istek_cakismasi"
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 1
        assert db.execute(
            "SELECT COUNT(*) FROM kart_zamanlama WHERE kart_id = 'bbbbbb'"
        ).fetchone()[0] == 0


def test_tekrar_istek_id_geri_alindiktan_sonra_reddedilir(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:abc123 -->\n**S:** Soru\n**C:** Cevap\n",
    )
    ilk = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar",
        json={"derece": 3, "istek_id": "istek-geri-1", "sure_ms": 300},
    )
    assert ilk.status_code == 200, ilk.json()
    kayit_id = ilk.json()["kayit_id"]

    geri = oturumlu.post("/api/kartlar/geri-al", json={"kayit_id": kayit_id})
    assert geri.status_code == 200, geri.json()
    assert geri.json()["kayit_id"] == kayit_id
    assert geri.json()["kart"]["kart_id"] == "abc123"

    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_zamanlama").fetchone()[0] == 0
        izler = db.execute("SELECT * FROM kart_geri_alma").fetchall()
        assert len(izler) == 1
        iz = izler[0]
        assert iz["gunluk_id"] == kayit_id
        assert iz["proje_id"] == "osmanli-tarihi-2"
        assert iz["kart_id"] == "abc123"
        assert iz["zaman"] == int(simdi.timestamp())
        saklanan = json.loads(iz["kayit"])
        assert saklanan["istek_id"] == "istek-geri-1"
        assert saklanan["derece"] == 3
        assert saklanan["sure_ms"] == 300
        assert saklanan["proje_id"] == "osmanli-tarihi-2"
        assert saklanan["kart_id"] == "abc123"
        assert saklanan["politika"] == "v2"
        assert saklanan["sonraki_durum"] == "tekrar"
        assert saklanan["sonraki_vade"] == int(datetime.fromisoformat(ilk.json()["sonraki"]).timestamp())

    tekrar = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar",
        json={"derece": 3, "istek_id": "istek-geri-1"},
    )
    assert tekrar.status_code == 409
    assert tekrar.json()["hata"] == "istek_geri_alindi"
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_zamanlama").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_geri_alma").fetchone()[0] == 1


def test_tekrar_beklenen_son_tekrar_ve_eski_govde(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:abc123 -->\n**S:** Soru\n**C:** Cevap\n",
    )

    # Yeni kartta güncel son_tekrar null; gövdede açıkça null göndermek eşleşir.
    ilk = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar",
        json={"derece": 3, "beklenen_son_tekrar": None},
    )
    assert ilk.status_code == 200, ilk.json()
    with app.state.vt.baglan() as db:
        once = dict(db.execute("SELECT * FROM kart_zamanlama").fetchone())
        assert once["son_tekrar"] == int(simdi.timestamp())
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 1

    # İkinci cihaz aynı eski beklenen değerle gelirse 409; tek kayıt kalır.
    ikinci = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar",
        json={"derece": 4, "beklenen_son_tekrar": None},
    )
    assert ikinci.status_code == 409
    assert ikinci.json()["hata"] == "kart_degisti"
    assert ikinci.json()["mesaj"] == "Bu kart başka bir yerde değerlendirildi."
    with app.state.vt.baglan() as db:
        assert dict(db.execute("SELECT * FROM kart_zamanlama").fetchone()) == once
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 1

    # Güncel beklenen değerle sonraki değerlendirme kabul edilir.
    simdi_sonra = simdi + timedelta(days=1)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi_sonra)
    dogru = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar",
        json={"derece": 3, "beklenen_son_tekrar": once["son_tekrar"]},
    )
    assert dogru.status_code == 200, dogru.json()
    assert dogru.json()["yinelenen"] is False
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 2

    # Alan hiç gönderilmezse denetim yapılmaz (eski istemci gövdesi).
    eski_govde = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar",
        json={"derece": 3},
    )
    assert eski_govde.status_code == 200, eski_govde.json()
    assert eski_govde.json()["yinelenen"] is False
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 3


def test_geri_al_kayit_id_baska_ders_ve_hatalar(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu, "ders-a", "Ders A")
    _ders_olustur(oturumlu, "ders-b", "Ders B")
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:aaaaaa -->\n**S:** A\n**C:** A cevabı\n",
    )
    _kartlar_yaz(
        app,
        "ders-b",
        "---\n<!-- kart:bbbbbb -->\n**S:** B\n**C:** B cevabı\n",
    )
    kayit_a = oturumlu.post(
        "/api/kartlar/ders-a/aaaaaa/tekrar", json={"derece": 3}
    ).json()
    kayit_b = oturumlu.post(
        "/api/kartlar/ders-b/bbbbbb/tekrar", json={"derece": 3}
    ).json()
    with app.state.vt.baglan() as db:
        b_once = dict(db.execute(
            "SELECT * FROM kart_zamanlama WHERE proje_id = 'ders-b' AND kart_id = 'bbbbbb'"
        ).fetchone())

    # Global olarak son kayıt b olsa da a'nın kaydı geri alınabilir.
    geri = oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": kayit_a["kayit_id"]}
    )
    assert geri.status_code == 200, geri.json()
    assert geri.json()["kayit_id"] == kayit_a["kayit_id"]
    assert geri.json()["proje_id"] == "ders-a"
    assert geri.json()["kart_id"] == "aaaaaa"
    assert geri.json()["kart"]["kart_id"] == "aaaaaa"
    assert geri.json()["kart"]["durum"] == "yeni"
    with app.state.vt.baglan() as db:
        assert db.execute(
            "SELECT COUNT(*) FROM kart_zamanlama WHERE proje_id = 'ders-a'"
        ).fetchone()[0] == 0
        assert dict(db.execute(
            "SELECT * FROM kart_zamanlama WHERE proje_id = 'ders-b' AND kart_id = 'bbbbbb'"
        ).fetchone()) == b_once
        kalanlar = db.execute(
            "SELECT proje_id, kart_id, id FROM kart_tekrar_gunlugu"
        ).fetchall()
        assert [(s["proje_id"], s["kart_id"], s["id"]) for s in kalanlar] == [
            ("ders-b", "bbbbbb", kayit_b["kayit_id"])
        ]
        assert db.execute("SELECT COUNT(*) FROM kart_geri_alma").fetchone()[0] == 1

    yok = oturumlu.post("/api/kartlar/geri-al", json={"kayit_id": 999999})
    assert yok.status_code == 409
    assert yok.json()["hata"] == "geri_alinamaz"
    assert yok.json()["mesaj"] == "Bu değerlendirme artık geri alınamıyor."

    # Ders görünür değilse 404 proje_bulunamadi.
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO proje_vault_islemi (proje_id, islem, kart, ad, arsivli, zaman) "
            "VALUES ('ders-b', 'olustur', '', 'Ders B', 0, ?)",
            (int(simdi.timestamp()),),
        )
    gizli = oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": kayit_b["kayit_id"]}
    )
    assert gizli.status_code == 404
    assert gizli.json()["hata"] == "proje_bulunamadi"


def test_geri_al_daha_yeni_kayit_varsa_reddedilir(app, oturumlu, monkeypatch):
    simdi = [datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)]
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi[0])
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:abc123 -->\n**S:** Soru\n**C:** Cevap\n",
    )
    ilk = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar", json={"derece": 3}
    ).json()
    with app.state.vt.baglan() as db:
        ilk_zamanlama = dict(db.execute("SELECT * FROM kart_zamanlama").fetchone())

    simdi[0] = simdi[0] + timedelta(days=1)
    ikinci = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar", json={"derece": 3}
    ).json()
    assert ikinci["kayit_id"] > ilk["kayit_id"]
    with app.state.vt.baglan() as db:
        son_zamanlama = dict(db.execute("SELECT * FROM kart_zamanlama").fetchone())

    eski = oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": ilk["kayit_id"]}
    )
    assert eski.status_code == 409
    assert eski.json()["hata"] == "geri_alinamaz"
    assert eski.json()["mesaj"] == "Bu değerlendirme artık geri alınamıyor."
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 2
        assert dict(db.execute("SELECT * FROM kart_zamanlama").fetchone()) == son_zamanlama
        assert db.execute("SELECT COUNT(*) FROM kart_geri_alma").fetchone()[0] == 0

    son = oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": ikinci["kayit_id"]}
    )
    assert son.status_code == 200, son.json()
    with app.state.vt.baglan() as db:
        kalan = db.execute("SELECT id FROM kart_tekrar_gunlugu").fetchall()
        assert [s["id"] for s in kalan] == [ilk["kayit_id"]]
        assert dict(db.execute("SELECT * FROM kart_zamanlama").fetchone()) == ilk_zamanlama

    simdi_onceki = oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": ilk["kayit_id"]}
    )
    assert simdi_onceki.status_code == 200, simdi_onceki.json()
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_zamanlama").fetchone()[0] == 0


def test_geri_al_vaultta_silinmis_kart(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:aaaaaa -->\n**S:** A\n**C:** A cevabı\n"
        "---\n<!-- kart:bbbbbb -->\n**S:** B\n**C:** B cevabı\n",
    )
    ilk = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar", json={"derece": 3}
    ).json()
    # aaaaaa vault'tan silinir, bbbbbb kalır.
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:bbbbbb -->\n**S:** B\n**C:** B cevabı\n",
    )
    geri = oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": ilk["kayit_id"]}
    )
    assert geri.status_code == 200, geri.json()
    assert geri.json()["kart"] is None
    assert geri.json()["kayit_id"] == ilk["kayit_id"]
    assert geri.json()["proje_id"] == "osmanli-tarihi-2"
    assert geri.json()["kart_id"] == "aaaaaa"
    with app.state.vt.baglan() as db:
        assert db.execute(
            "SELECT COUNT(*) FROM kart_tekrar_gunlugu WHERE kart_id = 'aaaaaa'"
        ).fetchone()[0] == 0
        assert db.execute(
            "SELECT COUNT(*) FROM kart_zamanlama WHERE kart_id = 'aaaaaa'"
        ).fetchone()[0] == 0
        iz = db.execute("SELECT * FROM kart_geri_alma").fetchone()
        assert iz["gunluk_id"] == ilk["kayit_id"]
        assert json.loads(iz["kayit"])["kart_id"] == "aaaaaa"

    # Eski gövde {} yolu da vault'ta olmayan kartı geri alır.
    ikinci = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/bbbbbb/tekrar", json={"derece": 3}
    ).json()
    _kartlar_yaz(app, "osmanli-tarihi-2", "---\nBozuk blok\n")
    eski_yol = oturumlu.post("/api/kartlar/geri-al", json={})
    assert eski_yol.status_code == 200, eski_yol.json()
    assert eski_yol.json()["kart"] is None
    assert eski_yol.json()["kayit_id"] == ikinci["kayit_id"]
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_zamanlama").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_geri_alma").fetchone()[0] == 2


def test_ozet_ortak_kota_ve_gelecek_vade(tmp_path, monkeypatch):
    ayarlar = Ayarlar(
        veri_dizini=tmp_path / "veri",
        vault_dizini=tmp_path / "vault",
        gunluk_yeni_kart=20,
    )
    app = create_app(ayarlar)
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    with TestClient(app, base_url=ayarlar.origin, headers={"X-Beyin": "1"}) as istemci:
        from beyin.giris import eslestirme_kodu_uret

        kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
        assert istemci.post("/api/giris/eslestir", json={"kod": kod}).status_code == 200
        _ders_olustur(istemci, "ders-a", "Ders A")
        _ders_olustur(istemci, "ders-b", "Ders B")
        _kartlar_yaz(
            app,
            "ders-a",
            _kart_metni([(f"{i:06x}", f"A {i}") for i in range(1, 16)]),
        )
        _kartlar_yaz(
            app,
            "ders-b",
            _kart_metni([(f"{i:06x}", f"B {i}") for i in range(1, 16)]),
        )

        ozet = istemci.get("/api/kartlar/ozet").json()
        assert ozet["yeni"] == 20
        assert ozet["kalan_gunluk_yeni"] == 20
        assert ozet["vade"] == 0
        assert ozet["sonraki_vade"] is None
        dersler = {d["proje_id"]: d for d in ozet["dersler"]}
        assert set(dersler) == {"ders-a", "ders-b"}
        for pid in ("ders-a", "ders-b"):
            ders = dersler[pid]
            assert ders["yeni"] == 15
            assert ders["yeni_ham"] == 15
            assert ders["toplam"] == 15
            assert ders["vade"] == 0
            assert ders["sonraki_vade"] is None

        # Gelecekteki ilk vade hem derste hem üst düzeyde görünür.
        tekrar = istemci.post(
            "/api/kartlar/ders-a/000001/tekrar", json={"derece": 4}
        )
        assert tekrar.status_code == 200, tekrar.json()
        with app.state.vt.baglan() as db:
            gelecek = db.execute(
                "SELECT vade FROM kart_zamanlama WHERE proje_id = 'ders-a' AND kart_id = '000001'"
            ).fetchone()["vade"]
        ozet_vadeli = istemci.get("/api/kartlar/ozet").json()
        assert ozet_vadeli["sonraki_vade"] == gelecek
        vadeli_dersler = {d["proje_id"]: d for d in ozet_vadeli["dersler"]}
        assert vadeli_dersler["ders-a"]["sonraki_vade"] == gelecek
        assert vadeli_dersler["ders-b"]["sonraki_vade"] is None


def test_vadeli_sira_60_kart_limit_ve_kalan(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu, "ders-60", "Ders 60")
    kartlar = [(f"{i:06x}", f"Soru {i}") for i in range(1, 61)]
    _kartlar_yaz(app, "ders-60", _kart_metni(kartlar))
    gecmis = datetime(2026, 11, 20, 12, 0, 0, tzinfo=UTC)
    sch = zamanlama.zamanlayici("v2")
    with app.state.vt.baglan(yaz=True) as db:
        for kart_id, _ in kartlar:
            kart, durum, _ = zamanlama.tekrar_uygula(
                None, kart_id, 4, gecmis, zamanlayici_=sch
            )
            vade = int(kart.due.timestamp())
            assert vade < int(simdi.timestamp())
            db.execute(
                "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                ("ders-60", kart_id, kart.to_json(), vade, durum, int(gecmis.timestamp())),
            )

    ilk = oturumlu.get("/api/kartlar/sira").json()
    assert len(ilk["kartlar"]) == 50
    assert ilk["kalan_vade"] == 10
    assert ilk["kalan_yeni"] == 0
    ilk_idler = [k["kart_id"] for k in ilk["kartlar"]]
    assert len(set(ilk_idler)) == 50

    for kart_id in ilk_idler:
        cevap = oturumlu.post(
            f"/api/kartlar/ders-60/{kart_id}/tekrar", json={"derece": 3}
        )
        assert cevap.status_code == 200, cevap.json()

    sonra = oturumlu.get("/api/kartlar/sira").json()
    assert len(sonra["kartlar"]) == 10
    assert sonra["kalan_vade"] == 0
    assert sonra["kalan_yeni"] == 0
    sonra_idler = [k["kart_id"] for k in sonra["kartlar"]]
    assert set(sonra_idler).isdisjoint(ilk_idler)
    assert set(sonra_idler) | set(ilk_idler) == {kid for kid, _ in kartlar}


def test_v1_adimli_kart_v2de_tekrara_gecer(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 13, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli-tarihi-2",
        "---\n<!-- kart:abc123 -->\n**S:** Soru\n**C:** Cevap\n",
    )
    eski_zaman = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    eski_kart, _, _ = zamanlama.tekrar_uygula(
        None, "abc123", 3, eski_zaman, zamanlayici_=zamanlama.zamanlayici("v1")
    )
    assert eski_kart.state == State.Learning
    assert eski_kart.step == 1
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (
                "osmanli-tarihi-2", "abc123", eski_kart.to_json(),
                int(eski_kart.due.timestamp()), "ogreniyor",
                int(eski_zaman.timestamp()),
            ),
        )

    cevap = oturumlu.post(
        "/api/kartlar/osmanli-tarihi-2/abc123/tekrar", json={"derece": 3}
    )
    assert cevap.status_code == 200, cevap.json()
    assert cevap.json()["durum"] == "tekrar"
    assert cevap.json()["aralik_saniye"] >= 86400
    with app.state.vt.baglan() as db:
        satir = db.execute("SELECT * FROM kart_tekrar_gunlugu").fetchone()
        assert satir["politika"] == "v2"
        assert satir["sonraki_durum"] == "tekrar"


def test_kayitli_put_listele_sil_arsiv_ve_vault(app, oturumlu, monkeypatch):
    simdi = [datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)]
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi[0])
    _ders_olustur(oturumlu, "ders-a", "Ders A")
    _ders_olustur(oturumlu, "ders-b", "Ders B")
    _ders_olustur(oturumlu, "ders-arsiv", "Arşiv Ders")
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:aaaaaa -->\n**S:** A sorusu\n**C:** A cevabı\n",
    )
    _kartlar_yaz(
        app,
        "ders-b",
        "---\n<!-- kart:bbbbbb -->\n**S:** B sorusu\n**C:** B cevabı\n",
    )
    _kartlar_yaz(
        app,
        "ders-arsiv",
        "---\n<!-- kart:cccccc -->\n**S:** C sorusu\n**C:** C cevabı\n",
    )

    ilk_zaman = int(simdi[0].timestamp())
    assert oturumlu.put("/api/kartlar/ders-a/aaaaaa/kayit").status_code == 204
    assert oturumlu.put("/api/kartlar/ders-a/aaaaaa/kayit").status_code == 204
    with app.state.vt.baglan() as db:
        satirlar = db.execute("SELECT * FROM kart_kayitli").fetchall()
        assert len(satirlar) == 1
        assert satirlar[0]["olusturuldu"] == ilk_zaman
    yok = oturumlu.put("/api/kartlar/ders-a/ffffff/kayit")
    assert yok.status_code == 404
    assert yok.json()["hata"] == "kart_bulunamadi"

    simdi[0] = simdi[0] + timedelta(seconds=60)
    ikinci_zaman = int(simdi[0].timestamp())
    assert oturumlu.put("/api/kartlar/ders-b/bbbbbb/kayit").status_code == 204
    assert oturumlu.put("/api/kartlar/ders-arsiv/cccccc/kayit").status_code == 204
    assert oturumlu.patch(
        "/api/projeler/ders-arsiv", json={"arsivli": True}
    ).status_code == 200

    liste = oturumlu.get("/api/kartlar/kayitli").json()
    assert [k["kart_id"] for k in liste["kartlar"]] == ["bbbbbb", "aaaaaa"]
    b_kayit = liste["kartlar"][0]
    assert b_kayit["proje_id"] == "ders-b"
    assert b_kayit["ders"] == "Ders B"
    assert b_kayit["olusturuldu"] == ikinci_zaman
    assert b_kayit["kart"]["kayitli"] is True
    assert b_kayit["kart"]["son_tekrar"] is None
    assert b_kayit["kart"]["soru"] == "B sorusu"
    a_kayit = liste["kartlar"][1]
    assert a_kayit["olusturuldu"] == ilk_zaman
    assert a_kayit["kart"]["kayitli"] is True

    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_kayitli").fetchone()[0] == 3
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 0
        assert db.execute("SELECT COUNT(*) FROM kart_zamanlama").fetchone()[0] == 0

    tek = oturumlu.get("/api/kartlar/ders-a/aaaaaa").json()
    assert tek["kayitli"] is True
    assert tek["son_tekrar"] is None

    assert oturumlu.delete("/api/kartlar/ders-a/aaaaaa/kayit").status_code == 204
    assert oturumlu.delete("/api/kartlar/ders-a/aaaaaa/kayit").status_code == 204
    assert oturumlu.delete("/api/kartlar/ders-a/ffffff/kayit").status_code == 204
    kalan = oturumlu.get("/api/kartlar/kayitli").json()["kartlar"]
    assert [k["kart_id"] for k in kalan] == ["bbbbbb"]

    # Kart vault'tan silinirse kayıt listede kart: null ile kalır.
    _kartlar_yaz(app, "ders-b", "---\nBozuk blok\n")
    kalan = oturumlu.get("/api/kartlar/kayitli").json()["kartlar"]
    assert len(kalan) == 1
    assert kalan[0]["kart_id"] == "bbbbbb"
    assert kalan[0]["kart"] is None
    assert oturumlu.get("/api/kartlar/ders-b/bbbbbb").status_code == 404


def test_proje_silme_kayitli_ve_geri_alma_temizler(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)
    _ders_olustur(oturumlu, "ders-sil", "Silinecek Ders")
    _kartlar_yaz(
        app,
        "ders-sil",
        "---\n<!-- kart:abc123 -->\n**S:** Soru\n**C:** Cevap\n",
    )
    assert oturumlu.put("/api/kartlar/ders-sil/abc123/kayit").status_code == 204
    tekrar = oturumlu.post(
        "/api/kartlar/ders-sil/abc123/tekrar", json={"derece": 3}
    ).json()
    assert oturumlu.post(
        "/api/kartlar/geri-al", json={"kayit_id": tekrar["kayit_id"]}
    ).status_code == 200
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_kayitli").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM kart_geri_alma").fetchone()[0] == 1

    cevap = oturumlu.request(
        "DELETE", "/api/projeler/ders-sil", json={"ad": "Silinecek Ders"}
    )
    assert cevap.status_code == 204, cevap.text
    with app.state.vt.baglan() as db:
        assert db.execute(
            "SELECT COUNT(*) FROM kart_kayitli WHERE proje_id = 'ders-sil'"
        ).fetchone()[0] == 0
        assert db.execute(
            "SELECT COUNT(*) FROM kart_geri_alma WHERE proje_id = 'ders-sil'"
        ).fetchone()[0] == 0


def test_son_ve_tek_kart_uclari(app, oturumlu, monkeypatch):
    simdi = [datetime(2026, 12, 8, 12, 0, 0, tzinfo=UTC)]
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi[0])
    _ders_olustur(oturumlu, "ders-a", "Ders A")
    _ders_olustur(oturumlu, "ders-b", "Ders B")
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:aaaaaa -->\n**S:** A1 sorusu\n**C:** A1 cevabı\n"
        "---\n<!-- kart:bbbbbb -->\n**S:** A2 sorusu\n**C:** A2 cevabı\n",
    )
    _kartlar_yaz(
        app,
        "ders-b",
        "---\n<!-- kart:cccccc -->\n**S:** B sorusu\n**C:** B cevabı\n",
    )
    assert oturumlu.get("/api/kartlar/son").json() == {"son": None}

    t0 = int(simdi[0].timestamp())
    r1 = oturumlu.post(
        "/api/kartlar/ders-a/aaaaaa/tekrar", json={"derece": 3}
    )
    assert r1.status_code == 200, r1.json()
    simdi[0] = simdi[0] + timedelta(hours=1)
    t1 = int(simdi[0].timestamp())
    r2 = oturumlu.post(
        "/api/kartlar/ders-a/bbbbbb/tekrar", json={"derece": 4}
    )
    assert r2.status_code == 200, r2.json()
    simdi[0] = simdi[0] + timedelta(hours=1)
    t2 = int(simdi[0].timestamp())
    r3 = oturumlu.post(
        "/api/kartlar/ders-a/bbbbbb/tekrar", json={"derece": 3}
    )
    assert r3.status_code == 200, r3.json()
    r3_veri = r3.json()

    son = oturumlu.get("/api/kartlar/son").json()["son"]
    assert son["kayit_id"] == r3_veri["kayit_id"]
    assert son["proje_id"] == "ders-a"
    assert son["kart_id"] == "bbbbbb"
    assert son["ders"] == "Ders A"
    assert son["soru"] == "A2 sorusu"
    assert son["derece"] == 3
    assert son["zaman"] == t2
    assert son["sonraki"] == r3_veri["sonraki"]
    assert son["sonraki_gun"] == r3_veri["sonraki_gun"]
    assert son["geri_alinabilir"] is True
    assert son["gecmis"] == [
        {"zaman": t1, "gun": "2026-12-08", "derece": 4},
        {"zaman": t2, "gun": "2026-12-08", "derece": 3},
    ]

    simdi[0] = simdi[0] + timedelta(hours=1)
    r4 = oturumlu.post(
        "/api/kartlar/ders-b/cccccc/tekrar", json={"derece": 3}
    )
    assert r4.status_code == 200, r4.json()
    son_b = oturumlu.get("/api/kartlar/son").json()["son"]
    assert son_b["proje_id"] == "ders-b"
    assert son_b["kart_id"] == "cccccc"
    assert son_b["ders"] == "Ders B"
    son_a = oturumlu.get(
        "/api/kartlar/son", params={"proje_id": "ders-a"}
    ).json()["son"]
    assert son_a["kart_id"] == "bbbbbb"
    assert son_a["kayit_id"] == r3_veri["kayit_id"]
    yok_ders = oturumlu.get("/api/kartlar/son", params={"proje_id": "yok-ders"})
    assert yok_ders.status_code == 404
    assert yok_ders.json()["hata"] == "proje_bulunamadi"

    assert oturumlu.patch(
        "/api/projeler/ders-b", json={"arsivli": True}
    ).status_code == 200
    arsiv_son = oturumlu.get("/api/kartlar/son").json()["son"]
    assert arsiv_son["proje_id"] == "ders-a"
    assert arsiv_son["kart_id"] == "bbbbbb"

    # Eski kayıtta sonraki_vade yoksa kart_zamanlama.vade kullanılır.
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "UPDATE kart_tekrar_gunlugu SET sonraki_vade = NULL WHERE id = ?",
            (r3_veri["kayit_id"],),
        )
        vade = db.execute(
            "SELECT vade FROM kart_zamanlama WHERE proje_id = 'ders-a' AND kart_id = 'bbbbbb'"
        ).fetchone()["vade"]
    eski_son = oturumlu.get(
        "/api/kartlar/son", params={"proje_id": "ders-a"}
    ).json()["son"]
    assert eski_son["sonraki"] == datetime.fromtimestamp(vade, UTC).isoformat()
    assert eski_son["sonraki_gun"] == zamanlama.yerel_gun(
        datetime.fromtimestamp(vade, UTC)
    )

    # Kart vault'tan silinirse /son soru null döner.
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:aaaaaa -->\n**S:** A1 sorusu\n**C:** A1 cevabı\n",
    )
    silinmis_son = oturumlu.get(
        "/api/kartlar/son", params={"proje_id": "ders-a"}
    ).json()["son"]
    assert silinmis_son["kart_id"] == "bbbbbb"
    assert silinmis_son["soru"] is None

    tek = oturumlu.get("/api/kartlar/ders-a/aaaaaa")
    assert tek.status_code == 200, tek.json()
    tek_veri = tek.json()
    assert set(tek_veri) == {
        "proje_id", "kart_id", "soru", "cevap", "konu", "kaynak",
        "durum", "araliklar", "son_tekrar", "kayitli",
    }
    assert tek_veri["proje_id"] == "ders-a"
    assert tek_veri["kart_id"] == "aaaaaa"
    assert tek_veri["soru"] == "A1 sorusu"
    assert tek_veri["cevap"] == "A1 cevabı"
    assert tek_veri["durum"] == "tekrar"
    assert tek_veri["son_tekrar"] == t0
    assert tek_veri["kayitli"] is False
    assert set(tek_veri["araliklar"]) == {"1", "2", "3", "4"}

    olmayan_kart = oturumlu.get("/api/kartlar/ders-a/ffffff")
    assert olmayan_kart.status_code == 404
    assert olmayan_kart.json()["hata"] == "kart_bulunamadi"
    olmayan_ders = oturumlu.get("/api/kartlar/yok-ders/aaaaaa")
    assert olmayan_ders.status_code == 404
    assert olmayan_ders.json()["hata"] == "kart_bulunamadi"


def test_tekrar_sonrasi_kisisellestirme_isi_kuyruga_eklenir(app, oturumlu, monkeypatch):
    _ders_olustur(oturumlu)
    _kartlar_yaz(app, "osmanli-tarihi-2", "---\n<!-- kart:aaaaaa -->\n**S:** A\n**C:** A cevabı\n"
                 "---\n<!-- kart:bbbbbb -->\n**S:** B\n**C:** B cevabı\n")

    def is_sayisi():
        with app.state.vt.baglan() as db:
            return db.execute("SELECT COUNT(*) FROM is_kuyrugu WHERE tur = 'kart_modeli_egit'").fetchone()[0]

    # Yeterli veri yokken iş eklenmez.
    yanit = oturumlu.post("/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar", json={"derece": 3})
    assert yanit.status_code == 200
    assert is_sayisi() == 0

    # Eşikler sağlanınca tek iş eklenir; bekleyen iş varken ikincisi eklenmez.
    monkeypatch.setattr("beyin.kartlar.isler.egitim_gerekli_mi", lambda db: True)
    assert oturumlu.post("/api/kartlar/osmanli-tarihi-2/bbbbbb/tekrar", json={"derece": 3}).status_code == 200
    assert is_sayisi() == 1
    assert oturumlu.post("/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar", json={"derece": 4}).status_code == 200
    assert is_sayisi() == 1


def test_kisisellestirme_kuyruk_hatasi_degerlendirmeyi_bozmaz(app, oturumlu, monkeypatch):
    _ders_olustur(oturumlu)
    _kartlar_yaz(app, "osmanli-tarihi-2", "---\n<!-- kart:aaaaaa -->\n**S:** A\n**C:** A cevabı\n")

    def patla(db):
        raise RuntimeError("deneme")

    monkeypatch.setattr("beyin.kartlar.isler.egitim_gerekli_mi", patla)
    yanit = oturumlu.post("/api/kartlar/osmanli-tarihi-2/aaaaaa/tekrar", json={"derece": 3})
    assert yanit.status_code == 200
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_tekrar_gunlugu").fetchone()[0] == 1
