import re
import secrets
from datetime import datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

import yaml
from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints

from beyin.arama.normallestir import arama_bicimi
from beyin.giris import Oturum
from beyin.http import Hata
from beyin.projeler import ProjeKimligi

from .depo import CITEKEY, ayir, markdown, oku, vault_yaz

ISTANBUL = ZoneInfo("Europe/Istanbul")
RENKLER = ("pembe", "fistik", "seftali", "sari")
VurguRengi = Literal["pembe", "fistik", "seftali", "sari"]

VURGU_ID = re.compile(r"v-[a-z0-9][a-z0-9_-]{0,31}")
_BOLUM_BASLIK = re.compile(r"^##\s+(v-[a-z0-9][a-z0-9_-]{0,31})\s*$", re.MULTILINE)
_META_SATIR = re.compile(r"^-\s+(sayfa|renk|tarih|onek|sonek):[ \t]*(.*)$")

AlintiMetni = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10_000)]
NotMetni = Annotated[str, StringConstraints(strip_whitespace=True, max_length=10_000)]
SayfaEtiketi = Annotated[str, StringConstraints(strip_whitespace=True, max_length=100)]
BaglamParcasi = Annotated[str, StringConstraints(max_length=120)]

router = APIRouter()


class VurguEkle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    alinti: AlintiMetni
    sayfa: SayfaEtiketi | None = None
    renk: VurguRengi = "pembe"
    not_metni: NotMetni | None = None
    onek: BaglamParcasi | None = None
    sonek: BaglamParcasi | None = None


class VurguGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    renk: VurguRengi | None = None
    not_metni: NotMetni | None = None


def _bugun() -> str:
    return datetime.now(ISTANBUL).strftime("%Y-%m-%d")


def _tek_satir_temizle(deger: str | None, *, sinir: int = 80) -> str | None:
    if not deger:
        return None
    temiz = " ".join(deger.split()).strip()
    if not temiz:
        return None
    return temiz[:sinir]


def _kaynak_vurgular_yolu(vault, citekey: str) -> str:
    if not CITEKEY.fullmatch(citekey):
        raise Hata(400, "gecersiz_kaynak", "Kaynak kimliği geçersiz.")
    if not vault.yol(f"kaynaklar/{citekey}/kaynak.md").is_file():
        raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.")
    return f"kaynaklar/{citekey}/vurgular.md"


def _vurgu_id_dogrula(vurgu_id: str) -> str:
    if not VURGU_ID.fullmatch(vurgu_id):
        raise Hata(400, "gecersiz_vurgu", "Vurgu kimliği geçersiz.")
    return vurgu_id


def vurgulari_ayristir(metin: str) -> list[dict]:
    _, govde = ayir(metin)
    eslesmeler = list(_BOLUM_BASLIK.finditer(govde))
    if not eslesmeler:
        return []

    sonuc: list[dict] = []
    for i, eslesme in enumerate(eslesmeler):
        vid = eslesme.group(1)
        bas = eslesme.end()
        son = eslesmeler[i + 1].start() if i + 1 < len(eslesmeler) else len(govde)
        blok = govde[bas:son].strip("\n")

        sayfa: str | None = None
        renk = "pembe"
        tarih = ""
        onek: str | None = None
        sonek: str | None = None
        alinti_satirlari: list[str] = []
        not_satirlari: list[str] = []
        bolum = "meta"

        for satir in blok.splitlines():
            if bolum == "not":
                not_satirlari.append(satir)
                continue

            if satir.startswith("Not:"):
                bolum = "not"
                ilk = satir[4:].lstrip(" ")
                if ilk:
                    not_satirlari.append(ilk)
                continue

            if satir.startswith(">"):
                bolum = "alinti"
                parca = satir[1:]
                if parca.startswith(" "):
                    parca = parca[1:]
                alinti_satirlari.append(parca)
                continue

            if bolum == "meta":
                meta = _META_SATIR.match(satir)
                if meta:
                    anahtar, deger = meta.group(1), meta.group(2).strip()
                    if anahtar == "sayfa":
                        sayfa = deger or None
                    elif anahtar == "renk" and deger in RENKLER:
                        renk = deger
                    elif anahtar == "tarih":
                        tarih = deger
                    elif anahtar == "onek":
                        onek = deger or None
                    elif anahtar == "sonek":
                        sonek = deger or None

        alinti = "\n".join(alinti_satirlari).strip()
        not_metni = "\n".join(not_satirlari).strip() or None
        sonuc.append({
            "id": vid,
            "sayfa": sayfa,
            "renk": renk,
            "tarih": tarih,
            "alinti": alinti,
            "not_metni": not_metni,
            "onek": onek,
            "sonek": sonek,
        })
    return sonuc


def vurgulari_bicimle(citekey: str, vurgular: list[dict]) -> str:
    ust = {
        "id": f"{citekey}-vurgular",
        "tip": "kaynak-vurgular",
        "kaynak": citekey,
    }
    bolumler: list[str] = []
    for v in vurgular:
        satirlar = [f"## {v['id']}"]
        sayfa = (v.get("sayfa") or "").strip()
        satirlar.append(f"- sayfa: {sayfa}" if sayfa else "- sayfa:")
        satirlar.append(f"- renk: {v['renk']}")
        satirlar.append(f"- tarih: {v.get('tarih') or _bugun()}")
        if v.get("onek"):
            satirlar.append(f"- onek: {v['onek']}")
        if v.get("sonek"):
            satirlar.append(f"- sonek: {v['sonek']}")
        for alinti_satir in (v.get("alinti") or "").splitlines():
            satirlar.append(f"> {alinti_satir}" if alinti_satir else ">")
        not_metni = (v.get("not_metni") or "").strip()
        if not_metni:
            not_parcalari = not_metni.splitlines()
            satirlar.append(f"Not: {not_parcalari[0]}")
            for devam in not_parcalari[1:]:
                satirlar.append(f"  {devam}" if _BOLUM_BASLIK.match(devam) else devam)
        bolumler.append("\n".join(satirlar))

    govde = ("\n" + "\n\n".join(bolumler) + "\n") if bolumler else "\n"
    return markdown(ust, govde)


class Vurgular:
    def __init__(self, vault):
        self.vault = vault

    def _oku(self, yol: str) -> list[dict]:
        hedef = self.vault.yol(yol)
        if not hedef.is_file():
            return []
        return vurgulari_ayristir(oku(hedef))

    def _kaydet(self, citekey: str, yol: str, vurgular: list[dict], mesaj: str) -> None:
        self.vault._hazirlik_kontrolu()
        icerik = vurgulari_bicimle(citekey, vurgular)
        vault_yaz(self.vault, yol, icerik)
        self.vault._commit(mesaj, "kullanici", yollar=(yol,))

    def listele(self, citekey: str) -> list[dict]:
        yol = _kaynak_vurgular_yolu(self.vault, citekey)
        return self._oku(yol)

    def ara(self, q: str | None = None, renk: str | None = None,
            proje_id: str | None = None, limit: int = 100) -> list[dict]:
        try:
            kok = self.vault.yol("kaynaklar")
        except Hata:
            return []
        if not kok.is_dir():
            return []

        aranan = arama_bicimi(q or "").split()
        eslesenler: list[tuple[tuple[str, int, int], dict]] = []
        sira = 0
        for klasor in sorted(kok.iterdir(), key=lambda hedef: hedef.name):
            citekey = klasor.name
            if klasor.is_symlink() or not klasor.is_dir() or not CITEKEY.fullmatch(citekey):
                continue
            try:
                kart_yolu = self.vault.yol(f"kaynaklar/{citekey}/kaynak.md")
                if not kart_yolu.is_file():
                    continue
                kart, _ = ayir(oku(kart_yolu))
            except (Hata, OSError, UnicodeError, ValueError, yaml.YAMLError, RecursionError):
                continue
            baslik = kart.get("baslik")
            kaynak_basligi = baslik.strip() if isinstance(baslik, str) and baslik.strip() else citekey
            alanlar = kart.get("alanlar") if isinstance(kart.get("alanlar"), list) else []
            if proje_id and proje_id not in alanlar and f"alan-{proje_id}" not in alanlar:
                continue
            try:
                vurgu_yolu = self.vault.yol(f"kaynaklar/{citekey}/vurgular.md")
                degisim = vurgu_yolu.stat().st_mtime_ns if vurgu_yolu.is_file() else 0
                vurgular = self._oku(f"kaynaklar/{citekey}/vurgular.md")
            except (Hata, OSError, UnicodeError):
                continue
            for vurgu in vurgular:
                sira += 1
                if renk and vurgu.get("renk") != renk:
                    continue
                if aranan:
                    haystack = arama_bicimi(" ".join([
                        vurgu.get("alinti") or "", vurgu.get("not_metni") or "",
                        kaynak_basligi, citekey,
                    ]))
                    if not all(terim in haystack for terim in aranan):
                        continue
                eslesenler.append(((vurgu.get("tarih") or "", degisim, sira), {
                    "citekey": citekey,
                    "kaynak_basligi": kaynak_basligi,
                    "id": vurgu["id"],
                    "sayfa": vurgu.get("sayfa"),
                    "renk": vurgu.get("renk"),
                    "tarih": vurgu.get("tarih") or "",
                    "alinti": vurgu.get("alinti") or "",
                    "not_metni": vurgu.get("not_metni"),
                }))

        # Yeniden eskiye: önce tarih; aynı tarihte dosyanın son değişimi, sonra dosya sırası.
        eslesenler.sort(key=lambda oge: oge[0], reverse=True)
        return [vurgu for _, vurgu in eslesenler[:limit]]

    def ekle(self, citekey: str, veri: VurguEkle) -> dict:
        yol = _kaynak_vurgular_yolu(self.vault, citekey)
        with self.vault.kilit():
            mevcut = self._oku(yol)
            mevcut_idler = {v["id"] for v in mevcut}
            yeni_id = f"v-{secrets.token_hex(3)}"
            while yeni_id in mevcut_idler:
                yeni_id = f"v-{secrets.token_hex(3)}"

            kayit = {
                "id": yeni_id,
                "sayfa": _tek_satir_temizle(veri.sayfa, sinir=100),
                "renk": veri.renk,
                "tarih": _bugun(),
                "alinti": veri.alinti,
                "not_metni": (veri.not_metni or "").strip() or None,
                "onek": _tek_satir_temizle(veri.onek, sinir=80),
                "sonek": _tek_satir_temizle(veri.sonek, sinir=80),
            }
            mevcut.append(kayit)
            self._kaydet(citekey, yol, mevcut, f"{citekey} kaynağına vurgu eklendi")
            return kayit

    def guncelle(self, citekey: str, vurgu_id: str, veri: VurguGuncelle) -> dict:
        yol = _kaynak_vurgular_yolu(self.vault, citekey)
        vid = _vurgu_id_dogrula(vurgu_id)
        degisiklik = veri.model_dump(exclude_unset=True)
        if "renk" in degisiklik and degisiklik["renk"] is None:
            raise Hata(422, "gecersiz_istek", "Vurgu rengi boş bırakılamaz.")

        with self.vault.kilit():
            mevcut = self._oku(yol)
            hedef = next((v for v in mevcut if v["id"] == vid), None)
            if hedef is None:
                raise Hata(404, "vurgu_bulunamadi", "Vurgu bulunamadı.")
            if "renk" in degisiklik:
                hedef["renk"] = degisiklik["renk"]
            if "not_metni" in degisiklik:
                hedef["not_metni"] = (degisiklik["not_metni"] or "").strip() or None
            self._kaydet(citekey, yol, mevcut, f"{citekey} kaynağındaki vurgu güncellendi")
            return hedef

    def sil(self, citekey: str, vurgu_id: str) -> None:
        yol = _kaynak_vurgular_yolu(self.vault, citekey)
        vid = _vurgu_id_dogrula(vurgu_id)
        with self.vault.kilit():
            mevcut = self._oku(yol)
            yeni = [v for v in mevcut if v["id"] != vid]
            if len(yeni) == len(mevcut):
                raise Hata(404, "vurgu_bulunamadi", "Vurgu bulunamadı.")
            self._kaydet(citekey, yol, yeni, f"{citekey} kaynağından vurgu silindi")


def _servis(request: Request) -> Vurgular:
    return Vurgular(request.app.state.vault)


@router.get("/vurgular")
def tum_vurgulari_ara(request: Request, oturum: Oturum,
                      q: Annotated[str, Query(max_length=400)] | None = None,
                      renk: VurguRengi | None = None,
                      proje_id: ProjeKimligi | None = None,
                      limit: Annotated[int, Query(ge=1, le=500)] = 100):
    return {"vurgular": _servis(request).ara(q, renk, proje_id, limit)}


@router.get("/kaynaklar/{citekey}/vurgular")
def vurgulari_getir(citekey: str, request: Request, oturum: Oturum):
    return _servis(request).listele(citekey)


@router.post("/kaynaklar/{citekey}/vurgular", status_code=201)
def vurgu_ekle(citekey: str, veri: VurguEkle, request: Request, oturum: Oturum):
    return _servis(request).ekle(citekey, veri)


@router.patch("/kaynaklar/{citekey}/vurgular/{vurgu_id}")
def vurgu_guncelle(citekey: str, vurgu_id: str, veri: VurguGuncelle, request: Request, oturum: Oturum):
    return _servis(request).guncelle(citekey, vurgu_id, veri)


@router.delete("/kaynaklar/{citekey}/vurgular/{vurgu_id}", status_code=204)
def vurgu_sil(citekey: str, vurgu_id: str, request: Request, oturum: Oturum):
    _servis(request).sil(citekey, vurgu_id)
    return Response(status_code=204)
