from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from beyin import isler
from beyin.isler import calistirici


def test_atomik_alma_ilerleme_ve_api(oturumlu, app):
    kuyruk = app.state.kuyruk
    id = kuyruk.ekle("aktar", {"dosya": "özel"})
    bar = Barrier(8)

    def al(_):
        bar.wait()
        return kuyruk.al()

    with ThreadPoolExecutor(max_workers=8) as calisanlar:
        alinanlar = [is_ for is_ in calisanlar.map(al, range(8)) if is_]
    assert len(alinanlar) == 1
    assert alinanlar[0]["yuk"] == {"dosya": "özel"}
    assert kuyruk.ilerleme(id, 1, 46, "Okunuyor")
    cevap = oturumlu.get("/api/isler?durum=calisiyor").json()[0]
    assert cevap["ilerleme"] == 46
    assert cevap["ilerleme_metni"] == "Okunuyor"
    assert "yuk" not in cevap
    assert kuyruk.bitir(id, 1)
    assert oturumlu.get(f"/api/isler/{id}").json()["durum"] == "bitti"
    assert oturumlu.get("/api/isler?durum=calisiyor").json() == []
    assert oturumlu.get("/api/isler/998").status_code == 404


def test_yeniden_deneme_ve_kayip_isleyici(istemci, app, monkeypatch):
    saat = [100]
    monkeypatch.setattr(isler, "simdi", lambda: saat[0])
    kuyruk = isler.IsKuyrugu(app.state.vt, kira_suresi=10)
    id = kuyruk.ekle("test", {}, en_fazla_deneme=3)
    assert kuyruk.al()["deneme"] == 1
    assert kuyruk.hata(id, 1, "Tekrar deneyin.")
    assert kuyruk.getir(id)["sonraki_deneme"] == 130
    assert kuyruk.al() is None
    saat[0] = 130
    assert kuyruk.al()["deneme"] == 2
    saat[0] = 140
    assert not kuyruk.bitir(id, 2)
    assert kuyruk.al() is None
    assert kuyruk.getir(id)["sonraki_deneme"] == 200
    saat[0] = 200
    assert kuyruk.al()["deneme"] == 3
    assert not kuyruk.ilerleme(id, 2, 100)
    assert not kuyruk.hata(id, 2, "Eski işçi")
    saat[0] = 210
    assert kuyruk.al() is None
    assert kuyruk.getir(id)["durum"] == "hata"
    assert kuyruk.getir(id)["bitti"] == 210
    assert "süresi" in kuyruk.getir(id)["hata_mesaji"]


def test_calisan_kaydi_ve_gizli_hata_metni(istemci, app, monkeypatch, caplog):
    kuyruk = app.state.kuyruk
    monkeypatch.setattr(isler, "ISLEYICILER", {})
    monkeypatch.setattr(calistirici, "ISLEYICILER", isler.ISLEYICILER)

    @isler.isleyici("tamamla")
    def tamamla(yuk, ilerleme):
        assert yuk["adet"] == 5
        ilerleme(50, "İşleniyor")

    @isler.isleyici("basarisiz")
    def basarisiz(yuk, ilerleme):
        raise RuntimeError(yuk["gizli"])

    iyi = kuyruk.ekle("tamamla", {"adet": 5})
    kotu = kuyruk.ekle("basarisiz", {"gizli": "gizli-deneme-degeri"}, en_fazla_deneme=1)
    calistirici.calistir(kuyruk, kuyruk.al())
    calistirici.calistir(kuyruk, kuyruk.al())
    assert kuyruk.getir(iyi)["ilerleme"] == 100
    assert kuyruk.getir(kotu)["hata_mesaji"] == "İş tamamlanamadı."
    assert "gizli-deneme-degeri" not in caplog.text
    assert '"olay": "is_basarisiz"' in caplog.text


def test_erteleme_kendi_aciklamasini_yazar(istemci, app, monkeypatch):
    kuyruk = app.state.kuyruk
    monkeypatch.setattr(isler, "ISLEYICILER", {})
    monkeypatch.setattr(calistirici, "ISLEYICILER", isler.ISLEYICILER)

    @isler.isleyici("bekle")
    def bekle(yuk, ilerleme):
        raise isler.IsErtelendi(isler.simdi() + 300, "Model şu an yanıt vermiyor.")

    id = kuyruk.ekle("bekle", {})
    calistirici.calistir(kuyruk, kuyruk.al())
    is_ = kuyruk.getir(id)
    assert is_["durum"] == "bekliyor" and is_["deneme"] == 0
    assert is_["ilerleme_metni"] == "Model şu an yanıt vermiyor."
