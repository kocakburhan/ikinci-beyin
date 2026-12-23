"""0028 → 0029 geçişi: eski kart geçmişi sentetik veriyle korunur ve yeni zamanlamayla çalışır.

Canlı veri kullanılmaz; eski düzen (v1: dakika adımlı) burada sıfırdan üretilir.
"""

import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path

from beyin.db import Veritabani
from beyin.kartlar import istatistik, zamanlama

GOC = Path(zamanlama.__file__).parents[1] / "db" / "goc"


def _0028_durumu(yol: Path) -> None:
    db = sqlite3.connect(yol)
    db.execute("PRAGMA foreign_keys = OFF")
    db.execute("CREATE TABLE schema_version (surum INTEGER PRIMARY KEY, uygulandi INTEGER NOT NULL DEFAULT (unixepoch()))")
    for dosya in sorted(GOC.glob("[0-9][0-9][0-9][0-9]_*.sql")):
        surum = int(dosya.name[:4])
        if surum > 28:
            break
        ifade = ""
        for karakter in dosya.read_text(encoding="utf-8"):
            ifade += karakter
            if karakter == ";" and sqlite3.complete_statement(ifade):
                db.execute(ifade)
                ifade = ""
        db.execute("INSERT INTO schema_version (surum) VALUES (?)", (surum,))
    db.commit()
    db.close()


def test_0028_gecmisi_korunur_ve_v2_ile_devam_eder(tmp_path):
    yol = tmp_path / "app.db"
    _0028_durumu(yol)

    # Eski düzende (v1) üretilmiş sentetik geçmiş: 2 kart, biri öğrenme adımında kalmış.
    eski = zamanlama.zamanlayici("v1")
    bas = datetime(2026, 11, 1, 9, 0, tzinfo=UTC)
    db = sqlite3.connect(yol)
    db.execute("INSERT INTO proje (id, ad, tur, olusturuldu, guncellendi) VALUES ('ders', 'Ders', 'ders', 0, 0)")
    gunluk = []
    son_durumlar = {}
    for kart_id, adimlar in {
        "aaaaaa": [(0, 3), (10 * 60, 3), (2 * 86400, 3), (7 * 86400, 1)],
        "bbbbbb": [(0, 1)],  # yalnız ilk adım: öğrenme adımında kalan kart
    }.items():
        fsrs = None
        for fark, derece in adimlar:
            an = bas + timedelta(seconds=fark)
            kart, durum, _ = zamanlama.tekrar_uygula(fsrs, kart_id, derece, an, zamanlayici_=eski)
            gunluk.append((kart_id, int(an.timestamp()), derece, fsrs, zamanlama.yerel_gun(an)))
            fsrs = kart.to_json()
            son_durumlar[kart_id] = (fsrs, int(kart.due.timestamp()), durum, int(an.timestamp()))
    db.executemany(
        "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, sure_ms, onceki_fsrs, yerel_gun)"
        " VALUES ('ders', ?, ?, ?, NULL, ?, ?)",
        gunluk,
    )
    db.executemany(
        "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) VALUES ('ders', ?, ?, ?, ?, ?)",
        [(k, *v) for k, v in son_durumlar.items()],
    )
    db.commit()
    once_gunluk = db.execute("SELECT id, proje_id, kart_id, zaman, derece, onceki_fsrs, yerel_gun FROM kart_tekrar_gunlugu ORDER BY id").fetchall()
    once_zaman = db.execute("SELECT * FROM kart_zamanlama ORDER BY kart_id").fetchall()
    db.close()

    Veritabani(yol).gocleri_uygula()

    db = sqlite3.connect(yol)
    assert 29 in [r[0] for r in db.execute("SELECT surum FROM schema_version ORDER BY surum")]
    assert db.execute(
        "SELECT id, proje_id, kart_id, zaman, derece, onceki_fsrs, yerel_gun FROM kart_tekrar_gunlugu ORDER BY id"
    ).fetchall() == once_gunluk
    assert db.execute("SELECT * FROM kart_zamanlama ORDER BY kart_id").fetchall() == once_zaman
    # Eski satırlarda yeni sütunlar boş kalır (geçmiş yeniden yazılmaz).
    assert db.execute(
        "SELECT COUNT(*) FROM kart_tekrar_gunlugu WHERE istek_id IS NULL AND politika IS NULL AND model_id IS NULL"
    ).fetchone()[0] == len(once_gunluk)
    assert db.execute("SELECT COUNT(*) FROM kart_modeli").fetchone()[0] == 0

    # Öğrenme adımında kalan eski kart yeni düzende hatasız sürer ve en az bir gün sonraya planlanır.
    fsrs_b = once_zaman[1][2]
    an = bas + timedelta(days=1)
    yeni = zamanlama.zamanlayici("v2")
    for derece in (1, 2, 3, 4):
        kart, durum, aralik = zamanlama.tekrar_uygula(fsrs_b, "bbbbbb", derece, an, zamanlayici_=yeni)
        assert durum == "tekrar"
        assert aralik >= 86400 - 1

    # Eski kayıtlar istatistik hesabına olduğu gibi girer.
    kayitlar = [tuple(r) for r in db.execute(
        "SELECT id, proje_id, kart_id, zaman, derece, yerel_gun FROM kart_tekrar_gunlugu ORDER BY zaman, id"
    )]
    gozlem = istatistik.gecikmeli_gozlemler(kayitlar)
    assert [g[2] for g in gozlem[("ders", "aaaaaa")]] == [3, 1]
    assert gozlem[("ders", "bbbbbb")] == []
