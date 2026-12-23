"""İstanbul yerel saatine göre haftalık işlerin kalıcı zamanlaması."""

import json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from beyin.isler import simdi
from beyin.isler.oncelik import oncelik

ISTANBUL = ZoneInfo("Europe/Istanbul")


def haftalik_saat(zaman: int, gun: int, saat: int, dakika: int) -> datetime:
    """Zamanı aşmayan en yakın haftalık çalışma. Pazartesi 0, Pazar 6."""
    yerel = datetime.fromtimestamp(zaman, ISTANBUL)
    aday = (yerel - timedelta(days=(yerel.weekday() - gun) % 7)).replace(
        hour=saat, minute=dakika, second=0, microsecond=0,
    )
    return aday if aday <= yerel else aday - timedelta(weeks=1)


def kaydet(vt, id, is_turu, yuk, gun, saat, dakika, *, zaman=None):
    zaman = simdi() if zaman is None else zaman
    onceki = haftalik_saat(zaman, gun, saat, dakika)
    sonraki = onceki if int(onceki.timestamp()) == zaman else onceki + timedelta(weeks=1)
    with vt.baglan(yaz=True) as db:
        db.execute("""
            INSERT INTO zamanlama (id, is_turu, yuk, gun, saat, dakika, sonraki)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET is_turu = excluded.is_turu, yuk = excluded.yuk,
                gun = excluded.gun, saat = excluded.saat, dakika = excluded.dakika,
                sonraki = excluded.sonraki
            WHERE (zamanlama.gun, zamanlama.saat, zamanlama.dakika) <>
                  (excluded.gun, excluded.saat, excluded.dakika)
                OR zamanlama.is_turu <> excluded.is_turu OR zamanlama.yuk <> excluded.yuk
        """, (id, is_turu, json.dumps(yuk, sort_keys=True, allow_nan=False), gun, saat, dakika,
              int(sonraki.timestamp())))


def kuyruga_ekle(db, is_turu, yuk, zaman):
    # Elle ve zamanlı çağrılar iş türünün benzersizlik kısıtlarını aynı biçimde uygular.
    return db.execute("""
        INSERT INTO is_kuyrugu (tur, yuk, en_fazla_deneme, sonraki_deneme, olusturuldu, guncellendi, oncelik)
        VALUES (?, ?, 3, ?, ?, ?, ?)
        ON CONFLICT DO NOTHING RETURNING id
    """, (is_turu, yuk, zaman, zaman, zaman, oncelik(is_turu))).fetchone()


def vadesi_gelenleri_ekle(vt, *, zaman=None):
    from beyin.sohbet.ozet import ozet_islerini_ekle

    zaman = simdi() if zaman is None else zaman
    with vt.baglan() as db:
        vadesi_gelen = db.execute("SELECT 1 FROM zamanlama WHERE sonraki <= ? LIMIT 1", (zaman,)).fetchone()
    if vadesi_gelen is not None:
        with vt.baglan(yaz=True) as db:
            for plan in db.execute("SELECT * FROM zamanlama WHERE sonraki <= ? ORDER BY sonraki, id",
                                   (zaman,)).fetchall():
                vade = haftalik_saat(zaman, plan["gun"], plan["saat"], plan["dakika"])
                planlanan = int(vade.timestamp())
                onceki = db.execute("""
                    SELECT 1 FROM zamanlama_calistirma WHERE zamanlama_id = ? AND planlanan = ?
                """, (plan["id"], planlanan)).fetchone()
                if onceki is None:
                    is_ = kuyruga_ekle(db, plan["is_turu"], plan["yuk"], zaman)
                    if is_ is None:
                        continue
                    db.execute("""
                        INSERT INTO zamanlama_calistirma (zamanlama_id, planlanan, is_id) VALUES (?, ?, ?)
                    """, (plan["id"], planlanan, is_["id"]))
                db.execute("UPDATE zamanlama SET sonraki = ? WHERE id = ?",
                           (int((vade + timedelta(weeks=1)).timestamp()), plan["id"]))
    ozet_islerini_ekle(vt, zaman=zaman)
