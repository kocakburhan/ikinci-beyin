"""Künye bulma ve citekey üretimi modülü için veri modelleri."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

KaynakTuru = Literal[
    "kitap",
    "makale",
    "bolum",
    "tez",
    "slayt",
    "ders-notu",
    "web",
    "video",
    "ses",
    "gorsel",
]

MukerrerDurumu = Literal["kesin", "olasi", "yok"]


@dataclass(frozen=True, slots=True)
class Kunye:
    """Farklı kaynaklardan normalleştirilmiş bibliyografik künye."""

    baslik: str
    yazarlar: tuple[str, ...] = ()
    yil: int | None = None
    tur: str = "kitap"
    dil: str | None = None
    csl: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class AramaEslesmesi:
    """Başlık/yazar aramasından dönen skorlu künye eşleşmesi."""

    kunye: Kunye
    skor: float


@dataclass(frozen=True, slots=True)
class BirlestirmeSonucu:
    """Birden fazla kaynaktan birleştirilmiş künye ve alan kökenleri."""

    kunye: Kunye
    alan_kaynaklari: dict[str, str]


@dataclass(frozen=True, slots=True)
class MevcutKaynak:
    """Mükerrer kontrolünde karşılaştırılacak mevcut vault kaynağı."""

    citekey: str
    baslik: str
    yazarlar: tuple[str, ...] = ()
    yil: int | None = None
    doi: str | None = None
    isbn: str | None = None


@dataclass(frozen=True, slots=True)
class MukerrerSonucu:
    """Mükerrer kontrolü sonucu."""

    durum: MukerrerDurumu
    citekey: str | None = None
    neden: str | None = None
