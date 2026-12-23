from datetime import UTC, date, datetime
from hashlib import sha256
from time import time
from zoneinfo import ZoneInfo

import pytest

from beyin.kaynak.indeks import Indeks
from beyin.ogrenme.haftalar import kapsam_haftalari, yaklasan_sinavlar
from beyin.sinav.depo import sinav_yolu

from test_sinav_api import _calistir, sinav_duzenegi
from test_sinav_bicim import KLASIK, UST
from test_sohbet_cekirdegi import duzenek, istekler

HAFTALAR = "/api/dersler/osmanli/haftalar"
ISTANBUL = ZoneInfo("Europe/Istanbul")


def _yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit(f"Deney dosyası {yol}", "sistem")


def _istek(c, yontem, yol, beklenen, **kwargs):
    cevap = c.request(yontem, yol, **kwargs)
    assert cevap.status_code == beklenen, cevap.text
    return cevap.json()


def _kart_tekrar(app, proje_id, kart_id, derece, gun_once=0):
    zaman = int(time()) - gun_once * 24 * 60 * 60
    gun = datetime.fromtimestamp(zaman, UTC).astimezone(ISTANBUL).date().isoformat()
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("""
            INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun)
            VALUES (?, ?, ?, ?, ?)
        """, (proje_id, kart_id, zaman, derece, gun))


def _kendini_test(c, istek_id, konu_id, soru, dogru, proje_id="osmanli"):
    veri = {"istek_id": istek_id, "konu_id": konu_id, "soru": soru, "dogru": dogru}
    if proje_id is not None:
        veri["proje_id"] = proje_id
    cevap = c.post("/api/kendini-test", json=veri)
    assert cevap.status_code == 204, cevap.text


@pytest.mark.parametrize("kapsam,beklenen", [
    ("Hafta 1-7", set(range(1, 8))),
    ("1-7. hafta", set(range(1, 8))),
    ("1, 3 ve 5. haftalar", {1, 3, 5}),
    ("Tümü", {1, 2, 5}),
    ("", None),
    (None, None),
    ("belirsiz", None),
    ("1300-1453 arası", None),
    ("Hafta 1-3 (2026 notları)", {1, 2, 3}),
])
def test_kapsam_haftalari(kapsam, beklenen):
    haftalar = [{"hafta": no} for no in (1, 2, 5)]
    assert kapsam_haftalari(kapsam, haftalar) == beklenen


def test_haftalar_getir_ve_surumlu_kaydeder(duzenek):
    app, c, _, _ = duzenek
    vault = app.state.vault
    ders = """---
id: osmanli
tip: ders
bilinmeyen_alan: ozel
sinavlar:
  - {tur: vize, tarih: 2027-01-14, bicim: klasik, kapsam: "Hafta 1-2"}
  - {tur: final, tarih: 2027-01-28, bicim: karma, kapsam: "Tümü"}
haftalar:
  - {hafta: 1, konu: "Kuruluş", kaynaklar: [hafta-kaynagi], konular: [timar]}
  - {hafta: 2, konu: "Mohaç", kaynaklar: [diger-kaynak], konular: [mohac]}
---
## Notlar

Gövde metni kalacak.
"""
    _yaz(vault, "dersler/osmanli/ders.md", ders)
    _yaz(vault, "kaynaklar/hafta-kaynagi/kaynak.md",
         "---\nid: hafta-kaynagi\ntip: kaynak\ncitekey: hafta-kaynagi\n"
         "baslik: Hafta kaynağı\n---\nKaynak gövdesi.")
    _yaz(vault, "wiki/kavramlar/timar.md",
         "---\nid: timar\ntip: kavram\nbaslik: Tımar\n---\nTanım.")
    _yaz(vault, "wiki/olaylar/mohac.md",
         "---\nid: mohac\ntip: olay\nbaslik: Mohaç\n---\nOlay.")
    Indeks(app.state.vt, vault).wiki_indeksle(lambda *_: None)
    _yaz(vault, "dersler/osmanli/kartlar.md", """---
tip: kartlar
ders: osmanli
---
<!-- kart:aaaa11 -->
**S:** Tımar nedir?
**C:** Dirlik.
Konu: [[timar]]
---
<!-- kart:bbbb22 -->
**S:** Kaynaktan soru?
**C:** Cevap.
Konu: [[baska]]
Kaynak: [@hafta-kaynagi, s. 3]
---
<!-- kart:cccc33 -->
**S:** Mohaç ne zaman?
**C:** 1526.
Konu: [[mohac]]
""")
    _kart_tekrar(app, "osmanli", "aaaa11", 3)

    assert yaklasan_sinavlar(vault, ["osmanli"], date(2027, 1, 1)) == {
        "osmanli": {"tur": "vize", "tarih": "2027-01-14", "kalan_gun": 13,
                    "kapsam": "Hafta 1-2", "haftalar": {1, 2}}
    }

    _kendini_test(c, "hafta-test-1", "timar", "Tımar sorusu bir?", False)
    _kendini_test(c, "hafta-test-2", "timar", "Tımar sorusu iki?", False)

    veri = _istek(c, "GET", HAFTALAR, 200)
    assert veri["surum"]
    assert veri["bu_hafta"] is None
    assert veri["sinavlar"] == [
        {"tur": "vize", "tarih": "2027-01-14", "bicim": "klasik", "kapsam": "Hafta 1-2"},
        {"tur": "final", "tarih": "2027-01-28", "bicim": "karma", "kapsam": "Tümü"},
    ]
    assert veri["haftalar"][0] == {
        "hafta": 1, "konu": "Kuruluş",
        "kaynaklar": [{"citekey": "hafta-kaynagi", "baslik": "Hafta kaynağı"}],
        "konular": [{"id": "timar", "baslik": "Tımar", "yol": "wiki/kavramlar/timar.md",
                     "durum": "zayif"}],
        "kart": {"toplam": 2, "calisilan": 1},
        "durum": "zayif",
    }
    assert veri["haftalar"][1]["durum"] == "bilinmiyor"
    assert veri["haftalar"][1]["kart"] == {"toplam": 1, "calisilan": 0}
    assert veri["haftalar"][1]["konular"][0]["durum"] == "bilinmiyor"

    gonderilen = {
        "surum": "0" * 40,
        "haftalar": [{"hafta": 1, "konu": "Kuruluş", "kaynaklar": ["hafta-kaynagi"],
                      "konular": ["timar"]}],
    }
    assert _istek(c, "PUT", HAFTALAR, 409, json=gonderilen)["hata"] == "ders_degismis"

    gonderilen.update({
        "surum": veri["surum"],
        "haftalar": [
            {"hafta": 1, "konu": "Kuruluş", "kaynaklar": ["hafta-kaynagi"],
             "konular": ["timar", "mohac"]},
            {"hafta": 2, "konu": "Mohaç", "kaynaklar": ["diger-kaynak"],
             "konular": ["mohac"]},
        ],
        "sinavlar": [{"tur": "vize", "tarih": "2027-01-14", "bicim": "klasik",
                      "kapsam": "Hafta 1"}],
    })
    kaydedilen = _istek(c, "PUT", HAFTALAR, 200, json=gonderilen)
    assert kaydedilen["surum"] != veri["surum"]
    assert [k["id"] for k in kaydedilen["haftalar"][0]["konular"]] == ["timar", "mohac"]
    assert kaydedilen["sinavlar"] == [
        {"tur": "vize", "tarih": "2027-01-14", "bicim": "klasik", "kapsam": "Hafta 1"}
    ]
    metin = vault.yol("dersler/osmanli/ders.md").read_text()
    assert "bilinmeyen_alan: ozel" in metin
    assert "Gövde metni kalacak." in metin

    assert c.patch("/api/projeler/osmanli", json={"arsivli": True}).status_code == 200
    gonderilen["surum"] = kaydedilen["surum"]
    assert _istek(c, "PUT", HAFTALAR, 409, json=gonderilen)["hata"] == "proje_arsivli"


def test_haftalar_ders_md_yokken_olusturulur(duzenek):
    app, c, _, _ = duzenek
    vault = app.state.vault
    assert _istek(c, "GET", HAFTALAR, 200) == {
        "surum": None, "sinavlar": [], "bu_hafta": None, "haftalar": []
    }
    gonderilen = {
        "surum": "0" * 40,
        "haftalar": [{"hafta": 1, "konu": "Kuruluş", "kaynaklar": [], "konular": ["timar"]}],
    }
    assert _istek(c, "PUT", HAFTALAR, 409, json=gonderilen)["hata"] == "ders_degismis"
    gonderilen["surum"] = None
    kaydedilen = _istek(c, "PUT", HAFTALAR, 200, json=gonderilen)
    assert kaydedilen["surum"]
    assert kaydedilen["haftalar"][0]["konu"] == "Kuruluş"
    metin = vault.yol("dersler/osmanli/ders.md").read_text()
    assert "tip: ders" in metin and "## Hocanın vurguları" in metin


def test_konu_durumlari_uc_kaynagi_birlesir(duzenek):
    app, c, _, _ = duzenek
    vault = app.state.vault
    for tarih, oran in (("2026-12-05", 0.6), ("2026-12-06", 0.8)):
        dosya = UST.replace("2026-12-06", tarih)
        dosya = dosya.replace(
            "toplam_puan: 30", f"toplam_puan: 30\nkonu_sonuclari:\n  - {{konu: timar, oran: {oran}}}")
        _yaz(vault, sinav_yolu("osmanli", f"deneme-{tarih}"), dosya + KLASIK)
    _yaz(vault, "wiki/kavramlar/timar.md",
         "---\nid: timar\ntip: kavram\nbaslik: Tımar\n---\nTanım.")
    Indeks(app.state.vt, vault).wiki_indeksle(lambda *_: None)
    _yaz(vault, "dersler/osmanli/kartlar.md", """---
tip: kartlar
ders: osmanli
---
<!-- kart:aaaa11 -->
**S:** Birinci kart?
**C:** Cevap.
Konu: [[timar]]
---
<!-- kart:bbbb22 -->
**S:** İkinci kart?
**C:** Cevap.
Konu: [[timar]]
---
<!-- kart:cccc33 -->
**S:** Mohaç kartı?
**C:** Cevap.
Konu: [[mohac]]
""")
    _kart_tekrar(app, "osmanli", "aaaa11", 1, gun_once=30)
    _kart_tekrar(app, "osmanli", "aaaa11", 2, gun_once=20)
    _kart_tekrar(app, "osmanli", "aaaa11", 4, gun_once=10)
    _kart_tekrar(app, "osmanli", "bbbb22", 1, gun_once=61)
    _kart_tekrar(app, "osmanli", "bbbb22", 3, gun_once=5)

    _kendini_test(c, "birlesik-001", "timar", "Aynı soru?", False)
    _kendini_test(c, "birlesik-002", "timar", "Aynı soru?", True)
    _kendini_test(c, "birlesik-003", "timar", "İkinci soru?", False)
    _kendini_test(c, "birlesik-001", "timar", "Aynı soru?", False)
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM kendini_test").fetchone()[0] == 3

    deneme = (0.6 + 2 * 0.8) / 3
    kart_oran = (0 + 0.5 + 1 + 0.85) / 4
    konular = _istek(c, "GET", "/api/konular/durum?proje_id=osmanli", 200)["konular"]
    timar, mohac = konular[0], konular[-1]
    assert timar["konu"] == "timar" and timar["baslik"] == "Tımar"
    assert timar["yol"] == "wiki/kavramlar/timar.md"
    assert timar["deneme"] == {"oran": pytest.approx(deneme), "sayi": 2,
                               "son_tarih": "2026-12-06"}
    assert timar["kart"] == {"toplam": 2, "calisilan": 2, "oran": pytest.approx(kart_oran)}
    assert timar["test"] == {"dogru": 1, "toplam": 2}
    assert timar["oran"] == pytest.approx((3 * deneme + 2 * kart_oran + 0.5) / 6)
    assert timar["durum"] == "zayif"
    assert timar["projeler"] == ["osmanli"]
    assert mohac["konu"] == "mohac" and mohac["durum"] == "bilinmiyor" and mohac["oran"] is None

    zayif, = _istek(c, "GET", "/api/zayif-konular?proje_id=osmanli", 200)["konular"]
    assert zayif["konu"] == "timar"
    assert zayif["son_tarih"] == "2026-12-06" and zayif["sinav_sayisi"] == 2
    assert zayif["oran"] == pytest.approx(timar["oran"])
    assert zayif["kart"] == timar["kart"] and zayif["test"] == timar["test"]


def test_kendini_test_ozeti_ve_dogrulama(duzenek):
    app, c, _, _ = duzenek
    soru = "Soru metni?"
    _kendini_test(c, "mini-test-1", "timar", soru, True, proje_id=None)
    with app.state.vt.baglan() as db:
        satir = db.execute("SELECT proje_id, konu_id, soru_ozeti, dogru FROM kendini_test").fetchone()
    assert satir["proje_id"] is None and satir["konu_id"] == "timar" and satir["dogru"] == 1
    assert satir["soru_ozeti"] == sha256(soru.encode()).hexdigest()[:16]

    taban = {"istek_id": "mini-test-2", "konu_id": "timar", "soru": "S?", "dogru": True}
    assert c.post("/api/kendini-test", json={**taban, "dogru": "evet"}).status_code == 422
    assert c.post("/api/kendini-test", json={**taban, "konu_id": "BÜYÜK"}).status_code == 422
    assert c.post("/api/kendini-test", json={**taban, "soru": "  "}).status_code == 422
    assert c.post("/api/kendini-test", json={**taban, "proje_id": "yok-proje"}).status_code == 404


def test_konulu_deneme_secenekleri_ajana_gider(sinav_duzenegi):
    app, c, iz, _ = sinav_duzenegi
    veri = {"proje_id": "osmanli", "konular": ["timar"]}
    is_id = _istek(c, "POST", "/api/sinavlar/deneme", 202, json=veri)["is_id"]
    assert _calistir(app, is_id)["durum"] == "bitti"
    gorev = istekler(iz, "turn/start")[-1]["params"]["input"][0]["text"]
    assert '"konular": ["timar"]' in gorev
    assert "yalnızca şu konulardan hazırla" in gorev

    cok = {"proje_id": "osmanli", "konular": [f"konu-{i}" for i in range(6)]}
    assert c.post("/api/sinavlar/deneme", json=cok).status_code == 422


def test_kaydetme_ekranda_olmayan_bilgiyi_silmez(duzenek):
    app, c, _, _ = duzenek
    vault = app.state.vault
    _yaz(vault, "dersler/osmanli/ders.md", """---
id: osmanli
tip: ders
sinavlar:
  - {tur: vize, tarih: 2027-01-14, yer: D-101}
  - {tur: final, tarih: ocak sonu, yer: D-202}
haftalar:
  - {hafta: "1", konu: Kuruluş, ozel_not: kalsin}
  - {hafta: 2, konu: Silinecek}
  - {hafta: tatil, konu: Ara tatil}
---
Gövde.
""")
    veri = _istek(c, "GET", HAFTALAR, 200)
    assert [h["hafta"] for h in veri["haftalar"]] == [1, 2]
    assert veri["sinavlar"][1]["tarih"] is None
    veri["sinavlar"][0]["tarih"] = "2027-01-15"
    _istek(c, "PUT", HAFTALAR, 200, json={
        "surum": veri["surum"], "sinavlar": veri["sinavlar"],
        "haftalar": [{"hafta": 1, "konu": "Yeni ad"}],
    })
    metin = vault.yol("dersler/osmanli/ders.md").read_text()
    for kalan in ("D-101", "D-202", "ocak sonu", "ozel_not: kalsin", "Ara tatil", "2027-01-15", "Yeni ad"):
        assert kalan in metin, kalan
    assert "Silinecek" not in metin and "2027-01-14" not in metin
