from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from beyin.ayarlar import Ayarlar
from beyin.giris import eslestirme_kodu_uret
from beyin.kartlar import istatistik
from beyin.kartlar.istatistik import (
    GOZLEM_ARALIGI_SN,
    bugun_dereceleri,
    gecikmeli_gozlemler,
    ogrenme_egrisi,
    seri,
    son_yedi_gun,
    zorlanilanlar,
)
from beyin.kartlar.zamanlama import ISTANBUL
from beyin.kaynak.depo import markdown
from beyin.kaynak.indeks import Indeks
from beyin.main import create_app


def _uygulama_routerini_bagla(app):
    yollar = {getattr(rota, "path", None) for rota in app.routes}
    if "/api/kartlar/istatistik" not in yollar:
        app.include_router(istatistik.router, prefix="/api")
    return app


@pytest.fixture(autouse=True)
def _router_ekle(app):
    _uygulama_routerini_bagla(app)


def _ders_olustur(istemci, proje_id="ders-a", ad="Ders A", tur="ders"):
    cevap = istemci.post("/api/projeler", json={"id": proje_id, "ad": ad, "tur": tur})
    assert cevap.status_code == 201, cevap.json()
    return cevap.json()


def _kartlar_yaz(app, proje_id, icerik, *, commit=True, mesaj="Kartlar güncellendi"):
    yol = app.state.vault.yol(f"dersler/{proje_id}/kartlar.md")
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(icerik, encoding="utf-8")
    if commit:
        app.state.vault.commit(mesaj, "ajan")


def _wiki_ekle(app, id, baslik, tip="kavram"):
    yol = f"wiki/kavramlar/{id}.md"
    hedef = app.state.vault.yol(yol)
    hedef.parent.mkdir(parents=True, exist_ok=True)
    ust = {"id": id, "tip": tip, "baslik": baslik, "durum": "taslak", "guncellendi": "2026-12-06"}
    hedef.write_text(markdown(ust, "\n## Tanım\n\nKısa açıklama.\n"), encoding="utf-8")
    app.state.vault.commit(f"Wiki {id}", "ajan")
    Indeks(app.state.vt, app.state.vault).wiki_indeksle(lambda *_: None)
    return yol


def _ts(yil, ay, gun, saat, dakika=0):
    return int(datetime(yil, ay, gun, saat, dakika, tzinfo=ISTANBUL).timestamp())


def _kayit(id_, proje_id, kart_id, zaman, derece, yerel_gun):
    return (id_, proje_id, kart_id, zaman, derece, yerel_gun)


def _kayit_ekle(app, proje_id, kart_id, zaman, derece, yerel_gun, *, onceki_fsrs=None, sure_ms=None):
    with app.state.vt.baglan(yaz=True) as db:
        return db.execute(
            """
            INSERT INTO kart_tekrar_gunlugu
                (proje_id, kart_id, zaman, derece, sure_ms, onceki_fsrs, yerel_gun)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (proje_id, kart_id, zaman, derece, sure_ms, onceki_fsrs, yerel_gun),
        ).lastrowid


def test_gecikmeli_gozlemler_kurallari():
    # Gece yarısı: öğrenme günü 23:55, ertesi gün 00:05 ve aynı günün 10:00 kaydı gözlem değil.
    gece = [
        _kayit(1, "d", "a", _ts(2026, 12, 8, 23, 55), 4, "2026-12-08"),
        _kayit(2, "d", "a", _ts(2026, 12, 9, 0, 5), 3, "2026-12-09"),
        _kayit(3, "d", "a", _ts(2026, 12, 9, 10, 0), 2, "2026-12-09"),
    ]
    assert gecikmeli_gozlemler(gece)[("d", "a")] == []

    # Sonraki günün ilk kaydı 24 saat sonra ise gözlem; atlanan günün son kaydı
    # "önceki planlı kayıt" olarak kullanılır.
    gece.append(_kayit(4, "d", "a", _ts(2026, 12, 10, 10, 0), 2, "2026-12-10"))
    gozlem = gecikmeli_gozlemler(gece)[("d", "a")]
    assert len(gozlem) == 1
    assert gozlem[0][0] == 1
    assert gozlem[0][1] == _ts(2026, 12, 10, 10, 0)
    assert gozlem[0][2] == 2
    assert gozlem[0][3] == pytest.approx(1.0)

    # Tam 8 saat eşiği gözlem sayılır (yerel gün değişmiş olmalı).
    assert GOZLEM_ARALIGI_SN == 8 * 3600
    esik = [
        _kayit(1, "d", "b", _ts(2026, 12, 8, 20, 0), 4, "2026-12-08"),
        _kayit(2, "d", "b", _ts(2026, 12, 9, 4, 0), 3, "2026-12-09"),
    ]
    esik_gozlem = gecikmeli_gozlemler(esik)[("d", "b")]
    assert len(esik_gozlem) == 1
    assert esik_gozlem[0][0] == 1
    assert esik_gozlem[0][2] == 3
    assert esik_gozlem[0][3] == pytest.approx(8 / 24)

    # Aynı günün ikinci kaydı gözlem değildir; öğrenme günü tamamen dışarıdadır.
    ayni_gun = [
        _kayit(1, "d", "c", _ts(2026, 12, 8, 10, 0), 4, "2026-12-08"),
        _kayit(2, "d", "c", _ts(2026, 12, 8, 15, 0), 1, "2026-12-08"),
        _kayit(3, "d", "c", _ts(2026, 12, 9, 10, 0), 4, "2026-12-09"),
        _kayit(4, "d", "c", _ts(2026, 12, 9, 22, 0), 1, "2026-12-09"),
    ]
    c_gozlem = gecikmeli_gozlemler(ayni_gun)[("d", "c")]
    assert len(c_gozlem) == 1
    assert c_gozlem[0][2] == 4


def test_ogrenme_egrisi_bos_gozlem():
    kayitlar = [_kayit(1, "d", "a", _ts(2026, 12, 8, 10, 0), 4, "2026-12-08")]
    gozlemler = gecikmeli_gozlemler(kayitlar)
    egri = ogrenme_egrisi(gozlemler, {("d", "a"): "2026-12-08"}, "2026-12-09")
    assert egri == {"noktalar": [], "kart_sayisi": 1, "gozlem_sayisi": 0}


def test_son_yedi_gun_seri_ve_bugun_dereceleri():
    bugun = "2026-12-10"
    kayitlar = [
        _kayit(1, "d", "a", _ts(2026, 12, 3, 10, 0), 4, "2026-12-03"),
        _kayit(2, "d", "a", _ts(2026, 12, 9, 10, 0), 2, "2026-12-09"),
        _kayit(3, "d", "b", _ts(2026, 12, 9, 11, 0), 3, "2026-12-09"),
        _kayit(4, "d", "a", _ts(2026, 12, 10, 9, 0), 1, "2026-12-10"),
        _kayit(5, "d", "a", _ts(2026, 12, 10, 10, 0), 1, "2026-12-10"),
        _kayit(6, "d", "b", _ts(2026, 12, 10, 11, 0), 4, "2026-12-10"),
    ]
    son7 = son_yedi_gun(kayitlar, bugun)
    assert [gun["gun"] for gun in son7] == [
        "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07",
        "2026-12-08", "2026-12-09", "2026-12-10",
    ]
    assert son7[0] == {"gun": "2026-12-04", "kart": 0, "degerlendirme": 0}
    assert son7[-2] == {"gun": "2026-12-09", "kart": 2, "degerlendirme": 2}
    assert son7[-1] == {"gun": "2026-12-10", "kart": 2, "degerlendirme": 3}
    assert bugun_dereceleri(kayitlar, bugun) == {"1": 2, "2": 0, "3": 0, "4": 1}

    # Bugün kayıt yoksa dünden geriye sayılır.
    dun = [
        _kayit(1, "d", "a", _ts(2026, 12, 9, 10, 0), 2, "2026-12-09"),
        _kayit(2, "d", "a", _ts(2026, 12, 8, 10, 0), 2, "2026-12-08"),
    ]
    assert seri(dun, bugun) == {"gun": 2, "bugun_calisildi": False}

    # Boşluklu günlerde seri kesilir; bugün varsa bugünden sayılır.
    bosluklu = [
        _kayit(1, "d", "a", _ts(2026, 12, 10, 10, 0), 2, "2026-12-10"),
        _kayit(2, "d", "a", _ts(2026, 12, 9, 10, 0), 2, "2026-12-09"),
        _kayit(3, "d", "a", _ts(2026, 12, 7, 10, 0), 2, "2026-12-07"),
    ]
    assert seri(bosluklu, bugun) == {"gun": 2, "bugun_calisildi": True}
    assert seri([], bugun) == {"gun": 0, "bugun_calisildi": False}


def test_zorlanilanlar_tekrarlanan_unutma():
    bugun = "2026-12-10"
    kayitlar = [
        # a: son 5 gecikmeli gözleminde farklı günlerde 2 kez 1 -> tekrarlanan.
        _kayit(1, "d", "aaaaaa", _ts(2026, 12, 7, 9, 0), 4, "2026-12-07"),
        _kayit(2, "d", "aaaaaa", _ts(2026, 12, 8, 9, 0), 1, "2026-12-08"),
        _kayit(3, "d", "aaaaaa", _ts(2026, 12, 9, 9, 0), 1, "2026-12-09"),
        _kayit(4, "d", "aaaaaa", _ts(2026, 12, 10, 9, 0), 2, "2026-12-10"),
        # b: aynı günde iki 1 (ikincisi gözlem değil) -> tekrarlanan değil.
        _kayit(5, "d", "bbbbbb", _ts(2026, 12, 9, 8, 0), 4, "2026-12-09"),
        _kayit(6, "d", "bbbbbb", _ts(2026, 12, 10, 9, 0), 1, "2026-12-10"),
        _kayit(7, "d", "bbbbbb", _ts(2026, 12, 10, 12, 0), 1, "2026-12-10"),
        # c: bugünkü son derece 3 -> zorlanılan değil.
        _kayit(8, "d", "cccccc", _ts(2026, 12, 8, 9, 0), 4, "2026-12-08"),
        _kayit(9, "d", "cccccc", _ts(2026, 12, 10, 9, 0), 3, "2026-12-10"),
        # d: bugün kaydı yok -> listelenmez.
        _kayit(10, "d", "dddddd", _ts(2026, 12, 8, 9, 0), 4, "2026-12-08"),
        _kayit(11, "d", "dddddd", _ts(2026, 12, 9, 9, 0), 1, "2026-12-09"),
    ]
    assert zorlanilanlar(kayitlar, bugun) == [
        {
            "proje_id": "d",
            "kart_id": "aaaaaa",
            "son_derece": 2,
            "unutma_gunu": 2,
            "tekrarlanan": True,
        },
        {
            "proje_id": "d",
            "kart_id": "bbbbbb",
            "son_derece": 1,
            "unutma_gunu": 1,
            "tekrarlanan": False,
        },
    ]


def test_kabul_ornegi_egri_ve_geri_alma(app, oturumlu, monkeypatch):
    simdi = [datetime(2026, 12, 9, 12, 0, tzinfo=UTC)]
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi[0])

    _ders_olustur(oturumlu, "ders-a", "Ders A")
    _ders_olustur(oturumlu, "ders-b", "Ders B")
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:aaaaaa -->\n**S:** A sorusu\n**C:** A cevabı\n"
        "---\n<!-- kart:bbbbbb -->\n**S:** B sorusu\n**C:** B cevabı\n",
    )
    _kartlar_yaz(
        app,
        "ders-b",
        "---\n<!-- kart:cccccc -->\n**S:** C sorusu\n**C:** C cevabı\n",
    )

    # İlk gün: yeni kartların öğrenme günü (gözlem değil).
    for proje_id, kart_id in (
        ("ders-a", "aaaaaa"), ("ders-a", "bbbbbb"), ("ders-b", "cccccc"),
    ):
        _kayit_ekle(app, proje_id, kart_id, _ts(2026, 12, 8, 10, 0), 4, "2026-12-08")

    # Ertesi gün: A=1, B=2, C=4 -> tur 1 genel 2/3, ilk ders 1/2.
    _kayit_ekle(app, "ders-a", "aaaaaa", _ts(2026, 12, 9, 10, 0), 1, "2026-12-09")
    _kayit_ekle(app, "ders-a", "bbbbbb", _ts(2026, 12, 9, 10, 0), 2, "2026-12-09")
    c_kayit_id = _kayit_ekle(app, "ders-b", "cccccc", _ts(2026, 12, 9, 10, 0), 4, "2026-12-09")

    genel = oturumlu.get("/api/kartlar/istatistik").json()
    assert genel["bugun"] == "2026-12-09"
    assert genel["egri"] == {
        "noktalar": [{"tur": 1, "pay": 2, "payda": 3, "tamam": True, "ortanca_gun": 1.0}],
        "kart_sayisi": 3,
        "gozlem_sayisi": 3,
    }
    ilk_ders = oturumlu.get("/api/kartlar/istatistik", params={"proje_id": "ders-a"}).json()
    assert ilk_ders["egri"]["noktalar"] == [
        {"tur": 1, "pay": 1, "payda": 2, "tamam": True, "ortanca_gun": 1.0}
    ]

    # Aynı gün alıştırmada 4 verilse bile günlüğe yazılmaz; eğri değişmez.
    tekrar = oturumlu.get("/api/kartlar/istatistik").json()
    assert tekrar["egri"] == genel["egri"]

    # C kaydı geri alınınca (günlük satırı silinir) genel tur 1: 1/2.
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("DELETE FROM kart_tekrar_gunlugu WHERE id = ?", (c_kayit_id,))
    geri = oturumlu.get("/api/kartlar/istatistik").json()
    assert geri["egri"]["noktalar"][0] == {
        "tur": 1, "pay": 1, "payda": 2, "tamam": False, "ortanca_gun": 1.0,
    }
    assert geri["egri"]["kart_sayisi"] == 3
    assert geri["egri"]["gozlem_sayisi"] == 2

    # Sonraki uygun gün A=3 -> tur 2: 1/1, tamam=false.
    simdi[0] = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
    _kayit_ekle(app, "ders-a", "aaaaaa", _ts(2026, 12, 10, 10, 0), 3, "2026-12-10")
    son = oturumlu.get("/api/kartlar/istatistik").json()
    assert son["egri"]["noktalar"][1] == {
        "tur": 2, "pay": 1, "payda": 1, "tamam": False, "ortanca_gun": 1.0,
    }


def test_istatistik_ucu_kapsam_konu_filtreleri(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 10, 9, 0, tzinfo=UTC)  # İstanbul 12:00
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    _ders_olustur(oturumlu, "ders-a", "Ders A")
    _ders_olustur(oturumlu, "ders-b", "Ders B")
    _ders_olustur(oturumlu, "ders-arsiv", "Arşiv Ders")
    _ders_olustur(oturumlu, "genel-proje", "Genel", "genel")
    assert oturumlu.patch("/api/projeler/ders-arsiv", json={"arsivli": True}).status_code == 200

    timar_yol = _wiki_ekle(app, "timar", "Tımar")
    _wiki_ekle(app, "sipahi", "Sipahi")
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:000001 -->\n**S:** Tımar sorusu\n**C:** Cevap\n"
        "Konu: [[timar]] · Kaynak: [@inalcik1973, s. 109]\n"
        "---\n<!-- kart:000002 -->\n**S:** Konusuz soru\n**C:** Cevap\n"
        "---\n<!-- kart:000003 -->\n**S:** Silinecek kart\n**C:** Cevap\n"
        "Konu: [[sipahi]]\n",
    )
    _kartlar_yaz(
        app,
        "ders-b",
        "---\n<!-- kart:000011 -->\n**S:** B kartı\n**C:** Cevap\nKonu: [[sipahi]]\n",
    )
    _kartlar_yaz(
        app,
        "ders-arsiv",
        "---\n<!-- kart:999999 -->\n**S:** Arşiv\n**C:** Cevap\n",
    )

    for proje_id, kart_id in (
        ("ders-a", "000001"), ("ders-a", "000002"),
        ("ders-a", "000003"), ("ders-b", "000011"),
    ):
        _kayit_ekle(app, proje_id, kart_id, _ts(2026, 12, 8, 10, 0), 4, "2026-12-08")
        _kayit_ekle(app, proje_id, kart_id, _ts(2026, 12, 9, 10, 0), 2, "2026-12-09")
    # Bugünkü kayıtlar: silinecek kart 000003 dahil bütün geçerli kayıtlar sayılmalı.
    _kayit_ekle(app, "ders-a", "000001", _ts(2026, 12, 10, 9, 0), 1, "2026-12-10")
    _kayit_ekle(app, "ders-a", "000002", _ts(2026, 12, 10, 9, 0), 3, "2026-12-10")
    _kayit_ekle(app, "ders-a", "000003", _ts(2026, 12, 10, 9, 0), 1, "2026-12-10")
    _kayit_ekle(app, "ders-b", "000011", _ts(2026, 12, 10, 9, 0), 2, "2026-12-10")
    _kayit_ekle(app, "ders-arsiv", "999999", _ts(2026, 12, 10, 9, 0), 1, "2026-12-10")

    # 000003 kartı vault'tan silinir; günlükteki geçmişi kalır.
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:000001 -->\n**S:** Tımar sorusu\n**C:** Cevap\n"
        "Konu: [[timar]] · Kaynak: [@inalcik1973, s. 109]\n"
        "---\n<!-- kart:000002 -->\n**S:** Konusuz soru\n**C:** Cevap\n",
        mesaj="Silinen kart çıkarıldı",
    )

    veri = oturumlu.get("/api/kartlar/istatistik").json()
    assert veri["kapsam"] == {"proje_id": None, "konu_id": None}
    assert veri["bugun"] == "2026-12-10"
    assert veri["model"] == {
        "kisisel": False, "etkinlesti": None, "gozlem_sayisi": None,
    }

    # Eğri: vault'ta olan 000001, 000002, 000011; arşivli ve silinmiş kart yok.
    assert veri["egri"]["kart_sayisi"] == 3
    assert veri["egri"]["gozlem_sayisi"] == 6
    assert veri["egri"]["noktalar"] == [
        {"tur": 1, "pay": 3, "payda": 3, "tamam": True, "ortanca_gun": 1.0},
        {"tur": 2, "pay": 2, "payda": 3, "tamam": True, "ortanca_gun": 1.0},
    ]

    # Son 7 gün / seri / dereceler: silinmiş kart dahil, arşivli ders hariç.
    assert veri["son7"][-1] == {"gun": "2026-12-10", "kart": 4, "degerlendirme": 4}
    assert veri["son7"][-2] == {"gun": "2026-12-09", "kart": 4, "degerlendirme": 4}
    assert veri["seri"] == {"gun": 3, "bugun_calisildi": True}
    assert veri["bugun_dereceler"] == {"1": 2, "2": 1, "3": 1, "4": 0}

    # Ders ilerlemesi: yalnız görünür arşivsiz dersler.
    dersler = {ders["proje_id"]: ders for ders in veri["dersler"]}
    assert set(dersler) == {"ders-a", "ders-b"}
    assert dersler["ders-a"] == {
        "proje_id": "ders-a", "baslik": "Ders A",
        "bugun": 3, "kalan": 1, "toplam": 2,  # Bugün bilinen kart kalan sayılmaz.
    }
    assert dersler["ders-b"]["bugun"] == 1
    assert dersler["ders-b"]["toplam"] == 1

    # Konular: konusu olmayan kart yok; silinmiş kart sayılmaz; arşivli ders yok.
    konular = {konu["id"]: konu for konu in veri["konular"]}
    assert set(konular) == {"timar", "sipahi"}
    assert konular["timar"] == {
        "id": "timar", "baslik": "Tımar", "kart_sayisi": 1,
    }
    assert konular["sipahi"]["kart_sayisi"] == 1

    # Zorlanılan: 000001 (son derece 1) ve 000011 (son derece 2); silinmiş/arşivli yok.
    zorlanilan = {kart["kart_id"]: kart for kart in veri["zorlanilan"]}
    assert set(zorlanilan) == {"000001", "000011"}
    assert zorlanilan["000001"] == {
        "proje_id": "ders-a",
        "kart_id": "000001",
        "ders": "Ders A",
        "soru": "Tımar sorusu",
        "son_derece": 1,
        "unutma_gunu": 1,
        "tekrarlanan": False,
        "konu": {"id": "timar", "baslik": "Tımar", "yol": timar_yol},
        "kaynak": "[@inalcik1973, s. 109]",
    }
    assert zorlanilan["000011"]["konu"]["id"] == "sipahi"
    assert zorlanilan["000011"]["kaynak"] is None

    # Konu filtresi yalnızca eğriyi ve zorlanılanı süzer.
    konu_filtreli = oturumlu.get(
        "/api/kartlar/istatistik", params={"konu_id": "timar"}
    ).json()
    assert konu_filtreli["kapsam"] == {"proje_id": None, "konu_id": "timar"}
    assert konu_filtreli["egri"]["kart_sayisi"] == 1
    assert konu_filtreli["egri"]["gozlem_sayisi"] == 2
    assert [kart["kart_id"] for kart in konu_filtreli["zorlanilan"]] == ["000001"]
    assert konu_filtreli["son7"][-1] == veri["son7"][-1]
    assert konu_filtreli["bugun_dereceler"] == veri["bugun_dereceler"]
    assert {konu["id"] for konu in konu_filtreli["konular"]} == {"timar", "sipahi"}

    # Ders filtresi bütün hesapların kapsamını daraltır.
    ders_filtreli = oturumlu.get(
        "/api/kartlar/istatistik", params={"proje_id": "ders-a"}
    ).json()
    assert [p["proje_id"] for p in ders_filtreli["dersler"]] == ["ders-a"]
    assert ders_filtreli["egri"]["kart_sayisi"] == 2
    assert ders_filtreli["egri"]["gozlem_sayisi"] == 4
    assert ders_filtreli["son7"][-1] == {"gun": "2026-12-10", "kart": 3, "degerlendirme": 3}
    assert ders_filtreli["bugun_dereceler"] == {"1": 2, "2": 0, "3": 1, "4": 0}
    assert [kart["kart_id"] for kart in ders_filtreli["zorlanilan"]] == ["000001"]
    assert {konu["id"] for konu in ders_filtreli["konular"]} == {"timar"}

    # Görünmeyen / arşivli / ders olmayan proje -> 404 proje_bulunamadi.
    for pid in ("olmayan-ders", "ders-arsiv", "genel-proje"):
        cevap = oturumlu.get("/api/kartlar/istatistik", params={"proje_id": pid})
        assert cevap.status_code == 404
        assert cevap.json()["hata"] == "proje_bulunamadi"


def test_ders_ilerlemesi_kota_ve_model(tmp_path, monkeypatch):
    ayarlar = Ayarlar(
        veri_dizini=tmp_path / "veri",
        vault_dizini=tmp_path / "vault",
        gunluk_yeni_kart=2,
    )
    app = _uygulama_routerini_bagla(create_app(ayarlar))
    simdi = datetime(2026, 12, 10, 9, 0, tzinfo=UTC)  # İstanbul 12:00
    simdi_ts = int(simdi.timestamp())
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    with TestClient(app, base_url=ayarlar.origin, headers={"X-Beyin": "1"}) as istemci:
        kod = eslestirme_kodu_uret(app.state.vt, "Tablet")
        assert istemci.post("/api/giris/eslestir", json={"kod": kod}).status_code == 200
        _ders_olustur(istemci, "ders-a", "Ders A")
        _kartlar_yaz(
            app,
            "ders-a",
            "---\n<!-- kart:000001 -->\n**S:** Yeni 1\n**C:** Cevap\n"
            "---\n<!-- kart:000002 -->\n**S:** Yeni 2\n**C:** Cevap\n"
            "---\n<!-- kart:000003 -->\n**S:** Vadeli\n**C:** Cevap\n"
            "---\n<!-- kart:000004 -->\n**S:** Gelecekte\n**C:** Cevap\n",
        )
        with app.state.vt.baglan(yaz=True) as db:
            for kart_id, vade in (
                ("000003", simdi_ts - 100),
                ("000004", simdi_ts + 10000),
            ):
                db.execute(
                    """
                    INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar)
                    VALUES ('ders-a', ?, '{}', ?, 'tekrar', ?)
                    """,
                    (kart_id, vade, simdi_ts - 200),
                )

        # Bugün bir yeni kart kaydı ortak kotadan 1 düşürür; 000003 değerlendirilmiş sayılır.
        _kayit_ekle(app, "ders-a", "000001", simdi_ts, 3, "2026-12-10")
        _kayit_ekle(
            app, "ders-a", "000003", simdi_ts, 3, "2026-12-10", onceki_fsrs="{}",
        )

        ilk = istemci.get("/api/kartlar/istatistik").json()
        assert ilk["dersler"] == [{
            "proje_id": "ders-a",
            "baslik": "Ders A",
            "bugun": 2,
            "kalan": 1,  # min(2 yeni, kalan 1 kota); vadeli kart bugün bilindi
            "toplam": 4,
        }]
        assert ilk["model"] == {
            "kisisel": False, "etkinlesti": None, "gozlem_sayisi": None,
        }

        # Kota tükenince yeni kart katkısı sıfırlanır.
        _kayit_ekle(app, "ders-a", "000002", simdi_ts, 3, "2026-12-10")
        ikinci = istemci.get("/api/kartlar/istatistik").json()
        assert ikinci["dersler"][0]["bugun"] == 3
        assert ikinci["dersler"][0]["kalan"] == 0

        with app.state.vt.baglan(yaz=True) as db:
            db.execute(
                """
                INSERT INTO kart_modeli
                    (durum, parametreler, kutuphane, gozlem_sayisi, olusturuldu, etkinlesti)
                VALUES ('aktif', NULL, 'fsrs-rs-python', 12, ?, ?)
                """,
                (simdi_ts, 1234567890),
            )
        ucuncu = istemci.get("/api/kartlar/istatistik").json()
        assert ucuncu["model"] == {
            "kisisel": True, "etkinlesti": 1234567890, "gozlem_sayisi": 12,
        }


def test_gun_ucu_siralama_soru_ve_gecersiz_tarih(app, oturumlu):
    _ders_olustur(oturumlu, "ders-a", "Ders A")
    _ders_olustur(oturumlu, "ders-b", "Ders B")
    _ders_olustur(oturumlu, "ders-arsiv", "Arşiv Ders")
    assert oturumlu.patch("/api/projeler/ders-arsiv", json={"arsivli": True}).status_code == 200
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:000001 -->\n**S:** S1\n**C:** Cevap\n"
        "---\n<!-- kart:000002 -->\n**S:** Silinen soru\n**C:** Cevap\n",
    )
    _kartlar_yaz(
        app,
        "ders-b",
        "---\n<!-- kart:000011 -->\n**S:** B sorusu\n**C:** Cevap\n",
    )
    _kartlar_yaz(
        app,
        "ders-arsiv",
        "---\n<!-- kart:999999 -->\n**S:** Arşiv sorusu\n**C:** Cevap\n",
    )

    kayit1 = _kayit_ekle(app, "ders-a", "000001", _ts(2026, 12, 9, 11, 0), 3, "2026-12-09")
    kayit2 = _kayit_ekle(app, "ders-a", "000002", _ts(2026, 12, 9, 9, 0), 1, "2026-12-09")
    kayit3 = _kayit_ekle(app, "ders-a", "000001", _ts(2026, 12, 9, 10, 0), 4, "2026-12-09")
    kayit4 = _kayit_ekle(app, "ders-b", "000011", _ts(2026, 12, 9, 8, 0), 2, "2026-12-09")
    _kayit_ekle(app, "ders-a", "000001", _ts(2026, 12, 10, 9, 0), 2, "2026-12-10")
    _kayit_ekle(app, "ders-arsiv", "999999", _ts(2026, 12, 9, 7, 0), 1, "2026-12-09")

    # 000002 vault'tan silinir; kaydı kalır ve soru null döner.
    _kartlar_yaz(
        app,
        "ders-a",
        "---\n<!-- kart:000001 -->\n**S:** S1\n**C:** Cevap\n",
        mesaj="000002 silindi",
    )

    cevap = oturumlu.get("/api/kartlar/gun/2026-12-09")
    assert cevap.status_code == 200, cevap.json()
    veri = cevap.json()
    assert veri["gun"] == "2026-12-09"
    assert veri["kayitlar"] == [
        {
            "kayit_id": kayit4, "zaman": _ts(2026, 12, 9, 8, 0),
            "proje_id": "ders-b", "kart_id": "000011",
            "ders": "Ders B", "soru": "B sorusu", "derece": 2,
        },
        {
            "kayit_id": kayit2, "zaman": _ts(2026, 12, 9, 9, 0),
            "proje_id": "ders-a", "kart_id": "000002",
            "ders": "Ders A", "soru": None, "derece": 1,
        },
        {
            "kayit_id": kayit3, "zaman": _ts(2026, 12, 9, 10, 0),
            "proje_id": "ders-a", "kart_id": "000001",
            "ders": "Ders A", "soru": "S1", "derece": 4,
        },
        {
            "kayit_id": kayit1, "zaman": _ts(2026, 12, 9, 11, 0),
            "proje_id": "ders-a", "kart_id": "000001",
            "ders": "Ders A", "soru": "S1", "derece": 3,
        },
    ]

    filtreli = oturumlu.get(
        "/api/kartlar/gun/2026-12-09", params={"proje_id": "ders-a"}
    ).json()
    assert [k["kayit_id"] for k in filtreli["kayitlar"]] == [kayit2, kayit3, kayit1]

    for gecersiz in ("2026-13-40", "2026-02-30", "2026-1-1", "dun"):
        hata = oturumlu.get(f"/api/kartlar/gun/{gecersiz}")
        assert hata.status_code == 422, (gecersiz, hata.json())
