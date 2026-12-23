"""Atlas derleyici soket hizmeti (hizmet.py) ve hızlı yol testleri.

``deploy/atlas/derle.sh test`` ile ``atlas-derleyici`` imajında ağsız çalışır.
"""

from __future__ import annotations

import json
import socket
import threading
import time
import zipfile
from pathlib import Path

from shapely.geometry import box, mapping

from hat import _mevcut_zemin_ve_glifler
from hizmet import (
    SinirSorgulayici,
    duzeltmeler_yaml_dogrula,
    istek_isle,
    surumleri_guncelle_ve_temizle,
)


def _ornek_cliopatria_yaz(yol: Path, *, zip_olarak: bool = False) -> Path:
    veri = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "Type": "POLITY",
                    "Name": "Great Seljuk Empire",
                    "Wikidata": "Q3708094",
                    "FromYear": 1037,
                    "ToYear": 1194,
                },
                "geometry": mapping(box(50.0, 30.0, 70.0, 42.0)),
            },
            {
                "type": "Feature",
                "properties": {
                    "Type": "POLITY",
                    "Name": "Roman Empire",
                    "Wikidata": "Q2277",
                    "FromYear": -14,
                    "ToYear": 0,
                },
                "geometry": mapping(box(10.0, 35.0, 30.0, 46.0)),
            },
        ],
    }
    metin = json.dumps(veri)
    if zip_olarak:
        with zipfile.ZipFile(yol, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("cliopatria.geojson", metin)
    else:
        yol.write_text(metin, encoding="utf-8")
    return yol


def _ornek_dizin(surum: str, siyasi_ad: str, etiket_ad: str) -> dict:
    return {
        "surum": surum,
        "atif": "Atıf",
        "siyasi": "",
        "siyasi_dilimler": [
            {"baslangic": -3399, "bitis": 2024, "adres": f"/atlas-veri/{siyasi_ad}"}
        ],
        "etiketler": f"/atlas-veri/{etiket_ad}",
        "zemin": {
            "kabartma": "/atlas-veri/kabartma-sabit.pmtiles",
            "kara": "/atlas-veri/kara-sabit.pmtiles",
            "sehirler": "/atlas-veri/sehirler-sabit.pmtiles",
        },
        "glifler": "/atlas-veri/glifler-sabit/{fontstack}/{range}.pbf",
    }


def test_girdi_boyut_siniri_ve_guvenli_yaml(tmp_path: Path):
    sorgulayici = SinirSorgulayici(tmp_path)

    # Boyut sınırı aşımı
    buyuk = json.dumps({"islem": "derle", "duzeltmeler_yaml": "a" * 500}).encode("utf-8")
    yanit = istek_isle(
        buyuk,
        kaynak_dizini=tmp_path,
        cikti_dizini=tmp_path,
        sorgulayici=sorgulayici,
        max_istek_bayt=128,
    )
    assert yanit["tamam"] is False
    assert "boyut" in yanit["hata"].lower()

    # Güvensiz YAML etiketi reddedilir (safe_load)
    saldiri = json.dumps(
        {
            "islem": "derle",
            "duzeltmeler_yaml": "!!python/object/apply:os.system ['echo pwn']\n",
        }
    ).encode("utf-8")
    yanit_yaml = istek_isle(
        saldiri,
        kaynak_dizini=tmp_path,
        cikti_dizini=tmp_path,
        sorgulayici=sorgulayici,
    )
    assert yanit_yaml["tamam"] is False

    # Geçerli YAML kabul edilir
    assert duzeltmeler_yaml_dogrula("duzeltmeler:\n  - id: d-1\n") == [{"id": "d-1"}]
    assert duzeltmeler_yaml_dogrula("") == []

    # Bilinmeyen işlem reddedilir
    yanit_bilinmeyen = istek_isle(
        json.dumps({"islem": "sil"}).encode("utf-8"),
        kaynak_dizini=tmp_path,
        cikti_dizini=tmp_path,
        sorgulayici=sorgulayici,
    )
    assert yanit_bilinmeyen["tamam"] is False


def test_atomik_dizin_gecisi_ve_hata_korumasi(tmp_path: Path):
    cikti = tmp_path / "veri"
    cikti.mkdir()
    eski_dizin = _ornek_dizin("v1", "siyasi-v1.pmtiles", "etiketler-v1.pmtiles")
    (cikti / "dizin.json").write_text(json.dumps(eski_dizin), encoding="utf-8")

    sorgulayici = SinirSorgulayici(tmp_path)

    def basarisiz_derle(**_kwargs):
        raise TimeoutError("Atlas derleme süresi aşıldı.")

    yanit_hata = istek_isle(
        json.dumps({"islem": "derle", "duzeltmeler_yaml": ""}).encode("utf-8"),
        kaynak_dizini=tmp_path,
        cikti_dizini=cikti,
        sorgulayici=sorgulayici,
        derleyici=basarisiz_derle,
    )
    assert yanit_hata["tamam"] is False
    assert "süre" in yanit_hata["hata"].lower()
    # Başarısız derleme mevcut dizin.json'ı bozmaz
    assert json.loads((cikti / "dizin.json").read_text(encoding="utf-8"))["surum"] == "v1"

    yeni_dizin = _ornek_dizin("v2", "siyasi-v2.pmtiles", "etiketler-v2.pmtiles")

    def basarili_derle(**_kwargs):
        gecici = cikti / ".dizin.json.tmp"
        gecici.write_text(json.dumps(yeni_dizin), encoding="utf-8")
        gecici.replace(cikti / "dizin.json")
        return yeni_dizin

    yanit_ok = istek_isle(
        json.dumps({"islem": "derle", "duzeltmeler_yaml": ""}).encode("utf-8"),
        kaynak_dizini=tmp_path,
        cikti_dizini=cikti,
        sorgulayici=sorgulayici,
        derleyici=basarili_derle,
    )
    assert yanit_ok["tamam"] is True
    assert yanit_ok["surum"] == "v2"
    assert json.loads((cikti / "dizin.json").read_text(encoding="utf-8"))["surum"] == "v2"


def test_surum_temizligi_son_iki_surum_korunur(tmp_path: Path):
    # Ortak zemin ve glif dosyaları
    for ad in ("kabartma-sabit.pmtiles", "kara-sabit.pmtiles", "sehirler-sabit.pmtiles"):
        (tmp_path / ad).write_bytes(b"zemin")
    (tmp_path / "glifler-sabit").mkdir()
    (tmp_path / "glifler-sabit" / "0-255.pbf").write_bytes(b"pbf")

    # v1
    (tmp_path / "siyasi-v1.pmtiles").write_bytes(b"v1")
    (tmp_path / "etiketler-v1.pmtiles").write_bytes(b"v1")
    d1 = _ornek_dizin("v1", "siyasi-v1.pmtiles", "etiketler-v1.pmtiles")
    assert surumleri_guncelle_ve_temizle(tmp_path, d1) == []

    # v2 -> v1 ve v2 ikisi de korunur
    (tmp_path / "siyasi-v2.pmtiles").write_bytes(b"v2")
    (tmp_path / "etiketler-v2.pmtiles").write_bytes(b"v2")
    d2 = _ornek_dizin("v2", "siyasi-v2.pmtiles", "etiketler-v2.pmtiles")
    assert surumleri_guncelle_ve_temizle(tmp_path, d2, d1) == []
    assert (tmp_path / "siyasi-v1.pmtiles").is_file()
    assert (tmp_path / "siyasi-v2.pmtiles").is_file()

    # v3 -> v1 temizlenir, v2, v3 ve ortak zemin/glifler korunur
    (tmp_path / "siyasi-v3.pmtiles").write_bytes(b"v3")
    (tmp_path / "etiketler-v3.pmtiles").write_bytes(b"v3")
    d3 = _ornek_dizin("v3", "siyasi-v3.pmtiles", "etiketler-v3.pmtiles")
    silinenler = surumleri_guncelle_ve_temizle(tmp_path, d3, d2)
    assert set(silinenler) == {"siyasi-v1.pmtiles", "etiketler-v1.pmtiles"}
    assert not (tmp_path / "siyasi-v1.pmtiles").exists()
    assert (tmp_path / "siyasi-v2.pmtiles").is_file()
    assert (tmp_path / "siyasi-v3.pmtiles").is_file()
    assert (tmp_path / "kabartma-sabit.pmtiles").is_file()
    assert (tmp_path / "glifler-sabit").is_dir()


def test_sorgu_nokta_yil_zip_ve_hata(tmp_path: Path):
    _ornek_cliopatria_yaz(tmp_path / "cliopatria.geojson.zip", zip_olarak=True)
    sorgulayici = SinirSorgulayici(tmp_path)

    yanit = istek_isle(
        json.dumps(
            {
                "islem": "sorgu",
                "noktalar": [
                    {"koordinat": [37.66, 61.83], "yil": 1141},
                    {"koordinat": [41.9, 12.5], "yil": 0},
                    {"koordinat": [37.66, 61.83], "yil": 1500},
                ],
            }
        ).encode("utf-8"),
        kaynak_dizini=tmp_path,
        cikti_dizini=tmp_path,
        sorgulayici=sorgulayici,
    )
    assert yanit["tamam"] is True
    assert yanit["sonuclar"] == [
        {
            "koordinat": [37.66, 61.83],
            "yil": 1141,
            "cliopatria": "Great Seljuk Empire",
            "devletler": ["Great Seljuk Empire"],
        },
        {
            "koordinat": [41.9, 12.5],
            "yil": 0,
            "cliopatria": "Roman Empire",
            "devletler": ["Roman Empire"],
        },
        {
            "koordinat": [37.66, 61.83],
            "yil": 1500,
            "cliopatria": None,
            "devletler": [],
        },
    ]

    # Geçersiz koordinat hata döner
    hatali = istek_isle(
        json.dumps({"islem": "sorgu", "noktalar": [{"koordinat": [95, 10], "yil": 1141}]}).encode("utf-8"),
        kaynak_dizini=tmp_path,
        cikti_dizini=tmp_path,
        sorgulayici=sorgulayici,
    )
    assert hatali["tamam"] is False


def test_hat_mevcut_zemin_ve_glifler_kontrolu(tmp_path: Path):
    dizin = _ornek_dizin("v1", "siyasi-v1.pmtiles", "etiketler-v1.pmtiles")
    (tmp_path / "dizin.json").write_text(json.dumps(dizin), encoding="utf-8")
    # Dosyalar henüz yoksa None döner
    assert _mevcut_zemin_ve_glifler(tmp_path, "/atlas-veri/") is None

    for ad in ("kabartma-sabit.pmtiles", "kara-sabit.pmtiles", "sehirler-sabit.pmtiles"):
        (tmp_path / ad).write_bytes(b"ok")
    (tmp_path / "glifler-sabit").mkdir()

    sonuc = _mevcut_zemin_ve_glifler(tmp_path, "/atlas-veri/")
    assert sonuc == (dizin["zemin"], dizin["glifler"])
