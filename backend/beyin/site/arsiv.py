"""The build transport accepts only bounded trees of regular files."""
import os
import re
import shutil
import stat
import tarfile
from pathlib import Path

BOYUT_SINIRI = 64 * 1024 * 1024
AKTARIM_SINIRI = 72 * 1024 * 1024
DOSYA_SINIRI = 4096
YASAK = {".git", ".env", "node_modules", ".astro", ".vite"}


def yol_parcalari(ad: str) -> list[str]:
    parcalar = ad.rstrip("/").split("/")
    if (len(parcalar) > 32 or len(ad.encode()) > 512
            or any(not p or p in YASAK or p.startswith(".") or "\\" in p
                   or re.search(r"[\x00-\x1f\x7f]", p) for p in parcalar)):
        raise ValueError("Geçersiz arşiv yolu.")
    return parcalar


def arsivi_ac(akis, hedef: Path) -> None:
    toplam = 0
    with tarfile.open(fileobj=akis, mode="r|") as arsiv:
        for sira, uye in enumerate(arsiv, 1):
            toplam += uye.size
            if sira > DOSYA_SINIRI or toplam > BOYUT_SINIRI or uye.size < 0:
                raise ValueError("Arşiv sınırı aşıldı.")
            yol = hedef.joinpath(*yol_parcalari(uye.name))
            if uye.isdir():
                yol.mkdir(parents=True, exist_ok=True)
            elif uye.type in {tarfile.REGTYPE, tarfile.AREGTYPE}:
                yol.parent.mkdir(parents=True, exist_ok=True)
                with arsiv.extractfile(uye) as kaynak, yol.open("xb") as dosya:
                    shutil.copyfileobj(kaynak, dosya)
            else:
                raise ValueError("Arşivde yalnızca normal dosya ve dizin kullanılabilir.")


def _yuruyus_hatasi(hata: OSError) -> None:
    raise hata


def cikti_arsivle(kok: Path, akis) -> None:
    if not stat.S_ISDIR(kok.lstat().st_mode) or not (kok / "index.html").is_file():
        raise ValueError("Site ana sayfası bulunamadı.")
    toplam = sira = 0
    with tarfile.open(fileobj=akis, mode="w|") as arsiv:
        for dizin, klasorler, dosyalar in os.walk(kok, onerror=_yuruyus_hatasi):
            for ad in sorted(klasorler + dosyalar):
                yol = Path(dizin) / ad
                bilgi = yol.lstat()
                goreli = yol.relative_to(kok).as_posix()
                yol_parcalari(goreli)
                sira += 1
                if stat.S_ISREG(bilgi.st_mode) and bilgi.st_nlink == 1:
                    toplam += bilgi.st_size
                elif not stat.S_ISDIR(bilgi.st_mode):
                    raise ValueError("Geçersiz site çıktısı.")
                if sira > DOSYA_SINIRI or toplam > BOYUT_SINIRI:
                    raise ValueError("Site çıktısı sınırı aştı.")
                arsiv.add(yol, arcname=goreli, recursive=False)


def aktar(kaynak, hedef, sinir: int = AKTARIM_SINIRI) -> None:
    while blok := kaynak.read(min(64 * 1024, sinir + 1)):
        sinir -= len(blok)
        if sinir < 0:
            raise ValueError("Aktarım sınırı aşıldı.")
        hedef.write(blok)
