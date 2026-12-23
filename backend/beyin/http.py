from typing import Annotated

from fastapi import Path

SayisalKimlik = Annotated[int, Path(ge=1, le=2**63 - 1)]


class Hata(Exception):
    def __init__(self, durum: int, kod: str, mesaj: str, basliklar: dict | None = None):
        self.durum = durum
        self.kod = kod
        self.mesaj = mesaj
        self.basliklar = basliklar
        super().__init__(mesaj)
