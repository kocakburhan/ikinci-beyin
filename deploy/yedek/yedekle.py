import argparse
import fcntl
import json
import os
import re
import shutil
import sqlite3
import subprocess
import time
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory

YEDEK_ADI = re.compile(r"\d{8}T\d{6}\.\d{6}Z")
SQLITE_DOSYALARI = {"app.db", "app.db-wal", "app.db-shm", "app.db-journal"}
DURUM_DOSYASI = "yedek-durumu.json"
DURUM_GECICI_ONEK = ".yedek-durumu-"


def git(*args, cwd):
    return subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", *args],
        cwd=cwd, check=True, stdout=subprocess.PIPE, text=True,
    ).stdout.strip()


def sqlite_kontrol(db):
    if db.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
        raise ValueError("SQLite bütünlük kontrolü başarısız.")


def sqlite_yedekle(kaynak, hedef):
    uri = kaynak.resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as kaynak_db:
        with closing(sqlite3.connect(hedef)) as hedef_db:
            kaynak_db.backup(hedef_db)
            hedef_db.execute("PRAGMA journal_mode=DELETE")
            sqlite_kontrol(hedef_db)


def veri_kopyala(kaynak, hedef):
    def disla(dizin, adlar):
        if Path(dizin) == kaynak:
            return {
                ad for ad in adlar
                if ad in SQLITE_DOSYALARI
                or ad == DURUM_DOSYASI
                or ad.startswith(DURUM_GECICI_ONEK)
            }
        return ()

    shutil.copytree(kaynak, hedef, symlinks=True, ignore=disla)


def _onceki_basarili_zaman(durum_yolu):
    if durum_yolu.is_symlink() or not durum_yolu.is_file():
        return None
    try:
        veri = json.loads(durum_yolu.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, ValueError):
        return None
    if isinstance(veri, dict) and isinstance(veri.get("son_basarili"), str):
        return veri["son_basarili"]
    return None


def durum_yaz(veri, *, basarili, uzak_hedef):
    durum_yolu = veri / DURUM_DOSYASI
    if veri.is_symlink() or durum_yolu.is_symlink():
        raise OSError("Durum dosyası yolu sembolik bağlantı olamaz.")
    simdi = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    son_basarili = simdi if basarili else _onceki_basarili_zaman(durum_yolu)
    kayit = {
        "son_basarili": son_basarili,
        "son_deneme": simdi,
        "sonuc": "basarili" if basarili else "hata",
        "uzak_hedef": bool(uzak_hedef),
    }
    metin = json.dumps(kayit, ensure_ascii=False) + "\n"
    with NamedTemporaryFile(
        mode="w", dir=veri, prefix=DURUM_GECICI_ONEK, suffix=".tmp",
        encoding="utf-8", delete=False,
    ) as gecici_dosya:
        gecici_yol = Path(gecici_dosya.name)
        try:
            gecici_dosya.write(metin)
            gecici_dosya.flush()
            os.fsync(gecici_dosya.fileno())
            os.chmod(gecici_yol, 0o600)
            gecici_dosya.close()
            gecici_yol.replace(durum_yolu)
        finally:
            gecici_yol.unlink(missing_ok=True)


DRIVE_KLASORLERI = {"notlar": "Notlar", "veri": "Uygulama verisi", "gecmis": "Not geçmişi"}


def drive_yedekle(anlik, hedef):
    """Anlık yedeği Drive'a okunur klasör yapısıyla aynalar.

    Notlar vault'taki gibi klasör ve Markdown dosyaları olarak, yüklenen kaynak dosyaları ve
    veritabanı "Uygulama verisi" altında durur. Değişen ya da silinen dosyalar silinmez,
    "Eski sürümler/<tarih>" altına taşınır.
    """
    hedef = hedef.rstrip("/")
    with TemporaryDirectory(prefix=".drive-") as gecici:
        notlar = Path(gecici) / "notlar"
        notlar.mkdir()
        # Notları anlık yedekteki git paketinden çıkar: çalışma kasasına dokunmadan, kaydedilmiş hâliyle.
        subprocess.run(["git", "clone", "-q", "--no-checkout", str(anlik / "vault.bundle"), str(notlar)],
                       check=True, stdout=subprocess.DEVNULL)
        git("checkout", "-q", "--force", (anlik / "vault-head").read_text(encoding="utf-8").strip(), cwd=notlar)
        shutil.rmtree(notlar / ".git")
        gecmis = Path(gecici) / "gecmis"
        gecmis.mkdir()
        for ad in ("vault.bundle", "vault-head"):
            shutil.copy2(anlik / ad, gecmis / ad)
        for kaynak, ad in ((notlar, "notlar"), (anlik / "veri", "veri"), (gecmis, "gecmis")):
            klasor = DRIVE_KLASORLERI[ad]
            subprocess.run(
                ["rclone", "sync", str(kaynak), f"{hedef}/{klasor}",
                 "--backup-dir", f"{hedef}/Eski sürümler/{anlik.name}/{klasor}",
                 "--create-empty-src-dirs", "--retries", "3", "--low-level-retries", "10",
                 "--stats", "0", "--log-level", "ERROR"],
                check=True,
            )
    print(f"Drive yedeği güncellendi: {anlik.name}", flush=True)


def anlik_yedek(vault, veri, yedek, yerel_adet):
    drive_hedefi = os.environ.get("BEYIN_DRIVE_HEDEFI", "").strip()
    uzak_hedef = bool(os.environ.get("RESTIC_REPOSITORY") or drive_hedefi)
    try:
        yedek.mkdir(parents=True, exist_ok=True)
        with (yedek / ".yedek.kilit").open("a") as yedek_kilidi:
            fcntl.flock(yedek_kilidi, fcntl.LOCK_EX)
            anlik = yedek / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
            with TemporaryDirectory(prefix=".hazirlanan-", dir=yedek) as gecici:
                hazirlanan = Path(gecici) / anlik.name
                hazirlanan.mkdir()
                fd = os.open(vault.with_suffix(".kilit"), os.O_RDONLY | os.O_NOFOLLOW)
                with os.fdopen(fd, "rb") as vault_kilidi:
                    fcntl.flock(vault_kilidi, fcntl.LOCK_SH)
                    yedek_dosyalarini_hazirla(vault, veri, hazirlanan)
                hazirlanan.rename(anlik)
            print(f"Yerel yedek hazır: {anlik.name}", flush=True)

            anliklar = sorted(
                (yol for yol in yedek.iterdir() if YEDEK_ADI.fullmatch(yol.name)
                 and yol.is_dir() and not yol.is_symlink()),
                reverse=True,
            )
            for eski in anliklar[yerel_adet:]:
                shutil.rmtree(eski)

            if drive_hedefi:
                drive_yedekle(anlik, drive_hedefi)
            if os.environ.get("RESTIC_REPOSITORY"):
                subprocess.run(
                    ["restic", "backup", "--host", "ikinci-beyin", "--tag", "ikinci-beyin",
                     "veri", "vault.bundle", "vault-head"],
                    cwd=anlik, check=True,
                )
            durum_yaz(veri, basarili=True, uzak_hedef=uzak_hedef)
            return anlik
    except (OSError, ValueError, sqlite3.Error, subprocess.CalledProcessError):
        try:
            durum_yaz(veri, basarili=False, uzak_hedef=uzak_hedef)
        except OSError:
            pass
        raise


def yedek_dosyalarini_hazirla(vault, veri, hedef):
    # Çevrimiçi DB kopyasını önce al. DB'de görünen yüklemeler diske önceden yazılmıştır.
    sqlite_yolu = hedef / "app.db"
    sqlite_yedekle(veri / "app.db", sqlite_yolu)
    veri_kopyala(veri, hedef / "veri")
    sqlite_yolu.rename(hedef / "veri" / "app.db")

    bundle = hedef / "vault.bundle"
    git("bundle", "create", str(bundle), "--all", "HEAD", cwd=vault)
    git("bundle", "verify", str(bundle), cwd=vault)
    head = git("rev-parse", "--symbolic-full-name", "HEAD", cwd=vault)
    if head == "HEAD":
        head = git("rev-parse", "HEAD", cwd=vault)
    (hedef / "vault-head").write_text(head + "\n", encoding="utf-8")


def pozitif_ayar(ad, varsayilan):
    deger = int(os.getenv(ad, varsayilan))
    if deger < 1:
        raise ValueError(f"{ad} pozitif bir tam sayı olmalı.")
    return deger


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("kip", choices=("tek", "dongu"))
    args = parser.parse_args()
    os.umask(0o077)
    adet = pozitif_ayar("BEYIN_YEDEK_YEREL_ADET", "7")
    aralik = pozitif_ayar("BEYIN_YEDEK_ARALIK_SANIYE", "86400")
    if os.environ.get("RESTIC_REPOSITORY") and not os.environ.get("RESTIC_PASSWORD"):
        raise SystemExit("Uzak yedek için RESTIC_PASSWORD gerekli.")

    while True:
        try:
            anlik_yedek(Path("/kasa/vault"), Path("/veri"), Path("/yedek"), adet)
        except (OSError, ValueError, sqlite3.Error, subprocess.CalledProcessError) as hata:
            print(f"Yedekleme başarısız: {hata}", flush=True)
            if args.kip == "tek":
                raise SystemExit(1)
            time.sleep(min(aralik, 300))
        else:
            if args.kip == "tek":
                return
            time.sleep(aralik)


if __name__ == "__main__":
    main()
