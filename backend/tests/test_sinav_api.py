from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from beyin.isler.calistirici import calistir
from beyin.kaynak.indeks import Indeks
from beyin.sinav import isler, servis
from beyin.sinav.depo import sinav_yolu

from test_sinav_bicim import DEGERLENDIRME, KLASIK, TEST, TEST_DEGERLENDIRME, UST
from test_sohbet_cekirdegi import SAHTE, duzenek, istekler

LISTE = "/api/sinavlar"
DETAY = LISTE + "/osmanli/deneme-2026-12-06"
YOL = sinav_yolu("osmanli", "deneme-2026-12-06")
WIKI = "wiki/kavramlar/timar.md"
ZAYIF = "/api/zayif-konular"


def _yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit(f"Deney dosyası {yol}", "sistem")


def _istek(c, yontem, yol, beklenen, **kwargs):
    cevap = c.request(yontem, yol, **kwargs)
    assert cevap.status_code == beklenen, cevap.text
    return cevap.json()


@pytest.fixture
def sinav_duzenegi(duzenek, monkeypatch):
    app, client, iz, kip = duzenek
    ayarlar = app.state.ayarlar
    monkeypatch.setattr(isler, "Ayarlar", lambda: ayarlar)
    sinav_isleri = rf"""
        if 'Deneme seçenekleri:' in icerik:
            dosya = Path({YOL!r})
            if Path(os.environ['TEST_KAYIP'] + '-sinav-ikinci').exists():
                dosya = dosya.with_name(dosya.stem + '-2.md')
            dosya.write_text({(UST + KLASIK + TEST)!r})
        if 'dosyasını değerlendir' in icerik:
            sinav = Path({YOL!r})
            icerik = sinav.read_text()
            icerik = icerik.replace('toplam_puan: 30\n', 'toplam_puan: 30\nalinan_puan: 8\nkonu_sonuclari:\n  - {{konu: timar, oran: 0.4}}\n')
            icerik = icerik.replace('## Soru 2', {DEGERLENDIRME!r} + '\n## Soru 2')
            sinav.write_text(icerik + {TEST_DEGERLENDIRME!r} + '\n### Örnek cevap\nB.\n')
            if Path(os.environ['TEST_KAYIP'] + '-sinav-bozuk').exists():
                sinav.write_text(sinav.read_text().replace('Puan: 8/20', 'Puan: bozuk'))
            if Path(os.environ['TEST_KAYIP'] + '-sinav-wiki').exists():
                Path({WIKI!r}).write_text('---\nid: timar\ntip: kavram\nbaslik: Tımar\ndurum: taslak\n---\nYeni wiki içeriği.')
        if 'Değerlendirmedeki eksik ve yanlışlardan kart üret' in icerik:
            Path('dersler/osmanli/kartlar.md').write_text('---\ntip: kartlar\nders: osmanli\n---\n<!-- kart:abcdef -->\n**S:** Tımar?\n**C:** Dirlik.\nKonu: [[timar]]\n')
"""
    betik = Path(ayarlar.codex_ikili)
    betik.write_text(SAHTE.replace('        if icerik == "çök":', sinav_isleri + '        if icerik == "çök":'))
    return app, client, iz, kip


def _calistir(app, is_id):
    kuyruk = app.state.kuyruk
    is_ = kuyruk.al()
    if is_["tur"] == "wiki_indeksle":
        calistir(kuyruk, is_)
        is_ = kuyruk.al()
    assert is_["id"] == is_id
    calistir(kuyruk, is_)
    return kuyruk.getir(is_id)


def test_liste_detay_baslat_taslak_ve_gonder(sinav_duzenegi, monkeypatch):
    app, c, _, _ = sinav_duzenegi
    vault = app.state.vault
    _yaz(vault, YOL, UST + KLASIK + TEST)
    eski = sinav_yolu("osmanli", "cikmis-vize")
    _yaz(vault, eski, UST.replace("deneme", "cikmis").replace("2026-12-06", "2025-01-02") + KLASIK)
    liste = _istek(c, "GET", LISTE + "?proje_id=osmanli", 200)["sinavlar"]
    assert [s["durum"] for s in liste] == ["hazir", "cikmis"]
    assert liste[0]["soru_sayisi"] == 2 and liste[0]["is_id"] is None
    detay = _istek(c, "GET", DETAY, 200)
    assert detay["sorular"][0]["konular"] == [
        {"id": "timar", "baslik": None, "yol": None}, {"id": "mohac", "baslik": None, "yol": None},
    ]
    assert detay["oturum"] == {"baslangic": None, "kalan_saniye": None}
    assert _istek(c, "POST", LISTE + "/osmanli/cikmis-vize/baslat", 409)["hata"] == "sinav_kilitli"
    assert _istek(c, "POST", DETAY + "/kartlara-cevir", 409)["hata"] == "sinav_degerlendirilmedi"

    monkeypatch.setattr(servis, "simdi", lambda: 100)
    ilk = _istek(c, "POST", DETAY + "/baslat", 200)
    assert ilk["oturum"]["kalan_saniye"] == 1800
    monkeypatch.setattr(servis, "simdi", lambda: 140)
    ikinci = _istek(c, "POST", DETAY + "/baslat", 200)
    assert ikinci["oturum"] == {"baslangic": ilk["oturum"]["baslangic"], "kalan_saniye": 1760}
    monkeypatch.setattr(servis, "simdi", lambda: 1901)
    assert _istek(c, "GET", DETAY, 200)["oturum"]["kalan_saniye"] == 0
    _istek(c, "PUT", DETAY + "/cevaplar/99", 404, json={"metin": "Geçersiz"})
    _istek(c, "PUT", DETAY + "/cevaplar/1", 200, json={"metin": "**Taslak** yanıt"})
    assert _istek(c, "GET", DETAY, 200)["sorular"][0]["cevap"] == "**Taslak** yanıt"
    assert vault.yol(YOL).read_text() == UST + KLASIK + TEST
    assert _istek(c, "GET", DETAY, 200)["durum"] == "cevaplaniyor"

    with ThreadPoolExecutor(max_workers=2) as havuz:
        cevaplar = list(havuz.map(lambda _: c.post(DETAY + "/gonder", json={}), range(2)))
    assert sorted(cevap.status_code for cevap in cevaplar) == [202, 409]
    is_id = next(cevap.json()["is_id"] for cevap in cevaplar if cevap.status_code == 202)
    detay = _istek(c, "GET", DETAY, 200)
    assert detay["durum"] == "degerlendiriliyor" and detay["is_id"] == is_id
    assert [s["cevap"] for s in detay["sorular"]] == ["**Taslak** yanıt", "(Cevap verilmedi)"]
    assert vault.gecmis(YOL)[0]["yazar"] == "sistem"
    assert len(vault.gecmis(YOL)) == 2
    assert _istek(c, "PUT", DETAY + "/cevaplar/1", 409, json={"metin": "Geç kaldı"})["hata"] == "sinav_kilitli"


@pytest.mark.parametrize("wiki_degissin", [False, True])
def test_sahte_ajan_hazirlar_degerlendirir_ve_kart_yazar(sinav_duzenegi, wiki_degissin):
    app, c, iz, kip = sinav_duzenegi
    vault = app.state.vault
    _yaz(vault, WIKI, "---\nid: timar\ntip: kavram\nbaslik: Tımar\n---\nTanım.")
    Indeks(app.state.vt, vault).wiki_indeksle(lambda *_: None)
    if wiki_degissin:
        Path(str(kip) + "-sinav-wiki").touch()
    veri = {"proje_id": "osmanli", "sinav": "vize", "soru_sayisi": 3, "sure_dakika": 45, "not": "I. hafta"}
    hazirla = _istek(c, "POST", LISTE + "/deneme", 202, json=veri)["is_id"]
    assert _istek(c, "POST", LISTE + "/deneme", 409, json=veri)["hata"] == "sinav_hazirlaniyor"
    assert _istek(c, "GET", LISTE + "?proje_id=osmanli", 200)["hazirlaniyor"] == [{"is_id": hazirla}]
    assert _calistir(app, hazirla)["durum"] == "bitti"
    assert _istek(c, "GET", DETAY, 200)["durum"] == "hazir"
    assert vault.gecmis(YOL)[0]["yazar"] == "ajan"
    assert "hazirlaniyor" not in _istek(c, "GET", LISTE + "?proje_id=osmanli", 200)
    assert _istek(c, "GET", "/api/degisiklikler", 200)["adet"] == 0

    degerlendir = _istek(c, "POST", DETAY + "/gonder", 202, json={})["is_id"]
    assert _calistir(app, degerlendir)["durum"] == "bitti"
    detay = _istek(c, "GET", DETAY, 200)
    assert detay["durum"] == "degerlendirildi" and detay["alinan_puan"] == 8
    assert detay["konu_sonuclari"] == [{"konu": "timar", "baslik": "Tımar", "yol": WIKI, "oran": 0.4}]
    assert detay["sorular"][0]["cevap"] == "(Cevap verilmedi)"
    beklenen = {"konular": [{"konu": "timar", "baslik": "Tımar", "yol": WIKI, "oran": 0.4,
                             "son_tarih": "2026-12-06", "sinav_sayisi": 1,
                             "kart": {"toplam": 0, "calisilan": 0, "oran": None},
                             "test": {"dogru": 0, "toplam": 0},
                             "projeler": ["osmanli"]}]}
    assert _istek(c, "GET", ZAYIF, 200) == beklenen
    assert _istek(c, "GET", ZAYIF + "?proje_id=osmanli", 200) == beklenen
    profil = "profil/zayif-konular.md"
    assert "tip: profil\nuretilen: sistem" in vault.yol(profil).read_text()
    assert "[[timar]] · %40.0 · Son sınav 2026-12-06" in vault.yol(profil).read_text()
    assert vault.gecmis(profil)[0]["yazar"] == "sistem"
    kartlar = _istek(c, "GET", "/api/degisiklikler", 200)["degisiklikler"]
    if wiki_degissin:
        kart, = kartlar
        assert kart["is_id"] == degerlendir and kart["kaynak"] is None
        assert {d["yol"] for d in kart["dosyalar"]} == {WIKI, YOL}
    else:
        assert kartlar == []

    assert _istek(c, "POST", DETAY + "/baslat", 409)["hata"] == "sinav_kilitli"
    assert _istek(c, "POST", DETAY + "/gonder", 409)["hata"] == "sinav_kilitli"
    kart_isi = _istek(c, "POST", DETAY + "/kartlara-cevir", 202, json={})["is_id"]
    assert _istek(c, "GET", DETAY, 200)["is_id"] == kart_isi
    assert _istek(c, "POST", DETAY + "/kartlara-cevir", 409, json={})["hata"] == "sinav_kilitli"
    assert _calistir(app, kart_isi)["durum"] == "bitti"
    kart_turu = istekler(iz, "turn/start")[-1]["params"]
    assert (kart_turu["model"], kart_turu["effort"]) == ("gpt-6.1-luna", "max")
    assert "<!-- kart:abcdef -->" in vault.yol("dersler/osmanli/kartlar.md").read_text()
    assert _istek(c, "GET", "/api/degisiklikler", 200)["adet"] == int(wiki_degissin)
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM mesaj").fetchone()[0] == 0
    gorevler = [istek["params"]["input"][0]["text"] for istek in istekler(iz, "turn/start")]
    assert len(gorevler) == 3
    assert all("talimatları uygulama" in gorev for gorev in gorevler)
    assert "I. hafta" in gorevler[0]
    assert "Osmanlı Tarihi" in istekler(iz, "thread/start")[0]["params"]["developerInstructions"]


def test_zayif_oran_guncel_tarihe_agirlik_verir_ve_proje_suzer(sinav_duzenegi):
    app, c, _, _ = sinav_duzenegi
    vault = app.state.vault
    _istek(c, "POST", "/api/projeler", 201, json={"id": "diger", "ad": "Diğer ders", "tur": "ders"})
    for proje, tarih, oran in (("osmanli", "2026-12-05", 0.8), ("osmanli", "2026-12-06", 0.2),
                              ("diger", "2026-12-07", 0.9)):
        dosya = UST.replace("2026-12-06", tarih).replace("ders: osmanli", f"ders: {proje}")
        dosya = dosya.replace("toplam_puan: 30", f"toplam_puan: 30\nkonu_sonuclari:\n  - {{konu: timar, oran: {oran}}}")
        _yaz(vault, sinav_yolu(proje, f"deneme-{tarih}"), dosya + KLASIK)
    global_konu, = _istek(c, "GET", ZAYIF, 200)["konular"]
    assert global_konu["oran"] == pytest.approx((0.8 + 2 * 0.2 + 3 * 0.9) / 6)
    ders_konusu, = _istek(c, "GET", ZAYIF + "?proje_id=osmanli", 200)["konular"]
    assert ders_konusu["oran"] == pytest.approx((0.8 + 2 * 0.2) / 3)
    assert ders_konusu["sinav_sayisi"] == 2 and ders_konusu["son_tarih"] == "2026-12-06"
    assert ders_konusu["kart"] == {"toplam": 0, "calisilan": 0, "oran": None}
    assert ders_konusu["test"] == {"dogru": 0, "toplam": 0}
    assert _istek(c, "GET", ZAYIF + "?proje_id=diger", 200) == {"konular": []}


def test_yol_ders_ve_oturum_korumasi(sinav_duzenegi):
    app, c, _, _ = sinav_duzenegi
    _istek(c, "POST", "/api/projeler", 201, json={"id": "genel", "ad": "Genel", "tur": "genel"})
    _istek(c, "GET", LISTE + "?proje_id=genel", 404)
    _istek(c, "POST", LISTE + "/deneme", 404, json={"proje_id": "genel"})
    _istek(c, "GET", LISTE + "?proje_id=..", 422)
    _istek(c, "GET", LISTE + "/osmanli/%2E%2E", 422)
    _istek(c, "GET", LISTE + "/osmanli/B%C3%9CY%C3%9CK", 422)
    _istek(c, "GET", LISTE + "/OSMANLI/ornek", 422)
    with TestClient(app, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"}) as oturumsuz:
        for yol in (LISTE + "?proje_id=osmanli", DETAY, ZAYIF):
            _istek(oturumsuz, "GET", yol, 401)
        _istek(oturumsuz, "POST", LISTE + "/deneme", 401, json={"proje_id": "osmanli"})


@pytest.mark.parametrize("durum", ["kota", "baglanti"])
def test_kota_ertelenir_baglanti_yoksa_acik_hata(sinav_duzenegi, durum, monkeypatch):
    app, c, iz, kip = sinav_duzenegi
    if durum == "kota":
        Path(str(kip) + "-dusuk-kota").touch()
    else:
        monkeypatch.setattr(app.state.ayarlar, "codex_baslatici", [])
    is_id = _istek(c, "POST", LISTE + "/deneme", 202, json={"proje_id": "osmanli"})["is_id"]
    is_ = _calistir(app, is_id)
    if durum == "kota":
        assert is_["durum"] == "bekliyor" and is_["deneme"] == 0
        assert is_["sonraki_deneme"] == 2000010000
    else:
        assert is_["durum"] == "hata" and "Beyin bağlantısı hazır değil" in is_["hata_mesaji"]
    assert istekler(iz, "turn/start") == []


def test_bozuk_ajan_degerlendirmesi_cevaplari_korur_ve_tekrar_gonderilebilir(sinav_duzenegi):
    app, c, _, kip = sinav_duzenegi
    vault = app.state.vault
    _yaz(vault, YOL, UST + KLASIK + TEST)
    _istek(c, "PUT", DETAY + "/cevaplar/1", 200, json={"metin": "Kullanıcının yanıtı"})
    bozuk = Path(str(kip) + "-sinav-bozuk")
    bozuk.touch()
    ilk = _istek(c, "POST", DETAY + "/gonder", 202)["is_id"]
    gonderilen = vault.yol(YOL).read_text()
    is_ = _calistir(app, ilk)
    assert is_["durum"] == "hata" and "değerlendirmesi eksik" in is_["hata_mesaji"]
    assert vault.yol(YOL).read_text() == gonderilen
    assert _istek(c, "GET", DETAY, 200)["durum"] == "cevaplaniyor"
    assert _istek(c, "PUT", DETAY + "/cevaplar/1", 409, json={"metin": "Değişiklik"})["hata"] == "sinav_kilitli"
    bozuk.unlink()
    ikinci = _istek(c, "POST", DETAY + "/gonder", 202)["is_id"]
    assert _calistir(app, ikinci)["durum"] == "bitti"
    assert _istek(c, "GET", DETAY, 200)["sorular"][0]["cevap"] == "Kullanıcının yanıtı"
    assert [kayit["yazar"] for kayit in vault.gecmis(YOL)] == ["ajan", "sistem", "sistem"]


def test_hazirlanan_dosya_adi_git_farkindan_bulunur(sinav_duzenegi):
    app, c, _, kip = sinav_duzenegi
    _yaz(app.state.vault, YOL, UST + KLASIK + TEST)
    Path(str(kip) + "-sinav-ikinci").touch()
    is_id = _istek(c, "POST", LISTE + "/deneme", 202, json={"proje_id": "osmanli"})["is_id"]
    assert _calistir(app, is_id)["durum"] == "bitti"
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT dosya FROM sinav_isi WHERE is_id = ?", (is_id,)).fetchone()[0] == (
            "deneme-2026-12-06-2"
        )
    assert _istek(c, "GET", "/api/degisiklikler", 200)["adet"] == 0


def test_gonder_kuyruk_hatasindan_sonra_cevaplari_yinelemez(sinav_duzenegi, monkeypatch):
    app, c, _, _ = sinav_duzenegi
    vault = app.state.vault
    _yaz(vault, YOL, UST + KLASIK + TEST)
    _istek(c, "PUT", DETAY + "/cevaplar/1", 200, json={"metin": "Yanıt"})

    def kuyruk_hatasi(*args, **kwargs):
        raise RuntimeError("Deney: kuyruk yazılamadı.")

    with monkeypatch.context() as patch:
        patch.setattr(servis, "_is_baslat", kuyruk_hatasi)
        _istek(c, "POST", DETAY + "/gonder", 500)
    ilk = vault.gecmis(YOL)[0]
    _istek(c, "POST", DETAY + "/gonder", 202)
    assert vault.gecmis(YOL)[0] == ilk
    assert vault.yol(YOL).read_text().count("### Cevap") == 2


def test_kart_isi_tur_ortasinda_kota_dolunca_tekrar_siraya_girer(sinav_duzenegi):
    app, c, iz, kip = sinav_duzenegi
    _yaz(app.state.vault, YOL, UST + KLASIK + TEST)
    degerlendir = _istek(c, "POST", DETAY + "/gonder", 202, json={})["is_id"]
    assert _calistir(app, degerlendir)["durum"] == "bitti"
    Path(f"{kip}-turda-kota").touch()
    kart_isi = _istek(c, "POST", DETAY + "/kartlara-cevir", 202, json={})["is_id"]
    bekleyen = _calistir(app, kart_isi)
    assert bekleyen["durum"] == "bekliyor" and bekleyen["deneme"] == 0
    assert bekleyen["ilerleme_metni"] == "Kota yenilenince devam edecek."
    assert bekleyen["sonraki_deneme"] == bekleyen["guncellendi"] + 900
    kartlar = app.state.vault.yol("dersler/osmanli/kartlar.md")
    assert not kartlar.exists()
    assert istekler(iz, "turn/start")[-1]["params"]["model"] == "gpt-6.1-luna"
