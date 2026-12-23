import json

import pytest

from beyin.kaynak.depo import ayir, json_yaz, markdown, oku, vault_yaz
from beyin.wiki import onbellek
from beyin.kaynak.indeks import Indeks


def _kaynak_hazirla(app, citekey="inalcik1973", govde=None, *, durum="hazir"):
    kart = {
        "id": citekey,
        "tip": "kaynak",
        "citekey": citekey,
        "baslik": "Osmanlı İmparatorluğu: Klasik Çağ",
        "tur": "kitap",
        "birincil": False,
        "yazarlar": ["İnalcık, Halil"],
        "yil": 1973,
        "dil": "tr",
        "kunye_eksik": False,
        "alanlar": ["osmanli-tarihi"],
        "isleme": "tamamlandi",
        "csl": {"type": "book", "publisher": "YKY"},
    }
    if govde is None:
        govde = (
            "\n## Özet\n\n"
            "Klasik dönem Osmanlı kurumlarını inceler.\n\n"
            "## İçindekiler\n\n"
            "- Giriş — s. 1\n\n"
            "## Temel argümanlar\n\n"
            "- Tımar düzeni merkezi otoriteyi besler. [@inalcik1973, s. 109]\n\n"
            "## Kullanıcı notları\n\n"
            "Vize için 109. sayfayı tekrar oku.\n"
        )
    if durum != "kaydet":
        yol = f"kaynaklar/{citekey}/kaynak.md"
        vault_yaz(app.state.vault, yol, markdown(kart, govde))
        app.state.vault._commit("Test kaynağı eklendi", "sistem", (yol,))
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO kaynak (citekey, tur, durum, kunye) VALUES (?, ?, ?, ?)",
            (citekey, kart["tur"], durum, json_yaz(kart)),
        )
    return kart


def _wiki_ekle(app, yol, id_, tip, baslik, govde):
    icerik = markdown(
        {
            "id": id_,
            "tip": tip,
            "baslik": baslik,
            "durum": "onayli",
            "olusturan": "ai",
            "guncellendi": "2026-12-10",
        },
        "\n" + govde + "\n",
    )
    vault_yaz(app.state.vault, yol, icerik)
    app.state.vault._commit(f"Wiki eklendi: {id_}", "sistem", (yol,))
    onbellek.baslat(Indeks(app.state.vt, app.state.vault))


def test_yetki_ve_csrf(istemci, app):
    _kaynak_hazirla(app)
    assert istemci.get("/api/kaynaklar/inalcik1973/bilgi").status_code == 401
    assert istemci.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "Deneme", "onceki": "Vize için 109. sayfayı tekrar oku."},
    ).status_code == 401
    assert istemci.put(
        "/api/kaynaklar/inalcik1973/notlar",
        headers={"X-Beyin": ""},
        json={"notlar": "Deneme", "onceki": "Vize için 109. sayfayı tekrar oku."},
    ).status_code == 403


def test_bulunamadi_ve_kaydet_bekleyen(oturumlu, app):
    assert oturumlu.get("/api/kaynaklar/olmayan1999/bilgi").status_code == 404
    assert oturumlu.get("/api/kaynaklar/GECERSIZ_KEY/bilgi").status_code == 404
    assert oturumlu.put(
        "/api/kaynaklar/olmayan1999/notlar",
        json={"notlar": "Not", "onceki": ""},
    ).status_code == 404
    assert oturumlu.put(
        "/api/kaynaklar/GECERSIZ_KEY/notlar",
        json={"notlar": "Not", "onceki": ""},
    ).status_code == 404

    _kaynak_hazirla(app, citekey="bekleyen2026", durum="kaydet")
    bilgi = oturumlu.get("/api/kaynaklar/bekleyen2026/bilgi")
    assert bilgi.status_code == 200
    assert bilgi.json() == {"ozet": "", "notlar": "", "katkilar": []}
    yanit = oturumlu.put(
        "/api/kaynaklar/bekleyen2026/notlar",
        json={"notlar": "Not", "onceki": ""},
    )
    assert yanit.status_code == 409
    assert yanit.json()["hata"] == "kaynak_bekliyor"


def test_bilgi_ve_katkilar(oturumlu, app):
    _kaynak_hazirla(app)
    _wiki_ekle(
        app,
        "wiki/kavramlar/timar.md",
        "timar",
        "kavram",
        "Tımar",
        "## Tanım\n\nVergi gelirine dayalı dirlik [@inalcik1973, s. 109].",
    )
    _wiki_ekle(
        app,
        "wiki/olaylar/belgrad.md",
        "belgrad",
        "olay",
        "Belgrad Seferi",
        "## Özet\n\n1521 seferi [@inalcik1973, s. 35; @inalcik1973, s. 36].",
    )
    _wiki_ekle(
        app,
        "wiki/kisiler/kanuni.md",
        "kanuni",
        "kisi",
        "Kanunî Sultan Süleyman",
        "## Özet\n\nBaşka bir kaynağa atıf [@inalcik1973a, s. 12].",
    )

    yanit = oturumlu.get("/api/kaynaklar/inalcik1973/bilgi")
    assert yanit.status_code == 200
    assert yanit.json() == {
        "ozet": "Klasik dönem Osmanlı kurumlarını inceler.",
        "notlar": "Vize için 109. sayfayı tekrar oku.",
        "katkilar": [
            {"id": "belgrad", "baslik": "Belgrad Seferi", "yol": "wiki/olaylar/belgrad.md"},
            {"id": "timar", "baslik": "Tımar", "yol": "wiki/kavramlar/timar.md"},
        ],
    }


def test_not_guncelle_butunluk_ve_git_commit(oturumlu, app):
    ilk_kart = _kaynak_hazirla(app)
    _wiki_ekle(
        app,
        "wiki/kavramlar/timar.md",
        "timar",
        "kavram",
        "Tımar",
        "## Tanım\n\nDirlik düzeni [@inalcik1973, s. 109].",
    )

    yeni_not = "### Okuma notu\n- Tımar ve iltizam karşılaştırması #vize\n- Sayfa 109 önemli."
    yanit = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": yeni_not, "onceki": "Vize için 109. sayfayı tekrar oku."},
    )
    assert yanit.status_code == 200
    assert yanit.json() == {
        "ozet": "Klasik dönem Osmanlı kurumlarını inceler.",
        "notlar": yeni_not,
        "katkilar": [
            {"id": "timar", "baslik": "Tımar", "yol": "wiki/kavramlar/timar.md"},
        ],
    }

    yol = app.state.vault.yol("kaynaklar/inalcik1973/kaynak.md")
    kart, govde = ayir(oku(yol))
    assert kart == ilk_kart
    assert "## Özet\n\nKlasik dönem Osmanlı kurumlarını inceler." in govde
    assert "## İçindekiler\n\n- Giriş — s. 1" in govde
    assert "## Temel argümanlar\n\n- Tımar düzeni merkezi otoriteyi besler. [@inalcik1973, s. 109]" in govde
    assert yeni_not in govde

    gecmis = app.state.vault.gecmis("kaynaklar/inalcik1973/kaynak.md")
    assert gecmis[0]["yazar"] == "kullanici"
    assert gecmis[0]["mesaj"] == "Kaynak notları güncellendi"


def test_bos_not_destegi_ve_orta_bolum_koruma(oturumlu, app):
    govde = (
        "\n## Özet\n\n"
        "Özet metni.\n\n"
        "## Kullanıcı notları\n\n"
        "Silinecek not.\n\n"
        "## Ek bölüm\n\n"
        "Bu bölüm korunmalı.\n"
    )
    _kaynak_hazirla(app, govde=govde)

    yanit = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "", "onceki": "Silinecek not."},
    )
    assert yanit.status_code == 200
    assert yanit.json()["notlar"] == ""
    assert yanit.json()["ozet"] == "Özet metni."

    _, yeni_govde = ayir(oku(app.state.vault.yol("kaynaklar/inalcik1973/kaynak.md")))
    assert "## Özet\n\nÖzet metni." in yeni_govde
    assert "## Kullanıcı notları\n" in yeni_govde
    assert "## Ek bölüm\n\nBu bölüm korunmalı.\n" in yeni_govde

    tekrar = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "Yeni not.", "onceki": ""},
    )
    assert tekrar.status_code == 200
    assert tekrar.json()["notlar"] == "Yeni not."
    _, son_govde = ayir(oku(app.state.vault.yol("kaynaklar/inalcik1973/kaynak.md")))
    assert "## Ek bölüm\n\nBu bölüm korunmalı.\n" in son_govde


def test_not_basligi_yoksa_sona_ekle(oturumlu, app):
    govde = "\n## Özet\n\nSadece özet var.\n\n## Temel argümanlar\n\n- İlk argüman.\n"
    ilk_kart = _kaynak_hazirla(app, govde=govde)

    bilgi = oturumlu.get("/api/kaynaklar/inalcik1973/bilgi")
    assert bilgi.status_code == 200
    assert bilgi.json() == {"ozet": "Sadece özet var.", "notlar": "", "katkilar": []}

    yanit = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "Sona eklenen not.", "onceki": ""},
    )
    assert yanit.status_code == 200
    assert yanit.json()["notlar"] == "Sona eklenen not."

    kart, yeni_govde = ayir(oku(app.state.vault.yol("kaynaklar/inalcik1973/kaynak.md")))
    assert kart == ilk_kart
    assert yeni_govde.startswith(govde)
    assert yeni_govde.endswith("\n## Kullanıcı notları\n\nSona eklenen not.\n")


def test_cakisma_409(oturumlu, app):
    _kaynak_hazirla(app)
    yol = app.state.vault.yol("kaynaklar/inalcik1973/kaynak.md")
    onceki_dosya = oku(yol)
    onceki_gecmis = len(app.state.vault.gecmis("kaynaklar/inalcik1973/kaynak.md"))

    yanit = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "Ezilecek not", "onceki": "Eski ve uyuşmayan metin"},
    )
    assert yanit.status_code == 409
    assert yanit.json()["hata"] == "not_cakismasi"
    assert oku(yol) == onceki_dosya
    assert len(app.state.vault.gecmis("kaynaklar/inalcik1973/kaynak.md")) == onceki_gecmis


@pytest.mark.parametrize(
    "kotu_not",
    [
        "# Üst başlık",
        "## İkinci düzey başlık",
        "Normal satır\n  ## Girintili başlık",
        "#",
        "##",
    ],
)
def test_ust_baslik_reddedilir(oturumlu, app, kotu_not):
    _kaynak_hazirla(app)
    yol = app.state.vault.yol("kaynaklar/inalcik1973/kaynak.md")
    onceki_dosya = oku(yol)

    yanit = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": kotu_not, "onceki": "Vize için 109. sayfayı tekrar oku."},
    )
    assert yanit.status_code == 422
    assert yanit.json()["hata"] == "gecersiz_not"
    assert oku(yol) == onceki_dosya


def test_cift_ve_belirsiz_not_bolumu_reddedilir(oturumlu, app):
    cift_govde = (
        "\n## Özet\n\nÖzet.\n\n"
        "## Kullanıcı notları\n\nBirinci not.\n\n"
        "## Kullanıcı notları\n\nİkinci not.\n"
    )
    _kaynak_hazirla(app, citekey="cift2026", govde=cift_govde)
    cift_yol = app.state.vault.yol("kaynaklar/cift2026/kaynak.md")
    cift_onceki = oku(cift_yol)

    yanit = oturumlu.put(
        "/api/kaynaklar/cift2026/notlar",
        json={"notlar": "Yeni", "onceki": "Birinci not."},
    )
    assert yanit.status_code == 409
    assert yanit.json()["hata"] == "not_bolumu_belirsiz"
    assert oku(cift_yol) == cift_onceki

    belirsiz_govde = "\n## Özet\n\nÖzet.\n\n# Kullanıcı notları\n\nH1 notu.\n"
    _kaynak_hazirla(app, citekey="belirsiz2026", govde=belirsiz_govde)
    belirsiz_yol = app.state.vault.yol("kaynaklar/belirsiz2026/kaynak.md")
    belirsiz_onceki = oku(belirsiz_yol)

    yanit2 = oturumlu.put(
        "/api/kaynaklar/belirsiz2026/notlar",
        json={"notlar": "Yeni", "onceki": "H1 notu."},
    )
    assert yanit2.status_code == 409
    assert yanit2.json()["hata"] == "not_bolumu_belirsiz"
    assert oku(belirsiz_yol) == belirsiz_onceki


def test_karakter_siniri_ve_kod_blogu(oturumlu, app):
    govde = (
        "\n## Özet\n\n"
        "```markdown\n"
        "## Kod içindeki başlık\n"
        "```\n\n"
        "Özet devamı.\n\n"
        "## Kullanıcı notları\n\n"
        "İlk not.\n"
    )
    _kaynak_hazirla(app, govde=govde)

    bilgi = oturumlu.get("/api/kaynaklar/inalcik1973/bilgi")
    assert bilgi.status_code == 200
    assert "Özet devamı." in bilgi.json()["ozet"]

    asiri = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "a" * 100_001, "onceki": "İlk not."},
    )
    assert asiri.status_code == 422

    tam_sinir = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "a" * 100_000, "onceki": "İlk not."},
    )
    assert tam_sinir.status_code == 200
    assert len(tam_sinir.json()["notlar"]) == 100_000

    fazla_alan = oturumlu.put(
        "/api/kaynaklar/inalcik1973/notlar",
        json={"notlar": "x", "onceki": "a" * 100_000, "ekstra": 1},
    )
    assert fazla_alan.status_code == 422
