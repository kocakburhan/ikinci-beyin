import re
from pathlib import Path

import yaml

from beyin.arama.normallestir import kelimeler
from beyin.http import Hata
from beyin.kaynak.depo import ayir, oku
from beyin.kaynak.donustur import bolumler
from beyin.wiki.metin import SATIR_ICI_KOD, wiki_bol

_ATIF = re.compile(r"(?<!\\)\[(@[^\[\]]{1,300})\]")
_BILESEN = re.compile(r"@([a-z0-9][a-z0-9-]*)(?:(?:\s*,\s*|\s+)(.*))?$", re.I | re.S)
_CITTI_BASLANGIC = re.compile(r"^ {0,3}(`{3,}|~{3,})")
_YORUM = re.compile(r"<!--.*?(?:-->|\Z)", re.S)
_ZAMAN_DESENI = re.compile(r"\d{1,3}:\d{2}(?::\d{2})?")
_KAPANIYOR = {
    "»": "«", "”": "“", '"': '"', "’": "‘", "«": "»", "'": "'",
}
# Alıntıda atlanan yer (…, [...]) ve yazarın köşeli ayraçla eklediği sözcükler kaynakta aranmaz.
_ATLAMA = re.compile(r"\[[^\[\]]*\]|\(\s*(?:\.{3,}|…)\s*\)|\.{3,}|…")
_ON_EKLER = ("sayfa", "s.", "pdf", "slayt")


def _bosluk_koruyarak(sonuc: str) -> str:
    return "".join(karakter if karakter == "\n" else " " for karakter in sonuc)


def _temizle(metin: str) -> str:
    """Kod, yorum ve satır içi kod içeriğini satır sayısını koruyarak boşaltır."""
    ham = metin
    if ham.startswith("---"):
        try:
            _, govde = wiki_bol(ham)
        except Hata:
            govde = ham
        if govde is not ham:
            ham = _bosluk_koruyarak(ham[:len(ham) - len(govde)]) + govde

    satirlar: list[str] = []
    cit = None
    for satir in ham.splitlines(keepends=True):
        duz = satir.rstrip("\r\n")
        son = satir[len(duz):]
        if cit:
            satirlar.append(" " * len(duz) + son)
            if re.fullmatch(rf" {{0,3}}{cit[0]}{{{len(cit)},}}[ \t]*", duz):
                cit = None
        elif eslesme := _CITTI_BASLANGIC.match(duz):
            cit = eslesme[1]
            satirlar.append(" " * len(duz) + son)
        else:
            satirlar.append(satir)
    sonuc = "".join(satirlar)
    sonuc = _YORUM.sub(lambda m: _bosluk_koruyarak(m[0]), sonuc)
    sonuc = SATIR_ICI_KOD.sub(lambda m: _bosluk_koruyarak(m[0]), sonuc)
    return sonuc


def _zaman_saniye(deger: str) -> int:
    parcalar = [int(parca) for parca in deger.split(":")]
    if len(parcalar) == 2:
        return parcalar[0] * 60 + parcalar[1]
    return parcalar[0] * 3600 + parcalar[1] * 60 + parcalar[2]


def _sayfa_araliklari(bicim: str) -> list[tuple[str, object, object]]:
    """Sayfa belirtimini, türüyle birlikte aralık listesine çevirir."""
    temiz = " ".join(bicim.split())
    if not temiz:
        return []

    zamanlar = _ZAMAN_DESENI.findall(temiz)
    # Tek başına saat biçimi ya da sayfa önekinden sonra gelen saat.
    if zamanlar and (re.fullmatch(r"[\d:–—-]+", temiz) or re.match(
            r"^(s\.|sayfa|pdf|slayt)\s*\d{1,3}:\d{2}", temiz, re.I)):
        saniyeler = [_zaman_saniye(zaman) for zaman in zamanlar]
        return [("zaman", saniyeler[0], saniyeler[-1])]

    kalan = temiz
    alt = temiz.lower()
    for onek in _ON_EKLER:
        if alt == onek:
            return []
        if alt.startswith(onek + " ") or alt.startswith(onek + "\t"):
            kalan = temiz[len(onek):].strip()
            break
        if onek == "s." and alt.startswith("s."):
            kalan = temiz[2:].strip()
            break

    araliklar: list[tuple[str, object, object]] = []
    for eslesme in re.finditer(r"(\d+)(?:\s*[-–—]\s*(\d+))?", kalan):
        bas = int(eslesme[1])
        son = int(eslesme[2]) if eslesme[2] else bas
        araliklar.append(("sayfa", min(bas, son), max(bas, son)))
    if araliklar:
        return araliklar

    etiket = " ".join(kalan.split()).strip(" .,:;").lower()
    return [("etiket", etiket, etiket)] if etiket else []


def _kaynak_yolu(vault, citekey: str, ad: str):
    yol_yap = getattr(vault, "yol", None)
    if callable(yol_yap):
        return yol_yap(f"kaynaklar/{citekey}/{ad}")
    return Path(vault) / "kaynaklar" / citekey / ad


def _sayfalari_oku(vault, citekey: str):
    """(işaretli sayfalar, işaretsiz ön bölüm) ya da None: kaynak ya da metin yok."""
    try:
        kart_yolu = _kaynak_yolu(vault, citekey, "kaynak.md")
        if not kart_yolu.is_file():
            return None
        metin_yolu = _kaynak_yolu(vault, citekey, "metin.md")
        if not metin_yolu.is_file():
            return "isaretsiz"
        _, govde = ayir(oku(metin_yolu))
    except (Hata, OSError, UnicodeError, ValueError, yaml.YAMLError, RecursionError):
        return "isaretsiz"

    sayfalar = []
    on_bolum = ""
    for isaret, parca in bolumler(govde):
        sikistirilmis = "".join(kelimeler(parca))
        if isaret is None:
            on_bolum = sikistirilmis
        else:
            araliklar = _sayfa_araliklari(isaret)
            sayfalar.append({
                "etiket": " ".join(isaret.split()),
                "anahtar": araliklar[0] if araliklar else ("etiket", isaret.lower(), isaret.lower()),
                "metin": sikistirilmis,
            })
    if not sayfalar:
        return "isaretsiz"
    return sayfalar, on_bolum


def _eslesiyor(kaynak_anahtar, atif_araliklari) -> bool:
    tur, bas, son = kaynak_anahtar
    for atur, abas, ason in atif_araliklari:
        if tur != atur:
            continue
        if tur == "etiket":
            if bas == abas:
                return True
        elif bas <= ason and abas <= son:
            return True
    return False


def _onceki_alinti(metin: str, bas: int) -> str | None:
    i = bas - 1
    while True:
        while i >= 0 and metin[i] in " \t\r\n":
            i -= 1
        if i >= 0 and metin[i] in ".,;:!?":
            i -= 1
            continue
        break
    if i < 0 or metin[i] not in _KAPANIYOR:
        return None

    acilis = _KAPANIYOR[metin[i]]
    # Paragraf sınırı ve makul uzunluk, kapanmamış eski bir tırnağı yakalamayı önler.
    sinir = 0
    for eslesme in re.finditer(r"\n[ \t]*\n", metin[:i]):
        sinir = eslesme.end()
    alt = max(sinir, i - 2000)
    kapanis = metin[i]
    for j in range(i - 1, alt - 1, -1):
        if metin[j] != acilis:
            continue
        if kapanis == "'":
            # Kesme işareti açılış sayılmaz; yalnızca sözcük başında duran tek tırnak alıntı açar.
            if j > 0 and (metin[j - 1].isalnum() or metin[j - 1] in "’'"):
                continue
            if j + 1 >= i or metin[j + 1].isspace():
                continue
        # Düz çift tırnakta en yakın işaret, bu alıntının başlangıcıdır.
        return metin[j + 1:i]
    return None


def _alinti_metni(alinti: str | None) -> tuple[str | None, list[str]]:
    """Gösterilecek alıntı ve kaynakta aranacak kesintisiz parçaları."""
    if not alinti:
        return None, []
    parcalar = [kelimeler(parca) for parca in _ATLAMA.split(alinti)]
    parcalar = [parca for parca in parcalar if len(parca) >= 2]
    if sum(map(len, parcalar)) < 4:
        return None, []
    return " ".join(alinti.split()), ["".join(parca) for parca in parcalar]


def _alinti_durumu(sayfalar, on_bolum, araliklar, parcalar: list[str]):
    """(komşu sayfalarda bulundu, bulunan sayfa etiketi ya da None)"""
    hedefler = [
        i for i, sayfa in enumerate(sayfalar)
        if _eslesiyor(sayfa["anahtar"], araliklar)
    ]
    if not hedefler:
        return False, None

    komsular: set[int] = set()
    for i in hedefler:
        komsular.update({i - 1, i, i + 1})
    hedef_metin = "".join(sayfalar[i]["metin"] for i in sorted(komsular) if 0 <= i < len(sayfalar))
    eksikler = [parca for parca in parcalar if parca not in hedef_metin]
    if not eksikler:
        return True, None
    sikistirilmis = max(eksikler, key=len)

    baslangiclar = []
    konum = len(on_bolum)
    for sayfa in sayfalar:
        baslangiclar.append(konum)
        konum += len(sayfa["metin"])
    tum = on_bolum + "".join(sayfa["metin"] for sayfa in sayfalar)
    ara = 0
    while True:
        yer = tum.find(sikistirilmis, ara)
        if yer < 0:
            return False, None
        if yer >= len(on_bolum):
            for i, bas in enumerate(baslangiclar):
                bitis = bas + len(sayfalar[i]["metin"])
                if bas <= yer < bitis:
                    return False, sayfalar[i]["etiket"]
            return False, sayfalar[-1]["etiket"]
        ara = yer + 1


def denetim_raporu(vault, metin: str) -> dict:
    temiz = _temizle(metin)
    sorunlar: list[dict] = []
    denetlenen = 0
    denetlenemedi = 0
    onbellek: dict[str, object] = {}

    for eslesme in _ATIF.finditer(temiz):
        icerik = eslesme[1]
        bilesenler = []
        for parca in icerik.split(";"):
            parca = parca.strip()
            bilesme = _BILESEN.fullmatch(parca)
            if not bilesme:
                continue
            citekey = bilesme[1].lower()
            if citekey == "genel":
                continue
            sayfa_ham = " ".join((bilesme[2] or "").split())
            atif = f"@{citekey}" + (f", {sayfa_ham}" if sayfa_ham else "")
            bilesenler.append({
                "citekey": citekey,
                "sayfa_ham": sayfa_ham,
                "atif": atif,
                "araliklar": _sayfa_araliklari(sayfa_ham) if sayfa_ham else [],
            })
        if not bilesenler:
            continue

        satir = temiz.count("\n", 0, eslesme.start()) + 1
        alinti_ham = _onceki_alinti(temiz, eslesme.start())
        alinti, alinti_parcalari = _alinti_metni(alinti_ham)
        alinti_durumlari: dict[str, tuple] = {}
        alinti_gecti = False

        for sira_bilesen, bilesen in enumerate(bilesenler):
            citekey = bilesen["citekey"]
            if citekey not in onbellek:
                onbellek[citekey] = _sayfalari_oku(vault, citekey)
            kaynak = onbellek[citekey]

            if kaynak is None:
                denetlenemedi += 1
                sorunlar.append({
                    "tur": "kaynak_yok", "atif": bilesen["atif"], "alinti": None,
                    "satir": satir,
                    "mesaj": f"Kaynak bulunamadı: {bilesen['atif']}",
                })
                continue
            if kaynak == "isaretsiz":
                denetlenemedi += 1
                continue

            denetlenen += 1
            sayfalar, on_bolum = kaynak
            if not bilesen["araliklar"]:
                continue
            if not any(_eslesiyor(sayfa["anahtar"], bilesen["araliklar"]) for sayfa in sayfalar):
                sorunlar.append({
                    "tur": "sayfa_yok", "atif": bilesen["atif"], "alinti": None,
                    "satir": satir,
                    "mesaj": f"Sayfa bulunamadı: {bilesen['sayfa_ham']}",
                })
                continue

            if alinti and sira_bilesen not in alinti_durumlari:
                durum = _alinti_durumu(
                    sayfalar, on_bolum, bilesen["araliklar"], alinti_parcalari,
                )
                alinti_durumlari[sira_bilesen] = durum
                alinti_gecti = alinti_gecti or durum[0]
            elif alinti:
                alinti_gecti = alinti_gecti or alinti_durumlari[sira_bilesen][0]

        if alinti and not alinti_gecti:
            for sira_bilesen, bilesen in enumerate(bilesenler):
                durum = alinti_durumlari.get(sira_bilesen)
                if durum is None:
                    continue
                if durum[1]:
                    sorunlar.append({
                        "tur": "alinti_baska_sayfada", "atif": bilesen["atif"],
                        "alinti": alinti, "satir": satir,
                        "mesaj": (f"Alıntı {durum[1]} sayfasında; "
                                  f"verilen sayfa {bilesen['sayfa_ham']}."),
                    })
                else:
                    sorunlar.append({
                        "tur": "alinti_yok", "atif": bilesen["atif"],
                        "alinti": alinti, "satir": satir,
                        "mesaj": f"Alıntı verilen sayfada yok: {bilesen['sayfa_ham']}",
                    })

    return {
        "sorunlar": sorunlar,
        "denetlenen": denetlenen,
        "denetlenemedi": denetlenemedi,
    }


def denetle(vault, metin: str) -> list[dict]:
    return denetim_raporu(vault, metin)["sorunlar"]
