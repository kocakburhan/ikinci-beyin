"""Tarih Atlası sınır düzeltme ve siyasi katman birim testleri.

Bu testler ``shapely`` ve ``pyproj`` gerektirdiği için ``atlas-derleyici``
Docker imajı içinde ``deploy/atlas/derle.sh test`` ile çalıştırılır.
"""

from __future__ import annotations

import math

import pytest
from shapely.geometry import Point, Polygon, box

from duzeltme import (
    SiyasiKayit,
    cliopatria_yili_to_astronomik,
    duzeltmeleri_uygula,
    nokta_tampon_km,
    yil_araligi_coz,
)
from siyasi import alan_km2_hesapla, etiket_ozelligi_uret, renkleri_ata


def test_cliopatria_yil_donusumu():
    # Pozitif MS yılları değişmez
    assert cliopatria_yili_to_astronomik(1) == 1
    assert cliopatria_yili_to_astronomik(1141) == 1141
    assert cliopatria_yili_to_astronomik(2024) == 2024
    # Cliopatria'da ToYear=0 -> MÖ 1 = astronomik 0
    assert cliopatria_yili_to_astronomik(0) == 0
    # Negatif tarihsel MÖ yılları -> astronomik (y + 1)
    assert cliopatria_yili_to_astronomik(-1) == 0
    assert cliopatria_yili_to_astronomik(-14) == -13
    assert cliopatria_yili_to_astronomik(-31) == -30
    assert cliopatria_yili_to_astronomik(-3400) == -3399
    # Roma İmparatorluğu geçişi (-14, 0) + (1, 5) boşluksuz ve örtüşmesiz
    assert (
        cliopatria_yili_to_astronomik(-14),
        cliopatria_yili_to_astronomik(0),
    ) == (-13, 0)
    assert (
        cliopatria_yili_to_astronomik(1),
        cliopatria_yili_to_astronomik(5),
    ) == (1, 5)


def test_yil_araligi_coz():
    assert yil_araligi_coz("1194/1258") == (1194, 1258)
    assert yil_araligi_coz("-330/-323") == (-330, -323)
    assert yil_araligi_coz(1141) == (1141, 1141)
    with pytest.raises(ValueError):
        yil_araligi_coz("1258/1194")


def test_yil_bolme_ve_kaldir_ekle_yeni_alan():
    # Selçuklu 1100..1300 arasında [40..50, 30..40] karesini kaplıyor
    selcuklu = SiyasiKayit(
        ad="Great Seljuk Empire",
        wd="Q3708094",
        bas=1100,
        son=1300,
        geom=box(40.0, 30.0, 50.0, 40.0),
    )
    # Abbasi yalnızca 1000..1150 arasında var (1194..1258'de yok)
    abbasi_eski = SiyasiKayit(
        ad="Abbasid Caliphate",
        wd="Q12536",
        bas=1000,
        son=1150,
        geom=box(43.0, 32.0, 46.0, 35.0),
    )
    duzeltmeler = [
        {
            "id": "d-bagdat-1194",
            "kapsam": {"yerler": [{"yer": "bagdat", "yaricap_km": 60}]},
            "yillar": "1194/1258",
            "kaldir": ["Great Seljuk Empire"],
            "ekle": "Q12536",
            "oncelik": 0,
            "durum": "dogrulandi",
        }
    ]
    sonuc = duzeltmeleri_uygula(
        [selcuklu, abbasi_eski],
        duzeltmeler,
        yer_koordinatlari={"bagdat": (33.3, 44.4)},
    )

    selcuklular = sorted(
        [k for k in sonuc if k.ad == "Great Seljuk Empire"], key=lambda k: k.bas
    )
    assert [(k.bas, k.son) for k in selcuklular] == [
        (1100, 1193),
        (1194, 1258),
        (1259, 1300),
    ]
    bagdat = Point(44.4, 33.3)
    assert selcuklular[0].geom.contains(bagdat)
    assert not selcuklular[1].geom.contains(bagdat)
    assert selcuklular[1].geom.is_valid
    assert selcuklular[2].geom.contains(bagdat)

    abbasiler = sorted(
        [k for k in sonuc if k.wd == "Q12536"], key=lambda k: k.bas
    )
    assert [(k.bas, k.son) for k in abbasiler] == [(1000, 1150), (1194, 1258)]
    assert abbasiler[1].ad == "Abbasid Caliphate"
    assert abbasiler[1].geom.contains(bagdat)
    assert abbasiler[1].geom.is_valid


def test_yalnizca_kaldir_devletinden_cikarir_komsu_degismez():
    devlet_a = SiyasiKayit(
        ad="Devlet A", wd="Q1", bas=1100, son=1300, geom=box(40.0, 30.0, 48.0, 38.0)
    )
    # Devlet B, A ile örtüşen başka bir egemenlik (kaldir listesinde DEĞİL)
    devlet_b = SiyasiKayit(
        ad="Devlet B", wd="Q2", bas=1100, son=1300, geom=box(43.0, 32.0, 46.0, 35.0)
    )
    # Devlet C, A'ya sınır komşusu (kaldir listesinde DEĞİL)
    devlet_c = SiyasiKayit(
        ad="Devlet C", wd="Q3", bas=1100, son=1300, geom=box(48.0, 30.0, 54.0, 38.0)
    )

    duzeltmeler = [
        {
            "id": "d-sadece-a",
            "kapsam": {
                "yerler": [{"koordinat": [33.3, 44.4], "yaricap_km": 60}]
            },
            "yillar": "1194/1258",
            "kaldir": ["Q1"],
            "ekle": "Devlet D",
            "durum": "dogrulandi",
        }
    ]
    sonuc = duzeltmeleri_uygula([devlet_a, devlet_b, devlet_c], duzeltmeler)

    b_son = [k for k in sonuc if k.ad == "Devlet B"]
    c_son = [k for k in sonuc if k.ad == "Devlet C"]
    assert len(b_son) == 1
    assert b_son[0].bas == 1100 and b_son[0].son == 1300
    assert b_son[0].geom.equals(devlet_b.geom)

    assert len(c_son) == 1
    assert c_son[0].bas == 1100 and c_son[0].son == 1300
    assert c_son[0].geom.equals(devlet_c.geom)

    # Devlet A 1194..1258'de kaybetti, Devlet D kazandı
    a_orta = [k for k in sonuc if k.ad == "Devlet A" and k.bas == 1194][0]
    d_yeni = [k for k in sonuc if k.ad == "Devlet D"][0]
    assert not a_orta.geom.contains(Point(44.4, 33.3))
    assert d_yeni.geom.contains(Point(44.4, 33.3))


def test_soruldu_ve_onemsiz_uygulanmaz():
    devlet_a = SiyasiKayit(
        ad="Devlet A", wd="Q1", bas=1100, son=1300, geom=box(40.0, 30.0, 50.0, 40.0)
    )
    duzeltmeler = [
        {
            "id": "d-soruldu",
            "kapsam": {"yerler": [{"koordinat": [33.3, 44.4], "yaricap_km": 60}]},
            "yillar": "1194/1258",
            "kaldir": ["Devlet A"],
            "ekle": "Devlet B",
            "durum": "soruldu",
        },
        {
            "id": "d-onemsiz",
            "kapsam": {"yerler": [{"koordinat": [33.3, 44.4], "yaricap_km": 60}]},
            "yillar": "1194/1258",
            "kaldir": ["Devlet A"],
            "ekle": "Devlet B",
            "durum": "onemsiz",
        },
    ]
    sonuc = duzeltmeleri_uygula([devlet_a], duzeltmeler)
    assert len(sonuc) == 1
    assert sonuc[0].bas == 1100 and sonuc[0].son == 1300
    assert sonuc[0].geom.equals(devlet_a.geom)


def test_belirsiz_ekleme():
    devlet_a = SiyasiKayit(
        ad="Devlet A", wd="Q1", bas=1100, son=1200, geom=box(40.0, 30.0, 50.0, 40.0)
    )
    duzeltmeler = [
        {
            "id": "d-belirsiz",
            "kapsam": {"yerler": [{"koordinat": [33.3, 44.4], "yaricap_km": 50}]},
            "yillar": "1140/1150",
            "kaldir": ["Devlet A"],
            "ekle": "belirsiz",
            "durum": "dogrulandi",
        }
    ]
    sonuc = duzeltmeleri_uygula([devlet_a], duzeltmeler)
    belirsizler = [k for k in sonuc if k.belirsiz]
    assert len(belirsizler) == 1
    assert belirsizler[0].ad == "Belirsiz"
    assert belirsizler[0].bas == 1140 and belirsizler[0].son == 1150
    assert belirsizler[0].geom.contains(Point(44.4, 33.3))
    assert belirsizler[0].geom.is_valid


def test_ekle_mevcut_devlete_birlesir_ve_yillari_boler():
    devlet_e = SiyasiKayit(
        ad="Devlet E", wd="Q5", bas=1150, son=1300, geom=box(40.0, 30.0, 43.0, 35.0)
    )
    duzeltmeler = [
        {
            "id": "d-genislet",
            "kapsam": {"yerler": [{"koordinat": [33.3, 44.4], "yaricap_km": 80}]},
            "yillar": "1194/1258",
            "kaldir": [],
            "ekle": "Devlet E",
            "durum": "dogrulandi",
        }
    ]
    sonuc = duzeltmeleri_uygula([devlet_e], duzeltmeler)
    e_ler = sorted(sonuc, key=lambda k: k.bas)
    assert [(k.bas, k.son) for k in e_ler] == [
        (1150, 1193),
        (1194, 1258),
        (1259, 1300),
    ]
    assert not e_ler[0].geom.contains(Point(44.4, 33.3))
    assert e_ler[1].geom.contains(Point(44.4, 33.3))
    assert e_ler[1].geom.contains(Point(41.0, 32.0))
    assert e_ler[1].geom.is_valid
    assert not e_ler[2].geom.contains(Point(44.4, 33.3))


def test_yaricap_tampon_alani():
    tampon = nokta_tampon_km(33.3, 44.4, 60.0)
    assert tampon.is_valid
    assert tampon.contains(Point(44.4, 33.3))
    beklenen = math.pi * 60.0 * 60.0  # ~11309.7 km²
    alan = alan_km2_hesapla(tampon)
    assert abs(alan - beklenen) / beklenen < 0.02


def test_renklendirme_sabit_ve_komsu_farkli():
    kayitlar = [
        SiyasiKayit("A", "Q1", 1000, 1100, box(0, 0, 10, 10)),
        SiyasiKayit("A", "Q1", 1101, 1200, box(0, 0, 12, 10)),
        SiyasiKayit("B", "Q2", 1000, 1100, box(10, 0, 20, 10)),
        SiyasiKayit("C", "Q3", 1000, 1100, box(0, 10, 20, 20)),
    ]
    renkler, cakisma = renkleri_ata(kayitlar)
    assert cakisma == 0
    assert set(renkler.keys()) == {"A", "B", "C"}
    assert len({renkler["A"], renkler["B"], renkler["C"]}) == 3
    for r in renkler.values():
        assert 0 <= r <= 11


def test_etiket_noktasi_icbukey_poligon_icinde():
    # İçbükey C şekilli poligon (centroid dışarıda kalır)
    c_sekil = Polygon(
        [(0, 0), (10, 0), (10, 2), (2, 2), (2, 8), (10, 8), (10, 10), (0, 10), (0, 0)]
    )
    kayit = SiyasiKayit("C Devleti", "Q99", 1100, 1200, c_sekil, alan_km2=500_000.0)
    oz = etiket_ozelligi_uret(kayit)
    lon, lat = oz["geometry"]["coordinates"]
    assert c_sekil.contains(Point(lon, lat))
    pr = oz["properties"]
    assert pr["ad"] == "C Devleti"
    assert pr["bas"] == 1100 and pr["son"] == 1200
    assert -65.0 <= pr["aci"] <= 65.0
    assert 0.0 <= pr["onem"] <= 1.0
    assert 0.75 <= pr["olcek"] <= 1.60
    assert pr["minz"] == 2
