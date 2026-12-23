import fcntl
import json
import mimetypes
import os
import tempfile
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Path as APIPath, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from starlette.responses import FileResponse, RedirectResponse

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata
from beyin.isler import simdi

from .arsiv import yol_parcalari

router = APIRouter(prefix="/site")
SURUM_DESENI = r"^[a-f0-9]{32}$"
SurumYolu = Annotated[str, APIPath(pattern=SURUM_DESENI)]
ONIZLEME_YOLU = "/api/site/onizleme/"


class SurumIstegi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    surum: Annotated[str, StringConstraints(pattern=SURUM_DESENI)]


def site_koku(request: Request) -> Path:
    return request.app.state.ayarlar.veri_dizini / "site"


def yayin_gecmisi(kok: Path) -> list[dict]:
    try:
        return json.loads((kok / "canli" / "gecmis.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []


def is_bilgisi(satir) -> dict | None:
    if satir is None:
        return None
    yuk = json.loads(satir["yuk"])
    return {"is_id": satir["id"], "surum": yuk["surum"], "commit": yuk["commit"],
            "durum": satir["durum"], "zaman": satir["olusturuldu"]}


def site_isi(request: Request, surum: str) -> dict | None:
    with request.app.state.vt.baglan() as db:
        return is_bilgisi(db.execute("""
            SELECT * FROM is_kuyrugu WHERE tur = 'site_derle' AND json_extract(yuk, '$.surum') = ?
        """, (surum,)).fetchone())


def hazir_surum(request: Request, surum: str) -> dict:
    is_ = site_isi(request, surum)
    if is_ is None or is_["durum"] != "bitti" or not (site_koku(request) / "surumler" / surum).is_dir():
        raise Hata(404, "site_surum_yok", "Hazır bir site önizlemesi bulunamadı.")
    return is_


@router.post("/onizleme", status_code=202)
def onizleme_baslat(request: Request, oturum: Oturum):
    vault = request.app.state.vault
    commit = vault._git(vault.dizin, "rev-parse", "--verify", "HEAD").stdout.decode().strip()
    if vault._git(vault.dizin, "cat-file", "-t", f"{commit}:site", kontrol=False).stdout != b"tree\n":
        raise Hata(409, "site_kaynagi_yok", "Çalışma kasasında site dosyaları bulunamadı.")
    surum = uuid4().hex
    is_id = request.app.state.kuyruk.ekle("site_derle", {"commit": commit, "surum": surum}, en_fazla_deneme=1)
    return {"is_id": is_id}


@router.get("/durum")
def durum(request: Request, oturum: Oturum):
    kok = site_koku(request)
    gecmis = yayin_gecmisi(kok)
    canli = gecmis[0] if gecmis else None
    vault = request.app.state.vault
    head = vault._git(vault.dizin, "rev-parse", "--verify", "HEAD").stdout.decode().strip()

    def fark(commit: str | None) -> bool:
        # Compare tree entries so changes outside site/ do not count.
        guncel = vault._git(vault.dizin, "ls-tree", head, "--", "site").stdout
        if commit is None:
            return bool(guncel)
        onceki = vault._git(vault.dizin, "ls-tree", commit, "--", "site", kontrol=False)
        return onceki.returncode != 0 or onceki.stdout != guncel

    with request.app.state.vt.baglan() as db:
        son_is = is_bilgisi(db.execute("""
            SELECT * FROM is_kuyrugu WHERE tur = 'site_derle' ORDER BY id DESC LIMIT 1
        """).fetchone())
        onizleme = is_bilgisi(db.execute("""
            SELECT * FROM is_kuyrugu WHERE tur = 'site_derle' AND durum = 'bitti' ORDER BY id DESC LIMIT 1
        """).fetchone())
    return {"canli": canli, "son_onizleme": onizleme, "son_is": son_is,
            "bekleyen_degisiklik": fark(canli["commit"] if canli else None),
            "onizleme_guncel": onizleme is not None and not fark(onizleme["commit"])}


def onizleme_basliklari(request: Request, surum: str) -> dict[str, str]:
    kaynak = request.app.state.ayarlar.origin.rstrip("/") + ONIZLEME_YOLU + surum + "/"
    return {
        "Content-Security-Policy": (
            "sandbox allow-same-origin allow-downloads; default-src 'none'; script-src 'none'; "
            f"style-src 'unsafe-inline' {kaynak}; img-src {kaynak} data:; "
            f"font-src {kaynak}; media-src {kaynak}; "
            "frame-ancestors 'self'; form-action 'none'; base-uri 'none'"
        ),
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "Cross-Origin-Resource-Policy": "same-origin",
    }


@router.get("/onizleme/{surum}")
@router.get("/onizleme/{surum}/{dosya_yolu:path}")
def onizleme(surum: SurumYolu, request: Request, oturum: Oturum, dosya_yolu: str = ""):
    hazir_surum(request, surum)
    kok = site_koku(request) / "surumler" / surum
    try:
        parcalar = yol_parcalari(dosya_yolu) if dosya_yolu else []
    except ValueError:
        raise Hata(404, "site_dosya_yok", "Önizleme sayfası bulunamadı.") from None
    hedef = kok.joinpath(*parcalar)
    basliklar = onizleme_basliklari(request, surum)
    if hedef.is_dir():
        if not request.url.path.endswith("/"):
            return RedirectResponse(request.url.path + "/", status_code=307, headers=basliklar)
        hedef = hedef / "index.html"
    if not hedef.is_file():
        raise Hata(404, "site_dosya_yok", "Önizleme sayfası bulunamadı.")
    tip = mimetypes.guess_type(hedef.name)[0] or "application/octet-stream"
    # Download documents that might otherwise open in a browser-managed viewer.
    dosya_adi = hedef.name if tip == "application/pdf" else None
    return FileResponse(hedef, media_type=tip, headers=basliklar, filename=dosya_adi)


def yayin_sec(request: Request, oturum, surum: str, geri_al: bool) -> dict:
    # Yayın yalnızca hâlâ geçerli bir oturumun açık onayıyla yapılır.
    with request.app.state.vt.baglan() as db:
        oturum_kontrol(db, oturum)
    is_ = hazir_surum(request, surum)
    kok = site_koku(request)
    yayinlar = kok / "yayinlar"
    yayinlar.mkdir(parents=True, exist_ok=True)
    with (kok / "yayin.kilit").open("a") as kilit:
        fcntl.flock(kilit, fcntl.LOCK_EX)
        gecmis = yayin_gecmisi(kok)
        if geri_al and not any(kayit["surum"] == surum for kayit in gecmis):
            raise Hata(409, "site_yayinlanmamis", "Yalnızca daha önce yayımlanan bir sürüme dönülebilir.")
        if gecmis and gecmis[0]["surum"] == surum:
            return gecmis[0]

        kayit = {"surum": surum, "commit": is_["commit"], "zaman": simdi()}
        yeni_gecmis = [kayit, *(satir for satir in gecmis if satir["surum"] != surum)]
        yayin = Path(tempfile.mkdtemp(prefix="yayin-", dir=yayinlar))
        yayin.chmod(0o755)
        (yayin / "gecmis.json").write_text(json.dumps(yeni_gecmis), encoding="utf-8")
        (yayin / "icerik").symlink_to(f"../../surumler/{surum}", target_is_directory=True)
        with tempfile.TemporaryDirectory(dir=kok) as gecici:
            bag = Path(gecici) / "canli"
            bag.symlink_to(yayin.relative_to(kok), target_is_directory=True)
            os.replace(bag, kok / "canli")
        return kayit


@router.post("/yayinla")
def yayinla(istek: SurumIstegi, request: Request, oturum: Oturum):
    return yayin_sec(request, oturum, istek.surum, geri_al=False)


@router.get("/surumler")
def surumler(request: Request, oturum: Oturum):
    return yayin_gecmisi(site_koku(request))


@router.post("/geri-al")
def geri_al(istek: SurumIstegi, request: Request, oturum: Oturum):
    return yayin_sec(request, oturum, istek.surum, geri_al=True)
