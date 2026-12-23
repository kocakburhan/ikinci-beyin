import fcntl
import os
import re
import shutil
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path, PureWindowsPath

from beyin.http import Hata

YAZARLAR = {"kullanici", "ajan", "sistem"}


class Vault:
    def __init__(self, dizin: Path, sablon: Path):
        self.dizin = dizin.absolute()
        self.sablon = sablon

    @contextmanager
    def kilit(self, *, bekle: bool = True):
        self.dizin.parent.mkdir(parents=True, exist_ok=True)
        kilit_yolu = self.dizin.with_name(self.dizin.name + ".kilit")
        fd = os.open(kilit_yolu, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "r+") as dosya:
            fcntl.flock(dosya, fcntl.LOCK_EX if bekle else fcntl.LOCK_EX | fcntl.LOCK_NB)
            yield

    @staticmethod
    def _git(dizin: Path, *args: str, yazar: str = "sistem", kontrol: bool = True):
        ortam = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        ortam.update(
            GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
            GIT_TERMINAL_PROMPT="0", GIT_LITERAL_PATHSPECS="1",
            GIT_AUTHOR_NAME=yazar, GIT_AUTHOR_EMAIL=f"{yazar}@ikinci-beyin.local",
            GIT_COMMITTER_NAME=yazar, GIT_COMMITTER_EMAIL=f"{yazar}@ikinci-beyin.local",
        )
        sonuc = subprocess.run(
            ["git", f"--git-dir={dizin / '.git'}", f"--work-tree={dizin}",
             "-c", f"core.hooksPath={os.devnull}", "-c", "core.fsmonitor=false", *args],
            cwd=dizin, env=ortam, capture_output=True,
        )
        if kontrol and sonuc.returncode:
            raise Hata(503, "vault_islemi", "Çalışma kasasındaki işlem tamamlanamadı.")
        return sonuc

    def hazir_mi(self) -> bool:
        git = self.dizin / ".git"
        return (
            self.dizin.is_dir() and not self.dizin.is_symlink()
            and git.is_dir() and not git.is_symlink()
            and self._git(self.dizin, "rev-parse", "--verify", "HEAD", kontrol=False).returncode == 0
        )

    def vault_hazirla(self) -> None:
        with self.kilit():
            if self.dizin.exists() or self.dizin.is_symlink():
                return
            with tempfile.TemporaryDirectory(dir=self.dizin.parent) as gecici:
                hedef = Path(gecici) / "vault"
                shutil.copytree(self.sablon, hedef, symlinks=True, ignore=shutil.ignore_patterns(".git"))
                self._git(hedef, "init", "--initial-branch=main", "--template=")
                self._git(hedef, "add", "-A")
                self._git(hedef, "commit", "--allow-empty", "-m", "Çalışma kasası oluşturuldu")
                hedef.rename(self.dizin)

    def yol(self, yol: str) -> Path:
        parcalar = yol.split("/")
        if (any(parca in {"", ".", "..", ".git"} for parca in parcalar)
                or "\\" in yol or "\0" in yol or PureWindowsPath(yol).drive
                or self.dizin.is_symlink()):
            raise Hata(400, "gecersiz_yol", "Çalışma kasasındaki dosya yolu geçersiz.")
        hedef = self.dizin
        for parca in parcalar:
            hedef = hedef / parca
            if hedef.is_symlink():
                raise Hata(400, "gecersiz_yol", "Dosya yolu bir bağlantı içeriyor.")
        return hedef

    def _hazirlik_kontrolu(self):
        if not self.hazir_mi():
            raise Hata(503, "vault_hazir_degil", "Çalışma kasası hazır değil.")

    def commit(self, mesaj: str, yazar: str) -> str | None:
        with self.kilit():
            self._hazirlik_kontrolu()
            return self._commit(mesaj, yazar)

    def _commit(self, mesaj: str, yazar: str, yollar: tuple[str, ...] = ()) -> str | None:
        if yazar not in YAZARLAR:
            raise ValueError("Geçersiz yazar.")
        for yol in yollar:
            self.yol(yol)
        self._git(self.dizin, "add", "-A", *(("--", *yollar) if yollar else ()))
        fark = self._git(self.dizin, "diff", "--cached", "--quiet", "--", *yollar, kontrol=False)
        if fark.returncode == 0:
            return None
        if fark.returncode != 1:
            raise Hata(503, "vault_islemi", "Çalışma kasasındaki fark okunamadı.")
        self._git(self.dizin, "commit", "-m", mesaj,
                  *(("--only", "--", *yollar) if yollar else ()), yazar=yazar)
        return self._git(self.dizin, "rev-parse", "HEAD").stdout.decode().strip()

    def _commit_kimligi(self, kimlik: str) -> str:
        if not re.fullmatch(r"[a-f0-9]{7,64}", kimlik):
            raise Hata(400, "gecersiz_degisiklik", "Değişiklik kimliği geçersiz.")
        sonuc = self._git(self.dizin, "rev-parse", "--verify", f"{kimlik}^{{commit}}", kontrol=False)
        if sonuc.returncode:
            raise Hata(404, "degisiklik_bulunamadi", "Değişiklik bulunamadı.")
        return sonuc.stdout.decode().strip()

    def degisiklik_ozeti(self, commit: str) -> dict:
        self._hazirlik_kontrolu()
        kimlik = self._commit_kimligi(commit)
        istatistik = self._git(
            self.dizin, "diff-tree", "--root", "--first-parent", "-m", "-r", "--no-commit-id",
            "--no-renames", "--numstat", "-z", kimlik,
        ).stdout
        dosyalar = []
        for kayit in istatistik.split(b"\0"):
            if not kayit:
                continue
            ekleme, silme, yol = kayit.split(b"\t", 2)
            dosyalar.append({
                "yol": yol.decode(errors="replace"),
                "ekleme": int(ekleme) if ekleme != b"-" else None,
                "silme": int(silme) if silme != b"-" else None,
            })
        fark = self._git(
            self.dizin, "show", "--first-parent", "--format=", "--no-ext-diff",
            "--no-textconv", "--no-color", kimlik,
        ).stdout.decode(errors="replace")
        return {"commit": kimlik, "dosyalar": dosyalar, "diff": fark}

    def geri_al(self, commit: str) -> str:
        with self.kilit():
            return self._geri_al(commit)

    def _geri_al(self, commit: str) -> str:
        self._hazirlik_kontrolu()
        kimlik = self._commit_kimligi(commit)
        if self._git(self.dizin, "status", "--porcelain").stdout:
            raise Hata(409, "vault_degismis", "Geri almadan önce bekleyen değişiklikleri kaydedin.")
        sonuc = self._git(self.dizin, "revert", "--no-edit", kimlik, kontrol=False)
        if sonuc.returncode:
            if ((self.dizin / ".git/REVERT_HEAD").exists()
                    or (self.dizin / ".git/sequencer").exists()):
                self._git(self.dizin, "revert", "--abort")
            raise Hata(409, "geri_alinamadi", "Bu değişiklik güvenli biçimde geri alınamadı.")
        return self._git(self.dizin, "rev-parse", "HEAD").stdout.decode().strip()

    def gecmis(self, yol: str | None = None, limit: int = 50) -> list[dict]:
        self._hazirlik_kontrolu()
        if not 1 <= limit <= 1000:
            raise ValueError("Geçmiş sınırı 1–1000 arasında olmalı.")
        if yol is not None:
            self.yol(yol)
        veri = self._git(
            self.dizin, "log", f"-{limit}", "-z", "--format=%H%x00%an%x00%aI%x00%s",
            *(("--", yol) if yol is not None else ()),
        ).stdout
        alanlar = veri.decode(errors="replace").split("\0")
        return [
            {"commit": kimlik, "yazar": yazar, "zaman": zaman, "mesaj": mesaj}
            for kimlik, yazar, zaman, mesaj in zip(*[iter(alanlar)] * 4)
        ]
