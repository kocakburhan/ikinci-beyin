import io
import os
import socket
import tarfile
import tempfile
from pathlib import Path
from uuid import UUID

from beyin.ayarlar import Ayarlar
from beyin.isler import isleyici
from beyin.vault import Vault

from .arsiv import BOYUT_SINIRI, DOSYA_SINIRI, aktar, arsivi_ac, yol_parcalari
from .derleyici import DERLEME_SURESI, KANAL


def kaynak_arsivi(vault: Vault, commit: str, akis) -> None:
    commit = vault._commit_kimligi(commit)
    tree = vault._git(vault.dizin, "ls-tree", "-rlz", commit, "--", "site").stdout
    toplam = 0
    with tarfile.open(fileobj=akis, mode="w|") as arsiv:
        for sira, kayit in enumerate(tree.rstrip(b"\0").split(b"\0") if tree else (), 1):
            meta, ad = kayit.split(b"\t", 1)
            mod, tur, nesne, boyut = meta.split()
            yol = ad.decode("utf-8").removeprefix("site/")
            if mod not in {b"100644", b"100755"} or tur != b"blob" or not ad.startswith(b"site/"):
                raise ValueError("Site kaynağı normal dosyalardan oluşmalı.")
            if yol == "tema/.gitignore" or (yol.endswith("/.gitkeep") and boyut == b"0"):
                continue
            yol_parcalari(yol)
            toplam += int(boyut)
            if sira > DOSYA_SINIRI or toplam > BOYUT_SINIRI:
                raise ValueError("Site kaynağı boyut sınırını aştı.")
            veri = vault._git(vault.dizin, "cat-file", "blob", nesne.decode("ascii")).stdout
            uye = tarfile.TarInfo(yol)
            uye.size = len(veri)
            arsiv.addfile(uye, io.BytesIO(veri))


def derleyiciye_gonder(girdi, cikti) -> None:
    with socket.socket(socket.AF_UNIX) as baglanti:
        baglanti.settimeout(DERLEME_SURESI + 25)
        baglanti.connect(KANAL)
        with baglanti.makefile("wb") as akis:
            aktar(girdi, akis)
        baglanti.shutdown(socket.SHUT_WR)
        with baglanti.makefile("rb") as akis:
            if akis.read(1) != b"1":
                raise ValueError("Site derlenemedi.")
            aktar(akis, cikti)


@isleyici("site_derle")
def site_derle(yuk, ilerleme) -> None:
    ayarlar = Ayarlar()
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    surum = UUID(yuk["surum"]).hex
    kok = ayarlar.veri_dizini / "site" / "surumler"
    kok.mkdir(parents=True, exist_ok=True)
    hedef = kok / surum
    if hedef.is_dir():
        return
    ilerleme(10, "Site dosyaları hazırlanıyor.")
    with tempfile.TemporaryFile() as girdi, tempfile.TemporaryFile() as cikti:
        kaynak_arsivi(vault, yuk["commit"], girdi)
        girdi.seek(0)
        ilerleme(35, "Önizleme hazırlanıyor.")
        derleyiciye_gonder(girdi, cikti)
        cikti.seek(0)
        with tempfile.TemporaryDirectory(dir=kok) as gecici:
            icerik = Path(gecici) / "icerik"
            icerik.mkdir()
            arsivi_ac(cikti, icerik)
            if not (icerik / "index.html").is_file():
                raise ValueError("Önizleme ana sayfası bulunamadı.")
            ilerleme(95, "Önizleme kaydediliyor.")
            os.rename(icerik, hedef)
