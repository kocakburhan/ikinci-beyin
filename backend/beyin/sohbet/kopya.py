"""Sohbet turları için sabit yollu çalışma kopyası ve çakışma korumalı yayım."""

import json
import logging
import os
import shutil
from dataclasses import dataclass
from pathlib import Path

from beyin.ayarlar import Ayarlar
from beyin.http import Hata
from beyin.vault import Vault
from beyin.vault.arka_plan import KasaCakismasi, bas_commit, commit_getir, yayimla_commitleri

logger = logging.getLogger(__name__)
TUR_BILGI_DOSYASI = "beyin-tur.json"


def sohbet_kopya_koku(vault: Vault) -> Path:
    return vault.dizin.with_name(vault.dizin.name + "-sohbet")


def sohbet_ajan_dizini(ayarlar: Ayarlar | None, kopya_dizini: Path) -> Path:
    if ayarlar is None:
        return kopya_dizini
    if ayarlar.e2e_sahte_model == "1" or ayarlar.ajan_vault_dizini == ayarlar.vault_dizini:
        return kopya_dizini
    if ayarlar.gelistirme_modu and ayarlar.ajan_vault_dizini == Path("/vault") and not Path("/vault").exists():
        return kopya_dizini
    return ayarlar.ajan_vault_dizini


def kurtarma_ref_adi(tur_id: int) -> str:
    return f"refs/kurtarma/tur-{tur_id}"


def temiz_birlestirme_izinli(yol: str) -> bool:
    return yol.startswith(("takvim/", "gunluk/")) or Path(yol).name in {"kartlar.md", "vurgular.md"}


def _degisen_dosyalar(vault: Vault, bas: str, son: str) -> set[str]:
    cikti = vault._git(
        vault.dizin, "diff", "--name-only", "--no-renames", "-z", f"{bas}..{son}",
    ).stdout.decode(errors="replace")
    return {yol for yol in cikti.split("\0") if yol}


@dataclass(frozen=True)
class YayimSonucu:
    commit: str | None
    cakisma: bool = False
    kurtarma_ref: str | None = None


class SohbetKopyasi:
    def __init__(self, ana: Vault):
        self.ana = ana
        self.kok = sohbet_kopya_koku(ana)
        self.vault = Vault(self.kok, ana.sablon)

    def kok_hazirla(self) -> Path:
        self.kok.parent.mkdir(parents=True, exist_ok=True)
        self.kok.mkdir(mode=0o700, exist_ok=True)
        if self.kok.is_symlink():
            raise Hata(503, "vault_islemi", "Sohbet çalışma kopyası geçersiz.")
        return self.kok

    @property
    def _tur_dosyasi(self) -> Path:
        return self.kok / ".git" / TUR_BILGI_DOSYASI

    def tur_bilgisi(self) -> dict | None:
        dosya = self._tur_dosyasi
        if not dosya.is_file() or dosya.is_symlink():
            return None
        try:
            veri = json.loads(dosya.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if isinstance(veri, dict) and isinstance(veri.get("tur_id"), int) and isinstance(veri.get("bas"), str):
            return veri
        return None

    def tur_bilgisi_sil(self) -> None:
        dosya = self._tur_dosyasi
        try:
            dosya.unlink()
        except FileNotFoundError:
            pass

    def tur_bitir(self, tur_id: int) -> None:
        bilgi = self.tur_bilgisi()
        if bilgi is not None and bilgi["tur_id"] == tur_id:
            self.tur_bilgisi_sil()

    def _tur_bilgisi_yaz(self, tur_id: int, bas: str) -> None:
        dosya = self._tur_dosyasi
        gecici = dosya.with_name(TUR_BILGI_DOSYASI + ".tmp")
        gecici.write_text(json.dumps({"tur_id": tur_id, "bas": bas}), encoding="utf-8")
        os.replace(gecici, dosya)

    def _icerigi_temizle(self) -> None:
        for oge in list(self.kok.iterdir()):
            if oge.is_symlink() or not oge.is_dir():
                oge.unlink()
            else:
                shutil.rmtree(oge)

    def _kopyayi_yenile(self, bas: str) -> None:
        self.kok_hazirla()
        self.tur_bilgisi_sil()
        git_dizini = self.kok / ".git"
        if git_dizini.is_dir() and not git_dizini.is_symlink():
            try:
                commit_getir(self.vault, self.ana, bas)
                self.vault._git(self.kok, "checkout", "--detach", "--force", bas)
                self.vault._git(self.kok, "clean", "-ffdx")
                return
            except (Hata, OSError):
                pass
        # Bağlanan kök dizin silinmez; yalnızca içeriği yenilenir.
        self._icerigi_temizle()
        self.vault._git(self.kok, "init", "--initial-branch=main", "--template=")
        commit_getir(self.vault, self.ana, bas)
        self.vault._git(self.kok, "checkout", "--detach", "--force", bas)

    def _kalan_turu_kurtar(self) -> None:
        """Yayımlanamadan kalmış turun değişiklikleri, kopya yenilenmeden önce saklanır."""
        bilgi = self.tur_bilgisi()
        if bilgi is None or self.kurtarma_var_mi(bilgi["tur_id"]):
            return
        try:
            self.vault._commit(f"Yayımlanamayan sohbet değişiklikleri [Tur #{bilgi['tur_id']}]", "ajan")
            son = bas_commit(self.vault)
            if son != bilgi["bas"]:
                self._kurtarma_kaydet(bilgi["tur_id"], son)
        except (Hata, OSError):
            logger.warning("Önceki sohbet turunun değişiklikleri kurtarılamadı.")

    def hazirla(self, tur_id: int) -> str:
        """Ana kasada bekleyen değişiklikleri korur, başlangıç commit'ini alır ve kopyayı yeniler."""
        self._kalan_turu_kurtar()
        with self.ana.kilit():
            self.ana._hazirlik_kontrolu()
            self.ana._commit("Sohbet öncesi bekleyen dosya değişiklikleri", "sistem")
            bas = bas_commit(self.ana)
        self._kopyayi_yenile(bas)
        self._tur_bilgisi_yaz(tur_id, bas)
        return bas

    def _cakisma_denetle(self, bas: str, ana_bas: str, son: str) -> None:
        ana_dosyalar = _degisen_dosyalar(self.ana, bas, ana_bas)
        ajan_dosyalar = _degisen_dosyalar(self.vault, bas, son)
        ortak = ana_dosyalar & ajan_dosyalar
        if any(not temiz_birlestirme_izinli(yol) for yol in ortak):
            raise KasaCakismasi()

    def kurtarma_var_mi(self, tur_id: int) -> bool:
        return self.ana._git(
            self.ana.dizin, "rev-parse", "--verify", "--quiet", kurtarma_ref_adi(tur_id), kontrol=False,
        ).returncode == 0

    def _kurtarma_kaydet(self, tur_id: int, commit: str) -> str:
        ref = kurtarma_ref_adi(tur_id)
        with self.ana.kilit():
            commit_getir(self.ana, self.vault, commit)
            self.ana._git(self.ana.dizin, "update-ref", ref, commit)
        return ref

    def yayimla(self, tur_id: int, bas: str) -> YayimSonucu:
        """Kopyadaki commit'i ana kasaya yayımlar; çakışmada ana kasayı korur ve kurtarma ref'i yazar."""
        son = bas_commit(self.vault)
        if bas == son:
            return YayimSonucu(commit=None)
        try:
            esleme = yayimla_commitleri(
                self.ana,
                self.vault,
                bas,
                bekleyen_mesaji="Sohbet yayımı öncesi bekleyen dosya değişiklikleri",
                cakisma_denetimi=lambda ana_bas, s: self._cakisma_denetle(bas, ana_bas, s),
                deneme=5,
            )
        except KasaCakismasi:
            ref = self._kurtarma_kaydet(tur_id, son)
            return YayimSonucu(commit=None, cakisma=True, kurtarma_ref=ref)
        return YayimSonucu(commit=esleme[son] if esleme else None)
