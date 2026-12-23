from __future__ import annotations

import json
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import fsrs_rs_python as frp
import pytest

from beyin.db import Veritabani
from beyin.isler import ISLEYICILER, IsKuyrugu
from beyin.isler.calistirici import calistir as is_calistir
from beyin.kartlar import isler as kart_isler
from beyin.kartlar import kisisellestirme as kis
from beyin.kartlar import model, zamanlama


def _vt_kur(tmp_path: Path) -> Veritabani:
    vt = Veritabani(tmp_path / "app.db")
    vt.gocleri_uygula()
    with vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO proje (id, ad, tur, olusturuldu, guncellendi) VALUES ('p1', 'Tarih', 'ders', 1000, 1000)"
        )
    return vt


def _hizli_unutan_parametreler() -> tuple[float, ...]:
    p = list(zamanlama.VARSAYILAN_PARAMETRELER)
    p[0], p[1], p[2], p[3] = 0.15, 0.5, 1.0, 3.0
    p[8], p[11] = 0.9, 1.0
    return tuple(p)


def _kayitlari_yaz(vt: Veritabani, kayitlar: list[tuple[str, str, int, int, str]]) -> None:
    with vt.baglan(yaz=True) as db:
        db.executemany("""
            INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun)
            VALUES (?, ?, ?, ?, ?)
        """, kayitlar)


def test_az_veri_varsayilanda_kalir(tmp_path: Path):
    vt = _vt_kur(tmp_path)
    kayitlar = kis.sentetik_gecmis_uret(
        _hizli_unutan_parametreler(),
        kart_sayisi=15,
        gun_sayisi=20,
        tohum=101,
    )
    _kayitlari_yaz(vt, kayitlar)

    with vt.baglan() as db:
        assert kis.egitim_gerekli_mi(db) is False

    sonuc = kis.egit_ve_degerlendir(vt, egitim_ayari=frp.TrainingConfig(num_epochs=3, seed=42))
    assert sonuc.durum == "reddedildi"
    assert sonuc.model_id is None
    assert sonuc.neden is not None

    with vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kart_modeli WHERE durum = 'aktif'").fetchone()[0] == 0
        aktif_id, param = model.aktif_model(db)
        assert aktif_id is None
        assert param == zamanlama.VARSAYILAN_PARAMETRELER
        _, etkin_id, sch = model.etkin_zamanlama(db, "v2")
        assert etkin_id is None
        assert tuple(sch.parameters) == zamanlama.VARSAYILAN_PARAMETRELER


def test_sentetik_farkli_kullanici_kabul_ve_etki_simulasyonu(tmp_path: Path):
    vt = _vt_kur(tmp_path)
    kayitlar = kis.sentetik_gecmis_uret(
        _hizli_unutan_parametreler(),
        kart_sayisi=180,
        gun_sayisi=140,
        tohum=3001,
    )
    _kayitlari_yaz(vt, kayitlar)

    with vt.baglan() as db:
        assert kis.egitim_gerekli_mi(db) is True

    sonuc = kis.egit_ve_degerlendir(vt, egitim_ayari=frp.TrainingConfig(num_epochs=5, seed=42))
    assert sonuc.durum == "aktif", f"Beklenmeyen ret: {sonuc.neden} {sonuc.degerlendirme}"
    assert sonuc.model_id is not None
    assert sonuc.degerlendirme is not None
    assert sonuc.degerlendirme["bootstrap"]["guven_araligi_ust"] < 0.0
    assert sonuc.degerlendirme["aday"]["log_kayip"] < sonuc.degerlendirme["mevcut"]["log_kayip"]

    with vt.baglan() as db:
        satir = db.execute("SELECT * FROM kart_modeli WHERE id = ?", (sonuc.model_id,)).fetchone()
        assert satir["durum"] == "aktif"
        assert satir["kutuphane"] == kis.KUTUPHANE
        assert satir["etkinlesti"] is not None
        assert satir["son_gunluk_id"] == db.execute("SELECT MAX(id) FROM kart_tekrar_gunlugu").fetchone()[0]
        deg = json.loads(satir["degerlendirme"])
        assert "mevcut" in deg and "aday" in deg and "bootstrap" in deg and "ayrim_zamani" in deg

        aktif_id, aktif_param = model.aktif_model(db)
        assert aktif_id == sonuc.model_id
        assert aktif_param != zamanlama.VARSAYILAN_PARAMETRELER

        # Yeni veri birikmediği için hemen ardından yeniden eğitim gerekmez.
        assert kis.egitim_gerekli_mi(db) is False

        # Etki simülasyonu: aynı yeni kart ve derece için kişisel model varsayılandan farklı aralık üretir.
        simdi = datetime(2026, 6, 1, 10, 0, 0, tzinfo=UTC)
        varsayilan_sch = zamanlama.zamanlayici("v2", zamanlama.VARSAYILAN_PARAMETRELER)
        _, _, kisisel_sch = model.etkin_zamanlama(db, "v2")
        farkli_var = False
        for derece in (1, 2, 3, 4):
            _, _, aralik_var = zamanlama.tekrar_uygula(None, "00000001", derece, simdi, varsayilan_sch)
            _, _, aralik_kis = zamanlama.tekrar_uygula(None, "00000001", derece, simdi, kisisel_sch)
            if aralik_var != aralik_kis:
                farkli_var = True
        assert farkli_var, "Kişisel model en az bir derecede varsayılandan farklı aralık üretmeli."


def test_varsayilanla_ayni_kullanici_aktif_degistirmez(tmp_path: Path):
    vt = _vt_kur(tmp_path)
    kayitlar = kis.sentetik_gecmis_uret(
        zamanlama.VARSAYILAN_PARAMETRELER,
        kart_sayisi=180,
        gun_sayisi=140,
        tohum=3002,
    )
    _kayitlari_yaz(vt, kayitlar)

    sonuc = kis.egit_ve_degerlendir(vt, egitim_ayari=frp.TrainingConfig(num_epochs=5, seed=42))
    assert sonuc.durum == "reddedildi"
    assert sonuc.model_id is not None

    with vt.baglan() as db:
        aktif_id, param = model.aktif_model(db)
        assert aktif_id is None
        assert param == zamanlama.VARSAYILAN_PARAMETRELER


def test_bozuk_aday_sinir_disi_reddedilir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    vt = _vt_kur(tmp_path)
    kayitlar = kis.sentetik_gecmis_uret(
        _hizli_unutan_parametreler(),
        kart_sayisi=150,
        gun_sayisi=120,
        tohum=3001,
    )
    _kayitlari_yaz(vt, kayitlar)

    monkeypatch.setattr(kis, "_parametre_egit", lambda *args, **kwargs: [-5.0] * 21)
    sonuc = kis.egit_ve_degerlendir(vt)
    assert sonuc.durum == "reddedildi"
    assert sonuc.neden == "parametre_sinir_disi"
    assert sonuc.model_id is not None

    with vt.baglan() as db:
        satir = db.execute("SELECT durum, neden FROM kart_modeli WHERE id = ?", (sonuc.model_id,)).fetchone()
        assert satir["durum"] == "reddedildi"
        assert "parametre_sinir_disi" in satir["neden"]
        aktif_id, _ = model.aktif_model(db)
        assert aktif_id is None


def test_egitim_istisnasi_hata_yazar_aktif_korunur(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    vt = _vt_kur(tmp_path)
    kayitlar = kis.sentetik_gecmis_uret(
        _hizli_unutan_parametreler(),
        kart_sayisi=180,
        gun_sayisi=140,
        tohum=3001,
    )
    _kayitlari_yaz(vt, kayitlar)

    ilk = kis.egit_ve_degerlendir(vt, egitim_ayari=frp.TrainingConfig(num_epochs=5, seed=42))
    assert ilk.durum == "aktif"
    assert ilk.model_id is not None

    def patla(*args, **kwargs):
        raise RuntimeError("egitim_deneme_hatasi")

    monkeypatch.setattr(kis, "_parametre_egit", patla)
    ikinci = kis.egit_ve_degerlendir(vt)
    assert ikinci.durum == "hata"
    assert ikinci.model_id is not None
    assert "RuntimeError" in (ikinci.neden or "")

    with vt.baglan() as db:
        hata_satiri = db.execute("SELECT durum, neden FROM kart_modeli WHERE id = ?", (ikinci.model_id,)).fetchone()
        assert hata_satiri["durum"] == "hata"
        assert "egitim_deneme_hatasi" in hata_satiri["neden"]
        aktif_id, _ = model.aktif_model(db)
        assert aktif_id == ilk.model_id


def test_geri_don_emekli_varken_ve_yokken(tmp_path: Path):
    vt = _vt_kur(tmp_path)
    p1 = json.dumps(list(_hizli_unutan_parametreler()))
    p2_list = list(_hizli_unutan_parametreler())
    p2_list[0] = 0.2
    p2 = json.dumps(p2_list)

    with vt.baglan(yaz=True) as db:
        id1 = db.execute("""
            INSERT INTO kart_modeli (durum, parametreler, kutuphane, olusturuldu, etkinlesti, birakildi)
            VALUES ('emekli', ?, ?, 1000, 1001, 2000)
        """, (p1, kis.KUTUPHANE)).lastrowid
        id2 = db.execute("""
            INSERT INTO kart_modeli (durum, parametreler, kutuphane, olusturuldu, etkinlesti)
            VALUES ('aktif', ?, ?, 2000, 2001)
        """, (p2, kis.KUTUPHANE)).lastrowid

    # Durum 1: önceki emekli model varken -> id2 emekli, id1 yeniden aktif.
    donus1 = kis.geri_don(vt)
    assert donus1.emekli_edilen_id == id2
    assert donus1.yeni_aktif_id == id1
    with vt.baglan() as db:
        aktif_id, _ = model.aktif_model(db)
        assert aktif_id == id1
        assert db.execute("SELECT durum, birakildi FROM kart_modeli WHERE id = ?", (id2,)).fetchone()["durum"] == "emekli"

    # Durum 2: önceki emekli model yokken -> id1 emekli, varsayılana dönülür.
    with vt.baglan(yaz=True) as db:
        db.execute("DELETE FROM kart_modeli WHERE id = ?", (id2,))
    donus2 = kis.geri_don(vt)
    assert donus2.emekli_edilen_id == id1
    assert donus2.yeni_aktif_id is None
    with vt.baglan() as db:
        aktif_id, param = model.aktif_model(db)
        assert aktif_id is None
        assert param == zamanlama.VARSAYILAN_PARAMETRELER


def test_veri_suzme_geri_alma_silinmis_proje_ve_sizinti_yok(tmp_path: Path):
    vt = _vt_kur(tmp_path)
    kayitlar = kis.sentetik_gecmis_uret(
        _hizli_unutan_parametreler(),
        kart_sayisi=100,
        gun_sayisi=90,
        tohum=3005,
    )
    _kayitlari_yaz(vt, kayitlar)

    with vt.baglan(yaz=True) as db:
        # Geri alınan kayıt (kart_geri_alma) kesinlikle okunmamalı.
        db.execute("""
            INSERT INTO kart_geri_alma (gunluk_id, proje_id, kart_id, kayit, zaman)
            VALUES (99999, 'p1', 'ffffffff', '{"derece":1}', 1750000000)
        """)
        # Bozuk zamanlı kayıt ayıklanıp sayılmalı.
        db.execute("""
            INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun)
            VALUES ('p1', '00000001', 0, 3, '1970-01-01')
        """)

    # Silinmiş projeye ait yetim kayıtlar eğitime girmemeli (foreign_keys dışında simüle edilir).
    ham_db = sqlite3.connect(vt.yol)
    try:
        ham_db.execute("PRAGMA foreign_keys = OFF")
        ham_db.execute("""
            INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun)
            VALUES ('silinmis_proje', 'aaaaaaaa', 1735732800, 3, '2025-01-01'),
                   ('silinmis_proje', 'aaaaaaaa', 1735905600, 3, '2025-01-03')
        """)
        ham_db.commit()
    finally:
        ham_db.close()

    with vt.baglan() as db:
        ozet = kis.veriyi_hazirla(db)

    assert ozet.bozuk_kayit == 1
    assert all(g.kart_anahtari[0] == "p1" for g in ozet.gozlemler)
    assert all(g.kart_anahtari[1] != "ffffffff" for g in ozet.gozlemler)

    # Zaman ayrımı sızıntı testi: eğitimdeki her hedef < T, değerlendirmedeki her hedef >= T.
    ayrim = kis.zaman_ayir(ozet.gozlemler)
    assert ayrim is not None
    egitim, degerlendirme, ayrim_zamani = ayrim
    assert all(g.zaman < ayrim_zamani for g in egitim)
    assert all(g.zaman >= ayrim_zamani for g in degerlendirme)
    assert max(g.zaman for g in egitim) < min(g.zaman for g in degerlendirme)


def test_is_isleyicisi_ve_yinelenen_kuyruk_korumasi(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    vt = _vt_kur(tmp_path)
    kuyruk = IsKuyrugu(vt)

    # Az veride kuyruğa eklenmez.
    assert kart_isler.egitim_gerekirse_kuyruga_ekle(vt, kuyruk) is None

    kayitlar = kis.sentetik_gecmis_uret(
        _hizli_unutan_parametreler(),
        kart_sayisi=180,
        gun_sayisi=140,
        tohum=3001,
    )
    _kayitlari_yaz(vt, kayitlar)

    # İlk çağrı ekler, ikinci çağrı yinelenen iş eklemez.
    is_id = kart_isler.egitim_gerekirse_kuyruga_ekle(vt, kuyruk)
    assert is_id is not None
    assert kart_isler.egitim_gerekirse_kuyruga_ekle(vt, kuyruk) is None
    assert kart_isler.IS_TURU in ISLEYICILER

    # İşçinin aynı geçici veritabanını kullanması için Ayarlar'ı yönlendir.
    class _SahteAyarlar:
        db_yolu = vt.yol

    monkeypatch.setattr(kart_isler, "Ayarlar", _SahteAyarlar)
    alinan = kuyruk.al()
    assert alinan is not None
    assert alinan["id"] == is_id
    assert alinan["tur"] == "kart_modeli_egit"
    assert alinan["yuk"] == {}

    is_calistir(kuyruk, alinan)
    biten = kuyruk.getir(is_id)
    assert biten is not None
    assert biten["durum"] == "bitti"

    with vt.baglan() as db:
        aktif_id, _ = model.aktif_model(db)
        assert aktif_id is not None
