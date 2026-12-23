import asyncio
import json

from beyin import isler
from beyin.ayarlar import Ayarlar
from beyin.harness.yonetim import HarnessYoneticisi, model_adi
from beyin.isler import CALISTIRAN_KAYDI, calistirici


def test_model_adi():
    assert model_adi("opencode-go/muse-ember-1.1-free") == "Muse Ember 1.1"
    assert model_adi("gpt-6-luna") == "GPT-6 Luna"


def test_arka_plan_isleri_kim_yaptigiyla_listelenir(oturumlu, app, monkeypatch):
    kuyruk, vt = app.state.kuyruk, app.state.vt
    monkeypatch.setattr(isler, "ISLEYICILER", {})
    monkeypatch.setattr(calistirici, "ISLEYICILER", isler.ISLEYICILER)

    @isler.isleyici("ajan_kaynak_isle")
    def isle(yuk, ilerleme):
        isler.calistirani_bildir({"baglanti": "opencode", "baglanti_adi": "OpenCode",
                                  "model": "opencode-go/muse-ember-1.1-free",
                                  "model_adi": "Muse Ember 1.1", "effort": "max"})
        ilerleme(40, "Ansiklopedi sayfaları güncelleniyor")

    biten = kuyruk.ekle("ajan_kaynak_isle", {"citekey": "hale2012", "yeniden_isleme": True})
    sirada = kuyruk.ekle("kaynak_yeniden_oku", {"citekey": "yok2020", "zorla": True})
    arastirma = kuyruk.ekle("atlas_arastir", {})
    assert kuyruk.al()["id"] == biten  # kaynak zinciri önce
    # al() işi zaten başlattı; aynı işi çalıştırıcıyla bitir.
    with vt.baglan() as db:
        is_ = dict(db.execute("SELECT * FROM is_kuyrugu WHERE id = ?", (biten,)).fetchone())
    calistirici.calistir(kuyruk, dict(is_, yuk=json.loads(is_["yuk"])))
    assert CALISTIRAN_KAYDI.get() is None

    yanit = oturumlu.get("/api/isler/arka-plan")
    assert yanit.status_code == 200, yanit.text
    veri = yanit.json()
    assert veri["sayilar"]["siradaki"] == 2 and veri["sayilar"]["son_24_saat_biten"] == 1
    assert veri["suren"] == []
    assert [k["id"] for k in veri["siradaki"]] == [sirada, arastirma]
    assert veri["siradaki"][0]["ad"] == "Kaynağı yeniden okuma"
    assert veri["siradaki"][0]["ayrinti"] == "Baştan okuma"
    assert veri["siradaki"][0]["konu"] == "yok2020"
    assert veri["siradaki"][1]["yapay_zeka"] is True
    son = veri["biten"][0]
    assert son["id"] == biten and son["ad"] == "Kaynak işleme" and son["ayrinti"] == "Baştan işleme"
    assert son["calistiran"]["model_adi"] == "Muse Ember 1.1" and son["calistiran"]["effort"] == "max"
    assert veri["arka_plan"]["baglanti"] == "codex" and veri["arka_plan"]["model_adi"] == "GPT-6 Luna"
    assert oturumlu.get("/api/isler").status_code == 200


def test_arka_plan_isleri_oturum_ister(istemci):
    assert istemci.get("/api/isler/arka-plan").status_code == 401


def test_yonetici_opencode_arka_plan_modelini_bildirir(tmp_path):
    ayarlar = Ayarlar(veri_dizini=tmp_path, opencode_adresi="http://opencode.invalid",
                      opencode_parola="p", opencode_model="opencode-go/kimi-k3",
                      opencode_arka_plan_modeli="opencode-go/muse-ember-1.1-free")
    kayitlar = []

    async def senaryo():
        yonetici = HarnessYoneticisi(ayarlar)
        belirtec = CALISTIRAN_KAYDI.set(kayitlar.append)
        try:
            await yonetici.arka_plan_modeli("mekanik", yonetici.opencode)
        finally:
            CALISTIRAN_KAYDI.reset(belirtec)

    asyncio.run(senaryo())
    assert kayitlar == [{"baglanti": "opencode", "baglanti_adi": "OpenCode",
                         "model": "opencode-go/muse-ember-1.1-free", "model_adi": "Muse Ember 1.1",
                         "effort": "max"}]
