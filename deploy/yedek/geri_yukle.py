import argparse
import os
import re
import shutil
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from yedekle import git, sqlite_kontrol


def geri_yukle(anlik, kasa, veri):
    if any(kasa.iterdir()) or any(veri.iterdir()):
        raise ValueError("Geri yükleme için iki hedef volume da boş olmalı.")

    kaynak_veri = anlik / "veri"
    db_yolu = kaynak_veri / "app.db"
    uri = db_yolu.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as db:
        sqlite_kontrol(db)
        if db.execute("SELECT surum FROM schema_version LIMIT 1").fetchone() is None:
            raise ValueError("SQLite şema sürümü bulunamadı.")

    head = (anlik / "vault-head").read_text(encoding="utf-8").strip()
    with (TemporaryDirectory(prefix=".geri-", dir=kasa) as gecici_kasa,
          TemporaryDirectory(prefix=".geri-", dir=veri) as gecici_veri):
        vault = Path(gecici_kasa) / "vault"
        git("init", "--initial-branch=main", "--template=", str(vault), cwd=kasa)
        bundle = str((anlik / "vault.bundle").resolve())
        git("bundle", "verify", bundle, cwd=vault)
        git("fetch", "--update-head-ok", "--no-tags", bundle, "+refs/*:refs/*", cwd=vault)
        if head.startswith("refs/heads/"):
            git("symbolic-ref", "HEAD", head, cwd=vault)
            git("reset", "--hard", head, cwd=vault)
        elif re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", head):
            git("fetch", "--no-tags", bundle, "HEAD", cwd=vault)
            git("checkout", "--detach", head, cwd=vault)
        else:
            raise ValueError("Vault HEAD bilgisi geçersiz.")
        git("fsck", "--no-dangling", cwd=vault)

        veri_asama = Path(gecici_veri) / "veri"
        shutil.copytree(kaynak_veri, veri_asama, symlinks=True)
        for dosya in veri_asama.iterdir():
            dosya.rename(veri / dosya.name)
        vault.rename(kasa / "vault")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("anlik", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    geri_yukle(args.anlik, Path("/geri-kasa"), Path("/geri-veri"))
    print("Vault ve uygulama verileri yeni volume'lara geri yüklendi.")


if __name__ == "__main__":
    main()
