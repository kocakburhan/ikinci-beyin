"""Kullanıcının arayüzde yaptığı yazım seçimlerini ajan değişikliklerine karşı korur."""
import re

import yaml

from beyin.projeler import atomik_yaz
from beyin.wiki.metin import wiki_ayir

from .depo import proje_alanini_yaz

KORUNAN_ALANLAR = ("atif_stili", "sablon")
PROJE_DOSYASI = re.compile(r"yazim/([^/]+)/proje\.md")


def _ust(metin: str) -> dict | None:
    try:
        ust, _ = wiki_ayir(metin.replace("\r\n", "\n"))
    except (ValueError, yaml.YAMLError, RecursionError):
        return None
    return ust if isinstance(ust, dict) else None


def kullanici_alanlarini_koru(vault) -> list[str]:
    """Ajan, proje.md'de kullanıcının seçtiği atıf stilini ya da şablonu değiştirdiyse eski değeri geri yazar."""
    durum = vault._git(vault.dizin, "status", "--porcelain", "-z", "--untracked-files=no").stdout
    duzeltilen = []
    for kayit in durum.split(b"\0"):
        yol = kayit[3:].decode(errors="replace") if len(kayit) > 3 else ""
        eslesme = PROJE_DOSYASI.fullmatch(yol)
        if not eslesme:
            continue
        eski = vault._git(vault.dizin, "show", f"HEAD:{yol}", kontrol=False)
        eski_ust = _ust(eski.stdout.decode(errors="replace")) if eski.returncode == 0 else None
        hedef = vault.yol(yol)
        if not eski_ust or not hedef.is_file():
            continue
        onceki = metin = hedef.read_text(encoding="utf-8")
        for alan in KORUNAN_ALANLAR:
            deger = eski_ust.get(alan)
            if deger is not None and (_ust(metin) or {}).get(alan) != deger:
                metin = proje_alanini_yaz(eslesme.group(1), metin, alan, deger)
        if metin != onceki:
            atomik_yaz(hedef, metin, hedef.parent)
            duzeltilen.append(yol)
    return duzeltilen
