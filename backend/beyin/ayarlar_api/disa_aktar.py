import os
import stat
import subprocess
import zipfile
from datetime import UTC, datetime
from pathlib import PureWindowsPath

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from beyin.giris import Oturum
from beyin.http import Hata
from beyin.kaynak.bicim import BICIMLER
from beyin.kaynak.depo import CITEKEY, Dosyalar

router = APIRouter()
PARCA_BOYUTU = 64 * 1024
ZIP64_SINIRI = 0xFFFFFFFF


class _AkisTamponu:
    """ZipFile çıktısını bellekte biriktirmeden parça parça dışarı veren akış."""

    def __init__(self):
        self._parcalar: list[bytes] = []
        self._konum = 0

    def writable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return False

    def write(self, veri: bytes | bytearray | memoryview) -> int:
        bayt = bytes(veri)
        if bayt:
            self._parcalar.append(bayt)
            self._konum += len(bayt)
        return len(bayt)

    def tell(self) -> int:
        return self._konum

    def flush(self) -> None:
        return None

    def bosalt(self) -> bytes:
        if not self._parcalar:
            return b""
        sonuc = b"".join(self._parcalar)
        self._parcalar.clear()
        return sonuc


def _guvenli_arsiv_yolu(yol: str) -> bool:
    if not yol or yol.startswith("/") or "\\" in yol or "\0" in yol or PureWindowsPath(yol).drive:
        return False
    parcalar = yol.split("/")
    return not any(parca in {"", ".", "..", ".git"} for parca in parcalar)


def _git_ortami() -> dict[str, str]:
    ortam = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    ortam.update(
        GIT_CONFIG_NOSYSTEM="1",
        GIT_CONFIG_GLOBAL=os.devnull,
        GIT_TERMINAL_PROMPT="0",
        GIT_LITERAL_PATHSPECS="1",
    )
    return ortam


def _vault_dosyalarini_listele(vault) -> tuple[str, list[tuple[str, str]]]:
    with vault.kilit():
        vault._hazirlik_kontrolu()
        head = vault._git(vault.dizin, "rev-parse", "HEAD").stdout.decode("ascii").strip()
        agac = vault._git(vault.dizin, "ls-tree", "-rz", head).stdout

    dosyalar: list[tuple[str, str]] = []
    for kayit in agac.split(b"\0"):
        if not kayit or b"\t" not in kayit:
            continue
        meta, yol_bayt = kayit.split(b"\t", 1)
        parcalar = meta.split(b" ")
        if len(parcalar) != 3:
            continue
        kip, tur, sha_bayt = parcalar
        # Yalnızca düzenli dosyalar (100644, 100755); sembolik bağlantılar (120000) dışlanır.
        if kip not in {b"100644", b"100755"} or tur != b"blob":
            continue
        try:
            yol = yol_bayt.decode("utf-8")
            sha = sha_bayt.decode("ascii")
        except UnicodeDecodeError:
            continue
        if _guvenli_arsiv_yolu(yol):
            dosyalar.append((yol, sha))
    return head, dosyalar


def _kaynak_dosyalarini_listele(vt) -> list[tuple[str, str, str]]:
    with vt.baglan() as db:
        satirlar = db.execute("""
            SELECT k.citekey, k.sha256, d.bicim
            FROM kaynak k
            JOIN kaynak_dosya d ON d.sha256 = k.sha256
            WHERE k.sha256 IS NOT NULL
            ORDER BY k.citekey
        """).fetchall()
    return [(s["citekey"], s["sha256"], s["bicim"]) for s in satirlar]


def _zip_akisi(vault, ayarlar, vault_dosyalari, kaynak_dosyalari, zaman_demeti):
    tampon = _AkisTamponu()
    dosyalar = Dosyalar(ayarlar)
    eklenenler: set[str] = set()

    with zipfile.ZipFile(tampon, mode="w", compression=zipfile.ZIP_DEFLATED, allowZip64=True) as arsiv:
        if vault_dosyalari:
            proc = subprocess.Popen(
                [
                    "git",
                    f"--git-dir={vault.dizin / '.git'}",
                    f"--work-tree={vault.dizin}",
                    "-c", f"core.hooksPath={os.devnull}",
                    "-c", "core.fsmonitor=false",
                    "cat-file", "--batch",
                ],
                cwd=vault.dizin,
                env=_git_ortami(),
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
            )
            try:
                assert proc.stdin is not None and proc.stdout is not None
                for yol, sha in vault_dosyalari:
                    if yol in eklenenler:
                        continue
                    proc.stdin.write(f"{sha}\n".encode("ascii"))
                    proc.stdin.flush()
                    baslik = proc.stdout.readline()
                    if not baslik:
                        break
                    alanlar = baslik.decode("ascii", errors="replace").strip().split(" ")
                    if len(alanlar) != 3 or alanlar[1] != "blob":
                        continue
                    kalan = int(alanlar[2])
                    bilgi = zipfile.ZipInfo(yol, date_time=zaman_demeti)
                    bilgi.compress_type = zipfile.ZIP_DEFLATED
                    with arsiv.open(bilgi, "w", force_zip64=kalan >= ZIP64_SINIRI) as hedef:
                        while kalan > 0:
                            parca = proc.stdout.read(min(PARCA_BOYUTU, kalan))
                            if not parca:
                                raise OSError("Çalışma kasasından dosya okunamadı.")
                            kalan -= len(parca)
                            hedef.write(parca)
                            cikti = tampon.bosalt()
                            if cikti:
                                yield cikti
                    # git cat-file --batch her nesneden sonra tek '\n' yazar.
                    proc.stdout.read(1)
                    eklenenler.add(yol)
                    cikti = tampon.bosalt()
                    if cikti:
                        yield cikti
            finally:
                if proc.stdin:
                    proc.stdin.close()
                if proc.stdout:
                    proc.stdout.close()
                proc.wait()

        for citekey, sha256_ozet, bicim in kaynak_dosyalari:
            if not CITEKEY.fullmatch(citekey) or bicim not in BICIMLER:
                continue
            uzanti = BICIMLER[bicim][0]
            arsiv_yolu = f"kaynaklar/{citekey}/orijinal{uzanti}"
            if arsiv_yolu in eklenenler or not _guvenli_arsiv_yolu(arsiv_yolu):
                continue
            try:
                disk_yolu = dosyalar.yol(sha256_ozet)
                fd = os.open(disk_yolu, os.O_RDONLY | os.O_NOFOLLOW)
            except (Hata, ValueError, OSError):
                continue
            try:
                st = os.fstat(fd)
                if not stat.S_ISREG(st.st_mode):
                    continue
                with os.fdopen(fd, "rb") as kaynak_dosya:
                    fd = -1
                    bilgi = zipfile.ZipInfo(arsiv_yolu, date_time=zaman_demeti)
                    bilgi.compress_type = zipfile.ZIP_DEFLATED if bicim == "html" else zipfile.ZIP_STORED
                    with arsiv.open(bilgi, "w", force_zip64=st.st_size >= ZIP64_SINIRI) as hedef:
                        while parca := kaynak_dosya.read(PARCA_BOYUTU):
                            hedef.write(parca)
                            cikti = tampon.bosalt()
                            if cikti:
                                yield cikti
                eklenenler.add(arsiv_yolu)
                cikti = tampon.bosalt()
                if cikti:
                    yield cikti
            except OSError:
                continue
            finally:
                if fd >= 0:
                    os.close(fd)

    son = tampon.bosalt()
    if son:
        yield son


@router.get("/disa-aktar")
def disa_aktar(request: Request, oturum: Oturum):
    vault = request.app.state.vault
    vt = request.app.state.vt
    ayarlar = request.app.state.ayarlar

    _, vault_dosyalari = _vault_dosyalarini_listele(vault)
    kaynak_dosyalari = _kaynak_dosyalarini_listele(vt)
    simdi = datetime.now(UTC)
    zaman_demeti = (simdi.year, simdi.month, simdi.day, simdi.hour, simdi.minute, simdi.second)
    dosya_adi = f"ikinci-beyin-{simdi.date().isoformat()}.zip"

    return StreamingResponse(
        _zip_akisi(vault, ayarlar, vault_dosyalari, kaynak_dosyalari, zaman_demeti),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{dosya_adi}"'},
    )
