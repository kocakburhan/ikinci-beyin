import json
from typing import Annotated

from fastapi import APIRouter, Query, Request

from beyin.giris import Oturum
from beyin.http import Hata
from beyin.isler import KOTA_YENILENMESI, simdi
from beyin.zamanlayici import kuyruga_ekle

from .bakim import IS_TURU, KOTA_BEKLENIYOR

router = APIRouter(prefix="/bakim")

RAPOR_SORGUSU = """
    SELECT r.*, i.durum, i.olusturuldu,
        CASE WHEN z.is_id IS NULL THEN 'elle' ELSE 'zamanlanmis' END AS tetikleyici
    FROM wiki_bakim_raporu r JOIN is_kuyrugu i ON i.id = r.is_id
    LEFT JOIN zamanlama_calistirma z ON z.is_id = i.id
"""


def _rapor(satir, ozet=False):
    if satir is None:
        return None
    rapor = dict(satir)
    bulgular = json.loads(rapor.pop("bulgular"))
    rapor["bulgu_sayilari"] = {tur: len(liste) for tur, liste in bulgular.items()}
    if ozet:
        rapor.pop("ajan_raporu")
    else:
        rapor["bulgular"] = bulgular
    return rapor


@router.get("/son")
def son(request: Request, oturum: Oturum, ozet: bool = False):
    with request.app.state.vt.baglan() as db:
        db.execute("BEGIN")
        rapor = db.execute(RAPOR_SORGUSU + " ORDER BY r.is_id DESC LIMIT 1").fetchone()
        is_ = db.execute("""
            SELECT id, durum, sonraki_deneme, COALESCE(ilerleme_metni IN (?, ?), 0) AS ertelendi
            FROM is_kuyrugu WHERE tur = ? ORDER BY id DESC LIMIT 1
        """, (KOTA_BEKLENIYOR, KOTA_YENILENMESI, IS_TURU)).fetchone()
    return {"rapor": _rapor(rapor, ozet), "is": dict(is_) if is_ else None}


@router.post("/calistir", status_code=202)
def calistir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        is_ = kuyruga_ekle(db, IS_TURU, "{}", simdi())
        if is_ is None:
            raise Hata(409, "bakim_suruyor", "Bir wiki kontrolü zaten sırada veya sürüyor.")
    return {"is_id": is_["id"], "durum": "bekliyor"}


@router.get("/raporlar")
def raporlar(request: Request, oturum: Oturum,
             limit: Annotated[int, Query(ge=1, le=50)] = 20,
             once: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None):
    with request.app.state.vt.baglan() as db:
        satirlar = db.execute(RAPOR_SORGUSU + """
            WHERE (? IS NULL OR r.is_id < ?) ORDER BY r.is_id DESC LIMIT ?
        """, (once, once, limit + 1)).fetchall()
    sonraki = satirlar[limit - 1]["is_id"] if len(satirlar) > limit else None
    return {"raporlar": [_rapor(satir) for satir in satirlar[:limit]], "sonraki_once": sonraki}
