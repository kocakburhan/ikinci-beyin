import json
import os
import sqlite3
import subprocess
import tempfile
import unittest
from contextlib import closing, contextmanager
from pathlib import Path
from unittest.mock import patch

from geri_yukle import geri_yukle
from yedekle import DRIVE_KLASORLERI, anlik_yedek


@contextmanager
def ornek_kasa(kok):
    vault = kok / "kasa" / "vault"
    vault.mkdir(parents=True)
    vault.with_suffix(".kilit").touch()
    veri = kok / "veri"
    kaynaklar = veri / "kaynak-dosyalari"
    kaynaklar.mkdir(parents=True)
    (kaynaklar / "orijinal").write_bytes(b"kaynak")
    (vault / "not.md").write_text("Çalışma notu", encoding="utf-8")
    subprocess.run(["git", "init", "-q", "--initial-branch=main"], cwd=vault, check=True)
    subprocess.run(["git", "add", "not.md"], cwd=vault, check=True)
    subprocess.run(
        ["git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
         "commit", "-qm", "İlk not"], cwd=vault, check=True,
    )
    subprocess.run(["git", "branch", "ikinci-dal"], cwd=vault, check=True)
    with closing(sqlite3.connect(veri / "app.db")) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("CREATE TABLE schema_version (surum INTEGER)")
        db.execute("INSERT INTO schema_version VALUES (7)")
        db.commit()
        yield vault, veri, db


class YedekTesti(unittest.TestCase):
    def test_canli_wal_ve_vault_geri_yukleme(self):
        with (tempfile.TemporaryDirectory() as gecici,
              patch.dict(os.environ, {"RESTIC_REPOSITORY": ""})):
            kok = Path(gecici)
            with ornek_kasa(kok) as (vault, veri, db):
                db.execute("INSERT INTO schema_version VALUES (8)")
                self.assertTrue((veri / "app.db-wal").exists())
                anlik = anlik_yedek(vault, veri, kok / "yedek", 7)
                db.rollback()
            self.assertEqual({"app.db", "kaynak-dosyalari"},
                             {yol.name for yol in (anlik / "veri").iterdir()})
            kasa_hedef = kok / "geri-kasa"
            veri_hedef = kok / "geri-veri"
            kasa_hedef.mkdir()
            veri_hedef.mkdir()
            geri_yukle(anlik, kasa_hedef, veri_hedef)
            with closing(sqlite3.connect(veri_hedef / "app.db")) as db:
                self.assertEqual([(7,)], db.execute("SELECT surum FROM schema_version").fetchall())
            self.assertEqual(b"kaynak",
                             (veri_hedef / "kaynak-dosyalari" / "orijinal").read_bytes())
            geri_vault = kasa_hedef / "vault"
            self.assertEqual("Çalışma notu", (geri_vault / "not.md").read_text(encoding="utf-8"))
            dallar = subprocess.check_output(
                ["git", "for-each-ref", "--format=%(refname:short)", "refs/heads"],
                cwd=geri_vault, text=True,
            ).splitlines()
            self.assertEqual(["ikinci-dal", "main"], dallar)
            with self.assertRaisesRegex(ValueError, "boş olmalı"):
                geri_yukle(anlik, kasa_hedef, veri_hedef)

    def test_basarisiz_uzak_aktarimda_yerel_yedek_kalir(self):
        with tempfile.TemporaryDirectory() as gecici:
            kok = Path(gecici)
            with ornek_kasa(kok) as (vault, veri, _):
                ilk = kok / "yedek" / "20000101T000000.000000Z"
                ilk.mkdir(parents=True)
                gercek_calistir = subprocess.run

                def calistir(args, **kwargs):
                    if args[0] == "restic":
                        raise subprocess.CalledProcessError(1, args)
                    return gercek_calistir(args, **kwargs)

                with (patch.dict(os.environ, {"RESTIC_REPOSITORY": "s3:ornek"}),
                      patch("yedekle.subprocess.run", side_effect=calistir),
                      self.assertRaises(subprocess.CalledProcessError)):
                    anlik_yedek(vault, veri, kok / "yedek", 1)
            self.assertFalse(ilk.exists())
            self.assertEqual(1, len(list((kok / "yedek").glob("20*/vault.bundle"))))

    def test_drive_yedegi_klasor_yapisiyla_aynalanir(self):
        with tempfile.TemporaryDirectory() as gecici:
            kok = Path(gecici)
            komutlar = []
            gercek_calistir = subprocess.run

            def calistir(args, **kwargs):
                if args[0] == "rclone":
                    kaynak = Path(args[2])
                    komutlar.append((args[3], sorted(str(p.relative_to(kaynak)) for p in kaynak.rglob("*")), args))
                    return subprocess.CompletedProcess(args, 0)
                return gercek_calistir(args, **kwargs)

            with ornek_kasa(kok) as (vault, veri, _):
                with (patch.dict(os.environ, {"RESTIC_REPOSITORY": "", "BEYIN_DRIVE_HEDEFI": "drive:Yedek/"}),
                      patch("yedekle.subprocess.run", side_effect=calistir)):
                    anlik = anlik_yedek(vault, veri, kok / "yedek", 2)
                durum = json.loads((veri / "yedek-durumu.json").read_text(encoding="utf-8"))
            hedefler = {hedef: dosyalar for hedef, dosyalar, _ in komutlar}
            self.assertEqual(["not.md"], hedefler["drive:Yedek/" + DRIVE_KLASORLERI["notlar"]])
            veri_dosyalari = hedefler["drive:Yedek/" + DRIVE_KLASORLERI["veri"]]
            self.assertIn("app.db", veri_dosyalari)
            self.assertIn("kaynak-dosyalari/orijinal", veri_dosyalari)
            self.assertEqual(["vault-head", "vault.bundle"], hedefler["drive:Yedek/" + DRIVE_KLASORLERI["gecmis"]])
            for _, _, args in komutlar:
                self.assertIn(f"drive:Yedek/Eski sürümler/{anlik.name}/", args[args.index("--backup-dir") + 1])
            self.assertTrue(durum["uzak_hedef"])
            self.assertEqual("basarili", durum["sonuc"])

    def test_durum_dosyasi_basari_ve_hatada_atomik_guncellenir(self):
        with tempfile.TemporaryDirectory() as gecici:
            kok = Path(gecici)
            with ornek_kasa(kok) as (vault, veri, _):
                with patch.dict(os.environ, {"RESTIC_REPOSITORY": ""}):
                    anlik_yedek(vault, veri, kok / "yedek", 7)

                durum_yolu = veri / "yedek-durumu.json"
                self.assertTrue(durum_yolu.is_file())
                ilk_durum = json.loads(durum_yolu.read_text(encoding="utf-8"))
                self.assertEqual("basarili", ilk_durum["sonuc"])
                self.assertFalse(ilk_durum["uzak_hedef"])
                self.assertIsInstance(ilk_durum["son_basarili"], str)
                self.assertEqual(ilk_durum["son_basarili"], ilk_durum["son_deneme"])
                # Gizli bilgi bulunmamalı.
                self.assertEqual(
                    {"son_basarili", "son_deneme", "sonuc", "uzak_hedef"},
                    set(ilk_durum.keys()),
                )

                gercek_calistir = subprocess.run

                def basarisiz_restic(args, **kwargs):
                    if args[0] == "restic":
                        raise subprocess.CalledProcessError(1, args)
                    return gercek_calistir(args, **kwargs)

                with (
                    patch.dict(
                        os.environ,
                        {"RESTIC_REPOSITORY": "s3:gizli-depo", "RESTIC_PASSWORD": "cok-gizli-parola"},
                    ),
                    patch("yedekle.subprocess.run", side_effect=basarisiz_restic),
                    self.assertRaises(subprocess.CalledProcessError),
                ):
                    anlik_yedek(vault, veri, kok / "yedek", 7)

                ham = durum_yolu.read_text(encoding="utf-8")
                self.assertNotIn("gizli", ham)
                ikinci_durum = json.loads(ham)
                self.assertEqual("hata", ikinci_durum["sonuc"])
                self.assertTrue(ikinci_durum["uzak_hedef"])
                self.assertEqual(ilk_durum["son_basarili"], ikinci_durum["son_basarili"])
                self.assertIsInstance(ikinci_durum["son_deneme"], str)
                # Geçici dosya kalmamalı.
                self.assertEqual([], list(veri.glob(".yedek-durumu-*")))


if __name__ == "__main__":
    unittest.main()
