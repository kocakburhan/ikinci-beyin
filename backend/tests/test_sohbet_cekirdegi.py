import json
import sys
from time import monotonic, sleep

import pytest
from fastapi import WebSocketDisconnect
from fastapi.testclient import TestClient

from beyin.ayarlar import Ayarlar
from beyin.giris import eslestirme_kodu_uret
from beyin.main import create_app

SAHTE = r"""
import json
import os
import sys
import uuid
from pathlib import Path
from time import monotonic, sleep

assert sys.argv[1] == "app-server"
assert sys.argv[2:] == ["-c", "features.multi_agent_v2=true"]
ana_kasa = Path(os.environ["TEST_VAULT"])
assert (Path.cwd() == ana_kasa
        or Path.cwd() == ana_kasa.with_name(ana_kasa.name + "-sohbet")
        or Path.cwd().is_relative_to(ana_kasa.with_name(ana_kasa.name + "-arka-plan")))
iz = Path(os.environ["TEST_IZ"])
threadler = {}
turlar = {}
baslatildi = False

def gonder(veri):
    print(json.dumps(veri), flush=True)

def olay(yontem, **veri):
    gonder({"method": yontem, "params": veri})

def kota(yuzde, dakika, sifir):
    return {"usedPercent": yuzde, "windowDurationMins": dakika, "resetsAt": sifir}

def model(id, *effortlar, hidden=False):
    return {
        "id": id, "model": id, "hidden": hidden, "displayName": id.upper(),
        "description": f"Description for {id}", "defaultReasoningEffort": "medium",
        "isDefault": False,
        "supportedReasoningEfforts": [
            {"reasoningEffort": effort, "description": ""} for effort in effortlar
        ],
    }

for satir in sys.stdin:
    istek = json.loads(satir)
    assert "jsonrpc" not in istek
    with iz.open("a") as dosya:
        dosya.write(json.dumps({"pid": os.getpid(), **istek}) + "\n")
    yontem = istek.get("method")
    p = istek.get("params") or {}
    id = istek.get("id")
    if yontem is None:
        assert istek["error"]["code"] == -32601
        continue
    if yontem == "initialized":
        baslatildi = True
        continue
    assert baslatildi or yontem == "initialize"
    yanit = {}
    if yontem == "thread/start":
        assert p["cwd"] == str(Path.cwd())
        assert p["approvalPolicy"] == "never"
        assert p["sandbox"] == "danger-full-access"
        thread = str(uuid.uuid4())
        threadler[thread] = True
        yanit = {"thread": {"id": thread}}
    elif yontem == "thread/resume":
        thread = p["threadId"]
        if thread not in threadler or Path(os.environ["TEST_KAYIP"]).exists():
            gonder({"id": id, "error": {
                "code": -32600, "message": f"no rollout found for thread id {thread}",
            }})
            continue
        yanit = {"thread": {"id": thread}}
        if Path(os.environ["TEST_KAYIP"] + "-sonra").exists():
            del threadler[thread]
    elif yontem == "account/read":
        assert p["refreshToken"] is False
        hazir = not Path(os.environ["TEST_KAYIP"] + "-bagli-degil").exists()
        yanit = {"account": {"type": "chatgpt", "email": None, "planType": "plus"} if hazir else None}
    elif yontem == "account/rateLimits/read":
        dusuk = Path(os.environ["TEST_KAYIP"] + "-dusuk-kota").exists()
        dolu = Path(os.environ["TEST_KAYIP"] + "-dolu-kota")
        pencereler = {
            "limitId": "codex", "primary": kota(91 if dusuk else 38, 300, 2000000000),
            "secondary": kota(92 if dusuk else 17, 10080, 2000010000),
        }
        if dolu.exists():
            anahtar, sifir = json.loads(dolu.read_text())
            pencereler[anahtar].update(usedPercent=100, resetsAt=sifir)
        yanit = {"rateLimits": pencereler}
    elif yontem == "model/list":
        assert p["includeHidden"] is False
        if p["cursor"] == "ikinci":
            yanit = {"data": [
                model("gpt-6.2-sol", "medium", "high"),
                model("gpt-6.10-sol", "low", "medium", "high", "xhigh", "ultra"),
                model("gpt-7-sol", "medium", hidden=True),
                model("gpt-6.2-astra", "medium", "max"),
            ], "nextCursor": None}
        else:
            assert p["cursor"] is None
            yanit = {"data": [
                model("gpt-6-luna", "medium"),
                model("gpt-6.1-luna", "medium", "high", "xhigh", "max", "ultra"),
                model("gpt-99-other", "medium"),
            ], "nextCursor": "ikinci"}
    elif yontem == "turn/start":
        thread = p["threadId"]
        if thread not in threadler:
            gonder({"id": id, "error": {"code": -32600, "message": f"thread not found: {thread}"}})
            continue
        tur = str(uuid.uuid4())
        turlar[tur] = thread
        i = p["input"][0]
        assert i["type"] == "text" and i["text_elements"] == []
        icerik = i["text"]
        if icerik.startswith("[Not:"):
            icerik = icerik.split("\n\n", 1)[-1]
        kaynak_raporu = None
        kaynak_durumu = "completed"
        gorseller = p["input"][1:]
        assert all(g["type"] == "image" and g["url"].startswith("data:image/") and g["detail"] == "high"
                   for g in gorseller)
        if "gördüğünü metne dök" in icerik:
            assert len(gorseller) == 1
            okuma = Path(os.environ["TEST_KAYIP"] + "-okuma")
            kaynak_raporu = (okuma.read_text() if okuma.exists()
                             else "BAŞLIK: Defter-i Hakani\n---\nOkunan Osmanlı metni.\n\n## Görselin anlatımı\nMühürlü belge.")
        if "slaytının görüntüsüdür" in icerik:
            assert len(gorseller) == 1
            kaynak_raporu = "-" if "Boş slayt" in icerik else "Haritada Osmanlı sınırları işaretli."
        if "içinde yer alan bir resimdir" in icerik:
            assert len(gorseller) == 1
            kaynak_raporu = "Gravürde Topkapı Sarayı."
        if "becerisini uygula" in icerik:
            citekey = icerik.split("`")[1]
            kaynak = Path("kaynaklar", citekey, "kaynak.md")
            kart = kaynak.read_text()
            assert "\nisleme: ozet\n" in kart
            mod = Path(os.environ["TEST_KAYIP"] + "-kaynak").read_text()
            if mod != "bos":
                kaynak.write_text(kart.replace("\nisleme: ozet\n", "\nisleme: tamamlandi\n")
                                  + "\nKaynağın özeti.\n")
                kaynak.with_name("metin.md").write_text("Ajanın değiştirmemesi gereken dosya.")
                wiki = Path("wiki/kavramlar/timar.md")
                wiki.parent.mkdir(parents=True, exist_ok=True)
                wiki.write_text(
                    f"---\nbaslik: Tımar\ndurum: taslak\n---\n[@{citekey}]\n"
                )
            beklet = Path(os.environ["TEST_KAYIP"] + "-kaynak-beklet")
            if beklet.exists():
                beklet.with_suffix(".yazildi").touch()
                son = monotonic() + 10
                while beklet.exists() and monotonic() < son:
                    sleep(0.01)
                assert not beklet.exists()
            if mod == "kismi":
                kaynak_raporu = "Özet yazıldı.\nDURUM: KISMİ"
            if mod == "hata":
                kaynak_durumu = "failed"
        if icerik == "çök":
            os._exit(2)
        if icerik == "yaz":
            Path("wiki/kavramlar").mkdir(parents=True, exist_ok=True)
            Path("profil").mkdir(parents=True, exist_ok=True)
            Path("wiki/kavramlar/yeni.md").write_text(
                "---\nbaslik: Yeni\ndurum: 'taslak' # açıklama\n---\n[@genel]\n"
            )
            with Path("wiki/kavramlar/eski.md").open("a") as dosya:
                dosya.write("Ek bilgi.\n")
            Path("profil/yeni.md").write_text("---\ndurum: taslak\n---\n")
        if icerik == "geri alınacak":
            Path("wiki/kavramlar").mkdir(parents=True, exist_ok=True)
            Path("wiki/kavramlar/silinecek.md").write_text("---\ndurum: taslak\n---\n")
        if icerik == "tımarı yaz":
            Path("wiki/kavramlar").mkdir(parents=True, exist_ok=True)
            Path("wiki/kavramlar/timar.md").write_text(
                "---\nbaslik: Tımar\ndurum: taslak\n---\nSohbetten kalan bilgi.\n"
            )
        if icerik == "Kota hatası başlangıç":
            hata = {"codexErrorInfo": "usageLimitExceeded", "message": "Gizli ayrıntı"}
            gonder({"id": id, "result": {"turn": {"id": tur, "status": "failed", "error": hata}}})
            continue
        # İlk bildirim, turn/start yanıtından önce gelebilir.
        olay("item/agentMessage/delta", threadId=thread, turnId=tur, itemId="yanit", delta="**İlk** ")
        gonder({"id": id, "result": {"turn": {"id": tur, "status": "inProgress"}}})
        olay("item/started", threadId=thread, turnId=tur,
             item={"id": "ara", "type": "commandExecution", "command": "GİZLİ",
                   "commandActions": [{"type": "search"}]})
        if icerik.startswith("Bağlam"):
            parca = {"totalTokens": 42, "inputTokens": 39, "outputTokens": 3,
                     "cachedInputTokens": 0, "reasoningOutputTokens": 1}
            for turn_id, pencere in (("eski-tur", 60), (tur, 100 if icerik == "Bağlam" else None)):
                olay("thread/tokenUsage/updated", threadId=thread, turnId=turn_id,
                     tokenUsage={"last": parca, "total": dict(parca, totalTokens=4200),
                                 "modelContextWindow": pencere})
            olay("item/started", threadId=thread, turnId=tur,
                 item={"id": "yardimci", "type": "collabAgentToolCall", "tool": "spawnAgent",
                       "status": "inProgress", "senderThreadId": thread,
                       "receiverThreadIds": [], "agentsStates": {}, "prompt": "Kronolojiyi kontrol et\nAyrıntılar"})
            etkinlik = {"id": "yardimci-2", "type": "subAgentActivity", "kind": "started",
                        "agentThreadId": "yardimci-oturum", "agentPath": "/root/Kaynak_taraması"}
            for yontem in ("item/started", "item/completed"):
                olay(yontem, threadId=thread, turnId=tur, item=etkinlik)
            olay("item/completed", threadId=thread, turnId=tur,
                 item=dict(etkinlik, id="yardimci-3", kind="completed"))
        if icerik.startswith("Kota hatası") or Path(os.environ["TEST_KAYIP"] + "-turda-kota").exists():
            hata = {"codexErrorInfo": "usageLimitExceeded", "message": "Gizli ayrıntı"}
            if icerik.endswith("bildirim"):
                olay("error", threadId=thread, turnId=tur, error=hata, willRetry=False)
                hata = None
            if icerik.endswith("yenilenme"):
                olay("account/rateLimits/updated", rateLimits={
                    "limitId": "codex", "primary": kota(100, 300, 2000000002),
                })
            olay("turn/completed", threadId=thread, turn={"id": tur, "status": "failed", "error": hata})
            continue
        if icerik == "bekle":
            continue
        if icerik == "onay iste":
            gonder({"id": "sunucu-1", "method": "item/commandExecution/requestApproval",
                    "params": {"threadId": thread, "turnId": tur}})
        olay("account/rateLimits/updated", rateLimits={
            "limitId": "codex", "primary": kota(91, 300, 2000000002),
        })
        olay("item/agentMessage/delta", threadId=thread, turnId=tur, itemId="yanit", delta="parça.")
        olay("item/completed", threadId=thread, turnId=tur,
             item={"type": "agentMessage", "id": "yanit",
                   "text": kaynak_raporu or "**İlk** parça.\n\nTam Markdown."})
        olay("turn/completed", threadId=thread, turn={"id": tur, "status": kaynak_durumu})
        continue
    elif yontem == "turn/interrupt":
        assert turlar[p["turnId"]] == p["threadId"]
        gonder({"id": id, "result": {}})
        olay("turn/completed", threadId=p["threadId"],
             turn={"id": p["turnId"], "status": "interrupted"})
        continue
    elif yontem != "initialize":
        raise AssertionError(yontem)
    gonder({"id": id, "result": yanit})
"""


@pytest.fixture
def duzenek(tmp_path):
    betik = tmp_path / "sahte.py"
    betik.write_text(SAHTE)
    iz = tmp_path / "istekler.jsonl"
    kayip = tmp_path / "kayip"
    vault = tmp_path / "vault"
    # Boş dizinler şablonun Git ağacında bulunmadığından örnekler onları kendileri oluşturur.
    ayarlar = Ayarlar(
        veri_dizini=tmp_path / "veri", vault_dizini=vault, ajan_vault_dizini=vault,
        codex_baslatici=[sys.executable], codex_ikili=str(betik),
        codex_ortam={"TEST_VAULT": str(vault), "TEST_IZ": str(iz), "TEST_KAYIP": str(kayip)},
    )
    app = create_app(ayarlar)
    with TestClient(app, base_url=ayarlar.origin, headers={"X-Beyin": "1"}) as client:
        for dizin in ("gunluk", "wiki/kavramlar", "profil", "kaynaklar"):
            (vault / dizin).mkdir(parents=True, exist_ok=True)
        kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
        assert client.post("/api/giris/eslestir", json={"kod": kod}).is_success
        assert client.post("/api/projeler", json={
            "id": "osmanli", "ad": "Osmanlı Tarihi", "tur": "ders",
        }).status_code == 201
        yield app, client, iz, kayip


def sohbet_ac(client, ad="Tımar", harness="codex"):
    cevap = client.post("/api/projeler/osmanli/sohbetler", json={"ad": ad, "harness": harness})
    assert cevap.status_code == 201
    return f"/api/sohbetler/{cevap.json()['id']}"


def baglan(client, yol):
    return client.websocket_connect("wss://beyin.example.com" + yol + "/akis")


def mesaj(client, yol, icerik):
    cevap = client.post(yol + "/mesajlar", json={"icerik": icerik})
    assert cevap.status_code == 202, cevap.text
    return cevap.json()


def kadar(ws, tur, tur_id=None):
    olaylar = []
    for _ in range(30):
        olay = ws.receive_json()
        olaylar.append(olay)
        if olay["tur"] == tur and (tur_id is None or olay["tur_id"] == tur_id):
            return olay, olaylar
    pytest.fail(f"{tur} gelmedi: {olaylar}")


def istekler(iz, yontem):
    return [i for satir in iz.read_text().splitlines()
            if (i := json.loads(satir)).get("method") == yontem]


def test_canli_akis_mesaj_kaydi_kota_ve_sunucu_istegini_reddetme(duzenek):
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        kayit = mesaj(client, yol, "onay iste")
        bitis, olaylar = kadar(ws, "tur_bitti", kayit["tur_id"])
    assert bitis["durum"] == "tamamlandi"
    assert bitis["metin"] == "**İlk** parça.\n\nTam Markdown."
    assert [o["metin"] for o in olaylar if o["tur"] == "metin_parcasi"] == ["**İlk** ", "parça."]
    assert [o["metin"] for o in olaylar if o["tur"] == "arac_adimi"] == ["Notlarında arıyor"]
    kotalar = [o for o in olaylar if o["tur"] == "kota"]
    assert kotalar[-1]["kota"]["bes_saatlik"]["kalan_yuzde"] == 9
    assert kotalar[-1]["kota"]["haftalik"]["kalan_yuzde"] == 83
    assert kotalar[-1]["metin"] == "ChatGPT kotası azaldı."
    durum = client.get("/api/beyin/durum").json()
    durum.pop("yedek")
    assert durum == {"harness": "codex", "bagli": True, "kota": {
        "bes_saatlik": {"kalan_yuzde": 62, "sifirlanma_zamani": 2000000000},
        "haftalik": {"kalan_yuzde": 83, "sifirlanma_zamani": 2000010000},
    }}
    assert istekler(iz, None)[-1]["error"]["code"] == -32601
    cevap = client.get(yol + "/mesajlar").json()["mesajlar"]
    assert [(m["rol"], m["icerik"]) for m in cevap] == [
        ("asistan", bitis["metin"]), ("kullanici", "onay iste"),
    ]
    assert cevap[0]["ek_veriler"]["adimlar"] == ["Notlarında arıyor"]
    with app.state.vt.baglan() as db:
        tur = db.execute("SELECT * FROM sohbet_turu").fetchone()
        assert tur["asistan_mesaj_id"] == bitis["mesaj_id"]
        assert tur["baslangic"] <= tur["bitis"]


@pytest.mark.parametrize("surdurdukten_sonra", [False, True])
def test_surdurme_thread_kaybi_ve_baglam(duzenek, surdurdukten_sonra):
    app, client, iz, kayip = duzenek
    yol = sohbet_ac(client)
    vault = app.state.vault
    vault.yol("gunluk/2026-12-07.md").write_text(
        "## 10:00 · Diğer proje\nGİZLİ-ÖZET\n## 11:30 · Osmanlı Tarihi\nTımarı çalıştık.\n"
    )
    for anahtar, alan in (("ornek2026", "osmanli"), ("baska2026", "baska")):
        klasor = vault.yol(f"kaynaklar/{anahtar}")
        klasor.mkdir()
        (klasor / "kaynak.md").write_text(f"---\nalanlar: [alan-{alan}]\n---\n")
        (klasor / "metin.md").write_text("<!-- s. 5 -->\nTımar örneği.\n")
    with baglan(client, yol) as ws:
        ilk = mesaj(client, yol, "Tımarı anlatır mısın?")
        kadar(ws, "tur_bitti", ilk["tur_id"])
        ikinci = mesaj(client, yol, "İlk örneği aç")
        kadar(ws, "tur_bitti", ikinci["tur_id"])
        isaret = kayip.with_name(kayip.name + "-sonra") if surdurdukten_sonra else kayip
        isaret.touch()
        ucuncu = mesaj(client, yol, "Tımar örneğini genişlet")
        kadar(ws, "tur_bitti", ucuncu["tur_id"])
    baslangiclar = istekler(iz, "thread/start")
    surdurmeler = istekler(iz, "thread/resume")
    assert len(baslangiclar) == len(surdurmeler) == 2
    assert surdurmeler[0]["params"]["threadId"] == surdurmeler[1]["params"]["threadId"]
    paket = baslangiclar[-1]["params"]["developerInstructions"]
    assert len(paket) <= 24000
    for beklenen in ("Aktif proje kartı", "Tımarı çalıştık.", "Tımarı anlatır mısın?",
                     "İlk örneği aç", "Tam Markdown.", "[@ornek2026]", "<!-- s. 5 -->"):
        assert beklenen in paket
    assert "GİZLİ-ÖZET" not in paket and "baska2026" not in paket


def test_baska_harnessa_ait_thread_surdurulmez(duzenek):
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    id = int(yol.rsplit("/", 1)[-1])
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "UPDATE sohbet SET harness_thread_id = 'onceki', thread_harness = 'claude' WHERE id = ?",
            (id,),
        )
        db.execute(
            "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'asistan', 'Eski cevap', 1)",
            (id,),
        )
    with baglan(client, yol) as ws:
        tur = mesaj(client, yol, "Devam edelim")
        assert kadar(ws, "tur_bitti", tur["tur_id"])[0]["durum"] == "tamamlandi"
    assert not istekler(iz, "thread/resume")
    assert "Eski cevap" in istekler(iz, "thread/start")[-1]["params"]["developerInstructions"]
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT thread_harness FROM sohbet WHERE id = ?", (id,)).fetchone()[0] == "codex"


def test_surec_cokerse_sonraki_tur_yeni_surecte(duzenek):
    _, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        ilk = mesaj(client, yol, "çök")
        assert kadar(ws, "tur_bitti", ilk["tur_id"])[0]["durum"] == "hata"
        ikinci = mesaj(client, yol, "devam")
        assert kadar(ws, "tur_bitti", ikinci["tur_id"])[0]["durum"] == "tamamlandi"
    pids = [i["pid"] for i in istekler(iz, "initialize")]
    assert len(pids) == len(set(pids)) == 2


def test_aktif_tur_409_durdurma_yeniden_baglanma_ve_sira(duzenek):
    _, client, iz, _ = duzenek
    yol, ikinci_yol, ucuncu_yol = [sohbet_ac(client, ad) for ad in ("İlk", "İkinci", "Üçüncü")]
    with baglan(client, yol) as ws:
        ilk = mesaj(client, yol, "bekle")
        assert kadar(ws, "metin_parcasi")[0]["metin"] == "**İlk** "
    assert client.post(yol + "/mesajlar", json={"icerik": "Bir daha"}).status_code == 409
    with baglan(client, yol) as ws, baglan(client, ikinci_yol) as sira, baglan(client, ucuncu_yol) as uc:
        assert kadar(ws, "tur_durumu")[0]["metin"] == "**İlk** "
        ikinci = mesaj(client, ikinci_yol, "bekle")
        ucuncu = mesaj(client, ucuncu_yol, "iptal edilecek")
        assert kadar(sira, "sirada", ikinci["tur_id"])[0]["metin"]
        assert kadar(uc, "sirada", ucuncu["tur_id"])[0]["metin"]
        assert len(istekler(iz, "turn/start")) == 1
        assert client.post(ucuncu_yol + "/durdur").status_code == 204
        assert kadar(uc, "tur_bitti", ucuncu["tur_id"])[0]["durum"] == "kesildi"
        assert client.post(yol + "/durdur").status_code == 204
        assert kadar(ws, "tur_bitti", ilk["tur_id"])[0]["durum"] == "kesildi"
        assert kadar(sira, "metin_parcasi", ikinci["tur_id"])[0]["metin"] == "**İlk** "
        assert client.post(ikinci_yol + "/durdur").status_code == 204
        assert kadar(sira, "tur_bitti", ikinci["tur_id"])[0]["durum"] == "kesildi"
    assert len(istekler(iz, "turn/start")) == len(istekler(iz, "turn/interrupt")) == 2


def test_websocket_oturumsuz_ve_yabanci_origin_reddedilir(duzenek):
    _, client, _, _ = duzenek
    yol = sohbet_ac(client)
    with pytest.raises(WebSocketDisconnect) as hata:
        with client.websocket_connect(f"wss://beyin.example.com{yol}/akis", headers={"cookie": ""}):
            pytest.fail("Oturum olmadan bağlantı açıldı")
    assert hata.value.code == 1008
    with pytest.raises(WebSocketDisconnect) as hata:
        with client.websocket_connect(
            f"wss://beyin.example.com{yol}/akis", headers={"Origin": "https://baska.example"},
        ):
            pytest.fail("Yabancı origin ile bağlantı açıldı")
    assert hata.value.code == 1008


def test_kart_onayi_yalniz_yeni_wiki_sayfasini_degistirir_ve_geri_alir(duzenek):
    app, client, _, _ = duzenek
    yol = sohbet_ac(client)
    vault = app.state.vault
    eski = vault.yol("wiki/kavramlar/eski.md")
    eski.write_text("---\ndurum: taslak\n---\nİlk metin.\n")
    with baglan(client, yol) as ws:
        tur = mesaj(client, yol, "yaz")
        kart = kadar(ws, "tur_bitti", tur["tur_id"])[0]["degisiklik"]
        assert kart["durum"] == "bekliyor"
        assert vault.gecmis(limit=2)[0]["yazar"] == "ajan"
        assert vault.gecmis(limit=2)[1]["yazar"] == "sistem"
        dosyalar = {d["yol"]: d for d in kart["dosyalar"]}
        assert dosyalar["wiki/kavramlar/yeni.md"]["yeni_sayfa"]
        assert dosyalar["wiki/kavramlar/eski.md"] == {
            "yol": "wiki/kavramlar/eski.md", "ekleme": 1, "silme": 0,
            "yeni": False, "yeni_sayfa": False, "baslik": None,
        }
        liste = client.get("/api/degisiklikler?durum=bekliyor").json()
        assert liste["adet"] == 1
        liste_karti = liste["degisiklikler"][0]
        assert liste_karti["sohbet_id"] and liste_karti["sohbet_adi"]
        assert {d["yol"] for d in liste_karti["dosyalar"]} == set(dosyalar)
        assert "diff" in liste_karti
        kart_yolu = f"/api/degisiklikler/{kart['commit']}"
        sonuc = client.post(kart_yolu + "/onayla")
        assert sonuc.status_code == 200, sonuc.text
        assert sonuc.json() == client.post(kart_yolu + "/onayla").json()
        assert vault.gecmis(limit=1)[0]["yazar"] == "sistem"
        assert "durum: 'onayli' # açıklama" in vault.yol("wiki/kavramlar/yeni.md").read_text()
        assert "durum: taslak" in eski.read_text()
        assert "durum: taslak" in vault.yol("profil/yeni.md").read_text()
        assert client.post(kart_yolu + "/geri-al").status_code == 409
        ek = client.get(yol + "/mesajlar").json()["mesajlar"][0]["ek_veriler"]
        assert ek["degisiklik"]["durum"] == "onaylandi"

        tur = mesaj(client, yol, "geri alınacak")
        kart = kadar(ws, "tur_bitti", tur["tur_id"])[0]["degisiklik"]
        kart_yolu = f"/api/degisiklikler/{kart['commit']}"
        sonuc = client.post(kart_yolu + "/geri-al")
        assert sonuc.status_code == 200, sonuc.text
        assert sonuc.json() == client.post(kart_yolu + "/geri-al").json()
        assert not vault.yol("wiki/kavramlar/silinecek.md").exists()
        assert client.get("/api/degisiklikler?durum=bekliyor").json()["adet"] == 0


def test_acilista_yarim_tur_kesildi_ve_dosyalar_kartta(duzenek):
    app, client, _, _ = duzenek
    yol = sohbet_ac(client)
    sohbet_id = int(yol.rsplit("/", 1)[-1])
    with app.state.vt.baglan(yaz=True) as db:
        mesaj_id = db.execute(
            "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'kullanici', 'Eski', 1)",
            (sohbet_id,),
        ).lastrowid
        tur_id = db.execute("""
            INSERT INTO sohbet_turu (sohbet_id, kullanici_mesaj_id, durum, olusturuldu, baslangic)
            VALUES (?, ?, 'suruyor', 1, 1)
        """, (sohbet_id, mesaj_id)).lastrowid
    kopya = app.state.sohbetler.kopya
    kopya.hazirla(tur_id)
    yarim = kopya.vault.yol("wiki/kavramlar/yarim.md")
    yarim.parent.mkdir(parents=True, exist_ok=True)
    yarim.write_text("---\ndurum: taslak\n---\n")
    app.state.vault.yol("wiki/kavramlar/kullanici.md").write_text("Kullanıcı notu.\n")
    # İkinci uygulama, önceki süreçten kalan veritabanı ve kasayı açıyor.
    ayarlar = app.state.ayarlar.model_copy(update={"codex_baslatici": []})
    yeni_app = create_app(ayarlar)
    with TestClient(yeni_app, base_url=ayarlar.origin, cookies=client.cookies) as yeni:
        with baglan(yeni, yol) as ws:
            olay, _ = kadar(ws, "tur_durumu", tur_id)
            assert olay["durum"] == "kesildi"
            assert olay["hata"]
        ek = yeni.get(yol + "/mesajlar").json()["mesajlar"][0]["ek_veriler"]
        assert ek["durum"] == "kesildi"
        assert [d["yol"] for d in ek["degisiklik"]["dosyalar"]] == ["wiki/kavramlar/yarim.md"]
        assert app.state.vault.yol("wiki/kavramlar/kullanici.md").read_text() == "Kullanıcı notu.\n"


def test_kart_karari_vaulttan_tekrar_uzlastirilir(duzenek):
    app, client, _, _ = duzenek
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        tur = mesaj(client, yol, "geri alınacak")
        kart = kadar(ws, "tur_bitti", tur["tur_id"])[0]["degisiklik"]
    commit = kart["commit"]
    # İlk geri alma Git'e ulaştı, fakat kartın DB işlemi yarıda kaldı.
    geri_alma_commiti = app.state.vault.geri_al(commit)
    sonuc = client.post(f"/api/degisiklikler/{commit}/geri-al")
    assert sonuc.status_code == 200
    assert sonuc.json()["islem_commit"] == geri_alma_commiti
    assert app.state.vault.gecmis(limit=1)[0]["commit"] == geri_alma_commiti
    assert client.get("/api/degisiklikler?durum=geri_alindi").json()["adet"] == 1


def test_durdurma_veritabani_yazari_kasayi_beklerken_calismaya_devam_eder(duzenek):
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        tur = mesaj(client, yol, "bekle")
        kadar(ws, "metin_parcasi", tur["tur_id"])
        with app.state.vt.baglan(yaz=True):
            assert client.post(yol + "/durdur", headers={"cookie": ""}).status_code == 401
            assert client.post(yol + "/durdur").status_code == 204
        assert kadar(ws, "tur_bitti", tur["tur_id"])[0]["durum"] == "kesildi"
    assert len(istekler(iz, "turn/interrupt")) == 1


def test_calisma_adimlari_tekillestirilir_sinirlanir_ve_yeniden_baglanmada_gelir(duzenek):
    from beyin.sohbet.servis import EN_FAZLA_ADIM, CanliTur

    app, client, _, _ = duzenek
    yol = sohbet_ac(client)
    servis = app.state.sohbetler
    sohbet_id = int(yol.rsplit("/", 1)[-1])

    tur = CanliTur(id=999, sohbet_id=sohbet_id, mesaj_id=1, durum="suruyor")
    tur.adim_ekle("Notlarında arıyor")
    tur.adim_ekle("Notlarında arıyor")
    tur.adim_ekle("   ")
    tur.adim_ekle(None)
    tur.adim_ekle("Dosyalara bakıyor")
    tur.adim_ekle("Notlarında arıyor")
    for i in range(EN_FAZLA_ADIM + 10):
        tur.adim_ekle(f"Adım {i}")

    assert len(tur.adimlar) == EN_FAZLA_ADIM
    assert tur.adimlar[:4] == [
        "Notlarında arıyor",
        "Dosyalara bakıyor",
        "Notlarında arıyor",
        "Adım 0",
    ]
    assert tur.adimlar[-1] == f"Adım {EN_FAZLA_ADIM - 4}"

    servis.aktif[sohbet_id] = tur
    try:
        with baglan(client, yol) as ws:
            durum_olayi, _ = kadar(ws, "tur_durumu", 999)
            assert durum_olayi["adimlar"] == tur.adimlar
    finally:
        servis.aktif.pop(sohbet_id, None)


def test_aktif_sohbet_silme_turu_durdurur_ve_kayitlari_kaldirir(duzenek):
    app, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    id = int(yol.rsplit("/", 1)[1])
    assert client.patch(yol, json={"ad": "Yeni başlık"}).json()["ad"] == "Yeni başlık"
    with baglan(client, yol) as ws:
        mesaj(client, yol, "bekle")
        kadar(ws, "metin_parcasi")
        assert client.delete(yol).status_code == 204
    assert len(istekler(iz, "turn/interrupt")) == 1
    assert client.get(yol).status_code == 404
    assert client.get(f"{yol}/mesajlar").status_code == 404
    with app.state.vt.baglan() as db:
        assert not db.execute("SELECT 1 FROM sohbet_turu WHERE sohbet_id = ?", (id,)).fetchone()
        assert not db.execute("SELECT 1 FROM mesaj WHERE sohbet_id = ?", (id,)).fetchone()


def test_genel_sohbet_silinebilir_takvim_sohbeti_korunur(duzenek):
    _, client, _, _ = duzenek
    genel = client.post("/api/sohbetler", json={"ad": "Genel"}).json()
    takvim = client.post("/api/takvim/sohbet").json()
    assert client.delete(f"/api/sohbetler/{genel['id']}").status_code == 204
    assert client.delete(f"/api/sohbetler/{takvim['id']}").status_code == 409
    assert client.get(f"/api/sohbetler/{takvim['id']}").is_success


def test_kasa_mesgulken_kart_karari_siraya_alinir_ve_sonra_uygulanir(duzenek):
    app, client, _, _ = duzenek
    yol = sohbet_ac(client)
    vault = app.state.vault
    with baglan(client, yol) as ws:
        tur = mesaj(client, yol, "yaz")
        kart = kadar(ws, "tur_bitti", tur["tur_id"])[0]["degisiklik"]
    kart_yolu = f"/api/degisiklikler/{kart['commit']}"
    with vault.kilit():
        # Başka bir iş kasayı tutarken istek bekletilmez.
        sonuc = client.post(kart_yolu + "/onayla")
        assert sonuc.status_code == 202, sonuc.text
        assert sonuc.json() == {"commit": kart["commit"], "durum": "bekliyor", "sirada": True, "istenen": "onaylandi"}
        sleep(0.3)
        assert client.get("/api/degisiklikler?durum=bekliyor").json()["adet"] == 1
    son = monotonic() + 5
    while client.get("/api/degisiklikler?durum=onaylandi").json()["adet"] != 1:
        assert monotonic() < son
        sleep(0.05)
    assert "durum: 'onayli'" in vault.yol("wiki/kavramlar/yeni.md").read_text()
    assert client.post(kart_yolu + "/onayla").status_code == 200


def test_canli_akis_istemci_yoklamasina_yanit_verir(duzenek):
    _, client, _, _ = duzenek
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        ws.send_text("ping")
        assert ws.receive_json() == {"tur": "pong"}
        ws.send_text("başka bir şey")
        ws.send_text("ping")
        assert ws.receive_json() == {"tur": "pong"}
