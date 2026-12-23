"""Şablondaki ajan kurallarını mevcut çalışma kasasına aktarır.

Kasa yalnızca ilk kurulumda şablondan oluşur; sonradan değişen kurallar, beceriler ve
şema bu adımla eşitlenir. Bir dosya yalnızca kasada hiç yoksa ya da ona dokunan her
commit `sistem` tarafından yapılmışsa (kullanıcı ya da ajan değiştirmemişse) güncellenir.
"""
import logging
from pathlib import Path

from beyin.gunluk import kaydet
from beyin.vault import Vault

YONETILEN_DOSYALAR = ("AGENTS.md", "CLAUDE.md")
YONETILEN_DIZINLER = (".agents",)
GEREKLI_DIZINLER = ("atlas/anlatilar", "atlas/sorular")
MESAJ = "Ajan kuralları şablondan güncellendi"


def _sablon_dosyalari(sablon: Path) -> list[str]:
    yollar = [ad for ad in YONETILEN_DOSYALAR if (sablon / ad).is_file() and not (sablon / ad).is_symlink()]
    for dizin in YONETILEN_DIZINLER:
        kok = sablon / dizin
        if not kok.is_dir() or kok.is_symlink():
            continue
        for dosya in sorted(kok.rglob("*")):
            goreli = dosya.relative_to(sablon)
            if dosya.is_symlink() or not dosya.is_file():
                continue
            if any((sablon / Path(*goreli.parts[:i])).is_symlink() for i in range(1, len(goreli.parts))):
                continue
            yollar.append(goreli.as_posix())
    return yollar


def _yalnizca_sistem(vault: Vault, yol: str) -> bool:
    durum = vault._git(vault.dizin, "status", "--porcelain", "--ignored", "--", yol, kontrol=False)
    if durum.returncode or durum.stdout:
        return False
    sonuc = vault._git(vault.dizin, "log", "--format=%an", "--", yol, kontrol=False)
    if sonuc.returncode:
        return False
    yazarlar = {satir for satir in sonuc.stdout.decode().splitlines() if satir}
    return yazarlar <= {"sistem"}


def sablonu_aktar(vault: Vault) -> str | None:
    """Değişiklik olduysa commit kimliğini döndürür."""
    sablon = vault.sablon
    with vault.kilit():
        if not vault.hazir_mi():
            return None
        degisen: list[str] = []
        atlanan: list[str] = []
        for yol in _sablon_dosyalari(sablon):
            hedef = vault.yol(yol)
            yeni = (sablon / yol).read_bytes()
            if hedef.is_file() and hedef.read_bytes() == yeni:
                continue
            if hedef.exists() and not hedef.is_file():
                atlanan.append(yol)
                continue
            if not _yalnizca_sistem(vault, yol):
                atlanan.append(yol)
                continue
            hedef.parent.mkdir(parents=True, exist_ok=True)
            hedef.write_bytes(yeni)
            degisen.append(yol)
        for dizin in GEREKLI_DIZINLER:
            tutucu = f"{dizin}/.gitkeep"
            hedef = vault.yol(tutucu)
            if not hedef.parent.exists():
                hedef.parent.mkdir(parents=True)
                hedef.write_bytes(b"")
                degisen.append(tutucu)
        if atlanan:
            kaydet(logging.WARNING, "sablon_aktarimi_atlandi", dosyalar=",".join(atlanan))
        if not degisen:
            return None
        return vault._commit(MESAJ, "sistem", tuple(degisen))
