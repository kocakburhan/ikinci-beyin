"""Zihin haritası Markdown biçimini okur ve sabit bir sırayla yazar."""

import re
from dataclasses import dataclass
from datetime import date
from itertools import chain

import yaml

HARITA_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
ALTI_HEX = re.compile(r"[0-9a-f]{6}")
RENK = re.compile(r"#[0-9A-F]{6}")
ANSIKLOPEDI = r"[^\]|\r\n]+"
ATIF = r"\[@[^\]\r\n]+\]"
UST_BILGI = re.compile(r"\A\s*?---[ \t]*\n(.*?)^---[ \t]*(?:\n|\Z)", re.M | re.S)
YORUM_SATIRI = re.compile(r"^[ \t]*<!--([^\n]*)$", re.M)
ISARET_TURU = re.compile(r"(?:^|[ \t])(dugum|ok)[ \t]*:")
BASLIK = re.compile(r"[ \t]*##(?:[ \t](.*)|$)")
META_ALANI = re.compile(r"(Ansiklopedi|Kaynak):[ \t]*")
META_AYRACI = re.compile(r"[ \t]+·[ \t]+")
VIKI_OGESI = re.compile(rf"\[\[({ANSIKLOPEDI})\]\]")
KAYNAK_OGESI = re.compile(ATIF)
DOSYA_SINIRI = 2_000_000
_YAZANLAR = {"ai", "kullanici", "karma"}
_TURKCE = str.maketrans("çğışöüÇĞİŞÖÜ", "cgisouCGISOU")


@dataclass
class Harita:
    olusturuldu: str | None
    guncellendi: str | None
    dugumler: list[dict]
    oklar: list[dict]
    uyarilar: list[str]


def kimlik_gecerli(kimlik: str) -> bool:
    return len(kimlik) <= 80 and HARITA_ID.fullmatch(kimlik) is not None


def tek_satir(metin: str) -> str:
    return metin.replace("\r\n", "\n").replace("\r", "\n").replace("\n", " ")


def kimlik_uret(baslik: str) -> str:
    ascii_ad = re.sub(r"[^A-Za-z0-9]+", "-", baslik.translate(_TURKCE))
    return ascii_ad.lower().strip("-")[:80].rstrip("-") or "harita"


def kok_dugumu(baslik: str = "") -> dict:
    return dict(id="kok", ust=None, baslik=baslik, aciklama="", renk=None, yazan="kullanici",
                oneri=False, ansiklopedi=[], kaynaklar=[])


def dongudeki_dugumler(ustler: dict) -> list[str]:
    """Çok derin ağaçları da özyineleme olmadan denetle."""
    tamamlanan = set()
    dongudekiler = []
    for dugum in ustler:
        sira = {}
        while dugum in ustler and dugum not in tamamlanan:
            if dugum in sira:
                dongudekiler.extend(list(sira)[sira[dugum]:])
                break
            sira[dugum] = len(sira)
            dugum = ustler[dugum]
        tamamlanan.update(sira)
    return dongudekiler


def _tarih(deger):
    if isinstance(deger, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", deger):
        try:
            return date.fromisoformat(deger).isoformat()
        except ValueError:
            pass
    return None


def _ust_bilgi(metin, kimlik, proje_id, uyarilar):
    eslesme = UST_BILGI.match(metin)
    if not eslesme:
        uyarilar.append("Haritanın ön bilgisi eksik.")
        return None, None, metin
    try:
        alanlar = yaml.load(eslesme[1], Loader=yaml.BaseLoader)
    except (yaml.YAMLError, ValueError, RecursionError):
        alanlar = None
    alanlar = alanlar if isinstance(alanlar, dict) else {}
    olusturuldu, guncellendi = (_tarih(alanlar.get(ad)) for ad in ("olusturuldu", "guncellendi"))
    if (alanlar.get("tip") != "zihin-haritasi" or (kimlik is not None and alanlar.get("id") != kimlik)
            or (proje_id is not None and alanlar.get("proje") != proje_id)
            or not olusturuldu or not guncellendi):
        uyarilar.append("Haritanın ön bilgisinde eksik veya geçersiz alan var.")
    return olusturuldu, guncellendi, metin[eslesme.end():]


def _alanlar(metin, uyarilar):
    belirtecler = re.sub(r"[ \t]*:[ \t]*", ":", metin).split()
    alanlar = {}
    for belirtec in belirtecler:
        ad, _, deger = belirtec.partition(":")
        if ad in alanlar:
            uyarilar.append("Bir işaret alanı tekrar ediyor.")
            continue
        alanlar[ad] = deger
    return alanlar


def _meta(satir):
    """Ayraçları bağlantı ve atıf metinlerinin dışında yorumla."""
    sonuc = {"Ansiklopedi": [], "Kaynak": []}
    konum = 0
    while alan := META_ALANI.match(satir, konum):
        ad = alan[1]
        desen, ayrac = (VIKI_OGESI, ",") if ad == "Ansiklopedi" else (KAYNAK_OGESI, ";")
        konum = alan.end()
        while oge := desen.match(satir, konum):
            sonuc[ad].append(oge[1] if ad == "Ansiklopedi" else oge[0])
            konum = oge.end()
            if konum == len(satir):
                return sonuc["Ansiklopedi"], sonuc["Kaynak"]
            if satir[konum] != ayrac:
                break
            konum += 1
            while konum < len(satir) and satir[konum] in " \t":
                konum += 1
        bolum_ayraci = META_AYRACI.match(satir, konum)
        if not bolum_ayraci or not oge:
            break
        konum = bolum_ayraci.end()
    return None


def _isareti_oku(metin):
    alan, kapanis, kalan = metin.partition("-->")
    tur = ISARET_TURU.search(alan)
    if tur and not kalan.strip():
        return tur[1], alan, bool(kapanis)
    return None


def _bloklar(govde, uyarilar):
    isaretler = (
        (yorum, isaret) for yorum in YORUM_SATIRI.finditer(govde)
        if (isaret := _isareti_oku(yorum[1]))
    )
    onceki = next(isaretler, None)
    if govde[:onceki[0].start() if onceki else len(govde)].strip():
        uyarilar.append("İşaret dışındaki metin atlandı.")
    for sonraki in chain(isaretler, (None,)):
        if onceki is None:
            break
        yorum, (tur, alan, kapali) = onceki
        onceki = sonraki
        if not kapali:
            uyarilar.append("Kapanmamış kutu veya ok işareti atlandı.")
            continue
        son = sonraki[0].start() if sonraki else len(govde)
        satirlar = govde[yorum.end():son].split("\n")
        bas, bitis = 0, len(satirlar)
        while bas < bitis and not satirlar[bas].strip():
            bas += 1
        while bitis > bas and not satirlar[bitis - 1].strip():
            bitis -= 1
        yield tur, _alanlar(alan, uyarilar), "\n".join(satirlar[bas:bitis])


def _ayrilmis_satir_mi(satir):
    satir = satir.lstrip()
    yorum = YORUM_SATIRI.fullmatch(satir)
    return (yorum is not None and _isareti_oku(yorum[1]) is not None) or META_ALANI.match(satir) is not None


def _satiri_yaz(satir):
    return "\\" + satir if _ayrilmis_satir_mi(satir.lstrip("\\")) else satir


def _satiri_oku(satir):
    return satir[1:] if satir.startswith("\\") and _ayrilmis_satir_mi(satir.lstrip("\\")) else satir


def aciklamayi_duzenle(metin):
    satirlar = metin.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    while satirlar and not satirlar[-1].strip():
        satirlar.pop()
    return "\n".join(satirlar)


def _dugum(kimlik, alan, govde, uyarilar):
    renk = alan.get("renk")
    if renk is not None:
        renk = renk.upper()
        if not RENK.fullmatch(renk):
            uyarilar.append(f"{kimlik} kutusunun rengi geçersiz.")
            renk = None
    ilk, _, aciklama = govde.partition("\n")
    if baslik := BASLIK.fullmatch(ilk):
        baslik = baslik[1] or ""
    else:
        uyarilar.append(f"{kimlik} kutusunun başlığı eksik.")
        baslik, aciklama = "", govde
    satirlar = aciklama.split("\n")
    ansiklopedi, kaynaklar = [], []
    son = satirlar[-1].strip()
    if META_ALANI.match(son):
        if meta := _meta(son):
            ansiklopedi, kaynaklar = meta
            satirlar.pop()
        else:
            uyarilar.append(f"{kimlik} kutusunun bağlantı satırı okunamadı.")
    return dict(id=kimlik, ust=alan.get("ust"), baslik=baslik, renk=renk,
                aciklama=aciklamayi_duzenle("\n".join(map(_satiri_oku, satirlar))),
                ansiklopedi=ansiklopedi, kaynaklar=kaynaklar)


def ayristir(metin: str, kimlik: str | None = None, proje_id: str | None = None) -> Harita:
    uyarilar = []
    dugumler, oklar = {}, {}
    olusturuldu, guncellendi, govde = _ust_bilgi(metin.replace("\r\n", "\n").replace("\r", "\n"),
                                                kimlik, proje_id, uyarilar)
    for tur, alan, blok in _bloklar(govde, uyarilar):
        kimlik = alan.get(tur, "")
        if not (ALTI_HEX.fullmatch(kimlik) or (tur == "dugum" and kimlik == "kok")):
            uyarilar.append("Geçersiz kimlikli kutu veya ok atlandı.")
            continue
        hedef = dugumler if tur == "dugum" else oklar
        if kimlik in hedef:
            uyarilar.append(f"{kimlik} kimliği tekrar ediyor. İlk kayıt kullanıldı.")
            continue
        yazan = alan.get("yazan")
        if yazan not in _YAZANLAR:
            uyarilar.append(f"{kimlik} için yazan bilgisi geçersiz.")
            yazan = "kullanici"
        if tur == "dugum":
            oge = _dugum(kimlik, alan, blok, uyarilar)
        else:
            etiket, _, fazlasi = blok.partition("\n")
            if fazlasi.strip():
                uyarilar.append(f"{kimlik} okunun etiketinde fazla satır var.")
            oge = dict(id=kimlik, kaynak=alan.get("kaynak"), hedef=alan.get("hedef"), etiket=_satiri_oku(etiket))
        if alan.get("oneri"):
            uyarilar.append(f"{kimlik} için öneri işareti geçersiz.")
        hedef[kimlik] = dict(oge, yazan=yazan, oneri=alan.get("oneri") == "")

    eski_kok = None
    if "kok" not in dugumler:
        if dugumler:
            eski_kok = next(iter(dugumler))
            dugumler["kok"] = dict(dugumler.pop(eski_kok), id="kok", ust=None)
            uyarilar.append("Kök eksik. İlk kutu kök olarak kullanıldı.")
        else:
            dugumler["kok"] = kok_dugumu()
            uyarilar.append("Kutu bulunamadı. Boş bir kök gösterildi.")
    kok = dugumler["kok"]
    if kok["ust"] is not None:
        uyarilar.append("Kök kutunun üst bağlantısı kaldırıldı.")
        kok["ust"] = None
    for id, dugum in dugumler.items():
        if id == "kok":
            continue
        if eski_kok is not None and dugum["ust"] == eski_kok:
            dugum["ust"] = "kok"
        if dugum["ust"] not in dugumler:
            uyarilar.append(f"{id} kutusunun üstü bulunamadı. Köke bağlandı.")
            dugum["ust"] = "kok"
    for id in dongudeki_dugumler({id: d["ust"] for id, d in dugumler.items()}):
        uyarilar.append(f"{id} kutusu döngüdeydi. Köke bağlandı.")
        dugumler[id]["ust"] = "kok"
    gecerli_oklar = []
    for id, ok in oklar.items():
        for uc in ("kaynak", "hedef"):
            if eski_kok is not None and ok[uc] == eski_kok:
                ok[uc] = "kok"
        if id in dugumler or id == eski_kok:
            uyarilar.append(f"{id} kimlikli ok bir kutuyla aynı kimliği taşıyor. Ok atlandı.")
        elif (ok["kaynak"] not in dugumler or ok["hedef"] not in dugumler or ok["kaynak"] == ok["hedef"]):
            uyarilar.append(f"{id} okunun uçları geçersiz. Ok atlandı.")
        else:
            gecerli_oklar.append(ok)
    return Harita(olusturuldu, guncellendi, [kok, *(d for id, d in dugumler.items() if id != "kok")],
                  gecerli_oklar, uyarilar)


def yaz(kimlik, proje_id, olusturuldu, guncellendi, dugumler, oklar) -> str:
    bloklar = [f"---\ntip: zihin-haritasi\nid: {kimlik}\nproje: {proje_id}\n"
               f"olusturuldu: {olusturuldu}\nguncellendi: {guncellendi}\n---"]
    for d in dugumler:
        isaret = f"dugum:{d['id']}"
        if d["ust"] is not None:
            isaret += f" ust:{d['ust']}"
        isaret += f" yazan:{d['yazan']}"
        if d["oneri"]:
            isaret += " oneri"
        if d["renk"]:
            isaret += f" renk:{d['renk']}"
        satirlar = [f"<!-- {isaret} -->", f"## {d['baslik']}"]
        if aciklama := aciklamayi_duzenle(d["aciklama"]):
            satirlar.extend(map(_satiri_yaz, aciklama.split("\n")))
        meta = []
        if d["ansiklopedi"]:
            meta.append("Ansiklopedi: " + ", ".join(f"[[{id}]]" for id in d["ansiklopedi"]))
        if d["kaynaklar"]:
            meta.append("Kaynak: " + "; ".join(d["kaynaklar"]))
        if meta:
            satirlar.append(" · ".join(meta))
        bloklar.append("\n".join(satirlar))
    for o in oklar:
        isaret = f"ok:{o['id']} kaynak:{o['kaynak']} hedef:{o['hedef']} yazan:{o['yazan']}"
        if o["oneri"]:
            isaret += " oneri"
        bloklar.append(f"<!-- {isaret} -->" + (f"\n{_satiri_yaz(o['etiket'])}" if o["etiket"].strip() else ""))
    return "\n\n".join(bloklar) + "\n"
