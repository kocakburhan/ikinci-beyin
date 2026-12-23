import logging
import re
from datetime import datetime
from typing import Literal

import yaml
from fastapi import APIRouter, Request

from beyin.baglam import frontmatter
from beyin.giris import Oturum
from beyin.http import Hata
from beyin.kaynak.depo import CITEKEY, ayir, oku, vault_yaz
from beyin.kaynak.indeks import Indeks
from beyin.kaynak.vurgular import ISTANBUL

from .metin import KIMLIK

router = APIRouter()
logger = logging.getLogger(__name__)

YONLER = ("karsi", "destek", "yeni")
DURUMLAR = ("bekliyor", "onaylandi", "reddedildi")
GorusDurumu = Literal["bekliyor", "onaylandi", "reddedildi"]

_ISARET = re.compile(
    r"<!--\s*gorus:(?P<id>[^\s>]+)"
    r"(?:\s+tartisma:(?P<tartisma>[^\s>]+))?"
    r"\s+yon:(?P<yon>[^\s>]+)\s+durum:(?P<durum>[^\s>]+)\s*-->"
)
_BASLIK = re.compile(r"^##[ \t]+(?P<baslik>.+?)[ \t]*$", re.MULTILINE)
_GORUSLER_BASLIGI = re.compile(r"^##[ \t]+Görüşler[ \t]*$", re.MULTILINE)
_GUNCELLENDI = re.compile(r"^guncellendi:.*$", re.MULTILINE)
_H2_BASLIK = re.compile(r"^##[ \t]+", re.MULTILINE)
_SIRADAKI_BASLIK = re.compile(r"^##[ \t]+(?P<ad>Güncel durum|İlgili)[ \t]*$", re.MULTILINE)


def _kaynak_yolu(citekey):
    if not CITEKEY.fullmatch(citekey):
        raise Hata(400, "gecersiz_kaynak", "Kaynak kimliği geçersiz.")
    return f"kaynaklar/{citekey}/karsilastirma.md"


def _kaynak_var_mi(request, citekey):
    vault = request.app.state.vault
    if vault.yol(f"kaynaklar/{citekey}/kaynak.md").is_file():
        return True
    if vault.yol(f"kaynaklar/{citekey}/karsilastirma.md").is_file():
        return True
    with request.app.state.vt.baglan() as db:
        return db.execute("SELECT 1 FROM kaynak WHERE citekey = ?", (citekey,)).fetchone() is not None


def _kaynak_basligi(request, citekey):
    with request.app.state.vt.baglan() as db:
        satir = db.execute("SELECT kunye FROM kaynak WHERE citekey = ?", (citekey,)).fetchone()
    if satir is not None:
        try:
            kunye = yaml.safe_load(satir["kunye"]) or {}
        except (yaml.YAMLError, TypeError):
            kunye = {}
        baslik = kunye.get("baslik") if isinstance(kunye, dict) else None
        if isinstance(baslik, str) and baslik.strip():
            return baslik
    yol = request.app.state.vault.yol(f"kaynaklar/{citekey}/kaynak.md")
    if yol.is_file():
        try:
            ust, _ = ayir(oku(yol))
        except Exception:
            ust = {}
        baslik = ust.get("baslik")
        if isinstance(baslik, str) and baslik.strip():
            return baslik
    return citekey


def _metni_oku(vault, yol):
    hedef = vault.yol(yol)
    if not hedef.is_file():
        return None
    try:
        return oku(hedef)
    except (Hata, OSError, UnicodeError):
        return None


def _tartisma(request, tartisma_id):
    if not tartisma_id or not KIMLIK.fullmatch(tartisma_id):
        return None
    vault = request.app.state.vault
    yol = f"wiki/tartismalar/{tartisma_id}.md"
    hedef = vault.yol(yol)
    if hedef.is_file():
        baslik = None
        try:
            ust, _ = ayir(oku(hedef))
            if isinstance(ust.get("baslik"), str) and ust["baslik"].strip():
                baslik = ust["baslik"]
        except (Hata, OSError, UnicodeError, yaml.YAMLError, RecursionError):
            baslik = None
        return {"id": tartisma_id, "baslik": baslik, "yol": yol}
    return None


def _gorusleri_coz(metin):
    eslesmeler = list(_ISARET.finditer(metin))
    sonuc = []
    gorulen = set()
    for i, eslesme in enumerate(eslesmeler):
        yon, durum = eslesme["yon"], eslesme["durum"]
        if yon not in YONLER or durum not in DURUMLAR:
            continue
        gorus_id = eslesme["id"]
        if gorus_id in gorulen:
            continue
        son = eslesmeler[i + 1].start() if i + 1 < len(eslesmeler) else len(metin)
        parca = metin[eslesme.end():son]
        baslik_eslesmesi = _BASLIK.search(parca)
        if baslik_eslesmesi is None:
            continue
        govde = parca[baslik_eslesmesi.end():]
        if sonraki := _H2_BASLIK.search(govde):
            govde = govde[:sonraki.start()]
        if not govde.strip():
            continue
        gorulen.add(gorus_id)
        sonuc.append({
            "id": gorus_id,
            "tartisma_id": eslesme["tartisma"],
            "yon": yon,
            "baslik": baslik_eslesmesi["baslik"].strip(),
            "metin": govde.strip(),
            "durum": durum,
            "_durum_baslangic": eslesme.start("durum"),
            "_durum_bitis": eslesme.end("durum"),
        })
    return sonuc


def _gorunum(request, gorus):
    return {
        "id": gorus["id"],
        "tartisma": _tartisma(request, gorus["tartisma_id"]),
        "yon": gorus["yon"],
        "baslik": gorus["baslik"],
        "metin": gorus["metin"],
        "durum": gorus["durum"],
    }


def _gorusleri_ekle(metin, baslik, icerik):
    blok = f"### {baslik}\n\n{icerik.strip()}\n"
    if blok.strip() in metin:
        # Kaynak yeniden işlenince aynı görüş yeniden önerilmiş olabilir.
        return metin
    ust = frontmatter(metin)
    if ust is not None:
        bugun = datetime.now(ISTANBUL).date().isoformat()
        yeni_ust = _GUNCELLENDI.sub(f"guncellendi: {bugun}", ust.group(0), count=1)
        metin = yeni_ust + metin[ust.end():]
    baslik_eslesmesi = _GORUSLER_BASLIGI.search(metin)
    if baslik_eslesmesi is not None:
        sonraki = _H2_BASLIK.search(metin, baslik_eslesmesi.end())
        sinir = sonraki.start() if sonraki is not None else len(metin)
        once = metin[:sinir].rstrip()
        sonra = metin[sinir:].lstrip("\n")
        return once + "\n\n" + blok + (("\n" + sonra) if sonra else "")
    bolum = f"## Görüşler\n\n{blok}"
    sonraki = _SIRADAKI_BASLIK.search(metin)
    if sonraki is not None:
        once = metin[:sonraki.start()].rstrip()
        sonra = metin[sonraki.start():].lstrip("\n")
        return once + "\n\n" + bolum.rstrip() + "\n" + (("\n" + sonra) if sonra else "")
    return metin.rstrip() + "\n\n" + bolum


@router.get("/kaynaklar/{citekey}/karsilastirma")
def kaynak_karsilastirmasi(citekey: str, request: Request, oturum: Oturum):
    yol = _kaynak_yolu(citekey)
    if not _kaynak_var_mi(request, citekey):
        raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.")
    metin = _metni_oku(request.app.state.vault, yol)
    if metin is None:
        return {"gorusler": []}
    return {"gorusler": [_gorunum(request, g) for g in _gorusleri_coz(metin)]}


@router.get("/gorusler")
def gorusler(request: Request, oturum: Oturum, durum: GorusDurumu | None = None):
    vault = request.app.state.vault
    try:
        kok = vault.yol("kaynaklar")
    except Hata:
        return {"gorusler": []}
    if not kok.is_dir():
        return {"gorusler": []}
    basliklar = {}
    sonuc = []
    for dosya in sorted(kok.glob("*/karsilastirma.md")):
        citekey = dosya.parent.name
        if not CITEKEY.fullmatch(citekey) or dosya.is_symlink() or dosya.parent.is_symlink():
            continue
        if not dosya.is_file():
            continue
        try:
            metin = oku(dosya)
        except (Hata, OSError, UnicodeError):
            continue
        for gorus in _gorusleri_coz(metin):
            if durum is not None and gorus["durum"] != durum:
                continue
            if citekey not in basliklar:
                basliklar[citekey] = _kaynak_basligi(request, citekey)
            sonuc.append({
                **_gorunum(request, gorus),
                "citekey": citekey,
                "kaynak_basligi": basliklar[citekey],
            })
    return {"gorusler": sonuc}


def _karar_ver(request, citekey, gorus_id, yeni_durum):
    yol = _kaynak_yolu(citekey)
    vault = request.app.state.vault
    tartisma_yolu = None
    tartisma_metni = None
    yeni_tartisma_metni = None
    guncel_gorus = None
    with vault.kilit():
        metin = _metni_oku(vault, yol)
        if metin is None:
            if not _kaynak_var_mi(request, citekey):
                raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.")
            raise Hata(404, "gorus_bulunamadi", "Karşılaştırma görüşü bulunamadı.")
        hedef = next((g for g in _gorusleri_coz(metin) if g["id"] == gorus_id), None)
        if hedef is None:
            raise Hata(404, "gorus_bulunamadi", "Karşılaştırma görüşü bulunamadı.")
        if hedef["durum"] != "bekliyor":
            raise Hata(409, "gorus_islendi", "Bu görüş daha önce işlendi.")
        eski_metinler = {yol: metin}
        yollar = (yol,)
        if yeni_durum == "onaylandi":
            tartisma = _tartisma(request, hedef["tartisma_id"])
            if tartisma is None:
                raise Hata(404, "tartisma_bulunamadi", "Tartışma sayfası bulunamadı.")
            tartisma_yolu = tartisma["yol"]
            tartisma_metni = _metni_oku(vault, tartisma_yolu)
            if tartisma_metni is None:
                raise Hata(404, "tartisma_bulunamadi", "Tartışma sayfası bulunamadı.")
            yeni_tartisma_metni = _gorusleri_ekle(tartisma_metni, hedef["baslik"], hedef["metin"])
            eski_metinler[tartisma_yolu] = tartisma_metni
            yollar = (yol, tartisma_yolu)
        yeni_metin = (
            metin[:hedef["_durum_baslangic"]] + yeni_durum + metin[hedef["_durum_bitis"]:]
        )
        guncel_gorus = dict(hedef, durum=yeni_durum)
        guncel_gorus.pop("_durum_baslangic", None)
        guncel_gorus.pop("_durum_bitis", None)
        vault._hazirlik_kontrolu()
        mesaj = (
            f"{citekey} kaynağının karşılaştırma görüşü onaylandı"
            if yeni_durum == "onaylandi"
            else f"{citekey} kaynağının karşılaştırma görüşü reddedildi"
        )
        try:
            vault_yaz(vault, yol, yeni_metin)
            if tartisma_yolu is not None:
                vault_yaz(vault, tartisma_yolu, yeni_tartisma_metni)
            vault._commit(mesaj, "kullanici", yollar=yollar)
        except Exception:
            for dosya_yolu, eski in eski_metinler.items():
                try:
                    vault_yaz(vault, dosya_yolu, eski)
                except Exception:
                    logger.exception("Karşılaştırma dosyası geri yazılamadı: %s", dosya_yolu)
            try:
                vault._git(vault.dizin, "reset", "--quiet", "HEAD", "--", *yollar)
            except Exception:
                logger.exception("Karşılaştırma değişiklikleri geri alınamadı.")
            raise
    if yeni_durum == "onaylandi":
        try:
            Indeks(request.app.state.vt, vault).wiki_isi_gerekirse_ekle()
        except Exception:
            logger.exception("Ansiklopedi dizini güncelleme işi eklenemedi.")
    return _gorunum(request, guncel_gorus)


@router.post("/kaynaklar/{citekey}/karsilastirma/{gorus_id}/onayla")
def gorus_onayla(citekey: str, gorus_id: str, request: Request, oturum: Oturum):
    return _karar_ver(request, citekey, gorus_id, "onaylandi")


@router.post("/kaynaklar/{citekey}/karsilastirma/{gorus_id}/reddet")
def gorus_reddet(citekey: str, gorus_id: str, request: Request, oturum: Oturum):
    return _karar_ver(request, citekey, gorus_id, "reddedildi")
