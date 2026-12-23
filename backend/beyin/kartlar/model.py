"""Etkin zamanlama modelini seçer: politika + (varsa) aktif kişisel parametreler.

Aktif model okunamaz ya da geçersizse sessizce varsayılana düşülür ve olay günlüğe yazılır;
değerlendirme hiçbir zaman model yüzünden başarısız olmaz.
"""

import json
import logging
from sqlite3 import Connection

from fsrs import Scheduler

from beyin.gunluk import kaydet

from . import zamanlama


def aktif_model(db: Connection) -> tuple[int | None, tuple[float, ...]]:
    satir = db.execute(
        "SELECT id, parametreler FROM kart_modeli WHERE durum = 'aktif' ORDER BY id DESC LIMIT 1"
    ).fetchone()
    if satir is None or satir["parametreler"] is None:
        return None, zamanlama.VARSAYILAN_PARAMETRELER
    try:
        parametreler = tuple(float(x) for x in json.loads(satir["parametreler"]))
        zamanlama.zamanlayici("v2", parametreler)  # sınır denetimi
    except (ValueError, TypeError):
        kaydet(logging.ERROR, "kart_modeli_gecersiz", model_id=satir["id"])
        return None, zamanlama.VARSAYILAN_PARAMETRELER
    return int(satir["id"]), parametreler


def etkin_zamanlama(db: Connection, politika: str) -> tuple[str, int | None, Scheduler]:
    model_id, parametreler = aktif_model(db)
    return politika, model_id, zamanlama.zamanlayici(politika, parametreler)
