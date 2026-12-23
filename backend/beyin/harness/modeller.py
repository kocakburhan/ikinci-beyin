import asyncio
import re
from dataclasses import dataclass
from time import monotonic

from beyin.http import Hata

from . import HarnessHatasi

AILELER = ("luna", "sol", "astra")
MODEL_DESENI = re.compile(r"gpt-(\d+(?:\.\d+)*)-(luna|sol|astra)")
VARSAYILAN_EFFORT = "medium"
# Yeni sohbetin modeli: Astra; katalogda yoksa Sol.
VARSAYILAN_AILELER = ("astra", "sol")
ONBELLEK_SURESI = 3600


@dataclass(frozen=True)
class Model:
    id: str
    ad: str
    aile: str
    effortlar: tuple[str, ...]
    aciklama: str


def modelleri_sec(katalog: list[dict]) -> dict[str, Model]:
    secilenler: dict[str, tuple[tuple[int, ...], Model]] = {}
    for kayit in katalog:
        id = kayit["id"]
        eslesme = MODEL_DESENI.fullmatch(id)
        if kayit["hidden"] or eslesme is None:
            continue
        surum, aile = eslesme.groups()
        sayisal_surum = tuple(map(int, surum.split(".")))
        if aile in secilenler and sayisal_surum <= secilenler[aile][0]:
            continue
        effortlar = tuple(
            secenek["reasoningEffort"] for secenek in kayit["supportedReasoningEfforts"]
            if secenek["reasoningEffort"] != "ultra"
        )
        secilenler[aile] = (
            sayisal_surum, Model(id, kayit["displayName"], aile, effortlar, kayit["description"]),
        )
    return {aile: secilenler[aile][1] for aile in AILELER if aile in secilenler}


def varsayilan_model(liste: dict[str, Model]) -> Model:
    return next(liste[aile] for aile in VARSAYILAN_AILELER if aile in liste)


class ModelKatalogu:
    def __init__(self, getir, yedekler: dict[str, str]):
        self.getir = getir
        self.yedek = {
            aile: Model(
                id, id.title().replace("Gpt-", "GPT-", 1), aile,
                ("low", "medium", "high", "xhigh", "max"), "",
            )
            for aile, id in yedekler.items()
        }
        self.son_basarili: dict[str, Model] | None = None
        self.sonraki_yenileme = 0.0
        self.kilit = asyncio.Lock()

    async def liste(self) -> dict[str, Model]:
        async with self.kilit:
            if monotonic() >= self.sonraki_yenileme:
                try:
                    modeller = modelleri_sec(await self.getir())
                except (HarnessHatasi, KeyError, TypeError, ValueError):
                    pass
                else:
                    # Astra ya da Sol olmadan katalog varsayılanı sağlayamaz.
                    if any(aile in modeller for aile in VARSAYILAN_AILELER):
                        self.son_basarili = modeller
                self.sonraki_yenileme = monotonic() + ONBELLEK_SURESI
            return self.son_basarili or self.yedek

    async def ayarlar(
        self, aile: str | None = None, model: str | None = None, effort: str | None = None,
    ) -> dict[str, str]:
        if model is None:
            liste = await self.liste()
            model = varsayilan_model(liste).id if aile is None else liste.get(aile, self.yedek[aile]).id
        return {"model": model, "effort": effort if effort is not None else VARSAYILAN_EFFORT}


def secimi_dogrula(liste: dict[str, Model], model: str | None, effort: str | None) -> None:
    secim = varsayilan_model(liste) if model is None else next(
        (kayit for kayit in liste.values() if kayit.id == model), None,
    )
    if secim is None or (effort is not None and effort not in secim.effortlar):
        raise Hata(422, "gecersiz_model", "Bu model veya çalışma düzeyi kullanılamıyor.")
