import asyncio
import json
from datetime import UTC, datetime
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi.testclient import TestClient

from beyin.harness import Adaptor, HarnessHatasi, Kota, KotaPenceresi, Olay, Tur
from beyin.harness.opencode import model_listesi
from beyin.main import create_app

from test_sohbet_cekirdegi import baglan, duzenek, istekler, kadar, mesaj, sohbet_ac

SIFIRLANMA = 2_000_000_000


@pytest.mark.parametrize("yedek_durumu", ["bagli", "yok", "bagli_degil", "hata", "zaman_asimi"])
def test_beyin_durumunda_yedek_baglanti(duzenek, monkeypatch, yedek_durumu):
    app, client, _, _ = duzenek
    harness = app.state.sohbetler.harness
    yedek = Mock(spec=Adaptor)
    yedek.bagli_mi.return_value = yedek_durumu == "bagli"
    yedek.kota_durumu.return_value = Kota(haftalik=KotaPenceresi(74, SIFIRLANMA))
    monkeypatch.setitem(harness.adaptorler, "opencode", yedek)
    if yedek_durumu == "yok":
        monkeypatch.setattr(harness, "yedek", None)
    elif yedek_durumu == "hata":
        yedek.bagli_mi.side_effect = HarnessHatasi("Yedeğe ulaşılamadı.")
    elif yedek_durumu == "zaman_asimi":
        async def bekle():
            await asyncio.Event().wait()

        yedek.bagli_mi.side_effect = bekle
        monkeypatch.setattr("beyin.harness.yonetim.YEDEK_DURUM_SURESI", 0)

    yanit = client.get("/api/beyin/durum")

    assert yanit.status_code == 200
    durum = yanit.json()
    assert durum.pop("yedek") == (None if yedek_durumu == "yok" else {
        "harness": "opencode",
        "bagli": yedek_durumu == "bagli",
        "kota": {
            "bes_saatlik": None,
            "haftalik": {"kalan_yuzde": 74, "sifirlanma_zamani": SIFIRLANMA}
            if yedek_durumu == "bagli" else None,
        },
    })
    assert durum == {
        "harness": "codex",
        "bagli": True,
        "kota": {
            "bes_saatlik": {"kalan_yuzde": 62, "sifirlanma_zamani": SIFIRLANMA},
            "haftalik": {"kalan_yuzde": 83, "sifirlanma_zamani": 2_000_010_000},
        },
    }
    if yedek_durumu == "yok":
        yedek.bagli_mi.assert_not_awaited()
    if yedek_durumu != "bagli":
        yedek.kota_durumu.assert_not_awaited()


def _opencode(duzenek, monkeypatch):
    app, *_ = duzenek
    yonetici = app.state.sohbetler.harness
    monkeypatch.setattr(yonetici.opencode, "adres", "http://opencode.invalid")
    monkeypatch.setattr(yonetici.opencode, "modeller", model_listesi("opencode-go/step-5#high"))
    katalog = [{
        "providerID": "opencode-go", "id": "step-5", "modelID": "step-5", "name": "Step 5",
        "family": "step", "enabled": True, "status": "active", "capabilities": {"tools": True},
        "variants": [{"id": "high", "settings": {}}, {"id": "low", "settings": {}}],
    }]
    monkeypatch.setattr(yonetici.opencode, "_model_kayitlari", AsyncMock(return_value=katalog))
    adaptor = Mock(spec=Adaptor)
    adaptor.bagli_mi.return_value = True
    adaptor.kota_durumu.return_value = Kota(haftalik=KotaPenceresi(8, SIFIRLANMA))
    adaptor.oturum_ac.return_value = "opencode-oturumu"
    adaptor.oturum_surdur.return_value = "opencode-oturumu"
    tur = Mock(spec=Tur)

    async def akis():
        yield Olay("kota", kota=Kota(haftalik=KotaPenceresi(7, SIFIRLANMA)))
        yield Olay("tur_bitti", "OpenCode yanıtı.", "tamamlandi")

    tur.akisi_dinle.side_effect = akis
    adaptor.mesaj_gonder.return_value = tur
    monkeypatch.setitem(yonetici.adaptorler, "opencode", adaptor)
    return adaptor


@pytest.mark.parametrize("kip", ["dusuk-kota", "bagli-degil"])
def test_codex_otomatik_gecis_yapmaz(duzenek, monkeypatch, kip):
    _, client, iz, kayip = duzenek
    opencode = _opencode(duzenek, monkeypatch)
    kayip.with_name(f"{kayip.name}-{kip}").touch()
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        bitis, olaylar = kadar(ws, "tur_bitti", mesaj(client, yol, "Soru")["tur_id"])
    assert client.get(yol).json()["harness"] == "codex"
    opencode.bagli_mi.assert_not_awaited()
    opencode.mesaj_gonder.assert_not_awaited()
    if kip == "dusuk-kota":
        assert bitis["durum"] == "tamamlandi"
        assert len(istekler(iz, "turn/start")) == 1
        kota_olaylari = [o for o in olaylar if o["tur"] == "kota"]
        assert [o["metin"] for o in kota_olaylari] == ["ChatGPT kotası azaldı."] * 2
        assert kota_olaylari[0]["kota"]["haftalik"]["kalan_yuzde"] == 8
    else:
        assert bitis["durum"] == "hata" and bitis["metin"] == "ChatGPT bağlantısı hazır değil."
        assert not istekler(iz, "turn/start")
        assert all(o["tur"] != "tur_basladi" for o in olaylar)


@pytest.mark.parametrize("pencere,sifir,son", [
    ("primary", (2025, 12, 9), " Bugün 14:30'da yenilenecek."),
    ("secondary", (2025, 12, 12), " 12 Aralık Cuma 14:30'da yenilenecek."),
    ("secondary", None, ""),
])
def test_yuzde_sifirda_tur_baslamadan_kota_doldu(duzenek, monkeypatch, pencere, sifir, son):
    _, client, iz, kayip = duzenek
    opencode = _opencode(duzenek, monkeypatch)
    zaman = int(datetime(2025, 12, 9, 8, tzinfo=UTC).timestamp())
    yenilenme = int(datetime(*sifir, 11, 30, tzinfo=UTC).timestamp()) if sifir else None
    monkeypatch.setattr("beyin.sohbet.servis.simdi", lambda: zaman)
    kayip.with_name(kayip.name + "-dolu-kota").write_text(json.dumps([pencere, yenilenme]))
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        kayit = mesaj(client, yol, "Soru")
        bitis, olaylar = kadar(ws, "tur_bitti", kayit["tur_id"])
    assert bitis["durum"] == "hata" and bitis["metin"] == "ChatGPT kotası doldu." + son
    assert olaylar[-2] == {"tur": "kota_doldu", "tur_id": kayit["tur_id"],
                          "harness": "codex", "yenilenme": yenilenme}
    assert all(o["tur"] != "tur_basladi" for o in olaylar)
    assert not istekler(iz, "turn/start")
    opencode.bagli_mi.assert_not_awaited()


@pytest.mark.parametrize("kip", ["başlangıç", "bildirim", "terminal", "yenilenme"])
def test_codex_kota_siniri_hatasi(duzenek, monkeypatch, kip):
    _, client, iz, _ = duzenek
    opencode = _opencode(duzenek, monkeypatch)
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        kayit = mesaj(client, yol, f"Kota hatası {kip}")
        bitis, olaylar = kadar(ws, "tur_bitti", kayit["tur_id"])
    yenilenme = 2_000_000_002 if kip == "yenilenme" else None
    assert olaylar[-2] == {"tur": "kota_doldu", "tur_id": kayit["tur_id"],
                          "harness": "codex", "yenilenme": yenilenme}
    assert bitis["durum"] == "hata"
    assert bitis["metin"].startswith("ChatGPT kotası doldu.")
    assert ("yenilenecek" in bitis["metin"]) == (yenilenme is not None)
    assert len(istekler(iz, "turn/start")) == 1
    opencode.bagli_mi.assert_not_awaited()


def test_elle_baglanti_degisimi_yeni_oturum_ve_secilen_kota(duzenek, monkeypatch):
    _, client, iz, _ = duzenek
    opencode = _opencode(duzenek, monkeypatch)
    yol = sohbet_ac(client)
    assert client.patch(yol, json={"model": "gpt-6.2-astra", "effort": "max"}).is_success
    with baglan(client, yol) as ws:
        assert kadar(ws, "tur_bitti", mesaj(client, yol, "İlk soru")["tur_id"])[0]["durum"] == "tamamlandi"
        assert client.patch(yol, json={"harness": "opencode", "model": "opencode-go/step-5",
                                      "effort": "high"}).is_success
        ilk, olaylar = kadar(ws, "tur_bitti", mesaj(client, yol, "İkinci soru")["tur_id"])
        assert ilk["metin"] == "OpenCode yanıtı."
        kotalar = [o for o in olaylar if o["tur"] == "kota"]
        assert [o["metin"] for o in kotalar] == ["OpenCode kotası azaldı."] * 2
        assert [o["kota"]["haftalik"]["kalan_yuzde"] for o in kotalar] == [8, 7]
        assert client.get(yol).json()["thread_harness"] == "opencode"
        assert client.patch(yol, json={"effort": "low"}).is_success
        kadar(ws, "tur_bitti", mesaj(client, yol, "Üçüncü soru")["tur_id"])
        assert len(istekler(iz, "turn/start")) == 1

        donus = client.patch(yol, json={"harness": "codex"}).json()
        assert donus["model"] is None and donus["effort"] is None
        kadar(ws, "tur_bitti", mesaj(client, yol, "Dönüş sorusu")["tur_id"])
    assert opencode.oturum_ac.await_count == 1
    assert "İlk soru" in opencode.oturum_ac.call_args.args[0]
    assert opencode.oturum_ac.call_args.kwargs == {"model": "opencode-go/step-5", "effort": "high"}
    opencode.oturum_surdur.assert_awaited_once_with("opencode-oturumu", model="opencode-go/step-5", effort="low")
    opencode.mesaj_gonder.assert_awaited_with("opencode-oturumu", "Üçüncü soru",
                                             model="opencode-go/step-5", effort="low")
    assert not istekler(iz, "thread/resume")
    ilk, donus = istekler(iz, "thread/start")
    assert "OpenCode yanıtı." in donus["params"]["developerInstructions"]
    assert client.get(yol).json()["thread_harness"] == "codex"


@pytest.mark.parametrize("dolu", [False, True])
def test_secilen_opencode_hazir_degilse_veya_doluysa_codexe_gecmez(duzenek, monkeypatch, dolu):
    _, client, iz, _ = duzenek
    opencode = _opencode(duzenek, monkeypatch)
    opencode.bagli_mi.return_value = dolu
    opencode.kota_durumu.return_value = Kota(bes_saatlik=KotaPenceresi(0, None))
    yol = sohbet_ac(client, harness="opencode")
    with baglan(client, yol) as ws:
        kayit = mesaj(client, yol, "Soru")
        bitis, olaylar = kadar(ws, "tur_bitti", kayit["tur_id"])
    assert bitis["durum"] == "hata"
    assert bitis["metin"] == ("OpenCode kotası doldu." if dolu else "OpenCode bağlantısı hazır değil.")
    if dolu:
        assert olaylar[-2] == {"tur": "kota_doldu", "tur_id": kayit["tur_id"],
                              "harness": "opencode", "yenilenme": None}
    assert not istekler(iz, "turn/start")
    opencode.mesaj_gonder.assert_not_awaited()


def test_harness_ve_katalog_dogrulamasi(duzenek, monkeypatch):
    _, client, _, _ = duzenek
    genel = "/api/sohbetler"
    proje = "/api/projeler/osmanli/sohbetler"
    for yol in (genel, proje):
        cevap = client.post(yol, json={"ad": "Sohbet", "harness": "opencode"})
        assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_model"
        assert client.post(yol, json={"ad": "Varsayılan"}).json()["harness"] == "codex"
    _opencode(duzenek, monkeypatch)
    for yol in (genel, proje):
        for alan in ({"harness": "claude"}, {"harness": "opencode", "model": "gpt-6.2-astra"},
                     {"harness": "codex", "model": "opencode-go/step-5"}, {"harness": "opencode", "effort": "max"}):
            cevap = client.post(yol, json={"ad": "Sohbet", **alan})
            assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_model"
        cevap = client.post(yol, json={"ad": "Sohbet", "harness": "opencode", "effort": "high"})
        assert cevap.status_code == 201 and cevap.json()["harness"] == "opencode"
        detay = f"{genel}/{cevap.json()['id']}"
        hatali = client.patch(detay, json={"harness": "codex", "model": "opencode-go/step-5"})
        assert hatali.status_code == 422 and hatali.json()["hata"] == "gecersiz_model"
        assert client.get(detay).json() == cevap.json()


def test_beyin_ayarlari_kalici_ve_opencode_yapilandirmasi_gerekli(duzenek, monkeypatch):
    app, client, _, _ = duzenek
    yol = "/api/beyin/ayarlar"
    assert client.get(yol).json() == {"arka_plan": "codex"}
    assert client.get("/api/beyin/modeller").json()["opencode"] is None
    red = client.put(yol, json={"arka_plan": "opencode"})
    assert red.status_code == 422 and red.json()["hata"] == "gecersiz_ayar"
    assert client.put(yol, json={"arka_plan": "claude"}).status_code == 422
    _opencode(duzenek, monkeypatch)
    katalog = client.get("/api/beyin/modeller").json()["opencode"]
    assert katalog == {
        "bagli": True, "varsayilan": {"model": "opencode-go/step-5", "effort": "high"},
        "modeller": [{"id": "opencode-go/step-5", "ad": "Step 5", "effortlar": ["high", "low"]}],
    }
    assert client.put(yol, json={"arka_plan": "opencode"}).json() == {"arka_plan": "opencode"}

    yeni = create_app(app.state.ayarlar)
    with TestClient(yeni, base_url=app.state.ayarlar.origin, headers={"X-Beyin": "1"}) as yeni_client:
        assert yeni_client.get(yol).status_code == 401
        assert yeni_client.put(yol, json={"arka_plan": "codex"}).status_code == 401
        yeni_client.cookies.update(client.cookies)
        assert yeni_client.get(yol).json() == {"arka_plan": "opencode"}
        assert yeni_client.put(yol, json={"arka_plan": "codex"}).json() == {"arka_plan": "codex"}
    assert client.get(yol).json() == {"arka_plan": "codex"}
