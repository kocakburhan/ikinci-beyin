import subprocess

from fastapi.testclient import TestClient


def test_kurallar_oturumsuz_reddedilir(istemci):
    assert istemci.get("/api/kurallar").status_code == 401
    assert istemci.put("/api/kurallar", json={"metin": "- Kural"}).status_code == 401


def test_kurallar_x_beyin_olmadan_put_reddedilir(oturumlu, app):
    with TestClient(app, base_url=app.state.ayarlar.origin, cookies=oturumlu.cookies) as basliksiz:
        cevap = basliksiz.put("/api/kurallar", json={"metin": "- Kural"})
    assert cevap.status_code == 403
    assert cevap.json()["hata"] == "istek_reddedildi"


def test_kurallar_okuma_olusturma_guncelleme_ve_commit_yazari(oturumlu, app):
    vault = app.state.vault

    # Dosya yokken GET boş döner ve dosya oluşturmaz.
    ilk = oturumlu.get("/api/kurallar")
    assert ilk.status_code == 200
    assert ilk.json() == {"metin": "", "maddeler": []}
    assert not (vault.dizin / "profil/kurallar.md").exists()

    # İlk PUT dosyayı şablon frontmatter ile oluşturur ve kullanıcı adıyla tek commit atar.
    metin = "- Karusellerde kancayı ben seçerim\n- Uzun paragraf yazma, maddele"
    kayit = oturumlu.put("/api/kurallar", json={"metin": metin})
    assert kayit.status_code == 200
    assert kayit.json() == {
        "metin": metin,
        "maddeler": [
            "Karusellerde kancayı ben seçerim",
            "Uzun paragraf yazma, maddele",
        ],
    }

    dosya = vault.dizin / "profil/kurallar.md"
    assert dosya.is_file()
    icerik = dosya.read_text(encoding="utf-8")
    assert "tip: profil" in icerik
    assert "olusturan: kullanici" in icerik

    gecmis = vault.gecmis(limit=2)
    assert gecmis[0]["yazar"] == "kullanici"
    assert {d["yol"] for d in vault.degisiklik_ozeti(gecmis[0]["commit"])["dosyalar"]} == {
        "profil/kurallar.md",
    }

    # Var olan frontmatter özel alanları korunmalı; ilgisiz staged dosya commit'e girmemeli.
    dosya.write_text(
        "---\nid: profil-kurallar\ntip: profil\nozel_alan: korunsun\nguncellendi: 2026-01-01\n---\n\n- Eski\n",
        encoding="utf-8",
    )
    (vault.dizin / "ilgisiz.md").write_text("ayri", encoding="utf-8")
    subprocess.run(["git", "add", "ilgisiz.md"], cwd=vault.dizin, check=True)

    guncel = oturumlu.put("/api/kurallar", json={"metin": "- Yeni kural\n- İkinci kural"})
    assert guncel.status_code == 200
    assert guncel.json()["maddeler"] == ["Yeni kural", "İkinci kural"]

    son_icerik = dosya.read_text(encoding="utf-8")
    assert "ozel_alan: korunsun" in son_icerik
    assert "- Yeni kural" in son_icerik

    son_commit = vault.gecmis(limit=1)[0]
    assert son_commit["yazar"] == "kullanici"
    assert {d["yol"] for d in vault.degisiklik_ozeti(son_commit["commit"])["dosyalar"]} == {
        "profil/kurallar.md",
    }

    # GET güncel hâli döndürür.
    okunan = oturumlu.get("/api/kurallar")
    assert okunan.status_code == 200
    assert okunan.json() == {
        "metin": "- Yeni kural\n- İkinci kural",
        "maddeler": ["Yeni kural", "İkinci kural"],
    }


def test_kurallar_boyut_siniri(oturumlu):
    cevap = oturumlu.put("/api/kurallar", json={"metin": "a" * 20_001})
    assert cevap.status_code == 422
