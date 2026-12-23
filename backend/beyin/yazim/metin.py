import re
from collections import Counter, defaultdict, deque
from dataclasses import dataclass
from difflib import SequenceMatcher
from uuid import uuid4

from beyin.wiki.metin import ATIF, KOD_CITI, YORUM, dizin_metin, wiki_ayir

KOKENLER = ("ai", "kullanici", "karma")
ISARET = re.compile(r"^ {0,3}<!-- p:([a-zA-Z0-9_-]{1,64}) yazan:(ai|kullanici|karma) -->[ \t]*$")
BASLIK = re.compile(r"^ {0,3}#{1,6}\s+")
KELIME = re.compile(r"[^\W_]+(?:[’'-][^\W_]+)*")


@dataclass
class Parca:
    metin: str
    paragraf: bool
    satir: int
    id: str | None = None
    koken: str | None = None


def parcalar(metin):
    sonuc = []
    satirlar = []
    kimlik = koken = cit = None
    baslangic = 0

    def ekle():
        nonlocal kimlik, koken
        if satirlar:
            parca = "\n".join(satirlar)
            govde = YORUM.sub("", parca).strip("\n")
            paragraf = bool(govde.strip() and not (
                BASLIK.match(govde) or KOD_CITI.match(govde) or govde.startswith(("    ", "\t"))
                or re.match(r"^(?:[-+*]>?\s|\d+[.)]\s|>|\||\[\^\S+\]:)", govde)
                or re.fullmatch(r"(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,}", govde)
                or re.search(r"\n {0,3}(?:=+|-+)[ \t]*$", govde)
                or re.search(r"\n\s*[:|-]+\s*\|\s*[:| -]+$", govde)
            ))
            sonuc.append(Parca(parca, paragraf, baslangic, kimlik, koken))
            satirlar.clear()
            kimlik = koken = None

    for sira, satir in enumerate(metin.split("\n")):
        if cit:
            satirlar.append(satir)
            if re.fullmatch(rf" {{0,3}}{cit[0]}{{{len(cit)},}}[ \t]*", satir):
                cit = None
                ekle()
        elif eslesme := ISARET.fullmatch(satir):
            ekle()
            kimlik, koken = eslesme.groups()
        elif eslesme := KOD_CITI.match(satir):
            ekle()
            cit = eslesme[1]
            baslangic = sira
            satirlar.append(satir)
        elif not satir.strip():
            if not (kimlik and not satirlar):
                ekle()
        elif BASLIK.match(satir):
            ekle()
            baslangic = sira
            satirlar.append(satir)
            ekle()
        else:
            if not satirlar:
                baslangic = sira
            satirlar.append(satir)
    ekle()
    return sonuc


def ust_harita(metin):
    _, govde = wiki_ayir(metin)
    ust = metin[:len(metin) - len(govde)]
    bas = re.match(r"\s*## Harita[ \t]*\n", govde)
    if not bas:
        return ust, govde, ""
    harita, kalan = govde[bas.end():], ""
    for satir in harita.splitlines(keepends=True):
        if BASLIK.match(satir) or ISARET.fullmatch(satir.rstrip("\n")):
            kalan = harita
            break
        harita = harita[len(satir):]
    if not kalan:
        # İşaretsiz eski bölümlerde boş satırla ayrılan düz yazı metnin başlangıcıdır.
        eski = govde[bas.end():]
        ayrim = re.search(r"\n\s*\n(?=[^\s*+\-\d¶])", eski)
        kalan = eski[ayrim.end():] if ayrim else ""
    harita_bitis = len(govde) - len(kalan)
    return ust + govde[:harita_bitis], kalan, govde[bas.end():harita_bitis].strip()


def editor_metni(govde):
    cit = None
    satirlar = []
    for satir in govde.splitlines(keepends=True):
        ham = satir.rstrip("\r\n")
        if cit:
            if re.fullmatch(rf" {{0,3}}{cit[0]}{{{len(cit)},}}[ \t]*", ham):
                cit = None
        elif ISARET.fullmatch(ham):
            if satirlar and satirlar[-1].strip():
                satirlar.append("\n")
            continue
        elif eslesme := KOD_CITI.match(ham):
            cit = eslesme[1]
        satirlar.append(satir)
    return "".join(satirlar)


def kullanici_metni(eski, yeni):
    yeni = editor_metni(yeni)
    if editor_metni(eski).strip() == yeni.strip():
        return eski
    onceki = [p for p in parcalar(eski) if p.paragraf]
    sonraki = [p for p in parcalar(yeni) if p.paragraf]
    eslesenler = {}
    degisenler = []
    fark = SequenceMatcher(None, [p.metin for p in onceki], [p.metin for p in sonraki], autojunk=False)
    for islem, i, j, k, l in fark.get_opcodes():
        if islem == "equal":
            eslesenler.update(zip(range(k, l), range(i, j)))
        else:
            degisenler.append((i, j, k, l))

    # Bir paragraf taşındığında metniyle birlikte kimliğini de taşı.
    tasinanlar = defaultdict(deque)
    for i, j, _, _ in degisenler:
        for sira in range(i, j):
            tasinanlar[onceki[sira].metin].append(sira)
    for _, _, k, l in degisenler:
        for sira in range(k, l):
            if adaylar := tasinanlar[sonraki[sira].metin]:
                eslesenler[sira] = adaylar.popleft()

    kullanilan = set(eslesenler.values())
    for i, j, k, l in degisenler:
        eski_kalan = [s for s in range(i, j) if s not in kullanilan]
        yeni_kalan = [s for s in range(k, l) if s not in eslesenler]
        # Araya bir paragraf girse bile benzer düzenlemenin önceki kimliğini bul.
        if eski_kalan and yeni_kalan and len(eski_kalan) * len(yeni_kalan) <= 64:
            adaylar = [
                (SequenceMatcher(None, onceki[a].metin[:400], sonraki[b].metin[:400]).ratio(), a, b)
                for a in eski_kalan for b in yeni_kalan
            ]
            for benzerlik, a, b in sorted(adaylar, key=lambda aday: -aday[0]):
                if benzerlik >= 0.55 and a not in kullanilan and b not in eslesenler:
                    eslesenler[b] = a
                    kullanilan.add(a)
        eslesenler.update(zip(
            (s for s in yeni_kalan if s not in eslesenler),
            (s for s in eski_kalan if s not in kullanilan),
        ))

    isaretler = {}
    for sira, parca in enumerate(sonraki):
        eski_parca = onceki[eslesenler[sira]] if sira in eslesenler else None
        if eski_parca and not eski_parca.koken and eski_parca.metin == parca.metin:
            continue
        parca.id = (eski_parca.id if eski_parca else None) or uuid4().hex[:12]
        parca.koken = "kullanici"
        if eski_parca and eski_parca.koken:
            parca.koken = eski_parca.koken
            if eski_parca.koken == "ai" and eski_parca.metin != parca.metin:
                parca.koken = "karma"
        isaretler[parca.satir] = f"<!-- p:{parca.id} yazan:{parca.koken} -->"
    satirlar = []
    for sira, satir in enumerate(yeni.split("\n")):
        if sira in isaretler:
            satirlar.append(isaretler[sira])
        satirlar.append(satir)
    sonuc = "\n".join(satirlar).rstrip("\n")
    return f"{sonuc}\n" if sonuc else ""


def koken_ozeti(paragraflar):
    sayilar = Counter(p.koken or "belirsiz" for p in paragraflar)
    toplam = sum(sayilar.values())
    return {
        "toplam": toplam,
        "sayilar": {k: sayilar[k] for k in (*KOKENLER, "belirsiz")},
        "oranlar": {k: round(100 * sayilar[k] / toplam, 1) if toplam else 0
                    for k in (*KOKENLER, "belirsiz")},
    }


def kelime_sayisi(metin):
    duz = ATIF.sub("", dizin_metin(metin))
    duz = re.sub(r"\]\([^\n)]*\)|https?://[^\s)>]+", "]", duz)
    return len(KELIME.findall(duz))


def karar_defteri(metin):
    _, govde = wiki_ayir(metin)
    basliklar = list(re.finditer(r"^###\s+(.+)$", govde, re.M))
    kararlar = [
        {"baslik": baslik[1], "metin": govde[baslik.end():bitis].strip()}
        for baslik, bitis in zip(basliklar, [b.start() for b in basliklar[1:]] + [len(govde)])
    ]
    return {"metin": govde.strip(), "kayitlar": kararlar}


def matris(metin):
    _, govde = wiki_ayir(metin)

    def hucreler(satir):
        return [h.strip().replace(r"\|", "|") for h in re.split(r"(?<!\\)\|", satir.strip().strip("|"))]

    satirlar = govde.splitlines()
    for i, satir in enumerate(satirlar[:-1]):
        if "|" not in satir or "|" not in satirlar[i + 1]:
            continue
        sutunlar, ayiraclar = hucreler(satir), hucreler(satirlar[i + 1])
        if len(sutunlar) != len(ayiraclar) or not all(re.fullmatch(r":?-+:?", h) for h in ayiraclar):
            continue
        tablo = []
        for veri in satirlar[i + 2:]:
            if "|" not in veri:
                break
            satir = hucreler(veri)
            tablo.append((satir + [""] * len(sutunlar))[:len(sutunlar)])
        return {"sutunlar": sutunlar, "satirlar": tablo}
    return {"sutunlar": [], "satirlar": []}
