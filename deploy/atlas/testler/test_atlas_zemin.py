"""Tarih Atlası zemin, şehirler, admin-1 ve dizin.json sözleşme testleri.

``deploy/atlas/derle.sh test`` ile ``atlas-derleyici`` imajında ağsız çalışır.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from shapely.geometry import Point, box, mapping

from duzeltme import (
    SiyasiKayit,
    admin1_geometrilerini_yukle,
    duzeltmeleri_uygula,
)
from hat import TAM_ATIF_METNI, dizin_sozlesme_dogrula
from zemin import (
    NATURAL_EARTH_KAYNAKLARI,
    kaynak_temin_et,
    sehir_minz_hesapla,
    sehir_ozelligi_uret,
)


def _ornek_admin1_geojson(yol: Path) -> Path:
    veri = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"adm1_code": "IRQ-3063", "name": "Baghdad"},
                "geometry": mapping(box(43.8, 32.8, 45.0, 33.8)),
            },
            {
                "type": "Feature",
                "properties": {"adm1_code": "TUR-2269", "name": "Istanbul"},
                "geometry": mapping(box(28.5, 40.8, 29.6, 41.4)),
            },
        ],
    }
    yol.write_text(json.dumps(veri), encoding="utf-8")
    return yol


def test_admin1_yukle_ve_kapsam_bolge_duzeltme(tmp_path: Path):
    admin1_yol = _ornek_admin1_geojson(tmp_path / "admin1.geojson")

    # Yalnızca istenen adm1_code yüklenir
    bolgeler = admin1_geometrilerini_yukle(admin1_yol, kodlar={"IRQ-3063"})
    assert set(bolgeler.keys()) == {"IRQ-3063"}
    assert bolgeler["IRQ-3063"].is_valid

    selcuklu = SiyasiKayit(
        ad="Great Seljuk Empire",
        wd="Q3708094",
        bas=1100,
        son=1300,
        geom=box(40.0, 30.0, 50.0, 40.0),
    )
    komsu = SiyasiKayit(
        ad="Komsu Devlet",
        wd="Q999",
        bas=1100,
        son=1300,
        geom=box(50.0, 30.0, 55.0, 40.0),
    )
    duzeltmeler = [
        {
            "id": "d-bagdat-admin1",
            "kapsam": {"bolge": ["IRQ-3063"]},
            "yillar": "1194/1258",
            "kaldir": ["Great Seljuk Empire"],
            "ekle": "Abbasid Caliphate",
            "durum": "dogrulandi",
        }
    ]
    sonuc = duzeltmeleri_uygula(
        [selcuklu, komsu],
        duzeltmeler,
        bolge_geometrileri=bolgeler,
    )

    bagdat = Point(44.4, 33.3)
    selcuklular = sorted(
        [k for k in sonuc if k.ad == "Great Seljuk Empire"], key=lambda k: k.bas
    )
    assert [(k.bas, k.son) for k in selcuklular] == [
        (1100, 1193),
        (1194, 1258),
        (1259, 1300),
    ]
    assert selcuklular[0].geom.contains(bagdat)
    assert not selcuklular[1].geom.contains(bagdat)
    assert selcuklular[1].geom.is_valid
    assert selcuklular[2].geom.contains(bagdat)

    abbasiler = [k for k in sonuc if k.ad == "Abbasid Caliphate"]
    assert len(abbasiler) == 1
    assert (abbasiler[0].bas, abbasiler[0].son) == (1194, 1258)
    assert abbasiler[0].geom.contains(bagdat)
    assert abbasiler[0].geom.is_valid

    # Komşu devlet hiç değişmedi
    komsular = [k for k in sonuc if k.ad == "Komsu Devlet"]
    assert len(komsular) == 1
    assert komsular[0].geom.equals(komsu.geom)


def test_admin1_bilinmeyen_kod_guvenle_atlanir(tmp_path: Path):
    admin1_yol = _ornek_admin1_geojson(tmp_path / "admin1.geojson")
    bolgeler = admin1_geometrilerini_yukle(admin1_yol)
    devlet = SiyasiKayit("Devlet A", "Q1", 1100, 1200, box(40, 30, 50, 40))
    duzeltmeler = [
        {
            "id": "d-yok",
            "kapsam": {"bolge": ["XXX-9999"]},
            "yillar": "1150/1160",
            "kaldir": ["Devlet A"],
            "ekle": "Devlet B",
            "durum": "dogrulandi",
        }
    ]
    sonuc = duzeltmeleri_uygula([devlet], duzeltmeler, bolge_geometrileri=bolgeler)
    assert len(sonuc) == 1
    assert sonuc[0].geom.equals(devlet.geom)


def test_sehir_ozelligi_tam_ve_eksik_alanlar():
    nokta = {"type": "Point", "coordinates": [44.4, 33.3]}

    # Türkçe adı, Wikidata ve GeoNames kimliği olan şehir
    bagdat = sehir_ozelligi_uret(
        {
            "NAME": "Baghdad",
            "NAME_TR": "Bağdat",
            "WIKIDATAID": "Q1530",
            "GEONAMESID": 98182,
            "POP_MAX": 5_054_000,
        },
        nokta,
    )
    assert bagdat is not None
    assert bagdat["properties"] == {
        "ad": "Baghdad",
        "ad_tr": "Bağdat",
        "wd": "Q1530",
        "geonames": 98182,
        "nufus": 5_054_000,
        "minz": 2,
    }

    # NAME_TR boş ve GEONAMESID -99 olan şehir -> ad_tr ve geonames alanları OLMAMALI
    kucuk = sehir_ozelligi_uret(
        {
            "NAME": "Smalltown",
            "NAME_TR": None,
            "WIKIDATAID": "",
            "GEONAMESID": -99,
            "POP_MAX": 12_000,
        },
        nokta,
    )
    assert kucuk is not None
    assert "ad_tr" not in kucuk["properties"]
    assert "geonames" not in kucuk["properties"]
    assert kucuk["properties"] == {
        "ad": "Smalltown",
        "wd": "",
        "nufus": 12_000,
        "minz": 7,
    }

    # Adı olmayan kayıt atlanır
    assert sehir_ozelligi_uret({"NAME": "", "POP_MAX": 1000}, nokta) is None


def test_sehir_minz_esikleri():
    assert sehir_minz_hesapla(10_000_000) == 2
    assert sehir_minz_hesapla(3_000_000) == 2
    assert sehir_minz_hesapla(1_500_000) == 3
    assert sehir_minz_hesapla(500_000) == 4
    assert sehir_minz_hesapla(150_000) == 5
    assert sehir_minz_hesapla(50_000) == 6
    assert sehir_minz_hesapla(5_000) == 7
    assert sehir_minz_hesapla(0) == 7


def test_dizin_json_sozlesme_tamligi():
    gecerli_dilimli = {
        "surum": "abc123def456",
        "atif": TAM_ATIF_METNI,
        "siyasi": "",
        "siyasi_dilimler": [
            {"baslangic": -3399, "bitis": 2024, "adres": "/atlas-veri/siyasi-1.pmtiles"}
        ],
        "etiketler": "/atlas-veri/etiketler-111111111111.pmtiles",
        "zemin": {
            "kabartma": "/atlas-veri/kabartma-222222222222.pmtiles",
            "kara": "/atlas-veri/kara-333333333333.pmtiles",
            "sehirler": "/atlas-veri/sehirler-444444444444.pmtiles",
        },
        "glifler": "/atlas-veri/glifler-555555555555/{fontstack}/{range}.pbf",
    }
    assert dizin_sozlesme_dogrula(gecerli_dilimli) == []

    # Eksik zemin.kabartma ve bozuk glif şablonu yakalanır
    eksik = dict(gecerli_dilimli)
    eksik["zemin"] = {"kabartma": "", "kara": "/atlas-veri/k.pmtiles", "sehirler": "/atlas-veri/s.pmtiles"}
    eksik["glifler"] = "/atlas-veri/glifler/"
    hatalar = dizin_sozlesme_dogrula(eksik)
    assert any("zemin.kabartma" in h for h in hatalar)
    assert any("{fontstack}" in h for h in hatalar)

    # Hem siyasi hem siyasi_dilimler boşsa yakalanır
    bos_siyasi = dict(gecerli_dilimli)
    bos_siyasi["siyasi_dilimler"] = []
    assert any("siyasi" in h for h in dizin_sozlesme_dogrula(bos_siyasi))


def test_kaynak_temin_et_agsiz_ve_sha256(tmp_path: Path):
    yerel = tmp_path / "yerel"
    onbellek = tmp_path / "onbellek"
    yerel.mkdir()
    dosya = yerel / NATURAL_EARTH_KAYNAKLARI["kara_50m"]["dosya"]
    dosya.write_bytes(b"ornek-natural-earth-verisi")

    yol, ozet = kaynak_temin_et(
        "kara_50m",
        yerel_dizin=yerel,
        onbellek_dizini=onbellek,
        agsiz=True,
    )
    assert yol == dosya
    assert ozet["kaynak_turu"] == "yerel"
    assert len(ozet["sha256"]) == 64
    assert ozet["boyut_bayt"] == len(b"ornek-natural-earth-verisi")

    with pytest.raises(FileNotFoundError):
        kaynak_temin_et(
            "kara_10m",
            yerel_dizin=yerel,
            onbellek_dizini=onbellek,
            agsiz=True,
        )
