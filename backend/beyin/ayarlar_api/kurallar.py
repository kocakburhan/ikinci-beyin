import re
from time import time
from typing import Annotated

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from beyin.giris import Oturum
from beyin.kaynak.depo import ayir, markdown, oku, vault_yaz
from beyin.projeler import tarih

router = APIRouter()
KURALLAR_YOLU = "profil/kurallar.md"
MADDE_DESENI = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+(.+?)\s*$")


class KurallarGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    metin: Annotated[str, Field(max_length=20_000)]


def _varsayilan_ust_bilgi(zaman: int) -> dict:
    return {
        "id": "profil-kurallar",
        "tip": "profil",
        "baslik": "Kalıcı kurallarım",
        "esanlamlar": [],
        "etiketler": ["profil", "kurallar"],
        "durum": "onayli",
        "olusturan": "kullanici",
        "guncellendi": tarih(zaman),
    }


def _maddeleri_cikar(metin: str) -> list[str]:
    maddeler: list[str] = []
    duz_satirlar: list[str] = []
    for satir in metin.splitlines():
        eslesme = MADDE_DESENI.match(satir)
        if eslesme:
            maddeler.append(eslesme.group(1).strip())
            continue
        temiz = satir.strip()
        if temiz and not temiz.startswith("#"):
            duz_satirlar.append(temiz)
    return maddeler if maddeler else duz_satirlar


def _govdeyi_duzenle(metin: str) -> str:
    return metin.replace("\r\n", "\n").replace("\r", "\n").strip("\n")


@router.get("/kurallar")
def kurallari_getir(request: Request, oturum: Oturum):
    vault = request.app.state.vault
    with vault.kilit():
        vault._hazirlik_kontrolu()
        hedef = vault.yol(KURALLAR_YOLU)
        if not hedef.is_file():
            return {"metin": "", "maddeler": []}
        _, govde = ayir(oku(hedef))
    temiz = _govdeyi_duzenle(govde)
    return {"metin": temiz, "maddeler": _maddeleri_cikar(temiz)}


@router.put("/kurallar")
def kurallari_kaydet(veri: KurallarGuncelle, request: Request, oturum: Oturum):
    vault = request.app.state.vault
    zaman = int(time())
    temiz = _govdeyi_duzenle(veri.metin)

    with vault.kilit():
        vault._hazirlik_kontrolu()
        hedef = vault.yol(KURALLAR_YOLU)
        if hedef.is_file():
            ust, _ = ayir(oku(hedef))
            if not ust:
                ust = _varsayilan_ust_bilgi(zaman)
            else:
                ust["guncellendi"] = tarih(zaman)
        else:
            ust = _varsayilan_ust_bilgi(zaman)

        govde = f"\n{temiz}\n" if temiz else "\n"
        vault_yaz(vault, KURALLAR_YOLU, markdown(ust, govde))
        vault._commit("Kalıcı kurallar güncellendi", "kullanici", (KURALLAR_YOLU,))

    return {"metin": temiz, "maddeler": _maddeleri_cikar(temiz)}
