"""Türkçe ve Osmanlıca arama normalleştirme ve FTS5 entegrasyon testleri."""

from __future__ import annotations

import sqlite3

import pytest

from beyin.arama.normallestir import (
    arama_bicimi,
    esanlam_genislet,
    fts_sorgusu,
    kelimeler,
    kucult,
)


class TestKucult:
    def test_turkce_i_ve_noktasiz_i(self) -> None:
        assert kucult("İ") == "i"
        assert len(kucult("İ")) == 1
        assert kucult("I") == "ı"
        assert kucult("I\u0307") == "i"

    def test_kelimeler(self) -> None:
        assert kucult("İSTANBUL") == "istanbul"
        assert kucult("IĞDIR") == "ığdır"
        assert kucult("INALCIK") == "ınalcık"
        assert kucult("KÂNÛNÎ") == "kânûnî"
        assert kucult("ŞEYHÜLİSLÂM") == "şeyhülislâm"

    def test_bos_metin(self) -> None:
        assert kucult("") == ""


class TestAramaBicimi:
    def test_osmanlica_sapka_ve_isaretler(self) -> None:
        assert arama_bicimi("Kânûnî Sultan Süleyman") == "kanuni sultan suleyman"
        assert arama_bicimi("Şeyhülislâm") == "seyhulislam"
        assert arama_bicimi("ʿUlemâ") == "ulema"
        assert arama_bicimi("ʾİlm-i Târîḫ") == "ilm i tarih"
        assert arama_bicimi("Kur'ân-ı Kerîm") == "kuran i kerim"
        assert arama_bicimi("Paşa’nın ‘Osmanlı") == "pasanin osmanli"

    def test_nokta_alti_ceviriyazi_harfleri(self) -> None:
        assert arama_bicimi("Ḥaḳḳ Ṣadā Ẓulüm Ṭımar") == "hakk sada zulum timar"
        assert arama_bicimi("ḥ ṣ ẓ ṭ ḳ Ḥ Ṣ Ẓ Ṭ Ḳ") == "h s z t k h s z t k"

    def test_turkce_klavye_katlama(self) -> None:
        assert arama_bicimi("İnalcık") == "inalcik"
        assert arama_bicimi("INALCIK") == "inalcik"
        assert arama_bicimi("tımar") == "timar"
        assert arama_bicimi("çağdaş öğüt şükür") == "cagdas ogut sukur"

    def test_noktalama_bosluk_ve_rakamlar(self) -> None:
        assert arama_bicimi("1526 Mohaç (h. 932)") == "1526 mohac h 932"
        assert arama_bicimi("   bir   iki...   üç!! ") == "bir iki uc"
        assert arama_bicimi("---...***") == ""
        assert arama_bicimi("") == ""


class TestKelimeler:
    def test_kelime_listesi(self) -> None:
        assert kelimeler("Kânûnî Sultan Süleyman") == ["kanuni", "sultan", "suleyman"]
        assert kelimeler("   ") == []
        assert kelimeler("!!!") == []


class TestFtsSorgusu:
    def test_normal_ve_onekli_sorgu(self) -> None:
        assert fts_sorgusu("kanuni") == '"kanuni"*'
        assert fts_sorgusu("Kânûnî Sultân") == '"kanuni"* "sultan"*'

    def test_tirnakli_sabit_obek(self) -> None:
        assert fts_sorgusu('"Kânûnî Sultan" osmanlı') == '"kanuni sultan" "osmanli"*'
        assert fts_sorgusu('"tek"') == '"tek"'

    def test_kapanmamis_tirnak_ve_bos_girdi(self) -> None:
        assert fts_sorgusu('"kanuni sultan') == '"kanuni"* "sultan"*'
        assert fts_sorgusu("") is None
        assert fts_sorgusu("   ") is None
        assert fts_sorgusu("*") is None
        assert fts_sorgusu('"') is None
        assert fts_sorgusu('""') is None

    def test_ozel_karakter_ve_anahtar_kelime_kacisi(self) -> None:
        assert fts_sorgusu('"a" OR 1=1') == '"a" "or"* "1"* "1"*'
        assert fts_sorgusu("NEAR(") == '"near"*'
        assert fts_sorgusu("AND NOT OR") == '"and"* "not"* "or"*'
        assert fts_sorgusu("baslik:kanuni -sefer") == '"baslik"* "kanuni"* "sefer"*'


class TestEsanlamGenislet:
    def test_tek_kelime_coklu_esanlam(self) -> None:
        sozluk = {
            "kanuni": ["suleyman i", "muhtesem suleyman"],
            "timar": ["dirlik"],
        }
        sonuc = esanlam_genislet(["kanuni"], sozluk)
        assert sonuc == '("kanuni"* OR "suleyman i" OR "muhtesem suleyman")'

    def test_coklu_kelime_and_ile_birlesir(self) -> None:
        sozluk = {"kanuni": ["suleyman i", "muhtesem suleyman"]}
        sonuc = esanlam_genislet(["Kânûnî", "Mohaç"], sozluk)
        assert sonuc == '("kanuni"* OR "suleyman i" OR "muhtesem suleyman") AND "mohac"*'

    def test_tek_kelimelik_esanlam_ve_tekrar_engelleme(self) -> None:
        sozluk = {"Tımar": ["dirlik", "timar", "dirlik"]}
        assert esanlam_genislet(["timar"], sozluk) == '("timar"* OR "dirlik"*)'

    def test_bos_girdi_ve_bos_sozluk(self) -> None:
        assert esanlam_genislet([], {"kanuni": ["suleyman i"]}) is None
        assert esanlam_genislet("   ", {"kanuni": ["suleyman i"]}) is None
        assert esanlam_genislet(["kanuni"], {}) == '"kanuni"*'
        assert esanlam_genislet(["kanuni"], None) == '"kanuni"*'


class TestSqliteFts5Entegrasyon:
    @pytest.fixture
    def fts_db(self) -> sqlite3.Connection:
        conn = sqlite3.connect(":memory:")
        conn.execute(
            "CREATE VIRTUAL TABLE belgeler USING fts5("
            "ozgun, arama, tokenize='unicode61 remove_diacritics 2'"
            ")"
        )
        ornekler = [
            "Kânûnî Sultan Süleyman",
            "Halil İnalcık — Osmanlı İmparatorluğu",
            "Şeyhülislâm Ebussuud Efendi",
            "ʿUlemâ sınıfı ve medreseler",
            "Osmanlı tımar sistemi ve 1526 Mohaç seferi",
            "Süleyman I dönemi ve Mohaç",
        ]
        for metin in ornekler:
            conn.execute(
                "INSERT INTO belgeler (ozgun, arama) VALUES (?, ?)",
                (metin, arama_bicimi(metin)),
            )
        return conn

    def _ara(self, conn: sqlite3.Connection, kullanici_girdisi: str) -> list[str]:
        sorgu = fts_sorgusu(kullanici_girdisi)
        if sorgu is None:
            return []
        satirlar = conn.execute(
            "SELECT ozgun FROM belgeler WHERE arama MATCH ?",
            (sorgu,),
        ).fetchall()
        return [s[0] for s in satirlar]

    def test_turkce_ve_osmanlica_eslesmeler(self, fts_db: sqlite3.Connection) -> None:
        assert self._ara(fts_db, "kanuni") == ["Kânûnî Sultan Süleyman"]
        assert self._ara(fts_db, "Kanunî") == ["Kânûnî Sultan Süleyman"]
        assert self._ara(fts_db, "KANUNÎ") == ["Kânûnî Sultan Süleyman"]

        inalcik_beklenen = ["Halil İnalcık — Osmanlı İmparatorluğu"]
        assert self._ara(fts_db, "inalcik") == inalcik_beklenen
        assert self._ara(fts_db, "INALCIK") == inalcik_beklenen
        assert self._ara(fts_db, "İnalcık") == inalcik_beklenen

        assert self._ara(fts_db, "seyhulislam") == ["Şeyhülislâm Ebussuud Efendi"]
        assert self._ara(fts_db, "ulema") == ["ʿUlemâ sınıfı ve medreseler"]
        assert self._ara(fts_db, "timar") == [
            "Osmanlı tımar sistemi ve 1526 Mohaç seferi"
        ]
        assert self._ara(fts_db, "1526") == [
            "Osmanlı tımar sistemi ve 1526 Mohaç seferi"
        ]

    def test_sabit_obek_aramasi(self, fts_db: sqlite3.Connection) -> None:
        assert self._ara(fts_db, '"sultan suleyman"') == ["Kânûnî Sultan Süleyman"]
        assert self._ara(fts_db, '"suleyman sultan"') == []

    @pytest.mark.parametrize(
        "kotu_girdi",
        ['"a" OR 1=1', "NEAR(", "*", '"', "AND", "OR", "NOT", "ozgun:kanuni", ""],
    )
    def test_kotu_niyetli_girdi_hata_vermez(
        self, fts_db: sqlite3.Connection, kotu_girdi: str
    ) -> None:
        sonuc = self._ara(fts_db, kotu_girdi)
        assert isinstance(sonuc, list)

    def test_esanlam_genislet_fts5_entegrasyonu(self, fts_db: sqlite3.Connection) -> None:
        sozluk = {"kanuni": ["suleyman i", "muhtesem suleyman"]}

        sorgu = esanlam_genislet(kelimeler("kanuni"), sozluk)
        assert sorgu is not None
        sonuclar = [
            s[0]
            for s in fts_db.execute(
                "SELECT ozgun FROM belgeler WHERE arama MATCH ?", (sorgu,)
            ).fetchall()
        ]
        assert set(sonuclar) == {
            "Kânûnî Sultan Süleyman",
            "Süleyman I dönemi ve Mohaç",
        }

        sorgu_mohac = esanlam_genislet(kelimeler("kanuni mohac"), sozluk)
        assert sorgu_mohac is not None
        sonuclar_mohac = [
            s[0]
            for s in fts_db.execute(
                "SELECT ozgun FROM belgeler WHERE arama MATCH ?", (sorgu_mohac,)
            ).fetchall()
        ]
        assert sonuclar_mohac == ["Süleyman I dönemi ve Mohaç"]
