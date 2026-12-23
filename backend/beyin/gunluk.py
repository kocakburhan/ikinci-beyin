import json
import logging
from datetime import UTC, datetime

logger = logging.getLogger("beyin")


def kaydet(seviye: int, olay: str, **alanlar: int | str):
    logger.log(seviye, json.dumps(
        {"zaman": datetime.now(UTC).isoformat(), "olay": olay, **alanlar},
        ensure_ascii=False,
    ))
