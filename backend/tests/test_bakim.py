import json
import subprocess
import sys
from datetime import date
from pathlib import Path
from time import monotonic, sleep

import pytest

from beyin.isler.calistirici import calistir
from beyin.kaynak.depo import markdown
from beyin.vault.arka_plan import kopya_koku
from beyin.wiki import bakim
from beyin.zamanlayici import kaydet

from test_sohbet_cekirdegi import SAHTE, duzenek, istekler


def _yaz(vault, yol, metin):
    hedef = vault.yol(yol)
    hedef.parent.mkdir(parents=True, exist_ok=True)
    hedef.write_text(metin, encoding="utf-8")


def _sayfa(vault, id, govde, **alanlar):
    ust = {
        "id": id, "tip": "kavram", "baslik": id, "esanlamlar": [], "etiketler": [],
        "durum": "taslak", "olusturan": "ai", "guncellendi": "2026-11-01",
        "tanim_kisa": "Kısa tanım.",
    }
    _yaz(vault, f"wiki/kavramlar/{id}.md", markdown(dict(ust, **alanlar), govde))


def test_on_tarama_butun_bulgu_turleri_ve_gercek_baglantilar(app):
    vault = app.state.vault
    vault.vault_hazirla()
    _sayfa(vault, "dirlik", """
# Başlık
İlk paragraf
ikinci satırda devam eder.

Genel bilgi. [@genel]

İki atıf. [@var2000, s. 5; @olmayan2010]

İlgili sayfalar [[sistem|Sistem]] ve [[kayip]] [@genel].
`[[kod]] [@kod2000]`

<!-- [[yorum]] [@yorum2000] -->
```md
[[ornek]] [@ornek2000]
```
""", baslik="DİRLİK", esanlamlar=["Dirlik", "Dirlîk", "Tımar"])
    _sayfa(vault, "sistem", "[@var2000]", baslik="Timar", guncellendi="2026-11-08")
    _yaz(vault, "wiki/kavramlar/eksik.md", "---\nid: eksik\n---\n")
    _yaz(vault, "kaynaklar/var2000/kaynak.md", "Kaynak.")
    adet, bulgular = bakim.on_tara(vault, date(2026, 12, 8))
    assert adet == 3
    assert {tur: len(liste) for tur, liste in bulgular.items()} == {
        "atifsiz_paragraf": 1, "bayat_taslak": 1, "eksik_alan": 1, "gecersiz_atif": 1,
        "kirik_baglanti": 1, "olasi_mukerrer": 1, "yetim_sayfa": 2,
    }
    assert bulgular["atifsiz_paragraf"][0]["mesaj"] == "İlk paragraf ikinci satırda devam eder."
    assert bulgular["kirik_baglanti"][0]["mesaj"].endswith("kayip")
    assert bulgular["gecersiz_atif"][0]["mesaj"].endswith("olmayan2010")
    assert bulgular["yetim_sayfa"][0]["sayfalar"][0]["baglanti"] == "/ansiklopedi/kavramlar/dirlik"
    assert bulgular["yetim_sayfa"][1]["sayfalar"][0]["baglanti"] is None
    assert [s["id"] for s in bulgular["olasi_mukerrer"][0]["sayfalar"]] == ["dirlik", "sistem"]


@pytest.fixture
def bakim_duzenegi(duzenek, monkeypatch):
    app, client, iz, kayip = duzenek
    ayarlar, vault = app.state.ayarlar, app.state.vault
    # Kaynak testinin sahte app-server protokolü, wiki bakımına özgü dosya değişikliğiyle.
    bakim_betigi = r'''
        if ".agents/skills/wiki-bakim/SKILL.md" in icerik:
            mod = Path(os.environ["TEST_KAYIP"] + "-bakim").read_text()
            if mod != "bos":
                durum = "onayli" if mod == "onaysiz" else "taslak"
                Path("wiki/kavramlar/yeni.md").write_text(
                    f"---\nid: yeni\ntip: kavram\nbaslik: Yeni\ndurum: {durum}\n---\n[@genel]\n"
                )
            if mod == "kapsam-disi":
                Path("profil").mkdir(exist_ok=True)
                Path("profil/yeni.md").write_text("Kapsam dışında.")
            kaynak_raporu = "İki sayfada tarihler karşılaştırıldı. Tarihin doğrulanması önerilir."
        el'''
    betik = Path(ayarlar.codex_ikili)
    betik.write_text(SAHTE.replace('        if "becerisini uygula"', bakim_betigi + 'if "becerisini uygula"'))
    monkeypatch.setenv("BEYIN_VERI_DIZINI", str(ayarlar.veri_dizini))
    monkeypatch.setenv("BEYIN_VAULT_DIZINI", str(vault.dizin))
    monkeypatch.setenv("BEYIN_AJAN_VAULT_DIZINI", str(vault.dizin))
    monkeypatch.setenv("BEYIN_CODEX_BASLATICI", json.dumps(ayarlar.codex_baslatici))
    monkeypatch.setenv("BEYIN_CODEX_IKILI", ayarlar.codex_ikili)
    monkeypatch.setenv("BEYIN_CODEX_ORTAM", json.dumps(ayarlar.codex_ortam))
    _sayfa(vault, "dirlik", "Atıfsız örnek paragraf.")
    vault.commit("Örnek wiki sayfası", "sistem")
    return app, client, iz, kayip


def _baslat(app, client):
    kuyruk = app.state.kuyruk
    yanit = client.post("/api/bakim/calistir")
    assert yanit.status_code == 202
    assert client.post("/api/bakim/calistir").status_code == 409
    is_ = kuyruk.al()
    assert is_["id"] == yanit.json()["is_id"]
    assert client.post("/api/bakim/calistir").status_code == 409
    return kuyruk, is_


@pytest.mark.parametrize("mod", ["taslak", "bos", "onaysiz", "kapsam-disi"])
def test_ajan_raporu_kart_ve_onay_guvencesi(bakim_duzenegi, mod):
    app, client, iz, kayip = bakim_duzenegi
    Path(str(kayip) + "-bakim").write_text(mod)
    assert client.get("/api/bakim/son").json() == {"rapor": None, "is": None}
    kuyruk, is_ = _baslat(app, client)
    calistir(kuyruk, is_)
    sonuc = client.get("/api/bakim/son").json()
    rapor = sonuc["rapor"]
    assert rapor["tetikleyici"] == "elle" and rapor["sayfa_sayisi"] == 1
    assert rapor["bulgular"]["atifsiz_paragraf"][0]["sayfalar"][0]["id"] == "dirlik"
    girdi, = istekler(iz, "turn/start")
    assert girdi["params"]["model"] == "gpt-6.1-luna"
    assert girdi["params"]["effort"] == "max"
    gorev = girdi["params"]["input"][0]["text"]
    assert ".agents/skills/wiki-bakim/SKILL.md" in gorev and "Atıfsız örnek paragraf." in gorev
    assert client.get("/api/bakim/raporlar").json()["raporlar"] == [rapor]
    assert "bulgular" not in client.get("/api/bakim/son?ozet=true").json()["rapor"]
    kartlar = client.get("/api/degisiklikler").json()["degisiklikler"]
    yeni = app.state.vault.yol("wiki/kavramlar/yeni.md")
    assert not app.state.vault.yol("profil/yeni.md").exists()
    if mod in {"onaysiz", "kapsam-disi"}:
        assert sonuc["is"]["durum"] == "bekliyor"
        assert rapor["ajan_raporu"] is None and kartlar == [] and not yeni.exists()
        return

    assert sonuc["is"]["durum"] == "bitti"
    assert "Tarihin doğrulanması önerilir." in rapor["ajan_raporu"]
    if mod == "bos":
        assert kartlar == [] and rapor["degisiklik_commit"] is None
        return

    kart, = kartlar
    assert "durum: taslak" in yeni.read_text()
    assert kart["is_id"] == is_["id"] and kart["commit"] == rapor["degisiklik_commit"]
    assert kart["is_turu"] == "ajan_wiki_bakim"
    assert kart["mesaj_id"] is None and kart["durum"] == "bekliyor"
    assert client.post(f"/api/degisiklikler/{kart['commit']}/onayla").is_success
    assert "durum: onayli" in yeni.read_text()


def test_yedek_yokken_dusuk_kotada_bakim_luna_ile_calismaya_devam_eder(bakim_duzenegi):
    app, client, iz, kayip = bakim_duzenegi
    Path(str(kayip) + "-dusuk-kota").touch()
    Path(str(kayip) + "-bakim").write_text("bos")
    kuyruk, is_ = _baslat(app, client)
    calistir(kuyruk, is_)
    sonuc = client.get("/api/bakim/son").json()
    assert sonuc["rapor"]["sayfa_sayisi"] == 1 and sonuc["rapor"]["ajan_raporu"]
    assert sonuc["is"]["durum"] == "bitti"
    tur, = istekler(iz, "turn/start")
    assert (tur["params"]["model"], tur["params"]["effort"]) == ("gpt-6.1-luna", "max")


def test_bakim_uclari_oturum_ister(istemci):
    assert istemci.get("/api/bakim/son").status_code == 401
    assert istemci.get("/api/bakim/raporlar").status_code == 401
    assert istemci.post("/api/bakim/calistir").status_code == 401


def test_git_kaydi_dbden_once_yazilirsa_yeni_tur_acmadan_kart_kurtarilir(bakim_duzenegi, monkeypatch):
    app, client, iz, kayip = bakim_duzenegi
    Path(str(kayip) + "-bakim").write_text("taslak")
    kuyruk, is_ = _baslat(app, client)
    with monkeypatch.context() as mp:
        def yazma_hatasi(*args, **kwargs):
            raise OSError("Kart kaydı kesildi.")

        mp.setattr(bakim, "kart_kaydet", yazma_hatasi)
        calistir(kuyruk, is_)
    assert kuyruk.getir(is_["id"])["durum"] == "bekliyor"

    with app.state.vt.baglan(yaz=True) as db:
        db.execute("UPDATE is_kuyrugu SET sonraki_deneme = 0 WHERE id = ?", (is_["id"],))
    while (siradaki := kuyruk.al()) is not None:
        if siradaki["id"] == is_["id"]:
            calistir(kuyruk, siradaki)
            break
        kuyruk.bitir(siradaki["id"], siradaki["deneme"])

    sonuc = client.get("/api/bakim/son").json()
    assert sonuc["is"]["durum"] == "bitti"
    assert sonuc["rapor"]["degisiklik_commit"]
    assert "Tarihin doğrulanması önerilir." in sonuc["rapor"]["ajan_raporu"]
    assert len(istekler(iz, "turn/start")) == 1
    assert client.get("/api/degisiklikler").json()["adet"] == 1


def test_rapor_gecmisi_sonraki_sayfayi_dondurur(app, oturumlu):
    kuyruk = app.state.kuyruk
    for _ in range(2):
        is_id = oturumlu.post("/api/bakim/calistir").json()["is_id"]
        is_ = kuyruk.al()
        assert is_["id"] == is_id
        with app.state.vt.baglan(yaz=True) as db:
            db.execute("""
                INSERT INTO wiki_bakim_raporu (is_id, tarandi, sayfa_sayisi, bulgular)
                VALUES (?, 100, 0, '{}')
            """, (is_id,))
        assert kuyruk.bitir(is_id, is_["deneme"])
    ilk = oturumlu.get("/api/bakim/raporlar?limit=1").json()
    assert ilk["sonraki_once"] == ilk["raporlar"][0]["is_id"] == is_id
    ikinci = oturumlu.get("/api/bakim/raporlar", params={"limit": 1, "once": ilk["sonraki_once"]}).json()
    assert ikinci["sonraki_once"] is None
    assert ikinci["raporlar"][0]["is_id"] < is_id


def test_worker_kapaliyken_kacan_bakimi_acilista_calistirir(bakim_duzenegi):
    app, client, iz, kayip = bakim_duzenegi
    Path(str(kayip) + "-bakim").write_text("bos")
    kaydet(app.state.vt, bakim.IS_TURU, bakim.IS_TURU, {}, 6, 3, 0, zaman=1_700_000_000)

    komut = [sys.executable, "-m", "beyin.isler.calistirici", "--isleyici-modulu", "beyin.kaynak.isler"]
    with subprocess.Popen(komut) as worker:
        try:
            son = monotonic() + 10
            while monotonic() < son:
                sonuc = client.get("/api/bakim/son").json()
                if sonuc["is"] and sonuc["is"]["durum"] == "bitti":
                    break
                assert worker.poll() is None
                sleep(0.05)
            else:
                pytest.fail("Zamanlanmış bakım tamamlanmadı.")
        finally:
            if worker.poll() is None:
                worker.terminate()
                try:
                    worker.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    worker.kill()
                    worker.wait()
    assert sonuc["rapor"]["tetikleyici"] == "zamanlanmis"
    assert len(istekler(iz, "turn/start")) == 1


def test_notlardan_verilen_baglanti_sayfayi_yetim_olmaktan_cikarir(app):
    vault = app.state.vault
    vault.vault_hazirla()
    _sayfa(vault, "dirlik", "Metin. [@genel]", baslik="Dirlik")
    _sayfa(vault, "iltizam", "Metin. [@genel]", baslik="İltizam")
    _yaz(vault, "dersler/osmanli/notlar/hafta-1.md", "Bugün [[dirlik|dirliği]] çalıştık.\n")
    _yaz(vault, "kaynaklar/var2000/metin.md", "Ham metinde [[iltizam]] geçiyor.\n")
    _, bulgular = bakim.on_tara(vault, date(2026, 12, 8))
    yetimler = [s["id"] for b in bulgular["yetim_sayfa"] for s in b["sayfalar"]]
    assert yetimler == ["iltizam"]


@pytest.mark.parametrize("kip", ["bagli-degil", "dolu-kota", "turda-kota"])
def test_wiki_bakimi_kota_ve_baglanti_bekler_ve_yeniden_calisir(bakim_duzenegi, monkeypatch, kip):
    from time import time

    app, client, iz, kayip = bakim_duzenegi
    zaman = int(time())
    yenilenme = zaman + 720 if kip == "dolu-kota" else zaman + 900
    for modul in ("beyin.isler", "beyin.wiki.bakim", "beyin.wiki.bakim_api", "beyin.kaynak.ajan"):
        monkeypatch.setattr(f"{modul}.simdi", lambda: zaman)

    durum_dosyasi = Path(f"{kayip}-{kip}")
    durum_dosyasi.write_text(json.dumps(["primary", yenilenme]))
    Path(f"{kayip}-bakim").write_text("taslak")

    kuyruk, is_ = _baslat(app, client)
    calistir(kuyruk, is_)
    bekleyen = client.get(f"/api/isler/{is_['id']}").json()
    assert bekleyen["durum"] == "bekliyor" and bekleyen["deneme"] == 0
    assert bekleyen["sonraki_deneme"] == yenilenme
    assert bekleyen["hata_mesaji"] is None
    assert bekleyen["ilerleme_metni"] == "Kota yenilenince devam edecek."
    assert client.get("/api/bakim/son").json()["is"]["ertelendi"] == 1
    assert len(istekler(iz, "turn/start")) == int(kip == "turda-kota")
    assert not app.state.vault.yol("wiki/kavramlar/yeni.md").exists()
    zaman = yenilenme - 1
    assert kuyruk.al() is None
    zaman = yenilenme
    durum_dosyasi.unlink()
    yeniden = kuyruk.al()
    assert yeniden["id"] == is_["id"] and yeniden["deneme"] == 1
    calistir(kuyruk, yeniden)
    assert kuyruk.getir(is_["id"])["durum"] == "bitti"


def test_wiki_bakimi_yalnizca_ayarlardan_secilen_opencode_ile_calisir(bakim_duzenegi, monkeypatch):
    from unittest.mock import AsyncMock, Mock

    from beyin.harness import Kota, Olay, Tur
    from beyin.harness.opencode import OpenCode, model_listesi

    app, client, iz, _ = bakim_duzenegi
    ayar_modeli = "opencode-go/step-5#max"
    model_sunucusu = "http://opencode.invalid"
    arka_plan_adresi = "http://agent-arka-plan:4501"
    monkeypatch.setenv("BEYIN_OPENCODE_ADRESI", model_sunucusu)
    monkeypatch.setenv("BEYIN_OPENCODE_MODEL", ayar_modeli)
    monkeypatch.setenv("BEYIN_ARKA_PLAN_OPENCODE_ADRESI", arka_plan_adresi)
    monkeypatch.setenv("BEYIN_ARKA_PLAN_AJAN_KOKU", "/vault")
    opencode = app.state.sohbetler.harness.opencode
    monkeypatch.setattr(opencode, "adres", model_sunucusu)
    monkeypatch.setattr(opencode, "modeller", model_listesi(ayar_modeli))
    assert client.put("/api/beyin/ayarlar", json={"arka_plan": "opencode"}).is_success

    async def akis():
        yield Olay("tur_bitti", "OpenCode bakım raporu.", "tamamlandi")

    tur = Mock(spec=Tur)
    tur.akisi_dinle.side_effect = akis
    oturum = AsyncMock(return_value="ses_bakim")
    mesaj = AsyncMock(return_value=tur)

    async def oturum_ac(adaptor, baglam, **ayarlar):
        assert adaptor.adres == arka_plan_adresi
        yerel_kopya = kopya_koku(app.state.vault) / adaptor.ajan_kasasi.relative_to("/vault")
        assert (yerel_kopya / "wiki/kavramlar/dirlik.md").is_file()
        return await oturum(baglam, **ayarlar)

    monkeypatch.setattr(OpenCode, "baslat", AsyncMock())
    monkeypatch.setattr(OpenCode, "bagli_mi", AsyncMock(return_value=True))
    monkeypatch.setattr(OpenCode, "kota_durumu", AsyncMock(return_value=Kota()))
    monkeypatch.setattr(OpenCode, "oturum_ac", oturum_ac)
    monkeypatch.setattr(OpenCode, "mesaj_gonder", mesaj)

    kuyruk, is_ = _baslat(app, client)
    calistir(kuyruk, is_)
    assert client.get("/api/bakim/son").json()["rapor"]["ajan_raporu"] == "OpenCode bakım raporu."
    assert not istekler(iz, "turn/start")
    assert oturum.call_args.kwargs == mesaj.call_args.kwargs == {}
