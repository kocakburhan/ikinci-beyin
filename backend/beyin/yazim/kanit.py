import re

from beyin.http import Hata
from beyin.kaynak.depo import CITEKEY, ayir, markdown
from beyin.kaynak.vurgular import VURGU_ID, Vurgular

from .depo import Goruntu

_BASLIK = re.compile(r"^##\s+(v-[a-z0-9][a-z0-9_-]{0,31})\s*$", re.MULTILINE)
_META_SATIR = re.compile(r"^-\s+(citekey|sayfa):[ \t]*(.*)$")
_ATIF_SATIR = re.compile(r"\[(@[a-z0-9][a-z0-9-]*)(?:\s*,\s*([^\]]+))?\]")
_ZAMAN = re.compile(r"\d{1,3}:\d{2}(?::\d{2})?")


def kanit_yolu(proje_id: str) -> str:
    return f"yazim/{proje_id}/notlar/kanitlar.md"


def _sayfa_gosterimi(sayfa: str) -> str:
    temiz = " ".join(sayfa.split())
    alt = temiz.lower()
    if alt.startswith("s."):
        return "s. " + temiz[2:].strip()
    if alt.startswith("pdf "):
        return "pdf " + temiz[4:].strip()
    if alt.startswith("slayt "):
        return "slayt " + temiz[6:].strip()
    if _ZAMAN.fullmatch(temiz):
        return temiz
    return f"s. {temiz}"


def kanit_atfi(citekey: str, sayfa: str | None) -> str:
    if not sayfa or not sayfa.strip():
        return f"[@{citekey}]"
    return f"[@{citekey}, {_sayfa_gosterimi(sayfa)}]"


def kanitlari_ayristir(metin: str) -> list[dict]:
    _, govde = ayir(metin)
    eslesmeler = list(_BASLIK.finditer(govde))
    if not eslesmeler:
        return []

    sonuc: list[dict] = []
    for i, eslesme in enumerate(eslesmeler):
        bas = eslesme.end()
        son = eslesmeler[i + 1].start() if i + 1 < len(eslesmeler) else len(govde)
        blok = govde[bas:son].strip("\n")

        citekey = ""
        sayfa: str | None = None
        atif_citekey = ""
        atif_sayfa: str | None = None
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
                    if meta.group(1) == "citekey":
                        citekey = meta.group(2).strip()
                    else:
                        sayfa = meta.group(2).strip() or None
                    continue
            if atif := _ATIF_SATIR.search(satir):
                atif_citekey = atif.group(1)[1:]
                atif_sayfa = (atif.group(2) or "").strip() or None

        citekey = citekey or atif_citekey
        if not citekey:
            continue
        sonuc.append({
            "citekey": citekey,
            "vurgu_id": eslesme.group(1),
            "alinti": "\n".join(alinti_satirlari).strip(),
            "sayfa": sayfa if sayfa is not None else atif_sayfa,
            "aciklama": "\n".join(not_satirlari).strip() or None,
        })
    return sonuc


def _kanit_blogu(kanit: dict) -> str:
    satirlar = [f"## {kanit['vurgu_id']}"]
    satirlar.append(f"- citekey: {kanit['citekey']}")
    satirlar.append(f"- sayfa: {kanit['sayfa']}" if kanit.get("sayfa") else "- sayfa:")
    for alinti_satir in (kanit.get("alinti") or "").splitlines():
        satirlar.append(f"> {alinti_satir}" if alinti_satir else ">")
    satirlar.append(kanit_atfi(kanit["citekey"], kanit.get("sayfa")))
    aciklama = (kanit.get("aciklama") or "").strip()
    if aciklama:
        parcalar = aciklama.splitlines()
        satirlar.append(f"Not: {parcalar[0]}")
        for devam in parcalar[1:]:
            satirlar.append(f"  {devam}" if _BASLIK.match(devam) else devam)
    return "\n".join(satirlar)


def _kanit_metni(vault, proje_id: str):
    yol = kanit_yolu(proje_id)
    goruntu = Goruntu(vault)
    nesne = dict(goruntu.dosyalar(yol)).get(yol)
    if nesne is None:
        return goruntu, yol, None, []
    onceki = goruntu.metin(nesne)
    return goruntu, yol, onceki, kanitlari_ayristir(onceki)


def kanitlari_getir(vault, proje_id: str) -> list[dict]:
    return _kanit_metni(vault, proje_id)[3]


def kanit_ekle(vault, proje_id: str, citekey: str, vurgu_id: str,
               aciklama: str | None = None) -> tuple[dict, bool]:
    if not CITEKEY.fullmatch(citekey):
        raise Hata(400, "gecersiz_kaynak", "Kaynak kimliği geçersiz.")
    if not VURGU_ID.fullmatch(vurgu_id):
        raise Hata(400, "gecersiz_vurgu", "Vurgu kimliği geçersiz.")
    temiz_aciklama = (aciklama or "").strip() or None

    with vault.kilit():
        vurgu = next(
            (v for v in Vurgular(vault).listele(citekey) if v["id"] == vurgu_id), None,
        )
        if vurgu is None:
            raise Hata(404, "vurgu_bulunamadi", "Vurgu bulunamadı.")

        kanit = {
            "citekey": citekey,
            "vurgu_id": vurgu_id,
            "alinti": vurgu.get("alinti") or "",
            "sayfa": vurgu.get("sayfa"),
            "aciklama": temiz_aciklama,
        }
        goruntu, yol, onceki, mevcut = _kanit_metni(vault, proje_id)
        for kayit in mevcut:
            if kayit["citekey"] == citekey and kayit["vurgu_id"] == vurgu_id:
                return kayit, True

        blok = _kanit_blogu(kanit)
        if onceki is None:
            yeni = markdown(
                {"id": f"{proje_id}-kanitlar", "tip": "kanitlar", "proje": proje_id},
                f"\n{blok}\n",
            )
        else:
            yeni = onceki.rstrip("\n") + "\n\n" + blok + "\n"
        goruntu.degisiklikleri_kaydet({yol: (onceki, yeni)}, f"Kanıt eklendi ({citekey})")
        return kanit, False
