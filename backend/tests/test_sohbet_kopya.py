import asyncio
import json
from pathlib import Path
from time import monotonic

import pytest
import yaml
from fastapi.testclient import TestClient

from beyin.ayarlar import Ayarlar
from beyin.giris import eslestirme_kodu_uret
from beyin.harness import Olay
from beyin.kaynak.depo import markdown, vault_yaz
from beyin.main import create_app
from beyin.sohbet.kopya import kurtarma_ref_adi, sohbet_kopya_koku
from beyin.sohbet.servis import CAKISMA_MESAJI, SUREN_OTURUM_NOTU
from beyin.vault.arka_plan import bas_commit

from test_sohbet_cekirdegi import baglan, duzenek, istekler, kadar, mesaj, sohbet_ac  # noqa: F401


@pytest.fixture
def sahte_duzenek(tmp_path, monkeypatch):
    monkeypatch.setenv("BEYIN_E2E_SAHTE_MODEL", "1")
    senaryo = tmp_path / "senaryo.json"
    senaryo.write_text("{}", encoding="utf-8")
    ayarlar = Ayarlar(
        _env_file=None,
        origin="http://localhost:4173",
        rp_id="localhost",
        gelistirme_modu=True,
        veri_dizini=tmp_path / "veri",
        vault_dizini=tmp_path / "vault",
        sahte_senaryo=senaryo,
        anlam_modeli="",
    )
    app = create_app(ayarlar)
    with TestClient(app, base_url=ayarlar.origin, headers={"X-Beyin": "1"}) as client:
        kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
        assert client.post("/api/giris/eslestir", json={"kod": kod}).is_success
        assert client.post("/api/projeler", json={
            "id": "osmanli", "ad": "Osmanlı Tarihi", "tur": "ders",
        }).status_code == 201
        yield app, client, senaryo


def _senaryo_yaz(senaryo: Path, adimlar: list[dict]) -> None:
    senaryo.write_text(json.dumps({"adimlar": adimlar}), encoding="utf-8")


def _ws(client, yol):
    return client.websocket_connect("ws://localhost:4173" + yol + "/akis")


def _kaynak_ekle(app, citekey="inalcik1973"):
    vault = app.state.vault
    icerik = markdown(
        {"id": citekey, "tip": "kaynak", "citekey": citekey, "baslik": "Osmanlı İmparatorluğu"},
        "\n## Özet\n",
    )
    vault_yaz(vault, f"kaynaklar/{citekey}/kaynak.md", icerik)
    vault.commit(f"{citekey} eklendi", "sistem")


def test_uzun_tur_surerken_vurgu_ve_takvim_yazmasi_1_sn_icinde_basarili_ve_farkli_dosyalar_birlesir(
    sahte_duzenek,
):
    app, client, senaryo = sahte_duzenek
    _kaynak_ekle(app)
    _senaryo_yaz(senaryo, [{
        "eslesme": "Uzun tur",
        "gecikme_ms": 1200,
        "arac_adimlari": ["Hazırlıyor"],
        "metin_parcalari": ["Tamamlandı."],
        "dosyalar": [{"yol": "wiki/kavramlar/ajan-notu.md", "metin": "---\ndurum: taslak\n---\nAjan metni.\n"}],
    }])
    yol = sohbet_ac(client)
    with _ws(client, yol) as ws:
        tur = mesaj(client, yol, "Uzun tur")
        kadar(ws, "tur_basladi", tur["tur_id"])

        bas = monotonic()
        vurgu = client.post(
            "/api/kaynaklar/inalcik1973/vurgular",
            json={"alinti": "Tımar dirlik sistemidir.", "sayfa": "s. 12"},
        )
        takvim = client.post(
            "/api/takvim/etkinlikler",
            json={"baslik": "Seminer", "tarih": "2026-12-23", "baslangic": "10:00", "bitis": "11:00"},
        )
        sure = monotonic() - bas
        assert vurgu.status_code == 201, vurgu.text
        assert takvim.status_code == 201, takvim.text
        assert sure < 1.0, f"Vurgu ve takvim yazması {sure:.2f} sn sürdü"

        bitis, _ = kadar(ws, "tur_bitti", tur["tur_id"])

    assert bitis["durum"] == "tamamlandi"
    vault = app.state.vault
    assert "Tımar dirlik sistemidir." in vault.yol("kaynaklar/inalcik1973/vurgular.md").read_text()
    assert "Seminer" in vault.yol("takvim/etkinlikler.md").read_text()
    assert "Ajan metni." in vault.yol("wiki/kavramlar/ajan-notu.md").read_text()

    # Kart ana kasadaki eşlenen commit'i gösterir, yalnızca ajanın dosyasını içerir ve geri alınabilir.
    kart = bitis["degisiklik"]
    assert kart is not None
    assert [d["yol"] for d in kart["dosyalar"]] == ["wiki/kavramlar/ajan-notu.md"]
    assert kart["commit"] == bas_commit(vault)
    geri = client.post(f"/api/degisiklikler/{kart['commit']}/geri-al")
    assert geri.status_code == 200, geri.text
    assert not vault.yol("wiki/kavramlar/ajan-notu.md").exists()
    assert "Tımar dirlik sistemidir." in vault.yol("kaynaklar/inalcik1973/vurgular.md").read_text()
    assert "Seminer" in vault.yol("takvim/etkinlikler.md").read_text()


def test_ayni_dosyada_kullanici_verisi_korunur_ve_kurtarma_refi_olusur(sahte_duzenek):
    app, client, senaryo = sahte_duzenek
    vault = app.state.vault
    hedef = vault.yol("wiki/kavramlar/ortak.md")
    hedef.parent.mkdir(parents=True, exist_ok=True)
    hedef.write_text("Birinci paragraf.\n\n\n\n\nİkinci paragraf.\n", encoding="utf-8")
    vault.commit("Ortak sayfa eklendi", "kullanici")

    ajan_icerigi = "Birinci paragraf.\n\n\n\n\nAjanın ikinci paragrafı.\n"
    kullanici_icerigi = "Kullanıcının birinci paragrafı.\n\n\n\n\nİkinci paragraf.\n"
    _senaryo_yaz(senaryo, [{
        "eslesme": "Ortak düzenle",
        "gecikme_ms": 600,
        "arac_adimlari": ["Düzenliyor"],
        "metin_parcalari": ["Önerimi yazdım."],
        "dosyalar": [{"yol": "wiki/kavramlar/ortak.md", "metin": ajan_icerigi}],
    }])

    yol = sohbet_ac(client)
    with _ws(client, yol) as ws:
        tur = mesaj(client, yol, "Ortak düzenle")
        kadar(ws, "tur_basladi", tur["tur_id"])
        # Kullanıcı farklı paragrafı bile değiştirse wiki dosyası otomatik birleştirilmez.
        hedef.write_text(kullanici_icerigi, encoding="utf-8")
        vault.commit("Kullanıcı düzenlemesi", "kullanici")
        bitis, olaylar = kadar(ws, "tur_bitti", tur["tur_id"])

    assert bitis["durum"] == "tamamlandi"
    assert bitis["degisiklik"] is None
    assert hedef.read_text(encoding="utf-8") == kullanici_icerigi
    assert any(o["tur"] == "hata" and o["metin"] == CAKISMA_MESAJI for o in olaylar)

    ref = kurtarma_ref_adi(tur["tur_id"])
    kurtarma_commit = vault._git(vault.dizin, "rev-parse", "--verify", ref).stdout.decode().strip()
    kurtarma_metin = vault._git(
        vault.dizin, "show", f"{kurtarma_commit}:wiki/kavramlar/ortak.md",
    ).stdout.decode("utf-8")
    assert kurtarma_metin == ajan_icerigi

    ek = client.get(yol + "/mesajlar").json()["mesajlar"][0]["ek_veriler"]
    assert ek["hata"] == CAKISMA_MESAJI
    assert "degisiklik" not in ek


def test_takvimde_temiz_birlestirme(sahte_duzenek):
    app, client, senaryo = sahte_duzenek
    vault = app.state.vault
    takvim = vault.yol("takvim/etkinlikler.md")
    takvim.parent.mkdir(parents=True, exist_ok=True)
    baslangic_metni = (
        "---\ntip: takvim-etkinlikler\n---\n\n"
        "<!-- etkinlik:aaa111 tarih:2026-12-20 baslangic:09:00 bitis:10:00 -->\n"
        "## Sabah dersi\nNot 1\n\n"
        "<!-- etkinlik:bbb222 tarih:2026-12-21 baslangic:11:00 bitis:12:00 -->\n"
        "## Öğle semineri\nNot 2\n\n"
        "<!-- etkinlik:ccc333 tarih:2026-12-22 baslangic:14:00 bitis:15:00 -->\n"
        "## Akşam okuması\nNot 3\n"
    )
    takvim.write_text(baslangic_metni, encoding="utf-8")
    vault.commit("Takvim başlangıcı", "kullanici")

    ajan_metni = baslangic_metni.replace("Not 3", "Ajan notu 3")
    kullanici_metni = baslangic_metni.replace("Not 1", "Kullanıcı notu 1")
    _senaryo_yaz(senaryo, [{
        "eslesme": "Takvim güncelle",
        "gecikme_ms": 600,
        "arac_adimlari": ["Takvim"],
        "metin_parcalari": ["Takvimi güncelledim."],
        "dosyalar": [{"yol": "takvim/etkinlikler.md", "metin": ajan_metni}],
    }])

    yol = sohbet_ac(client)
    with _ws(client, yol) as ws:
        tur = mesaj(client, yol, "Takvim güncelle")
        kadar(ws, "tur_basladi", tur["tur_id"])
        takvim.write_text(kullanici_metni, encoding="utf-8")
        vault.commit("Kullanıcı takvim güncellemesi", "kullanici")
        bitis, _ = kadar(ws, "tur_bitti", tur["tur_id"])

    assert bitis["durum"] == "tamamlandi"
    assert bitis["degisiklik"] is not None
    birlesik = takvim.read_text(encoding="utf-8")
    assert "Kullanıcı notu 1" in birlesik
    assert "Ajan notu 3" in birlesik
    assert not app.state.sohbetler.kopya.kurtarma_var_mi(tur["tur_id"])


def test_iptal_ve_sonraki_tur_temiz_devam_eder(sahte_duzenek):
    app, client, senaryo = sahte_duzenek
    _senaryo_yaz(senaryo, [
        {
            "eslesme": "Yavaş",
            "gecikme_ms": 5000,
            "arac_adimlari": ["Bekliyor"],
            "metin_parcalari": ["Yazılmamalı"],
            "dosyalar": [{"yol": "wiki/kavramlar/iptal.md", "metin": "olmamalı"}],
        },
        {
            "eslesme": "Hızlı",
            "metin_parcalari": ["Devam."],
            "dosyalar": [{"yol": "wiki/kavramlar/sonraki.md", "metin": "olmalı"}],
        },
    ])
    yol = sohbet_ac(client)
    kopya_koku = sohbet_kopya_koku(app.state.vault)
    ilk_inode = kopya_koku.stat().st_ino
    with _ws(client, yol) as ws:
        tur = mesaj(client, yol, "Yavaş")
        kadar(ws, "tur_basladi", tur["tur_id"])
        assert client.post(yol + "/durdur").status_code == 204
        bitis, _ = kadar(ws, "tur_bitti", tur["tur_id"])
        assert bitis["durum"] == "kesildi"
        assert bitis["degisiklik"] is None
        assert not app.state.vault.yol("wiki/kavramlar/iptal.md").exists()

        ikinci = mesaj(client, yol, "Hızlı")
        bitis2, _ = kadar(ws, "tur_bitti", ikinci["tur_id"])
        assert bitis2["durum"] == "tamamlandi"
        assert app.state.vault.yol("wiki/kavramlar/sonraki.md").read_text() == "olmalı"

    # Bağlanan kök dizin silinmez, yalnızca içeriği yenilenir.
    assert kopya_koku.stat().st_ino == ilk_inode


def test_ana_kasadaki_kaydedilmemis_kullanici_degisikligi_kaybolmaz(sahte_duzenek):
    app, client, senaryo = sahte_duzenek
    vault = app.state.vault
    onceki = vault.yol("wiki/kavramlar/onceki-taslak.md")
    onceki.parent.mkdir(parents=True, exist_ok=True)
    onceki.write_text("Tur öncesi kaydedilmemiş not.\n", encoding="utf-8")

    _senaryo_yaz(senaryo, [{
        "eslesme": "Ajan yaz",
        "gecikme_ms": 600,
        "arac_adimlari": ["Yazıyor"],
        "metin_parcalari": ["Yazdım."],
        "dosyalar": [{"yol": "wiki/kavramlar/ajan-ek.md", "metin": "Ajan içeriği.\n"}],
    }])

    yol = sohbet_ac(client)
    sonraki = vault.yol("wiki/kavramlar/tur-ici-taslak.md")
    with _ws(client, yol) as ws:
        tur = mesaj(client, yol, "Ajan yaz")
        kadar(ws, "tur_basladi", tur["tur_id"])
        # Tur sürerken ana kasaya kaydedilmemiş kullanıcı değişikliği bırak.
        sonraki.write_text("Tur içi kaydedilmemiş not.\n", encoding="utf-8")
        bitis, _ = kadar(ws, "tur_bitti", tur["tur_id"])

    assert bitis["durum"] == "tamamlandi"
    assert onceki.read_text(encoding="utf-8") == "Tur öncesi kaydedilmemiş not.\n"
    assert sonraki.read_text(encoding="utf-8") == "Tur içi kaydedilmemiş not.\n"
    assert vault.yol("wiki/kavramlar/ajan-ek.md").read_text(encoding="utf-8") == "Ajan içeriği.\n"
    assert [d["yol"] for d in bitis["degisiklik"]["dosyalar"]] == ["wiki/kavramlar/ajan-ek.md"]


@pytest.mark.parametrize("asama", ["kopyalama_oncesi", "commit_oncesi", "yayim_oncesi", "db_oncesi"])
def test_kesilme_sonrasi_tek_kart_tek_mesaj(sahte_duzenek, asama):
    app, client, _ = sahte_duzenek
    yol = sohbet_ac(client)
    sohbet_id = int(yol.rsplit("/", 1)[-1])
    vault = app.state.vault
    kopya = app.state.sohbetler.kopya

    with app.state.vt.baglan(yaz=True) as db:
        mesaj_id = db.execute(
            "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'kullanici', 'Kesilen soru', 1)",
            (sohbet_id,),
        ).lastrowid
        tur_id = db.execute("""
            INSERT INTO sohbet_turu (sohbet_id, kullanici_mesaj_id, durum, olusturuldu, baslangic)
            VALUES (?, ?, 'suruyor', 1, 1)
        """, (sohbet_id, mesaj_id)).lastrowid

    # Ana kasadaki kaydedilmemiş kullanıcı dosyası asla ajan değişikliği sayılmaz.
    kullanici_dosyasi = vault.yol("wiki/kavramlar/kullanici-serbest.md")
    kullanici_dosyasi.parent.mkdir(parents=True, exist_ok=True)
    kullanici_dosyasi.write_text("Kullanıcı dosyası.\n", encoding="utf-8")

    if asama != "kopyalama_oncesi":
        bas = kopya.hazirla(tur_id)
        ajan_dosyasi = kopya.vault.yol("wiki/kavramlar/kurtarilan.md")
        ajan_dosyasi.parent.mkdir(parents=True, exist_ok=True)
        ajan_dosyasi.write_text("---\ndurum: taslak\n---\nKurtarılan içerik.\n", encoding="utf-8")
        if asama in {"yayim_oncesi", "db_oncesi"}:
            kopya.vault._commit(f"Sohbet değişiklikleri [Tur #{tur_id}]", "ajan")
        if asama == "db_oncesi":
            yayim = kopya.yayimla(tur_id, bas)
            assert yayim.commit is not None

    yeni_app = create_app(app.state.ayarlar)
    with TestClient(yeni_app, base_url=app.state.ayarlar.origin, cookies=client.cookies) as yeni:
        mesajlar = yeni.get(yol + "/mesajlar").json()["mesajlar"]
        asistanlar = [m for m in mesajlar if m["rol"] == "asistan"]
        assert len(asistanlar) == 1
        kartlar = yeni.get("/api/degisiklikler?durum=bekliyor").json()["degisiklikler"]
        if asama == "kopyalama_oncesi":
            assert len(kartlar) == 0
            assert "degisiklik" not in asistanlar[0]["ek_veriler"]
        else:
            assert len(kartlar) == 1
            assert [d["yol"] for d in kartlar[0]["dosyalar"]] == ["wiki/kavramlar/kurtarilan.md"]
            assert asistanlar[0]["ek_veriler"]["degisiklik"]["commit"] == kartlar[0]["commit"]
            ajan_commitleri = [
                g for g in vault.gecmis(limit=10)
                if g["yazar"] == "ajan" and f"[Tur #{tur_id}]" in g["mesaj"]
            ]
            assert len(ajan_commitleri) == 1
        assert kullanici_dosyasi.read_text(encoding="utf-8") == "Kullanıcı dosyası.\n"


def test_suren_oturuma_yenilenme_notu_eklenir(duzenek):  # noqa: F811
    _, client, iz, _ = duzenek
    yol = sohbet_ac(client)
    with baglan(client, yol) as ws:
        ilk = mesaj(client, yol, "İlk soru")
        kadar(ws, "tur_bitti", ilk["tur_id"])
        ikinci = mesaj(client, yol, "İkinci soru")
        kadar(ws, "tur_bitti", ikinci["tur_id"])
    baslangiclar = istekler(iz, "turn/start")
    assert len(baslangiclar) == 2
    assert SUREN_OTURUM_NOTU not in baslangiclar[0]["params"]["input"][0]["text"]
    assert SUREN_OTURUM_NOTU in baslangiclar[1]["params"]["input"][0]["text"]


def test_ajan_durdugu_dogrulanamazsa_kopya_yenilenmez_ve_baglanti_yenilenir(sahte_duzenek, monkeypatch):
    app, client, _ = sahte_duzenek
    servis = app.state.sohbetler
    adaptor = servis.harness.adaptorler["codex"]

    class TakilanTur:
        durdu_mu = False

        async def akisi_dinle(self):
            yarim = servis.kopya.vault.yol("wiki/kavramlar/yarim-kalan.md")
            yarim.parent.mkdir(parents=True, exist_ok=True)
            yarim.write_text("Ajanın yarım işi.\n", encoding="utf-8")
            yield Olay("metin_parcasi", "Yarım")
            yield Olay("tur_bitti", "Yarım", "kesildi")

        async def durdur(self):
            pass

        async def kapat(self):
            pass

    hazirla_sayisi = 0
    gercek_hazirla = servis.kopya.hazirla

    def izli_hazirla(tur_id):
        nonlocal hazirla_sayisi
        hazirla_sayisi += 1
        return gercek_hazirla(tur_id)

    monkeypatch.setattr(servis.kopya, "hazirla", izli_hazirla)

    yeniden_baglan_cagrilari = 0
    baglan_basarili = False

    async def sahte_yeniden_baglan(ad, thread_id=None):
        nonlocal yeniden_baglan_cagrilari
        yeniden_baglan_cagrilari += 1
        return baglan_basarili

    monkeypatch.setattr(servis.harness, "yeniden_baglan", sahte_yeniden_baglan)
    gercek_gonder = adaptor.mesaj_gonder

    async def ilk_takilsin(thread_id, icerik, **kw):
        if "Takıl" in icerik:
            return TakilanTur()
        return await gercek_gonder(thread_id, icerik, **kw)

    monkeypatch.setattr(adaptor, "mesaj_gonder", ilk_takilsin)

    yol = sohbet_ac(client)
    with _ws(client, yol) as ws:
        t1 = mesaj(client, yol, "Takıl")
        kadar(ws, "tur_bitti", t1["tur_id"])
        assert hazirla_sayisi == 1
        assert yeniden_baglan_cagrilari == 1

        # Bağlantı henüz yenilenemedi: kopya yenilenmez ve sonraki tur başlamaz.
        t2 = mesaj(client, yol, "Sonraki")
        b2, _ = kadar(ws, "tur_bitti", t2["tur_id"])
        assert b2["durum"] == "hata"
        assert hazirla_sayisi == 1
        assert yeniden_baglan_cagrilari == 2

        # Bağlantı yenilendiğinde sonraki tur normal başlar.
        baglan_basarili = True
        t3 = mesaj(client, yol, "Devam")
        b3, _ = kadar(ws, "tur_bitti", t3["tur_id"])
        assert b3["durum"] == "tamamlandi"
        assert hazirla_sayisi == 2
        assert yeniden_baglan_cagrilari == 3
    # Yayımlanamayan turun işi kopya yenilenirken kaybolmaz; kurtarma kaydında durur.
    vault = app.state.vault
    assert not vault.yol("wiki/kavramlar/yarim-kalan.md").exists()
    kayit = vault._git(
        vault.dizin, "show", f"{kurtarma_ref_adi(t1['tur_id'])}:wiki/kavramlar/yarim-kalan.md",
    ).stdout.decode("utf-8")
    assert kayit == "Ajanın yarım işi.\n"


def test_compose_sohbet_ajanini_kopya_kokune_baglar():
    compose_yolu = Path(__file__).resolve().parents[2] / "deploy" / "compose.yaml"
    veri = yaml.safe_load(compose_yolu.read_text(encoding="utf-8"))
    agent_hacimleri = veri["services"]["agent"]["volumes"]
    vault_baglantisi = next(v for v in agent_hacimleri if isinstance(v, dict) and v.get("target") == "/vault")
    assert vault_baglantisi["volume"]["subpath"] == "vault-sohbet"
    hazirla_komutu = " ".join(veri["services"]["vault-hazirla"]["command"])
    assert "sohbet_kopya_koku" in hazirla_komutu
