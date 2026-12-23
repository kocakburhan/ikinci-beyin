import asyncio
import base64
import json
from pathlib import Path

import httpx
import pytest

from beyin.ayarlar import Ayarlar
from beyin.harness import HarnessHatasi, Kota, KotaDoldu, KotaPenceresi, Olay, OturumBulunamadi
from beyin.harness.codex import BAGLANTI_HATASI, ISLEM_HATASI
from beyin.harness.opencode import OpenCode, model_listesi
from beyin.harness.yonetim import HarnessYoneticisi

OTURUM = "ses_sahte"
YOL = f"/api/session/{OTURUM}"
MODEL = {"providerID": "opencode-go", "id": "kimi-k3"}
AUTH = "Basic " + base64.b64encode(b"opencode:sahte-parola").decode()


def model_kaydi(id, aile, ad, *effortlar, **alanlar):
    return {
        "providerID": "opencode-go", "id": id, "modelID": id, "name": ad, "family": aile,
        "enabled": True, "status": "active", "capabilities": {"tools": True},
        "variants": [{"id": effort, "settings": {}} for effort in effortlar], **alanlar,
    }


class SahteOpenCode:
    adres = "http://opencode.invalid"

    def __init__(self):
        self.istekler = []
        self.oturum = None
        self.abone = False
        self.akis = asyncio.Queue()
        self.prompt = None
        self.senaryo = "yanit"
        self.kota = None
        self.modeller = [model_kaydi("kimi-k3", "kimi", "Kimi K3")]
        self.baglam_reddedilsin = False

    def olay(self, tur, session_id=OTURUM, **veri):
        self.akis.put_nowait({"type": tur, "data": {"sessionID": session_id, **veri}})

    def yanitla(self):
        self.olay("session.inbox.delivered", inboxID=self.prompt["id"])
        self.olay("session.text.delta", "ses_baska", assistantMessageID="msg_baska", ordinal=0, delta="Başka sohbet")
        self.olay("session.step.started", assistantMessageID="msg_adim")
        self.olay("session.text.delta", assistantMessageID="msg_adim", ordinal=0, delta="Önceki adım.")
        for i, (ad, girdi) in enumerate([
            ("write", {"path": "/vault/wiki/kavramlar/timar.md"}),
            ("edit", {"path": "wiki/kavramlar/dirlik.md"}),
            ("write", {"path": "/etc/ozel.md"}),
            ("edit", {"path": "wiki/../gizli.md"}),
            ("write", {"path": "wiki/.agents/kurallar.md"}),
            ("read", {"path": "/vault/profil/_alan.md"}),
            ("shell", {"command": "gizli komut"}),
            ("grep", {"pattern": "gizli arama"}),
        ]):
            self.olay("session.tool.input.started", assistantMessageID="msg_adim", id=str(i), name=ad)
            self.olay("session.tool.called", assistantMessageID="msg_adim", id=str(i), input=girdi, executed=False)
        self.olay("session.step.started", assistantMessageID="msg_son")
        self.olay("session.text.delta", assistantMessageID="msg_son", ordinal=0, delta="Son ")
        self.olay("session.text.delta", assistantMessageID="msg_son", ordinal=0, delta="yanıt")
        self.olay("session.text.ended", assistantMessageID="msg_son", ordinal=0, text="Son yanıt")
        self.olay("session.execution.succeeded")


    def bagla(self, ajan):
        if ajan.ayarli:
            ajan.istemci = httpx.AsyncClient(
                base_url=self.adres, auth=("opencode", ajan.parola),
                transport=httpx.MockTransport(self.istegi_isle),
            )
        return ajan

    async def istegi_isle(self, istek):
        yol = istek.url.path
        girdi = json.loads(istek.content) if istek.content else None
        self.istekler.append((istek.method, istek.url.raw_path.decode(), girdi))
        if istek.headers.get("Authorization") != AUTH:
            return httpx.Response(401)
        elif yol == "/api/event":
            return httpx.Response(200, headers={"Content-Type": "text/event-stream"},
                                  stream=SahteAkis(self))
        elif yol == "/api/model":
            assert istek.url.params.get("location[directory]") == "/vault"
            if self.modeller is None:
                return httpx.Response(503)
            else:
                return httpx.Response(200, json={"data": self.modeller})
        elif yol == "/api/experimental/usage/limits":
            return httpx.Response(200, json={"data": self.kota})
        elif istek.method == "POST" and yol == "/api/session":
            self.oturum = {"id": OTURUM, "location": girdi["location"], "model": girdi["model"]}
            return httpx.Response(200, json={"data": self.oturum})
        elif istek.method == "PUT" and yol == f"/api/experimental/session/{OTURUM}/instructions/entries/baglam":
            return httpx.Response(413 if self.baglam_reddedilsin else 204)
        elif istek.method == "DELETE" and yol == YOL:
            self.oturum = None
            return httpx.Response(204)
        elif self.oturum is None and yol.startswith("/api/session/"):
            return httpx.Response(404, json={"_tag": "SessionNotFoundError", "message": "private detail"})
        elif istek.method == "GET" and yol == YOL:
            return httpx.Response(200, json={"data": self.oturum})
        elif yol == f"{YOL}/model":
            self.oturum["model"] = girdi["model"]
            return httpx.Response(204)
        elif yol == f"{YOL}/prompt":
            assert self.abone
            self.prompt = girdi
            if self.senaryo == "429":
                return httpx.Response(429, json={"message": "Too many requests"})
            if self.senaryo == "yanit":
                self.yanitla()
            elif self.senaryo != "kuyruk":
                self.olay("session.inbox.delivered", inboxID=girdi["id"])
                self.olay("session.step.started", assistantMessageID="msg_son")
                self.olay("session.text.delta", assistantMessageID="msg_son", ordinal=0, delta="Yarım")
                if self.senaryo == "hata":
                    self.olay("session.execution.failed", error={"message": "Gizli ayrıntı"})
                if self.senaryo == "503":
                    self.olay("session.execution.failed", error={
                        "type": "provider.internal",
                        "message": "server_error: Upstream request failed: Endpoint is unavailable."})
                if self.senaryo == "sinir":
                    self.olay("session.execution.failed",
                              error={"message": "Daily request limit reached for muse-ember-1.1-free"})
                if self.senaryo == "baglanti":
                    self.akis.put_nowait(None)
            return httpx.Response(200, json={"data": {"id": girdi["id"]}})
        elif yol.startswith(f"{YOL}/inbox/") and istek.method == "DELETE":
            if self.senaryo == "kuyruk":
                self.olay("session.inbox.cancelled", inboxID=self.prompt["id"])
            return httpx.Response(204)
        elif yol == f"{YOL}/interrupt":
            assert istek.url.params.get("resume") == "false"
            kesildi = self.senaryo == "kesme"
            if kesildi:
                self.olay("session.execution.interrupted", reason="user")
            return httpx.Response(200, json={"interrupted": kesildi})
        elif yol == f"{YOL}/message/msg_son":
            return httpx.Response(200, json={"data": {"type": "assistant", "id": "msg_son", "content": [
                {"type": "reasoning", "text": "İç düşünce"},
                {"type": "text", "text": "Sunucudaki tam yanıt.\nDURUM: KISMİ"},
            ]}})
        else:
            return httpx.Response(404, json={"_tag": "BilinmeyenYol"})


class SahteAkis(httpx.AsyncByteStream):
    def __init__(self, sunucu):
        self.sunucu = sunucu

    async def __aiter__(self):
        self.sunucu.abone = True
        yield b': heartbeat\r\ndata: {"type":"server.connected",\r\ndata: "data":{}}\r\n\r\n'
        while (olay := await self.sunucu.akis.get()) is not None:
            yield f"data: {json.dumps(olay, ensure_ascii=False)}\n\n".encode()

    async def aclose(self):
        self.sunucu.abone = False


@pytest.fixture
def sunucu():
    return SahteOpenCode()


def adaptor(sunucu, *, model="opencode-go/kimi-k3", parola="sahte-parola"):
    return sunucu.bagla(OpenCode(sunucu.adres, model, parola, Path("/vault")))


def test_oturum_acilir_baglam_saklanir_ve_model_degistirilebilir(sunucu):
    async def senaryo():
        ayarlar = Ayarlar(opencode_adresi=sunucu.adres, opencode_model="opencode-go/kimi-k3",
                          opencode_parola="sahte-parola")
        ajan = sunucu.bagla(HarnessYoneticisi(ayarlar).adaptorler["opencode"])
        await ajan.baslat()
        try:
            assert await ajan.bagli_mi()
            thread_id = await ajan.oturum_ac("Çalışma bağlamı")
            assert thread_id == OTURUM
            assert await ajan.oturum_surdur(thread_id) == thread_id
            assert ("POST", f"{YOL}/model", {"model": MODEL}) not in sunucu.istekler
            sunucu.oturum["model"] = {**MODEL, "id": "eski-model"}
            assert await ajan.oturum_surdur(thread_id) == thread_id
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())
    assert ("POST", "/api/session", {
        "location": {"directory": "/vault"}, "model": MODEL, "permissions": [
            {"action": "edit", "resource": "*", "effect": "allow"},
            {"action": "shell", "resource": "*", "effect": "allow"},
        ],
    }) in sunucu.istekler
    assert ("PUT", f"/api/experimental/session/{OTURUM}/instructions/entries/baglam",
            {"value": "Çalışma bağlamı"}) in sunucu.istekler
    assert ("POST", f"{YOL}/model", {"model": MODEL}) in sunucu.istekler
    assert not any(yol.endswith("/prompt") for _, yol, _ in sunucu.istekler)


def test_baglam_saklanamazsa_yarim_oturum_temizlenir(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            with pytest.raises(HarnessHatasi, match=ISLEM_HATASI):
                await ajan.oturum_ac("Bağlam")
        finally:
            await ajan.kapat()

    sunucu.baglam_reddedilsin = True
    asyncio.run(senaryo())
    assert sunucu.oturum is None
    assert sunucu.istekler[-1] == ("DELETE", YOL, None)


def test_mesaj_akisi_arac_etiketleri_ve_son_asistan_metni(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            thread_id = await ajan.oturum_ac("Bağlam")
            tur = await ajan.mesaj_gonder(thread_id, "Notu düzenle")
            with pytest.raises(HarnessHatasi, match="bir cevap hazırlanıyor"):
                await ajan.mesaj_gonder(thread_id, "İkinci istek")
            try:
                return [olay async for olay in tur.akisi_dinle()]
            finally:
                await tur.kapat()
        finally:
            await ajan.kapat()

    olaylar = asyncio.run(senaryo())
    assert sunucu.prompt["text"] == "Notu düzenle"
    assert sunucu.prompt["id"].startswith("msg_")
    assert [o.metin for o in olaylar if o.tur == "metin_parcasi"] == ["Önceki adım.", "Son ", "yanıt"]
    assert [o.metin for o in olaylar if o.tur == "arac_adimi"] == [
        "Yazıyor: Ansiklopedi · Timar", "Yazıyor: Ansiklopedi · Dirlik", "Dosyaları güncelliyor",
        "Dosyaları güncelliyor", "Dosyaları güncelliyor",
        "Dosyalara bakıyor", "Notlarını inceliyor", "Notlarında arıyor",
    ]
    assert olaylar[-1] == Olay("tur_bitti", "Sunucudaki tam yanıt.\nDURUM: KISMİ", "tamamlandi")
    assert not any("/interrupt" in yol for _, yol, _ in sunucu.istekler)


@pytest.mark.parametrize(("senaryo_adi", "beklenen"), [
    ("kesme", [Olay("metin_parcasi", "Yarım"), Olay("tur_bitti", "Yarım", "kesildi")]),
    ("kuyruk", [Olay("tur_bitti", "", "kesildi")]),
    ("hata", [Olay("metin_parcasi", "Yarım"), Olay("hata", ISLEM_HATASI), Olay("tur_bitti", "Yarım", "hata")]),
    ("baglanti", [Olay("metin_parcasi", "Yarım"), Olay("hata", BAGLANTI_HATASI), Olay("tur_bitti", durum="hata")]),
])
def test_kesme_ve_hatalar(sunucu, senaryo_adi, beklenen):
    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            tur = await ajan.mesaj_gonder(await ajan.oturum_ac(""), "Başla")
            try:
                if senaryo_adi in {"kesme", "kuyruk"}:
                    await tur.durdur()
                return [olay async for olay in tur.akisi_dinle()]
            finally:
                await tur.kapat()
        finally:
            await ajan.kapat()

    sunucu.senaryo = senaryo_adi
    assert asyncio.run(senaryo()) == beklenen
    if senaryo_adi == "kesme":
        assert ("POST", f"{YOL}/interrupt?resume=false", None) in sunucu.istekler
    if senaryo_adi in {"kesme", "kuyruk", "baglanti"}:
        assert ("DELETE", f"{YOL}/inbox/{sunucu.prompt['id']}", None) in sunucu.istekler


def test_bulunamayan_oturum(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            with pytest.raises(OturumBulunamadi, match="oturumu bulunamadı"):
                await ajan.oturum_surdur(OTURUM)
            with pytest.raises(OturumBulunamadi, match="oturumu bulunamadı"):
                await ajan.mesaj_gonder(OTURUM, "Merhaba")
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_yanlis_parola_baglanti_hatasi_verir(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu, parola="yanlış")
        await ajan.baslat()
        try:
            assert not await ajan.bagli_mi()
            with pytest.raises(HarnessHatasi, match=BAGLANTI_HATASI):
                await ajan.oturum_ac("Bağlam")
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_model_bosken_sunucuya_istek_gitmez(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu, model="")
        await ajan.baslat()
        assert not await ajan.bagli_mi()
        assert await ajan.kota_durumu() == Kota()
        with pytest.raises(HarnessHatasi, match="henüz bağlı değil"):
            await ajan.oturum_ac("Bağlam")
        await ajan.kapat()

    asyncio.run(senaryo())
    assert sunucu.istekler == []


def test_kota_yanitindan_kalan_yuzde_ve_saniye_okunur(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            assert await ajan.kota_durumu() == Kota()
            sunucu.kota = {"go": {
                "rolling": {"percent": 93, "limited": False, "resetsAt": 1800000010500},
                "weekly": {"percent": 25, "limited": False, "resetsAt": 1800000100000},
            }}
            assert await ajan.kota_durumu() == Kota(
                KotaPenceresi(7, 1800000010), KotaPenceresi(75, 1800000100),
            )
            sunucu.kota = {"go": {"rolling": {"percent": 100}}}
            assert await ajan.kota_durumu() == Kota(bes_saatlik=KotaPenceresi(0, None))
            sunucu.kota["go"]["rolling"]["percent"] = 99.9
            assert await ajan.kota_durumu() == Kota(bes_saatlik=KotaPenceresi(1, None))
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_model_listesi_seviye_ve_yedek_okur():
    assert model_listesi(" opencode-go/muse#xhigh , opencode-go/deepseek#max,baska/model ") == [
        {"providerID": "opencode-go", "id": "muse", "variant": "xhigh"},
        {"providerID": "opencode-go", "id": "deepseek", "variant": "max"},
    ]
    assert model_listesi("opencode-go/kimi-k3") == [{"providerID": "opencode-go", "id": "kimi-k3"}]
    assert model_listesi("") == []


def test_ana_model_hata_verince_sonraki_mesaj_yedek_modelle_gider(sunucu):
    ana = {"providerID": "opencode-go", "id": "kimi-k3", "variant": "xhigh"}
    yedek = {"providerID": "opencode-go", "id": "yedek-model", "variant": "max"}

    async def tur_calistir(ajan, thread_id):
        tur = await ajan.mesaj_gonder(thread_id, "Başla")
        try:
            return [olay async for olay in tur.akisi_dinle()][-1].durum
        finally:
            await tur.kapat()

    async def senaryo():
        ajan = adaptor(sunucu, model="opencode-go/kimi-k3#xhigh, opencode-go/yedek-model#max")
        await ajan.baslat()
        try:
            assert await ajan.bagli_mi()
            thread_id = await ajan.oturum_ac("")
            assert sunucu.oturum["model"] == ana
            sunucu.senaryo = "hata"
            assert await tur_calistir(ajan, thread_id) == "hata"
            assert ajan.model == yedek
            sunucu.senaryo = "yanit"
            assert await tur_calistir(ajan, thread_id) == "tamamlandi"
            assert sunucu.oturum["model"] == yedek
            ajan.dinlenen.clear()
            await ajan.oturum_surdur(thread_id)
            assert sunucu.oturum["model"] == ana
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_model_katalogu_suzme_surume_gore_secim_ve_onbellek(sunucu, monkeypatch):
    zaman = 100
    monkeypatch.setattr("beyin.harness.opencode.monotonic", lambda: zaman)
    sunucu.modeller = [
        model_kaydi("muse-spark-1.3-contributor", "muse", "Muse Spark 1.3 Contributor", "minimal", "xhigh"),
        model_kaydi("muse-spark-1.2", "muse", "Muse Spark 1.2"),
        model_kaydi("step-5.9", "step", "Step 5.9"),
        model_kaydi("step-5.10", "step", "Step 5.10", status="beta"),
        model_kaydi("alpha-1", "alpha", "Alpha"),
        model_kaydi("gpt-99", "gpt", "GPT"),
        model_kaydi("claude-99", "claude-sonnet", "Claude"),
        model_kaydi("step-99-free", "step", "Free Step"),
        model_kaydi("step-98", "step", "Disabled", enabled=False),
        model_kaydi("step-97", "step", "Deprecated", status="deprecated"),
        model_kaydi("step-96", "step", "No Tools", capabilities={"tools": False}),
        model_kaydi("step-95", "step", "Other Provider", providerID="baska"),
    ]
    model = "opencode-go/muse-spark-1.3-contributor#xhigh,opencode-go/step-5.10"
    beklenen = {
        "modeller": [
            {"id": "opencode-go/muse-spark-1.3-contributor",
             "ad": "Muse Spark 1.3 Contributor", "effortlar": ["minimal", "xhigh"]},
            {"id": "opencode-go/alpha-1", "ad": "Alpha", "effortlar": []},
            {"id": "opencode-go/step-5.10", "ad": "Step 5.10", "effortlar": []},
        ],
        "varsayilan": {"model": "opencode-go/muse-spark-1.3-contributor", "effort": "xhigh"},
    }

    async def senaryo():
        nonlocal zaman
        ajan = adaptor(sunucu, model=model)
        await ajan.baslat()
        try:
            assert await ajan.katalog(durumla=True) == dict(beklenen, bagli=True)
            zaman += 3599
            assert await ajan.katalog() == beklenen
            assert sum(yol.startswith("/api/model") for _, yol, _ in sunucu.istekler) == 1
            sunucu.modeller = None
            zaman += 1
            assert await ajan.katalog(durumla=True) == dict(beklenen, bagli=False)
        finally:
            await ajan.kapat()

        ajan = adaptor(sunucu, model=model)
        await ajan.baslat()
        try:
            assert await ajan.katalog(durumla=True) == {
                "modeller": [
                    {"id": "opencode-go/muse-spark-1.3-contributor",
                     "ad": "muse-spark-1.3-contributor", "effortlar": ["xhigh"]},
                    {"id": "opencode-go/step-5.10", "ad": "step-5.10", "effortlar": []},
                ],
                "varsayilan": beklenen["varsayilan"],
                "bagli": False,
            }
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_secilen_model_ve_variant_oturuma_uygulanir_ve_dinlendirilmez(sunucu):
    async def senaryo():
        ajan = adaptor(sunucu, model="opencode-go/kimi-k3#xhigh,opencode-go/step-5")
        await ajan.baslat()
        try:
            thread_id = await ajan.oturum_ac("Bağlam", model="opencode-go/step-5", effort="low")
            assert sunucu.oturum["model"] == {"providerID": "opencode-go", "id": "step-5", "variant": "low"}
            await ajan.oturum_surdur(thread_id, model="opencode-go/step-5", effort="high")
            assert sunucu.oturum["model"]["variant"] == "high"
            sunucu.senaryo = "hata"
            tur = await ajan.mesaj_gonder(thread_id, "Soru", model="opencode-go/kimi-k3", effort="xhigh")
            try:
                assert [olay async for olay in tur.akisi_dinle()][-1].durum == "hata"
            finally:
                await tur.kapat()
            assert sunucu.oturum["model"] == {**MODEL, "variant": "xhigh"}
            assert ajan.dinlenen == {}
            await ajan.oturum_surdur(thread_id, model="opencode-go/step-5")
            assert sunucu.oturum["model"] == {"providerID": "opencode-go", "id": "step-5"}
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())
    assert ("POST", f"{YOL}/model", {"model": {"providerID": "opencode-go", "id": "step-5", "variant": "high"}}) in sunucu.istekler
    assert ("POST", f"{YOL}/model", {"model": {**MODEL, "variant": "xhigh"}}) in sunucu.istekler


def test_opencode_basarisiz_turda_yuzde_sifiri_algilar(sunucu):
    sunucu.senaryo = "hata"
    sunucu.kota = {"go": {
        "rolling": {"percent": 100, "resetsAt": 2_000_000_000_000},
        "weekly": {"percent": 10, "resetsAt": 2_000_010_000_000},
    }}

    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            tur = await ajan.mesaj_gonder(await ajan.oturum_ac(""), "Soru")
            try:
                with pytest.raises(KotaDoldu) as hata:
                    async for _ in tur.akisi_dinle():
                        pass
                assert hata.value.kota.bes_saatlik == KotaPenceresi(0, 2_000_000_000)
            finally:
                await tur.kapat()
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_arka_plan_modeli_isler_arasinda_dinlenir(tmp_path, sunucu):
    ayarlar = Ayarlar(
        veri_dizini=tmp_path, opencode_adresi=sunucu.adres, opencode_parola="sahte-parola",
        opencode_model="opencode-go/kimi-k3,opencode-go/step-5",
    )

    async def senaryo():
        ilk = HarnessYoneticisi(ayarlar)
        ilk_ajan = sunucu.bagla(ilk.opencode)
        sunucu.senaryo = "hata"
        try:
            secim = await ilk.arka_plan_modeli("mekanik", ilk_ajan)
            thread_id = await ilk_ajan.oturum_ac("", **secim)
            tur = await ilk_ajan.mesaj_gonder(thread_id, "Soru", **secim)
            try:
                assert [olay async for olay in tur.akisi_dinle()][-1].durum == "hata"
            finally:
                await tur.kapat()
        finally:
            await ilk.kapat()

        sonraki = HarnessYoneticisi(ayarlar)
        sonraki_ajan = sunucu.bagla(sonraki.opencode)
        try:
            secim = await sonraki.arka_plan_modeli("mekanik", sonraki_ajan)
            await sonraki_ajan.oturum_ac("", **secim)
            assert sunucu.oturum["model"]["id"] == "step-5"
            await sonraki_ajan.oturum_ac("", **sonraki_ajan.sohbet_ayarlari(None, None))
            assert sunucu.oturum["model"]["id"] == "kimi-k3"
        finally:
            await sonraki.kapat()

    asyncio.run(senaryo())


def test_katalog_aile_alani_olmayan_kaydi_kendi_ailesi_sayar():
    from beyin.harness.opencode import _katalogu_sec

    ailesiz = model_kaydi("step-5", None, "Step 5")
    del ailesiz["family"]
    katalog = _katalogu_sec(
        [ailesiz, model_kaydi("glm-5.3", "glm", "GLM-5.3", "low"), model_kaydi("glm-5.4", "glm", "GLM-5.4", "low")],
        "opencode-go/glm-5.4",
    )
    assert [model["id"] for model in katalog] == ["opencode-go/glm-5.4", "opencode-go/step-5"]


def test_ucretsiz_model_gunluk_sinirinda_kota_doldu_sayilir(sunucu, monkeypatch):
    import beyin.harness.opencode as opencode_modulu

    monkeypatch.setattr(opencode_modulu.time, "time", lambda: 1_000_000)

    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            sunucu.senaryo = "sinir"
            tur = await ajan.mesaj_gonder(await ajan.oturum_ac(""), "Soru")
            try:
                with pytest.raises(KotaDoldu) as hata:
                    async for _ in tur.akisi_dinle():
                        pass
                assert hata.value.kota.bes_saatlik == KotaPenceresi(0, 1_003_600)
            finally:
                await tur.kapat()
            sunucu.senaryo = "429"
            with pytest.raises(KotaDoldu):
                await ajan.mesaj_gonder(await ajan.oturum_ac(""), "Soru")
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())


def test_arka_plan_opencode_modeli_ayardan_okunur(tmp_path, sunucu):
    ayarlar = Ayarlar(
        veri_dizini=tmp_path, opencode_adresi=sunucu.adres, opencode_parola="sahte-parola",
        opencode_model="opencode-go/kimi-k3", opencode_arka_plan_modeli="opencode-go/muse-ember-1.1-free",
    )

    async def senaryo():
        yonetici = HarnessYoneticisi(ayarlar)
        ajan = sunucu.bagla(yonetici.opencode)
        try:
            for is_turu in ("mekanik", "wiki"):
                assert await yonetici.arka_plan_modeli(is_turu, ajan) == {
                    "model": "opencode-go/muse-ember-1.1-free", "effort": "max"}
            secim = await yonetici.arka_plan_modeli("mekanik", ajan)
            await ajan.oturum_ac("", **secim)
            assert sunucu.oturum["model"] == {"providerID": "opencode-go", "id": "muse-ember-1.1-free",
                                              "variant": "max"}
            # Sohbetin varsayılan modeli değişmez.
            await ajan.oturum_ac("", **ajan.sohbet_ayarlari(None, None))
            assert sunucu.oturum["model"]["id"] == "kimi-k3"
        finally:
            await yonetici.kapat()

    asyncio.run(senaryo())


def test_sse_satirlari_yalnizca_satir_sonunda_bolunur():
    from beyin.harness.opencode import _sse

    olay = {"type": "session.tool.called", "data": {"metin": "ayırıcı sonra\u0085ve\x1csonra"}}
    govde = ("data: " + json.dumps(olay, ensure_ascii=False) + "\r\n\r\n: kalp\n\ndata: {\"a\":\r\n"
             "data: 1}\r\r").encode()

    class Akis(httpx.AsyncByteStream):
        async def __aiter__(self):
            for i in range(0, len(govde), 7):  # parçalar satır sonlarını ve çok baytlı karakterleri böler
                yield govde[i:i + 7]

    async def senaryo():
        yanit = httpx.Response(200, stream=Akis(), headers={"Content-Type": "text/event-stream; charset=utf-8"})
        return [o async for o in _sse(yanit)]

    assert asyncio.run(senaryo()) == [olay, {"a": 1}]


def test_arka_planda_gecici_saglayici_hatasi_bekletir_sohbette_hata_kalir(sunucu, monkeypatch):
    import beyin.harness.opencode as opencode_modulu

    monkeypatch.setattr(opencode_modulu.time, "time", lambda: 1_000_000)
    sunucu.senaryo = "503"

    async def tur_sonu(ajan):
        tur = await ajan.mesaj_gonder(await ajan.oturum_ac(""), "Soru")
        try:
            return [olay async for olay in tur.akisi_dinle()]
        finally:
            await tur.kapat()

    async def senaryo():
        ajan = adaptor(sunucu)
        await ajan.baslat()
        try:
            olaylar = await tur_sonu(ajan)  # sohbet: hemen hata
            assert olaylar[-1].durum == "hata"
            ajan.gecici_hatada_bekle = True
            with pytest.raises(KotaDoldu) as hata:
                await tur_sonu(ajan)
            assert hata.value.kota.bes_saatlik == KotaPenceresi(0, 1_000_030)
            assert hata.value.metin == opencode_modulu.GECICI_METIN
        finally:
            await ajan.kapat()

    asyncio.run(senaryo())
