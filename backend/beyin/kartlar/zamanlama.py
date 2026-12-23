"""Kart zamanlaması: FSRS politikası, etkin model ve tek değerlendirme uygulaması.

Politikalar (docs/TEKRAR-SOZLESME.md §2):
- v1: eski davranış. Öğrenme adımları 1 dk ve 10 dk, yeniden öğrenme adımı 10 dk.
- v2: dakika adımı yok; sonraki vadeyi her zaman FSRS hesaplar (en az 1 gün).
  Aynı gün pekiştirme zamanlamayı etkilemeyen isteğe bağlı alıştırmadır.
İki politikada da hedef hatırlama %90 ve rastgele sapma açıktır. Eski adım indeksli kartlar
iki yönde de güvenle işlenir: adımı olmayan politikada bir sonraki derecede tekrar aşamasına geçer.
"""

from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Literal
from zoneinfo import ZoneInfo

from fsrs import Card, Rating, Scheduler, State
from fsrs.scheduler import DEFAULT_PARAMETERS

ISTANBUL = ZoneInfo("Europe/Istanbul")
Politika = Literal["v1", "v2"]
HEDEF_HATIRLAMA = 0.9
POLITIKALAR: dict[str, dict] = {
    "v1": {
        "learning_steps": (timedelta(minutes=1), timedelta(minutes=10)),
        "relearning_steps": (timedelta(minutes=10),),
    },
    "v2": {"learning_steps": (), "relearning_steps": ()},
}
VARSAYILAN_PARAMETRELER: tuple[float, ...] = tuple(DEFAULT_PARAMETERS)


# Yalnızca uçtan uca test sunucusu değiştirir: tarayıcı saatiyle aynı güne kaydırmak için.
SAAT_KAYMASI = timedelta(0)


def simdi_utc() -> datetime:
    return (datetime.now(UTC) + SAAT_KAYMASI).replace(microsecond=0)


def yerel_gun(zaman: datetime) -> str:
    return zaman.astimezone(ISTANBUL).date().isoformat()


@lru_cache(maxsize=16)
def zamanlayici(politika: str = "v2", parametreler: tuple[float, ...] = VARSAYILAN_PARAMETRELER) -> Scheduler:
    if politika not in POLITIKALAR:
        raise ValueError(f"Bilinmeyen tekrar politikası: {politika}")
    return Scheduler(
        parameters=parametreler,
        desired_retention=HEDEF_HATIRLAMA,
        enable_fuzzing=True,
        **POLITIKALAR[politika],
    )


# Geriye uyumluluk: eski kod ve testler varsayılan v1 zamanlayıcısını bu adla kullanır.
SCHEDULER = zamanlayici("v1")


def fsrs_durumu(kart: Card) -> str:
    if kart.last_review is None:
        return "yeni"
    if kart.state == State.Review:
        return "tekrar"
    return "ogreniyor"


def yeni_fsrs_karti(kart_id: str, simdi: datetime) -> Card:
    return Card(card_id=int(kart_id, 16), due=simdi)


def karti_yukle(fsrs_json: str | None, kart_id: str, simdi: datetime) -> Card:
    if fsrs_json is None:
        return yeni_fsrs_karti(kart_id, simdi)
    return Card.from_json(fsrs_json)


def aralik_onizleme(
    fsrs_json: str | None,
    kart_id: str,
    simdi: datetime,
    zamanlayici_: Scheduler | None = None,
) -> dict[str, int]:
    """Eski istemciler için korunur; yeni arayüz derece öncesinde süre göstermez."""
    sch = zamanlayici_ or SCHEDULER
    kart = karti_yukle(fsrs_json, kart_id, simdi)
    sonuc: dict[str, int] = {}
    for derece in (1, 2, 3, 4):
        sonraki, _ = sch.review_card(kart, Rating(derece), review_datetime=simdi)
        sonuc[str(derece)] = max(0, round((sonraki.due - simdi).total_seconds()))
    return sonuc


def tekrar_uygula(
    fsrs_json: str | None,
    kart_id: str,
    derece: int,
    simdi: datetime,
    zamanlayici_: Scheduler | None = None,
) -> tuple[Card, str, int]:
    sch = zamanlayici_ or SCHEDULER
    kart = karti_yukle(fsrs_json, kart_id, simdi)
    yeni_kart, _ = sch.review_card(kart, Rating(derece), review_datetime=simdi)
    aralik_saniye = max(0, round((yeni_kart.due - simdi).total_seconds()))
    return yeni_kart, fsrs_durumu(yeni_kart), aralik_saniye
