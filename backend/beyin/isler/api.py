from fastapi import APIRouter, Request

from beyin.giris import Oturum
from beyin.http import Hata, SayisalKimlik
from beyin.isler import Durum
from beyin.isler.gorunum import arka_plan_isleri

router = APIRouter(prefix="/isler")


@router.get("")
def isleri_getir(request: Request, oturum: Oturum, durum: Durum | None = None):
    return request.app.state.kuyruk.liste(durum)


@router.get("/arka-plan")
def arka_plan_isleri_getir(request: Request, oturum: Oturum):
    return arka_plan_isleri(request.app.state.vt, request.app.state.ayarlar)


@router.get("/{id}")
def isi_getir(id: SayisalKimlik, request: Request, oturum: Oturum):
    is_ = request.app.state.kuyruk.getir(id)
    if is_ is None:
        raise Hata(404, "is_bulunamadi", "İş bulunamadı.")
    return is_
