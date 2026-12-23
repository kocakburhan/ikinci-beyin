import json
import os
import stat

from fastapi import APIRouter, Request

from beyin.giris import Oturum

router = APIRouter()
DURUM_DOSYASI = "yedek-durumu.json"
EN_FAZLA_BOYUT = 16_384


def _durum_oku(veri_dizini):
    yol = veri_dizini / DURUM_DOSYASI
    if veri_dizini.is_symlink() or yol.is_symlink():
        return {"durum": "bilinmiyor"}
    try:
        fd = os.open(yol, os.O_RDONLY | os.O_NOFOLLOW)
    except OSError:
        return {"durum": "bilinmiyor"}
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_size > EN_FAZLA_BOYUT:
            return {"durum": "bilinmiyor"}
        with os.fdopen(fd, "rb") as dosya:
            fd = -1
            ham = dosya.read(EN_FAZLA_BOYUT + 1)
    except OSError:
        return {"durum": "bilinmiyor"}
    finally:
        if fd >= 0:
            os.close(fd)

    if len(ham) > EN_FAZLA_BOYUT:
        return {"durum": "bilinmiyor"}
    try:
        veri = json.loads(ham.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        return {"durum": "bilinmiyor"}
    if not isinstance(veri, dict):
        return {"durum": "bilinmiyor"}

    sonuc = veri.get("sonuc")
    durum = sonuc if sonuc in {"basarili", "hata"} else "bilinmiyor"
    son_basarili = veri.get("son_basarili")
    son_deneme = veri.get("son_deneme")
    return {
        "durum": durum,
        "son_basarili": son_basarili if isinstance(son_basarili, str) else None,
        "son_deneme": son_deneme if isinstance(son_deneme, str) else None,
        "uzak_hedef": bool(veri.get("uzak_hedef", False)),
    }


@router.get("/yedek/durum")
def yedek_durumu(request: Request, oturum: Oturum):
    return _durum_oku(request.app.state.ayarlar.veri_dizini)
