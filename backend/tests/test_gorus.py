import json

from beyin.http import Hata
from beyin.kaynak.depo import markdown, oku, vault_yaz

KARSILASTIRMA = """---
tip: karsilastirma
kaynak: yeni2020
---
<!-- gorus:3fa91c tartisma:osmanli-kurulusu yon:karsi durum:bekliyor -->
## İnalcık'ın gaza yorumuna karşı çıkıyor
Yeni2020, gaza yorumunu bölgenin koşullarıyla açıklar. [@yeni2020, s. 12] [@inalcik1973, s. 6]

<!-- gorus:9c0d11 tartisma:osmanli-kurulusu yon:destek durum:bekliyor -->
## Kuruluşta uç beylerinin rolüne katılıyor
Uç beylerinin kuruluşdaki rolünü destekler. [@yeni2020, s. 20]

<!-- gorus:7b2e10 tartisma:olmayan-tartisma yon:yeni durum:onaylandi -->
## Sayfası olmayan bir görüş
Bu görüşün tartışma sayfası yoktur. [@yeni2020, s. 30]
"""


def _kaynak(app, citekey="yeni2020", baslik="Yeni Bir Bakış"):
    vault = app.state.vault
    vault_yaz(
        vault,
        f"kaynaklar/{citekey}/kaynak.md",
        markdown(
            {"id": citekey, "tip": "kaynak", "citekey": citekey, "baslik": baslik},
            "\n## Özet\n",
        ),
    )
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT OR REPLACE INTO kaynak (citekey, tur, durum, kunye) VALUES (?, 'kitap', 'hazir', ?)",
            (citekey, json.dumps({"baslik": baslik})),
        )
    vault.commit(f"{citekey} kaynağı eklendi", "sistem")


def _tartisma(app, id="osmanli-kurulusu", baslik="Osmanlı nasıl kuruldu?"):
    vault = app.state.vault
    govde = (
        "\n## Soru\n\nDevlet nasıl kuruldu?\n\n## Görüşler\n\nEski bir görüş. [@inalcik1973, s. 6]\n\n"
        "## Güncel durum\n\nTartışma sürüyor.\n\n## İlgili\n"
    )
    vault_yaz(
        vault,
        f"wiki/tartismalar/{id}.md",
        markdown(
            {
                "id": id,
                "tip": "tartisma",
                "baslik": baslik,
                "durum": "taslak",
                "olusturan": "ai",
                "guncellendi": "2026-12-06",
                "soru": "Osmanlı Devleti nasıl kuruldu?",
                "gorusler": [],
            },
            govde,
        ),
    )
    vault.commit("Tartışma sayfası eklendi", "ajan")


def _karsilastirma(app, citekey="yeni2020", metin=KARSILASTIRMA):
    vault = app.state.vault
    vault_yaz(vault, f"kaynaklar/{citekey}/karsilastirma.md", metin)
    vault.commit("Karşılaştırma eklendi", "ajan")


def _hazirla(app):
    _kaynak(app)
    _tartisma(app)
    _karsilastirma(app)


def test_oturum_gerekir(istemci, app):
    _hazirla(app)
    assert istemci.get("/api/kaynaklar/yeni2020/karsilastirma").status_code == 401
    assert istemci.get("/api/gorusler", params={"durum": "bekliyor"}).status_code == 401
    assert istemci.post("/api/kaynaklar/yeni2020/karsilastirma/3fa91c/onayla").status_code == 401


def test_kaynak_karsilastirmasi_listelenir(oturumlu, app):
    _hazirla(app)

    cevap = oturumlu.get("/api/kaynaklar/yeni2020/karsilastirma")
    assert cevap.status_code == 200, cevap.json()
    gorusler = cevap.json()["gorusler"]
    assert [g["id"] for g in gorusler] == ["3fa91c", "9c0d11", "7b2e10"]
    assert gorusler[0] == {
        "id": "3fa91c",
        "tartisma": {
            "id": "osmanli-kurulusu",
            "baslik": "Osmanlı nasıl kuruldu?",
            "yol": "wiki/tartismalar/osmanli-kurulusu.md",
        },
        "yon": "karsi",
        "baslik": "İnalcık'ın gaza yorumuna karşı çıkıyor",
        "metin": "Yeni2020, gaza yorumunu bölgenin koşullarıyla açıklar. [@yeni2020, s. 12] [@inalcik1973, s. 6]",
        "durum": "bekliyor",
    }
    assert gorusler[1]["yon"] == "destek"
    assert gorusler[2]["tartisma"] is None
    assert gorusler[2]["durum"] == "onaylandi"


def test_gorusler_uclari_kaynak_bilgisiyle_listeler(oturumlu, app):
    _hazirla(app)
    _kaynak(app, "diger2021", "Diğer Bir Bakış")
    _karsilastirma(
        app,
        "diger2021",
        "---\ntip: karsilastirma\nkaynak: diger2021\n---\n"
        "<!-- gorus:aaaa11 tartisma:osmanli-kurulusu yon:yeni durum:reddedildi -->\n"
        "## Reddedilmiş bir görüş\nMetin. [@diger2021, s. 3]\n",
    )
    _kaynak(app, "karsilastirmasiz2022", "Karşılaştırmasız")

    bekleyen = oturumlu.get("/api/gorusler", params={"durum": "bekliyor"})
    assert bekleyen.status_code == 200, bekleyen.json()
    liste = bekleyen.json()["gorusler"]
    assert [g["id"] for g in liste] == ["3fa91c", "9c0d11"]
    assert liste[0]["citekey"] == "yeni2020"
    assert liste[0]["kaynak_basligi"] == "Yeni Bir Bakış"

    reddedilen = oturumlu.get("/api/gorusler", params={"durum": "reddedildi"}).json()["gorusler"]
    assert [(g["id"], g["citekey"], g["kaynak_basligi"]) for g in reddedilen] == [
        ("aaaa11", "diger2021", "Diğer Bir Bakış")
    ]
    assert oturumlu.get("/api/gorusler", params={"durum": "bilinmiyor"}).status_code == 422
    assert oturumlu.get("/api/kaynaklar/karsilastirmasiz2022/karsilastirma").json() == {
        "gorusler": []
    }


def test_hatalar(oturumlu, app):
    _hazirla(app)
    assert oturumlu.get("/api/kaynaklar/yok1999/karsilastirma").status_code == 404
    assert oturumlu.get("/api/kaynaklar/GECERSIZ!/karsilastirma").status_code == 400
    assert oturumlu.post("/api/kaynaklar/yok1999/karsilastirma/3fa91c/onayla").status_code == 404
    assert oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/yok0000/onayla").status_code == 404
    assert (
        oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/yok0000/onayla").json()["hata"]
        == "gorus_bulunamadi"
    )


def test_onay_tartisma_sayfasina_ekler_ve_tek_commit_olur(oturumlu, app):
    _hazirla(app)
    vault = app.state.vault

    cevap = oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/3fa91c/onayla")
    assert cevap.status_code == 200, cevap.json()
    assert cevap.json()["durum"] == "onaylandi"
    assert cevap.json()["tartisma"]["id"] == "osmanli-kurulusu"

    sayfa = oku(vault.yol("wiki/tartismalar/osmanli-kurulusu.md"))
    assert "### İnalcık'ın gaza yorumuna karşı çıkıyor" in sayfa
    assert "Yeni2020, gaza yorumunu bölgenin koşullarıyla açıklar. [@yeni2020, s. 12]" in sayfa
    # Yeni görüş, Görüşler bölümünün sonunda ve Güncel durum başlığından önce durur.
    assert sayfa.index("## Görüşler") < sayfa.index("### İnalcık'ın gaza yorumuna karşı çıkıyor")
    assert sayfa.index("### İnalcık'ın gaza yorumuna karşı çıkıyor") < sayfa.index("## Güncel durum")

    karsilastirma = oku(vault.yol("kaynaklar/yeni2020/karsilastirma.md"))
    assert "gorus:3fa91c tartisma:osmanli-kurulusu yon:karsi durum:onaylandi" in karsilastirma
    assert "gorus:9c0d11 tartisma:osmanli-kurulusu yon:destek durum:bekliyor" in karsilastirma

    kaynak_commit = vault.gecmis("kaynaklar/yeni2020/karsilastirma.md", limit=1)[0]
    sayfa_commit = vault.gecmis("wiki/tartismalar/osmanli-kurulusu.md", limit=1)[0]
    assert kaynak_commit["commit"] == sayfa_commit["commit"]
    assert kaynak_commit["yazar"] == "kullanici"

    ikinci = oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/3fa91c/onayla")
    assert ikinci.status_code == 409
    assert ikinci.json()["hata"] == "gorus_islendi"
    assert oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/3fa91c/reddet").status_code == 409


def test_reddet_tartisma_sayfasini_degistirmez(oturumlu, app):
    _hazirla(app)
    vault = app.state.vault
    onceki = oku(vault.yol("wiki/tartismalar/osmanli-kurulusu.md"))

    cevap = oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/9c0d11/reddet")
    assert cevap.status_code == 200, cevap.json()
    assert cevap.json()["durum"] == "reddedildi"
    assert oku(vault.yol("wiki/tartismalar/osmanli-kurulusu.md")) == onceki

    karsilastirma = oku(vault.yol("kaynaklar/yeni2020/karsilastirma.md"))
    assert "gorus:9c0d11 tartisma:osmanli-kurulusu yon:destek durum:reddedildi" in karsilastirma

    ikinci = oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/9c0d11/reddet")
    assert ikinci.status_code == 409
    assert ikinci.json()["hata"] == "gorus_islendi"


def _tek_gorus(tartisma, govde, id="aa11bb"):
    return (
        "---\ntip: karsilastirma\nkaynak: yeni2020\n---\n"
        f"<!-- gorus:{id} tartisma:{tartisma} yon:yeni durum:bekliyor -->\n## Yeni görüş\n{govde}\n"
    )


def test_tartisma_olmayan_madde_degistirilmez(oturumlu, app):
    _kaynak(app)
    vault = app.state.vault
    yol = "wiki/kisiler/inalcik.md"
    vault_yaz(vault, yol, markdown({"id": "inalcik", "tip": "kisi", "baslik": "İnalcık"}, "\n## Özet\n"))
    vault.commit("Kişi eklendi", "ajan")
    _karsilastirma(app, metin=_tek_gorus("inalcik", "Metin. [@yeni2020, s. 1]"))
    onceki = oku(vault.yol(yol))
    # Madde dizinde bulunsa da yalnızca tartışma sayfası hedef olabilir.
    oturumlu.get("/api/wiki")
    cevap = oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/aa11bb/onayla")
    assert (cevap.status_code, cevap.json()["hata"]) == (404, "tartisma_bulunamadi")
    assert oku(vault.yol(yol)) == onceki
    assert "durum:bekliyor" in oku(vault.yol("kaynaklar/yeni2020/karsilastirma.md"))


def test_govdedeki_baslik_sayfa_yapisini_bozmaz_ve_tarih_guncellenir(oturumlu, app):
    _kaynak(app)
    _tartisma(app)
    _karsilastirma(app, metin=_tek_gorus("osmanli-kurulusu", "Metin. [@yeni2020, s. 1]\n\n## İlgili\nSızan bölüm"))
    assert oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/aa11bb/onayla").status_code == 200
    sayfa = oku(app.state.vault.yol("wiki/tartismalar/osmanli-kurulusu.md"))
    assert "Sızan bölüm" not in sayfa
    assert sayfa.count("## İlgili") == 1
    assert "guncellendi: 2026-12-06" not in sayfa and "Eski bir görüş." in sayfa


def test_yeniden_onerilen_ayni_gorus_ikinci_kez_eklenmez(oturumlu, app):
    _kaynak(app)
    _tartisma(app)
    for id in ("aa11bb", "cc22dd"):
        _karsilastirma(app, metin=_tek_gorus("osmanli-kurulusu", "Metin. [@yeni2020, s. 1]", id))
        assert oturumlu.post(f"/api/kaynaklar/yeni2020/karsilastirma/{id}/onayla").status_code == 200
    sayfa = oku(app.state.vault.yol("wiki/tartismalar/osmanli-kurulusu.md"))
    assert sayfa.count("### Yeni görüş") == 1


def test_kayit_basarisizsa_iki_dosya_da_eski_haline_doner(oturumlu, app, monkeypatch):
    _hazirla(app)
    vault = app.state.vault
    yollar = ("wiki/tartismalar/osmanli-kurulusu.md", "kaynaklar/yeni2020/karsilastirma.md")
    onceki = [oku(vault.yol(yol)) for yol in yollar]

    def hata(*_, **__):
        raise Hata(503, "vault_islemi", "Kaydedilemedi.")

    monkeypatch.setattr(vault, "_commit", hata)
    assert oturumlu.post("/api/kaynaklar/yeni2020/karsilastirma/3fa91c/onayla").status_code == 503
    assert [oku(vault.yol(yol)) for yol in yollar] == onceki
    assert not vault._git(vault.dizin, "status", "--porcelain").stdout
