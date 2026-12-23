"""Trusted, single-job supervisor in the networkless build container."""
import os
import resource
import signal
import socket
import subprocess
import tarfile
import tempfile
import time
from pathlib import Path

from .arsiv import BOYUT_SINIRI, aktar, arsivi_ac, cikti_arsivle

KANAL = "/kanal/site.sock"
KAFES = Path("/kafes")
DERLEME_SURESI = 90
UID = 10002


def yetki_birak(is_yolu: str) -> None:
    os.chroot(KAFES)
    os.chdir(f"{is_yolu}/site/tema")
    os.setgroups([])
    os.setgid(UID)
    os.setuid(UID)
    resource.setrlimit(resource.RLIMIT_FSIZE, (BOYUT_SINIRI, BOYUT_SINIRI))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def kalan_surecleri_durdur() -> None:
    # A theme may spawn children in independent process groups.
    son = time.monotonic() + 5
    while time.monotonic() < son:
        kalan = False
        for yol in Path("/proc").glob("[0-9]*/status"):
            try:
                durum = dict(line.split(":", 1) for line in yol.read_text().splitlines())
                if int(durum.get("Uid", "-1").split()[0]) == UID and not durum["State"].lstrip().startswith("Z"):
                    os.kill(int(yol.parent.name), signal.SIGKILL)
                    kalan = True
            except (ProcessLookupError, FileNotFoundError):
                continue
        if not kalan:
            return
        time.sleep(0.02)
    # Docker removes the remaining processes before restarting the supervisor.
    os._exit(1)


def derle(girdi, cikti) -> None:
    with tempfile.TemporaryDirectory(dir=KAFES / "is") as dizin:
        is_dizini = Path(dizin)
        is_dizini.chmod(0o755)
        site = is_dizini / "site"
        site.mkdir()
        arsivi_ac(girdi, site)
        tema = site / "tema"
        if not (tema / "astro.config.mjs").is_file():
            raise ValueError("Site teması bulunamadı.")
        # Vite writes caches alongside its dependencies. Give the caches a
        # writable directory while dependency files stay in the read-only image.
        bagimliliklar = tema / "node_modules"
        bagimliliklar.mkdir()
        for paket in (KAFES / "bagimlilik" / "node_modules").iterdir():
            if not paket.name.startswith(".") or paket.name == ".bin":
                (bagimliliklar / paket.name).symlink_to("/" + paket.relative_to(KAFES).as_posix())
        for goreli in ("dosyalar", "icerik/tr/yazilar", "icerik/en/yazilar"):
            (site / goreli).mkdir(parents=True, exist_ok=True)
        for klasor in (is_dizini / "cikti", is_dizini / "gecici"):
            klasor.mkdir()
        for yol in (site, *site.rglob("*"), is_dizini / "cikti", is_dizini / "gecici"):
            os.chown(yol, UID, UID, follow_symlinks=False)
        is_yolu = "/" + is_dizini.relative_to(KAFES).as_posix()
        try:
            subprocess.run(
                ["/usr/local/bin/node", "/bagimlilik/node_modules/.bin/astro",
                 "build", "--outDir", f"{is_yolu}/cikti"],
                env={"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": f"{is_yolu}/gecici",
                     "TMPDIR": f"{is_yolu}/gecici", "ASTRO_TELEMETRY_DISABLED": "1",
                     "LANG": "C.UTF-8"},
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                preexec_fn=lambda: yetki_birak(is_yolu), timeout=DERLEME_SURESI, check=True,
            )
        finally:
            kalan_surecleri_durdur()
        cikti_arsivle(is_dizini / "cikti", cikti)


def hizmet():
    os.umask(0o022)
    with socket.socket(socket.AF_UNIX) as sunucu:
        Path(KANAL).unlink(missing_ok=True)
        sunucu.bind(KANAL)
        os.chown(KANAL, 0, 10001)
        os.chmod(KANAL, 0o660)
        sunucu.listen(1)
        while True:
            baglanti, _ = sunucu.accept()
            with baglanti, tempfile.TemporaryFile(dir="/tmp") as girdi, tempfile.TemporaryFile(dir="/tmp") as cikti:
                baglanti.settimeout(15)
                try:
                    with baglanti.makefile("rb") as kaynak:
                        aktar(kaynak, girdi)
                    girdi.seek(0)
                    derle(girdi, cikti)
                    cikti.seek(0)
                    baglanti.sendall(b"1")
                    with baglanti.makefile("wb") as hedef:
                        aktar(cikti, hedef)
                except (OSError, ValueError, EOFError, tarfile.TarError, subprocess.SubprocessError) as hata:
                    print(f"Site derleme işlemi başarısız ({type(hata).__name__}).", flush=True)


if __name__ == "__main__":
    hizmet()
