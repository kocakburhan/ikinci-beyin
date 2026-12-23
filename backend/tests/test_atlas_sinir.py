import json
import socket
import threading

import pytest

from beyin.atlas import arastirma, isler, sinir
from beyin.isler import ISLEYICILER
from beyin.kaynak.depo import markdown, vault_yaz


def _sahte_soket_sunucusu(soket_yolu, yanit_uret):
    istekler = []
    hazir = threading.Event()
    dur = threading.Event()

    def calis():
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as srv:
            srv.bind(str(soket_yolu))
            srv.listen(4)
            srv.settimeout(0.05)
            hazir.set()
            while not dur.is_set():
                try:
                    baglanti, _ = srv.accept()
                except socket.timeout:
                    continue
                with baglanti:
                    parcalar = []
                    while True:
                        veri = baglanti.recv(65536)
                        if not veri:
                            break
                        parcalar.append(veri)
                    istek = json.loads(b"".join(parcalar).decode("utf-8"))
                    istekler.append(istek)
                    yanit = yanit_uret(istek)
                    baglanti.sendall(json.dumps(yanit, ensure_ascii=False).encode("utf-8"))

    t = threading.Thread(target=calis, daemon=True)
    t.start()
    hazir.wait(timeout=5)
    return istekler, dur, t


def test_veri_izni_oturumsuz_401_oturumlu_204(istemci, oturumlu):
    # Oturumsuz yeni istemci: 401
    oturumlu.cookies.clear()
    yanit_401 = istemci.get("/api/atlas/veri-izni")
    assert yanit_401.status_code == 401


def test_veri_izni_oturumlu_204(oturumlu):
    yanit = oturumlu.get("/api/atlas/veri-izni")
    assert yanit.status_code == 204
    assert yanit.content == b""


def test_derleme_gerekirse_ekle_kosullari(app, istemci):
    vault = app.state.vault
    ilk = vault._git(vault.dizin, "rev-parse", "HEAD").stdout.decode().strip()

    # Başka bir dosya değişince iş eklenmez
    vault_yaz(vault, "wiki/olaylar/test-olay.md", markdown({"id": "test-olay", "tip": "olay", "baslik": "Test"}, "Metin"))
    c1 = vault._commit("Olay eklendi", "ajan")
    with app.state.vt.baglan(yaz=True) as db:
        assert not sinir.derleme_gerekirse_ekle(db, ilk, c1, vault=vault)
        assert not sinir.derleme_gerekirse_ekle(db, ilk, None, vault=vault)
        assert not sinir.derleme_gerekirse_ekle(db, c1, c1, vault=vault)
        assert db.execute("SELECT count(*) FROM is_kuyrugu WHERE tur='atlas_sinir_derle'").fetchone()[0] == 0

    # atlas/sinir-duzeltmeleri.yaml değişince iş eklenir
    vault_yaz(vault, sinir.DUZELTMELER, "duzeltmeler: []\n")
    c2 = vault._commit("Düzeltme eklendi", "ajan")
    with app.state.vt.baglan(yaz=True) as db:
        assert sinir.derleme_gerekirse_ekle(db, c1, c2, vault=vault)
        satirlar = db.execute("SELECT tur, yuk, oncelik FROM is_kuyrugu WHERE tur='atlas_sinir_derle'").fetchall()
        assert len(satirlar) == 1
        assert satirlar[0]["oncelik"] == 0
        assert json.loads(satirlar[0]["yuk"]) == {"commit": c2}
        # Bekleyen iş varken yinelenmez
        assert not sinir.derleme_gerekirse_ekle(db, c1, c2, vault=vault)


def test_atlas_sinir_derle_kayit_gonderim_ve_hata(app, istemci, monkeypatch, tmp_path):
    assert "atlas_sinir_derle" in ISLEYICILER
    assert isler.sinir is sinir

    vault = app.state.vault
    duz_metin = "duzeltmeler:\n  - id: d-1\n    durum: dogrulandi\n"
    vault_yaz(vault, sinir.DUZELTMELER, duz_metin)
    vault_yaz(
        vault,
        "wiki/yerler/bagdat.md",
        markdown({"id": "bagdat", "tip": "yer", "baslik": "Bağdat", "koordinat": [33.3, 44.4]}, "Kent"),
    )
    monkeypatch.setattr(sinir, "Ayarlar", lambda: app.state.ayarlar)

    soket = tmp_path / "atlas.sock"
    monkeypatch.setenv("BEYIN_ATLAS_KANAL", str(soket))

    durum = {"basarili": True}

    def yanit_uret(_istek):
        if durum["basarili"]:
            return {"tamam": True, "surum": "abc123def456"}
        return {"tamam": False, "hata": "Derleme hatası"}

    istekler, dur, thread = _sahte_soket_sunucusu(soket, yanit_uret)
    try:
        adimlar = []
        sinir.atlas_sinir_derle({"commit": "c1"}, lambda yuzde, metin=None: adimlar.append((yuzde, metin)))
        assert len(istekler) == 1
        assert istekler[0] == {
            "islem": "derle",
            "duzeltmeler_yaml": duz_metin,
            "yer_koordinatlari": {"bagdat": [33.3, 44.4]},
            "sadece_siyasi": True,
        }
        assert adimlar[-1][0] == 100

        durum["basarili"] = False
        with pytest.raises(ValueError, match="Derleme hatası"):
            sinir.atlas_sinir_derle({}, lambda *_: None)
    finally:
        dur.set()
        thread.join(timeout=2)


def test_sinir_kontrolu_bicimi_ve_soket_yoksa_bos(monkeypatch, tmp_path):
    ust = {
        "id": "sultan-sencer",
        "tip": "kisi",
        "konumlar": [
            {
                "ad": "Merv",
                "koordinat": [37.66, 61.83],
                "tarih": "1141-09/1142",
                "tur": "yonetim-merkezi",
                "kesinlik": "kesin",
                "dayanak": ["[@kitap]"],
            },
            {
                # Aynı nokta+yıl yinelenmemeli
                "ad": "Merv tekrar",
                "koordinat": [37.66, 61.83],
                "tarih": "1141",
                "tur": "ikamet",
                "kesinlik": "kesin",
                "dayanak": ["[@kitap]"],
            },
        ],
    }

    # Soket yoksa boş liste döner (hata fırlatmaz)
    yok_soket = tmp_path / "yok.sock"
    monkeypatch.setenv("BEYIN_ATLAS_KANAL", str(yok_soket))
    assert arastirma.sinir_kontrolu(ust) == []

    # Soket varken sözleşme §4 biçiminde döner
    soket = tmp_path / "sorgu.sock"
    monkeypatch.setenv("BEYIN_ATLAS_KANAL", str(soket))

    def yanit_uret(istek):
        assert istek["islem"] == "sorgu"
        return {
            "tamam": True,
            "sonuclar": [
                {
                    "koordinat": oge["koordinat"],
                    "yil": oge["yil"],
                    "cliopatria": "Great Seljuk Empire",
                    "devletler": ["Great Seljuk Empire"],
                }
                for oge in istek["noktalar"]
            ],
        }

    istekler, dur, thread = _sahte_soket_sunucusu(soket, yanit_uret)
    try:
        sonuc = arastirma.sinir_kontrolu(ust)
        assert sonuc == [
            {"koordinat": [37.66, 61.83], "yil": 1141, "cliopatria": "Great Seljuk Empire"}
        ]
        assert len(istekler) == 1
        assert istekler[0]["noktalar"] == [{"koordinat": [37.66, 61.83], "yil": 1141}]
    finally:
        dur.set()
        thread.join(timeout=2)
