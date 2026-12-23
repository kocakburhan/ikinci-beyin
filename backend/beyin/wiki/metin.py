import html
import re
from unicodedata import normalize

import yaml

from beyin.arama.normallestir import kucult
from beyin.http import Hata
from beyin.kaynak.depo import _YAML

KLASOR_TIPLERI = {
    "kisiler": "kisi", "olaylar": "olay", "yerler": "yer", "kurumlar": "kurum",
    "kavramlar": "kavram", "donemler": "donem", "tartismalar": "tartisma",
}
KIMLIK = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
BAGLANTI = re.compile(r"(?<!\\)\[\[([a-z0-9]+(?:-[a-z0-9]+)*)(?:\|([^\[\]\n]+))?\]\]")
ATIF = re.compile(r"(?<!\\)\[(@[^\[\]\n]+)\]")
CITEKEY = re.compile(r"@([a-z0-9][a-z0-9-]*)(?:\s*,\s*.+)?")
YORUM = re.compile(r"<!--.*?(?:-->|\Z)", re.S)
KOD_CITI = re.compile(r"^ {0,3}(`{3,}|~{3,})")
SATIR_ICI_KOD = re.compile(r"(?<![`\\])(`+)(?!`).*?(?<!`)\1(?!`)", re.S)
TARIH_ALANLARI = {"tarih", "dogum", "olum", "baslangic", "bitis"}
ALFABE = "abcçdefgğhıijklmnoöprsştuüvyz"
SIRA = {harf: chr(0x100 + i) for i, harf in enumerate(ALFABE)}
UST = re.compile(r"\A---[^\S\n]*\n(.*?)^---[^\S\n]*(?:\n|\Z)", re.M | re.S)


class _WikiYAML(_YAML):
    def construct_document(self, node):
        # Örneğin -0044, YAML tamsayısı olarak okunursa EDTF yazımı kaybolur.
        if isinstance(node, yaml.MappingNode):
            for anahtar, deger in node.value:
                if (isinstance(anahtar, yaml.ScalarNode) and anahtar.value in TARIH_ALANLARI
                        and deger.tag == "tag:yaml.org,2002:int"):
                    deger.tag = "tag:yaml.org,2002:str"
        return super().construct_document(node)


def wiki_bol(metin):
    eslesme = UST.match(metin)
    if not eslesme:
        return "", metin
    if len(eslesme[1]) > 128_000:
        raise Hata(413, "metin_siniri", "Belge üst bilgisi boyut sınırını aşıyor.")
    return eslesme[1], metin[eslesme.end():]


def wiki_ayir(metin):
    ham_ust, govde = wiki_bol(metin)
    ust = yaml.load(ham_ust, Loader=_WikiYAML)
    return ust if isinstance(ust, dict) else {}, govde


def atiflar(metin):
    return dict.fromkeys(
        eslesme[1] for atif in ATIF.finditer(metin) for parca in atif[1].split(";")
        if (eslesme := CITEKEY.fullmatch(parca.strip())) and eslesme[1] != "genel"
    )


def dizin_metin(metin):
    satirlar = []
    cit = None
    for satir in YORUM.sub("", metin).splitlines():
        if cit is not None:
            kapanis = satir.strip()
            if len(kapanis) >= len(cit) and not kapanis.strip(cit[0]):
                cit = None
        elif eslesme := KOD_CITI.match(satir):
            cit = eslesme[1]
            satirlar.append("")
        else:
            satirlar.append(satir)
    return "\n".join(satirlar)


def baglanti_metni(metin):
    return SATIR_ICI_KOD.sub(" ", metin)


def turkce_sira(baslik):
    ad = kucult(normalize("NFC", baslik.strip())).translate(str.maketrans("âîû", "aiu"))
    # Alfabedeki harflerin arasına yabancı harfler girmez. Sayı ve noktalama önde kalır.
    anahtar = "".join(SIRA.get(h, chr(ord(h) + 0x200) if h.isalpha() and ord(h) < 128 else h)
                      for h in ad)
    return ad[:1], anahtar


def kirp(metin, sinir=240):
    metin = " ".join(metin.split())
    return metin if len(metin) <= sinir else metin[:sinir - 1].rstrip() + "…"


def ozet(metin):
    satirlar = []
    for satir in metin.splitlines():
        satir = satir.strip()
        if re.fullmatch(r"(?:=+|-+)", satir) and satirlar:
            satirlar.clear()
            continue
        if not satir or re.match(r"^#{1,6}(?:\s|$)|^(?:-{3,}|={2,}|\*{3,})$", satir):
            if satirlar:
                break
            continue
        satirlar.append(re.sub(r"^(?:>\s*|[-+*]\s+|\d+[.)]\s+)", "", satir))
    # Takma adı olmayan bağlantı, başlığı okuma anında çözülsün diye işaret olarak kalır.
    metin = BAGLANTI.sub(lambda m: m[2] or f"[[{m[1]}]]", " ".join(satirlar))
    metin = ATIF.sub("", metin)
    metin = re.sub(r"!?\[([^\]]*)\]\([^)]+\)", r"\1", metin)
    metin = re.sub(r"<[^>]+>", "", metin)
    metin = re.sub(r"(?<!\w)(\*{1,3}|_{1,3}|~~|`+)(\S.*?)(?<!\s)\1(?!\w)", r"\2", metin)
    return kirp(html.unescape(metin))


OZET_BAGLANTI = re.compile(r"\[\[([a-z0-9]+(?:-[a-z0-9]+)*)\]\]")
YARIM_BAGLANTI = re.compile(r"\[\[[^\]]*$")


def ozet_basliklarini_coz(db, kayitlar):
    """Özetlerde kalan [[id]] işaretlerini sayfa başlığına çevirir."""
    idler = {m[1] for k in kayitlar if k.get("ozet") for m in OZET_BAGLANTI.finditer(k["ozet"])}
    basliklar = {}
    if idler:
        yer = ",".join("?" * len(idler))
        basliklar = dict(db.execute(f"SELECT id, baslik FROM wiki_sayfa WHERE id IN ({yer})",
                                    tuple(idler)).fetchall())
    for k in kayitlar:
        if k.get("ozet"):
            metin = OZET_BAGLANTI.sub(lambda m: basliklar.get(m[1]) or m[1].replace("-", " "), k["ozet"])
            k["ozet"] = YARIM_BAGLANTI.sub("…", metin)
    return kayitlar
