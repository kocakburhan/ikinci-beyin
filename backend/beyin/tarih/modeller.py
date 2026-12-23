"""Takvim çevirisi modülü için veri modelleri ve hata sınıfları."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

TakvimTuru = Literal["julian", "gregoryen"]
SonucTakvimTuru = Literal["julian", "gregoryen", "karma"]
KaynakTakvimTuru = Literal["hicri", "rumi", "miladi"]
DuzeyTuru = Literal["gun", "ay", "yil"]


class TarihHatasi(ValueError):
    """Takvim çevirisi ve ayrıştırma işlemlerinde temel hata."""


class AyristirmaHatasi(TarihHatasi):
    """Tanınmayan veya belirsiz tarih metni hatası."""


class GecersizTarihHatasi(TarihHatasi):
    """Takvim kurallarına göre geçersiz yıl, ay veya gün hatası."""


@dataclass(frozen=True, slots=True)
class MiladiTarih:
    """Julian veya Gregoryen takvimde tek bir gün."""

    yil: int
    ay: int
    gun: int
    takvim: TakvimTuru


@dataclass(frozen=True, slots=True)
class AyristirilmisTarih:
    """Metinden ayrıştırılmış yapılandırılmış tarih girdisi."""

    takvim: KaynakTakvimTuru
    yil: int
    ay: int | None = None
    gun: int | None = None
    ozgun: str = ""
    belirsiz: bool = False


@dataclass(frozen=True, slots=True)
class CevrimSonucu:
    """Takvim çevirisi sonucu.

    Tek gün çevirilerinde ``bitis`` değeri ``None`` olur (veya tek gün ``baslangic``ta
    tutulur). Yıl ya da ay düzeyindeki çevirilerde ``baslangic`` ve ``bitis``
    dönemin ilk ve son Miladî gününü verir.
    """

    baslangic: MiladiTarih
    bitis: MiladiTarih | None = None
    duzey: DuzeyTuru = "gun"
    yaklasik_gun: bool = False
    belirsiz: bool = False
    notlar: tuple[str, ...] = ()

    @property
    def takvim(self) -> SonucTakvimTuru:
        """Sonucun ait olduğu Miladî takvim (aralık 1582'yi kesiyorsa ``karma``)."""
        if self.bitis is None or self.bitis.takvim == self.baslangic.takvim:
            return self.baslangic.takvim
        return "karma"
