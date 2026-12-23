import asyncio
import json
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient
from pydantic import ValidationError

from beyin.ayarlar import Ayarlar
from beyin.harness import KotaDoldu, OturumBulunamadi
from beyin.harness.sahte import Sahte
from beyin.harness.yonetim import HarnessYoneticisi
from beyin.http import Hata
from beyin.kaynak.ajan import sohbetsiz_tur
from beyin.main import create_app


@pytest.mark.parametrize("origin,rp_id", [
    ("https://localhost:4173", "localhost"),
    ("http://localhost.e2e.invalid", "localhost.e2e.invalid"),
    ("http://127.0.0.2:4173", "127.0.0.2"),
    ("http://localhost:4173/alt", "localhost"),
])
def test_sahte_model_http_loopback_disindaki_adreslerde_acilmaz(monkeypatch, origin, rp_id):
    monkeypatch.setenv("BEYIN_E2E_SAHTE_MODEL", "1")
    with pytest.raises(ValidationError):
        create_app(Ayarlar(_env_file=None, origin=origin, rp_id=rp_id, gelistirme_modu=True))


def test_canli_compose_sahte_modeli_acamaz(monkeypatch):
    compose = Path(__file__).resolve().parents[2] / "deploy" / "compose.yaml"
    canli = yaml.safe_load(compose.read_text(encoding="utf-8"))["services"]["api"]["environment"]
    assert "BEYIN_E2E_SAHTE_MODEL" not in canli
    assert "BEYIN_SAHTE_SENARYO" not in canli
    for ad in ("BEYIN_ORIGIN", "BEYIN_RP_ID"):
        monkeypatch.setenv(ad, canli[ad])
    monkeypatch.setenv("BEYIN_E2E_SAHTE_MODEL", "1")
    with pytest.raises(ValidationError, match="yalnızca HTTP"):
        create_app()


def test_senaryo_acik_test_bayragi_gerektirir(monkeypatch, tmp_path):
    monkeypatch.delenv("BEYIN_E2E_SAHTE_MODEL", raising=False)
    monkeypatch.setenv("BEYIN_SAHTE_SENARYO", str(tmp_path / "senaryo.json"))
    with pytest.raises(ValidationError, match="BEYIN_E2E_SAHTE_MODEL=1"):
        create_app(Ayarlar(_env_file=None))
    monkeypatch.setenv("BEYIN_E2E_SAHTE_MODEL", "true")
    with pytest.raises(ValidationError, match="e2e_sahte_model"):
        create_app(Ayarlar(_env_file=None))


@pytest.fixture
def yerel_ayar(tmp_path, monkeypatch):
    monkeypatch.setenv("BEYIN_E2E_SAHTE_MODEL", "1")
    return Ayarlar(
        _env_file=None, origin="http://localhost:4173", rp_id="localhost", gelistirme_modu=True,
        veri_dizini=tmp_path / "veri", vault_dizini=tmp_path / "vault",
        sahte_senaryo=tmp_path / "senaryo.json", anlam_modeli="",
    )


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1"])
def test_loopback_baslar_ve_gercek_model_baglantilarini_acmaz(yerel_ayar, host):
    yerel_ayar.sahte_senaryo.write_text("{}", encoding="utf-8")
    ayarlar = Ayarlar(
        _env_file=None, **(yerel_ayar.model_dump() | {
            "origin": f"http://{host}:4173", "rp_id": host,
            "codex_baslatici": ["/varolmayan/codex"], "opencode_adresi": "http://127.0.0.1:9",
            "opencode_model": "deneme/model",
        }),
    )
    app = create_app(ayarlar)
    with TestClient(app) as client:
        yonetici = app.state.sohbetler.harness
        assert isinstance(yonetici.adaptorler["codex"], Sahte)
        assert not yonetici.opencode.ayarli and yonetici.opencode.istemci is None
        assert client.get("/api/saglik").status_code == 200


def test_gecersiz_senaryo_baslangicta_hata_verir(yerel_ayar):
    yerel_ayar.sahte_senaryo.write_text('{"adimlar": [{"eslesme": ""}]}', encoding="utf-8")
    with pytest.raises(ValidationError, match="eslesme"):
        with TestClient(create_app(yerel_ayar)):
            pytest.fail("Geçersiz senaryoyla başlatıldı.")


def test_sahte_akis_kasa_islemleri_hata_kota_ve_arka_plan(yerel_ayar):
    yerel_ayar.sahte_senaryo.write_text(json.dumps({
        "kota": {"bes_saatlik": {"kalan_yuzde": 23}},
        "adimlar": [
            {"eslesme": "Yaz", "arac_adimlari": ["Kasa"],
             "metin_parcalari": ["Bir", " iki"], "dosyalar": [{"yol": "not/yeni.md", "metin": "İçerik"}]},
            {"eslesme": "Sil", "dosyalar": [{"yol": "not/yeni.md", "metin": None}]},
            {"eslesme": "Hata", "hata": "Beklenen hata"},
            {"eslesme": "Kota", "kota": {"haftalik": {"kalan_yuzde": 0, "sifirlanma_zamani": 100}}},
            {"eslesme": "Arka plan", "metin_parcalari": ["Rapor\n", "DURUM: KISMİ"]},
            {"eslesme": "Durdur", "gecikme_ms": 10000,
             "dosyalar": [{"yol": "yazilmamali.md", "metin": "x"}]},
            {"eslesme": "Dışarı", "dosyalar": [{"yol": "../disari.md", "metin": "x"}]},
        ],
    }), encoding="utf-8")

    async def dene():
        yonetici = HarnessYoneticisi(yerel_ayar)
        await yonetici.baslat()
        try:
            adaptor = yonetici.adaptorler["codex"]
            assert (await adaptor.kota_durumu()).bes_saatlik.kalan_yuzde == 23
            with pytest.raises(OturumBulunamadi):
                await adaptor.oturum_surdur("eski")
            kimlik = await adaptor.oturum_ac("test")
            assert await adaptor.oturum_surdur(kimlik) == kimlik

            async def akis(mesaj):
                tur = await adaptor.mesaj_gonder(kimlik, mesaj)
                try:
                    return [(o.tur, o.metin, o.durum) async for o in tur.akisi_dinle()]
                finally:
                    await tur.kapat()

            assert await akis("Lütfen Yaz") == [
                ("arac_adimi", "Kasa", None), ("metin_parcasi", "Bir", None),
                ("metin_parcasi", " iki", None), ("tur_bitti", "Bir iki", "tamamlandi"),
            ]
            dosya = yerel_ayar.vault_dizini / "not/yeni.md"
            assert dosya.read_text(encoding="utf-8") == "İçerik"
            await akis("Sil")
            assert not dosya.exists()
            assert (await akis("Eşleşme yok"))[-1][1] == "Bu, sahte modelin varsayılan yanıtı."
            assert await akis("Hata") == [
                ("hata", "Beklenen hata", None), ("tur_bitti", None, "hata"),
            ]
            with pytest.raises(KotaDoldu) as hata:
                await akis("Kota")
            assert hata.value.kota.yenilenme(0) == 100
            assert await sohbetsiz_tur(adaptor, "Paket", "Arka plan görevi") == "kismi"

            tur = await adaptor.mesaj_gonder(kimlik, "Durdur")
            bekleyen = asyncio.create_task(anext(tur.akisi_dinle()))
            await asyncio.sleep(0)
            await tur.durdur()
            assert (await asyncio.wait_for(bekleyen, 1)).durum == "kesildi"
            assert not (yerel_ayar.vault_dizini / "yazilmamali.md").exists()
            with pytest.raises(Hata, match="geçersiz"):
                await akis("Dışarı")
        finally:
            await yonetici.kapat()

    asyncio.run(dene())
