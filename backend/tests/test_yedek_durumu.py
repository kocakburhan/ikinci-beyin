import json


def test_yedek_durumu_oturumsuz_reddedilir(istemci):
    assert istemci.get("/api/yedek/durum").status_code == 401


def test_yedek_durumu_dosya_yoksa_bilinmiyor(oturumlu):
    cevap = oturumlu.get("/api/yedek/durum")
    assert cevap.status_code == 200
    assert cevap.json() == {"durum": "bilinmiyor"}


def test_yedek_durumu_dosya_varsa_okunur(oturumlu, app):
    durum_yolu = app.state.ayarlar.veri_dizini / "yedek-durumu.json"
    durum_yolu.write_text(
        json.dumps({
            "son_basarili": "2026-12-08T01:00:00Z",
            "son_deneme": "2026-12-08T01:00:00Z",
            "sonuc": "basarili",
            "uzak_hedef": False,
        }),
        encoding="utf-8",
    )

    cevap = oturumlu.get("/api/yedek/durum")
    assert cevap.status_code == 200
    assert cevap.json() == {
        "durum": "basarili",
        "son_basarili": "2026-12-08T01:00:00Z",
        "son_deneme": "2026-12-08T01:00:00Z",
        "uzak_hedef": False,
    }


def test_yedek_durumu_hatali_ve_uzak_hedefli(oturumlu, app):
    durum_yolu = app.state.ayarlar.veri_dizini / "yedek-durumu.json"
    durum_yolu.write_text(
        json.dumps({
            "son_basarili": "2026-12-07T01:00:00Z",
            "son_deneme": "2026-12-08T01:00:00Z",
            "sonuc": "hata",
            "uzak_hedef": True,
        }),
        encoding="utf-8",
    )

    cevap = oturumlu.get("/api/yedek/durum")
    assert cevap.status_code == 200
    assert cevap.json() == {
        "durum": "hata",
        "son_basarili": "2026-12-07T01:00:00Z",
        "son_deneme": "2026-12-08T01:00:00Z",
        "uzak_hedef": True,
    }


def test_yedek_durumu_bozuk_veya_sembolik_baglanti_bilinmiyor(oturumlu, app, tmp_path):
    durum_yolu = app.state.ayarlar.veri_dizini / "yedek-durumu.json"
    durum_yolu.write_text("{bozuk", encoding="utf-8")
    assert oturumlu.get("/api/yedek/durum").json() == {"durum": "bilinmiyor"}

    durum_yolu.unlink()
    dis_dosya = tmp_path / "gizli.json"
    dis_dosya.write_text('{"sonuc":"basarili"}', encoding="utf-8")
    durum_yolu.symlink_to(dis_dosya)
    assert oturumlu.get("/api/yedek/durum").json() == {"durum": "bilinmiyor"}
