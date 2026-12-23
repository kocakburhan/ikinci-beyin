"""SEMA §5 uyumlu ``kaynak.md`` frontmatter sözlüğü üretimi."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from .modeller import Kunye


def frontmatter_olustur(
    kunye: Kunye,
    citekey: str,
    *,
    alanlar: Sequence[str] = (),
    dosya: str | None = None,
    birincil: bool = False,
) -> dict[str, Any]:
    """Normalleştirilmiş künyeden ``kaynak.md`` frontmatter alanlarını üretir."""
    veri: dict[str, Any] = {
        "id": citekey,
        "tip": "kaynak",
        "citekey": citekey,
        "baslik": kunye.baslik,
        "tur": kunye.tur,
        "birincil": birincil,
        "yazarlar": list(kunye.yazarlar),
        "yil": kunye.yil,
        "dil": kunye.dil,
        "alanlar": list(alanlar),
        "isleme": "bekliyor",
        "islenen_bolumler": [],
        "csl": dict(kunye.csl),
    }
    if dosya:
        veri["dosya"] = dosya
    return veri
