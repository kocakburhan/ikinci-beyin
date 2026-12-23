"""Uzun ajan turlarını ana kasadan ayırır ve sonucu tek adımda yayımlar."""

import shutil
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from beyin.ayarlar import Ayarlar
from beyin.http import Hata
from beyin.vault import Vault


class KasaCakismasi(Hata):
    def __init__(self):
        super().__init__(409, "vault_degismis",
                         "Çalışma kasası işlem sırasında değişti. Lütfen yeniden deneyin.")


def kopya_koku(vault: Vault) -> Path:
    return vault.dizin.with_name(vault.dizin.name + "-arka-plan")


def bas_commit(vault: Vault) -> str:
    return vault._git(vault.dizin, "rev-parse", "HEAD").stdout.decode("ascii").strip()


_bas = bas_commit


def commit_getir(hedef: Vault, kaynak: Vault, commit: str) -> None:
    # Dosya protokolü nesneleri kopyalar, paylaşılan bağ veya kalıcı uzak depo bırakmaz.
    hedef._git(hedef.dizin, "fetch", "--no-tags", "--no-write-fetch-head", "--no-auto-gc",
               kaynak.dizin.as_uri(), commit)


_getir = commit_getir


def kopya_olustur(hedef: Vault, kaynak: Vault, bas: str) -> None:
    hedef.dizin.mkdir()
    hedef._git(hedef.dizin, "init", "--initial-branch=main", "--template=")
    commit_getir(hedef, kaynak, bas)
    hedef._git(hedef.dizin, "checkout", "--detach", bas)


_kopyala = kopya_olustur


def dogrusal_commitler(vault: Vault, bas: str, son: str) -> list[str]:
    """bas..son arasındaki doğrusal geçmişi doğrular ve commit listesini döner."""
    kayitlar = vault._git(vault.dizin, "rev-list", "--reverse", "--parents", f"{bas}..{son}")
    commitler = []
    ebeveyn = bas
    for satir in kayitlar.stdout.decode("ascii").splitlines():
        commit, *ebeveynler = satir.split()
        if ebeveynler != [ebeveyn]:
            raise KasaCakismasi()
        commitler.append(commit)
        ebeveyn = commit
    if ebeveyn != son:
        raise KasaCakismasi()
    return commitler


def guncel_taban(ana: Vault, kaynak: Vault, ana_bas: str, commitler: list[str]) -> dict[str, str]:
    """Commitleri güncel ana tabana geçici dizinde cherry-pick eder; çakışmada KasaCakismasi yükseltir."""
    with TemporaryDirectory(prefix="vault-birlestir-") as gecici:
        hedef = Vault(Path(gecici) / "vault", ana.sablon)
        kopya_olustur(hedef, ana, ana_bas)
        commit_getir(hedef, kaynak, commitler[-1])
        esleme = {}
        for commit in commitler:
            yazar = hedef._git(hedef.dizin, "show", "-s", "--format=%an", commit)
            sonuc = hedef._git(hedef.dizin, "cherry-pick", commit,
                               yazar=yazar.stdout.decode().strip(), kontrol=False)
            if sonuc.returncode:
                raise KasaCakismasi()
            esleme[commit] = bas_commit(hedef)
        commit_getir(ana, hedef, esleme[commitler[-1]])
        return esleme


def yayimla_commitleri(
    ana: Vault,
    kaynak: Vault,
    bas: str,
    *,
    kira_gecerli=lambda: True,
    bekleyen_mesaji: str | None = None,
    cakisma_denetimi=None,
    deneme: int = 3,
) -> dict[str, str] | None:
    """Başarılıysa kopyadaki kayıtları ana kasadaki karşılıklarına eşler."""
    son = bas_commit(kaynak)
    if bas == son:
        return {}
    commitler = dogrusal_commitler(kaynak, bas, son)
    git, dizin = ana._git, ana.dizin

    # Ana kasaya bu sırada yeni kayıt eklendiyse güncel uçtan yeniden hazırla.
    for _ in range(deneme):
        if bekleyen_mesaji:
            with ana.kilit():
                if not kira_gecerli():
                    return None
                ana._hazirlik_kontrolu()
                if git(dizin, "status", "--porcelain").stdout:
                    ana._commit(bekleyen_mesaji, "sistem")
                ana_bas = bas_commit(ana)
        else:
            ana_bas = bas_commit(ana)
        if ana_bas == bas:
            commit_getir(ana, kaynak, son)
            esleme = {commit: commit for commit in commitler}
        else:
            if cakisma_denetimi is not None:
                cakisma_denetimi(ana_bas, son)
            esleme = guncel_taban(ana, kaynak, ana_bas, commitler)
        with ana.kilit():
            if not kira_gecerli():
                return None
            if git(dizin, "status", "--porcelain").stdout:
                if not bekleyen_mesaji:
                    raise KasaCakismasi()
                ana._commit(bekleyen_mesaji, "sistem")
            if bas_commit(ana) != ana_bas:
                continue
            git(dizin, "merge", "--ff-only", "--no-overwrite-ignore", esleme[son])
            return esleme
    raise KasaCakismasi()


class CalismaKopyasi:
    def __init__(self, ana: Vault, vault: Vault, ayarlar: Ayarlar, bas: str):
        self.ana = ana
        self.vault = vault
        self.ayarlar = ayarlar
        self.bas = bas

    def yayimla(self, kira_gecerli) -> dict[str, str] | None:
        """Başarılıysa kopyadaki kayıtları ana kasadaki karşılıklarına eşler."""
        return yayimla_commitleri(self.ana, self.vault, self.bas, kira_gecerli=kira_gecerli)

    def _guncel_taban(self, ana_bas: str, commitler: list[str]) -> dict[str, str]:
        return guncel_taban(self.ana, self.vault, ana_bas, commitler)


@contextmanager
def calisma_kopyasi(ayarlar: Ayarlar, ana: Vault, *, bekleyen_mesaji: str | None = None):
    kok = kopya_koku(ana)
    # Ayrı kilit, yarıda kesilmiş worker'dan kalan kopyaları güvenle temizler.
    with Vault(kok, ana.sablon).kilit():
        kok.mkdir(mode=0o700, exist_ok=True)
        if kok.is_symlink():
            raise KasaCakismasi()
        for kalinti in kok.glob("is-*"):
            if kalinti.is_symlink() or not kalinti.is_dir():
                kalinti.unlink()
            else:
                shutil.rmtree(kalinti)
        with ana.kilit():
            ana._hazirlik_kontrolu()
            if ana._git(ana.dizin, "status", "--porcelain").stdout:
                if not bekleyen_mesaji:
                    raise KasaCakismasi()
                ana._commit(bekleyen_mesaji, "sistem")
            bas = _bas(ana)
        with TemporaryDirectory(prefix="is-", dir=kok) as gecici:
            vault = Vault(Path(gecici) / "vault", ana.sablon)
            _kopyala(vault, ana, bas)
            ajan_koku = ayarlar.arka_plan_ajan_koku or kok
            kopya_ayarlari = ayarlar.model_copy(update={
                "vault_dizini": vault.dizin,
                "ajan_vault_dizini": ajan_koku / vault.dizin.relative_to(kok),
                "codex_baslatici": (ayarlar.codex_baslatici if ayarlar.arka_plan_codex_baslatici is None
                                    else ayarlar.arka_plan_codex_baslatici),
                "opencode_adresi": (ayarlar.opencode_adresi if ayarlar.arka_plan_opencode_adresi is None
                                    else ayarlar.arka_plan_opencode_adresi),
            })
            yield CalismaKopyasi(ana, vault, kopya_ayarlari, bas)
