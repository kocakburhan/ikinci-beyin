from time import time
from typing import Annotated

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, StringConstraints

from beyin.giris import Oturum
from beyin.http import Hata

from .depo import CITEKEY

router = APIRouter()

SayfaEtiketi = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]


class OkumaKonumu(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sayfa: SayfaEtiketi | None = None


def _kaynak_dogrula(request: Request, citekey: str) -> None:
    if not CITEKEY.fullmatch(citekey):
        raise Hata(400, "gecersiz_kaynak", "Kaynak kimliği geçersiz.")
    vt, vault = request.app.state.vt, request.app.state.vault
    with vt.baglan() as db:
        if db.execute("SELECT 1 FROM kaynak WHERE citekey = ?", (citekey,)).fetchone():
            return
    try:
        bulundu = vault.yol(f"kaynaklar/{citekey}/kaynak.md").is_file()
    except Hata:
        bulundu = False
    if not bulundu:
        raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.")


def _konumu_oku(request: Request, citekey: str) -> str | None:
    _kaynak_dogrula(request, citekey)
    with request.app.state.vt.baglan() as db:
        satir = db.execute(
            "SELECT sayfa FROM okuma_konumu WHERE citekey = ?", (citekey,)
        ).fetchone()
    return satir["sayfa"] if satir else None


@router.get("/kaynaklar/{citekey}/okuma-konumu")
def okuma_konumu_getir(citekey: str, request: Request, oturum: Oturum):
    return {"sayfa": _konumu_oku(request, citekey)}


@router.put("/kaynaklar/{citekey}/okuma-konumu")
def okuma_konumu_kaydet(citekey: str, veri: OkumaKonumu, request: Request, oturum: Oturum):
    _kaynak_dogrula(request, citekey)
    sayfa = " ".join((veri.sayfa or "").split()) or None
    with request.app.state.vt.baglan(yaz=True) as db:
        if sayfa is None:
            db.execute("DELETE FROM okuma_konumu WHERE citekey = ?", (citekey,))
        else:
            db.execute("""
                INSERT INTO okuma_konumu (citekey, sayfa, guncellendi) VALUES (?, ?, ?)
                ON CONFLICT(citekey) DO UPDATE SET sayfa = excluded.sayfa,
                                                  guncellendi = excluded.guncellendi
            """, (citekey, sayfa, int(time())))
    return {"sayfa": sayfa}
