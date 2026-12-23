"""Yalnızca doğrulanan Git ağacı yayımlanabilir."""

import json
import re
from math import floor, isfinite
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

import yaml

from beyin.kaynak import indeks as kaynak_indeks
from beyin.kaynak.depo import oku
from beyin.wiki import zaman
from beyin.wiki.metin import ATIF, BAGLANTI, KIMLIK, _WikiYAML, atiflar, wiki_bol

from . import indeks

SINIR = "atlas/sinir-duzeltmeleri.yaml"


class Red(ValueError):
    pass


def gerekli(kosul, neden):
    if not kosul:
        raise Red(neden)


class _YAML(_WikiYAML, indeks._AtlasYAML):
    def construct_mapping(self, node, deep=False):
        sonuc = super().construct_mapping(node, deep)
        gerekli(len(sonuc) == len(node.value) and all(isinstance(k, str) for k in sonuc),
                "Yinelenen veya geçersiz alan")
        return sonuc


def belge(metin):
    ham, govde = wiki_bol(metin)
    ust = yaml.load(ham, Loader=_YAML)
    gerekli(isinstance(ust, dict), "Üst bilgi eksik")
    return ust, govde


def _ayni(a, b):
    return json.dumps(a, sort_keys=True, allow_nan=False) == json.dumps(b, sort_keys=True, allow_nan=False)


def alanlar(tip):
    sonuc = list(zaman.ALANLAR.get(tip, ()))
    if tip in ("olay", "kisi", "yer", "kurum"):
        sonuc.append("konumlar")
    if tip == "olay":
        sonuc.append("guzergah")
    if tip == "donem":
        sonuc.append("devletler")
    return sonuc


KAYNAKLAR = ("islamansiklopedisi.org.tr", "wikidata.org", "geonames.org",
             "pleiades.stoa.org", "whgazetteer.org", "iranicaonline.org")


def _dayanak(liste, kullanici=False):
    gerekli(isinstance(liste, list) and liste, "Dayanak eksik")
    guvenilir = False
    for ham in liste:
        kaynak = ham.strip()
        if kaynak == "kullanici":
            gerekli(kullanici, "Bu hedef için kullanıcı cevabı yok")
            guvenilir = True
        elif ATIF.fullmatch(kaynak):
            gerekli(atiflar(kaynak), "Geçersiz atıf")
            guvenilir = True
        else:
            url = urlsplit(kaynak)
            gerekli(url.scheme in ("https", "http") and url.hostname and url.username is None
                    and not any(c.isspace() or c == "\\" for c in kaynak), "Geçersiz dayanak")
            if any(url.hostname == ad or url.hostname.endswith("." + ad) for ad in KAYNAKLAR):
                guvenilir = True
    gerekli(guvenilir, "Güvenilir dayanak eksik")


def wiki(eski, yeni, izin, cevapli=()):
    once, govde = belge(eski)
    ust, sonra = belge(yeni)
    gerekli(govde == sonra and once.keys() <= ust.keys(), "Gövde veya alan silindi")
    tip = once["tip"]
    for ad, deger in ust.items():
        if ad in once and _ayni(once[ad], deger):
            continue
        alan = ad.removesuffix("_ozgun").removesuffix("_cevrim")
        gerekli(alan in izin and alan in alanlar(tip), "İzinsiz alan")
        if alan in zaman.ALANLAR.get(tip, ()):
            gerekli(once.get(ad) in (None, "") and isinstance(deger, str) and deger.strip()
                    and ust.get(alan), "Tarih değişti")
            if ad != alan:
                gerekli(ad == alan+"_ozgun" or (ad == alan+"_cevrim" and deger in ("otomatik", "kaynak")),
                        "Geçersiz çevrim")
            else:
                try:
                    zaman._aralik(deger)
                except ValueError:
                    gerekli(False, "Geçersiz tarih")
            continue
        eski_liste = once.get(ad)
        if eski_liste is None:
            eski_liste = []
        gerekli(ad == alan and isinstance(deger, list) and isinstance(eski_liste, list)
                and _ayni(deger[:len(eski_liste)], eski_liste), "Mevcut liste değişti")
        for oge in deger[len(eski_liste):]:
            if ad == "devletler":
                gerekli(re.fullmatch(r"Q[1-9][0-9]*", oge), "Devlet kimliği")
                continue
            model = indeks.Konum if ad == "konumlar" else indeks.Durak
            nokta = model.model_validate(oge)
            gerekli(oge.keys() <= model.model_fields.keys(), "Bilinmeyen konum alanı")
            zaman._aralik(nokta.tarih)
            _dayanak(nokta.dayanak, ad in cevapli)
            gerekli(all(round(x, 3) == x for x in nokta.koordinat), "Koordinat hassasiyeti")
            if ad == "konumlar" and nokta.kesinlik == "yaklasik":
                gerekli(nokta.yaricap_km, "Yaklaşık konumda yarıçap eksik")
    def tarihli(u):
        return any(u.get(a) is not None for a in zaman.ALANLAR.get(tip, ()))

    # Sayfanın eski tarihi zaten okunamıyorsa (ör. "111X-08-11") bu ajanın hatası değildir;
    # yeni eklenen tarih alanları yukarıda tek tek denetlendi.
    if tarihli(ust) and (not tarihli(once) or zaman.olay(once, "atlas")):
        gerekli(zaman.olay(ust, "atlas"), "Geçersiz tarih")


def _duzeltmeler(eski, yeni, noktalar, sorular):
    cevaplar = {h["anahtar"] for h in noktalar if "soru" in h}

    def oku_liste(metin):
        veri = yaml.load(metin, Loader=_YAML)
        gerekli(set(veri) == {"duzeltmeler"} and isinstance(veri["duzeltmeler"], list), "Düzeltmeler")
        liste = veri["duzeltmeler"]
        sonuc = {d["id"]: d for d in liste}
        gerekli(len(sonuc) == len(liste), "Yinelenen düzeltme")
        return sonuc

    once = oku_liste(eski) if eski is not None else {}
    sonra = oku_liste(yeni)
    gerekli(once.keys() <= sonra.keys(), "Düzeltme silindi")
    for id, d in sonra.items():
        if id in once:
            if _ayni(once[id], d):
                continue
            gerekli(id in cevaplar and once[id]["durum"] == "soruldu"
                    and d["durum"] == "dogrulandi", "İzinsiz sınır değişikliği")
            for k, v in once[id].items():
                if k not in ("ekle", "durum", "dayanak"):
                    gerekli(_ayni(v, d[k]), "Kapsam değişti")
            gerekli(set(once[id].get("dayanak", [])) <= set(d["dayanak"]), "Dayanak silindi")
        aralik = zaman._aralik(str(d["yillar"]))
        ilk = zaman.sinir(aralik[0].edtf)
        son = zaman.sinir(aralik[-1].edtf, bitis=True)
        hedefler = [n for n in noktalar if ilk <= n["yil"] < floor(son) + 1]
        gerekli(hedefler, "Düzeltme yılı hedef dışında")
        kapsam = d["kapsam"]
        gerekli(kapsam.get("bolge") or kapsam.get("yerler"), "Kapsam eksik")
        for yer in kapsam.get("yerler", []):
            gerekli(KIMLIK.fullmatch(yer["yer"]) and isfinite(yer["yaricap_km"])
                    and yer["yaricap_km"] > 0, "Yer geçersiz")
        gerekli(isinstance(d["kaldir"], list) and d["ekle"], "Devlet eksik")
        gerekli(all(isinstance(ad, str) and ad.strip() and
                    any(n.get("cliopatria", ad) == ad for n in hedefler)
                    for ad in d["kaldir"]), "Hedef dışı devlet")
        if d["durum"] == "soruldu":
            gerekli(id in sorular and d["ekle"] == "belirsiz", "Sınır sorusu eksik")
        else:
            gerekli(d["durum"] == "dogrulandi", "Geçersiz düzeltme durumu")
            _dayanak(d["dayanak"], any(n.get("anahtar") == id and "soru" in n for n in hedefler))


def _anlati(ust, yol, beklenen, yeni):
    a = indeks.Anlati.model_validate(ust)
    hedef = beklenen.pop(a.grup)
    gerekli(sorted(a.uyeler) == hedef["uyeler"] and
            (hedef["mevcut"] == yol or (yeni and not hedef["mevcut"])), "Anlatı eşleşmedi")
    gerekli(3 <= len(ust["duraklar"]) <= 8, "Durak sayısı")
    son = -float("inf")
    for ham in ust["duraklar"]:
        d = indeks.AnlatiDuragi.model_validate(ham)
        gerekli(d.yil >= son and (not d.kayit or d.kayit in a.uyeler), "Durak geçersiz")
        baglar = {m[1] for m in BAGLANTI.finditer(d.metin)}
        gerekli(baglar.issubset(a.uyeler) and (baglar or atiflar(d.metin)), "Geçersiz durak atfı")
        son = d.yil


def _git_kontrol(v, bas):
    # Arka plan kopyası şablonsuz ve ayrık HEAD ile oluşturulur. Ajanın
    # değiştirebildiği yapılandırmayı ilk Git çağrısından önce denetle.
    git = v.dizin / ".git"
    gerekli(not v.dizin.is_symlink() and not git.is_symlink() and git.is_dir(), "Git dizini")
    for p in git.rglob("*"):
        gerekli(not p.is_symlink() and (p.is_file() or p.is_dir()), "Git dosya türü")
        ad = p.relative_to(git).as_posix()
        if p.is_file() and ad not in {"HEAD", "config", "index", "logs/HEAD"}:
            gerekli(re.fullmatch(r"objects/(?:[0-9a-f]{2}/[0-9a-f]{38}|pack/pack-[0-9a-f]{40}\.(?:pack|idx|rev))", ad),
                    "İzinsiz Git dosyası")
    gerekli(oku(git / "HEAD", 128) == bas + "\n", "Git başı değişti")
    with TemporaryDirectory(dir=v.dizin.parent) as dizin:
        temiz = Path(dizin)
        v._git(temiz, "init", "--initial-branch=main", "--template=")
        gerekli(oku(git / "config", 4096) == oku(temiz / ".git/config", 4096), "Git ayarları değişti")


def tur(kopya, girdi, onceki):
    v = kopya.vault
    _git_kontrol(v, kopya.bas)

    def git(*args):
        return v._git(v.dizin, *args).stdout.decode().strip("\n")

    gerekli(git("rev-parse", "HEAD") == kopya.bas, "Ajan Git kaydı oluşturdu")
    gerekli(not v._git(v.dizin, "diff", "--cached", "--quiet", onceki, kontrol=False).returncode,
            "Ajan Git dizinini değiştirdi")
    yol = "atlas/.parti/" + girdi["parti"]
    giris = v.yol(yol + ".json")
    cikis = v.yol(yol + ".sonuc.json")
    gerekli(giris.is_file() and cikis.is_file() and _ayni(json.loads(oku(giris)), girdi), "Parti dosyası")
    sonuc = json.loads(oku(cikis))
    gerekli(isinstance(sonuc["notlar"], str) and isinstance(sonuc["sorular"], list), "Sonuç biçimi")
    giris.unlink()
    cikis.unlink()
    degisen = git("ls-files", "--modified", "--others", "--exclude-standard", "-z")
    for yol in filter(None, degisen.split("\0")):
        p = v.yol(yol)
        gerekli(p.is_file() and p.stat().st_size <= kaynak_indeks.METIN_SINIRI, "Dosya türü veya boyutu")
    git("add", "-A")
    agac = git("write-tree")
    fark = git("diff", "--no-renames", "--name-only", "-z", onceki, agac)
    sayfalar = {s["yol"]: s["alanlar"] for s in girdi.get("sayfalar", [])}
    gruplar = {g["grup"]: g for g in girdi.get("gruplar", [])}
    cevapli = set()
    for cevap in girdi.get("cevaplar", []):
        id = cevap["soru"]
        gerekli(KIMLIK.fullmatch(id), "Geçersiz soru")
        hedef = indeks.soru_oku(oku(v.yol(f"atlas/sorular/{id}.md")))["hedef"]
        cevapli.add((hedef["sayfa"], hedef["alan"]))
    noktalar = list(girdi.get("hedefler", []))
    for sayfa in girdi.get("sayfalar", []):
        noktalar.extend(sayfa["sinir_kontrolu"])
    sorular = {}
    sinir = None
    for yol in filter(None, fark.split("\0")):
        dosya = v.yol(yol)
        gerekli(dosya.is_file() and git("ls-tree", agac, "--", yol).startswith("100644 blob "),
                "Silme veya dosya türü")
        yeni = oku(dosya, kaynak_indeks.METIN_SINIRI)
        gerekli(v._git(v.dizin, "show", f"{agac}:{yol}").stdout == yeni.encode(), "Dosya değişti")
        var = bool(git("ls-tree", onceki, "--", yol))
        eski = v._git(v.dizin, "show", f"{onceki}:{yol}").stdout.decode() if var else None
        if yol in sayfalar:
            wiki(eski, yeni, sayfalar[yol], {a for s, a in cevapli if s == dosya.stem})
        elif yol == SINIR and girdi["adim"] == "arastir":
            sinir = eski, yeni
        else:
            ust, _ = belge(yeni)
            id = PurePosixPath(yol).stem
            gerekli(KIMLIK.fullmatch(id) and id == ust["id"], "Kimlik veya yol geçersiz")
            if girdi["adim"] == "anlati":
                gerekli(yol == f"atlas/anlatilar/{id}.md", "İzinsiz anlatı yolu")
                _anlati(ust, yol, gruplar, not var)
            else:
                gerekli(not var and yol == f"atlas/sorular/{id}.md", "İzinsiz soru yolu")
                s = indeks.soru_oku(yeni)
                gerekli(s["durum"] == "acik" and not s["cevap"], "Soru açık değil")
                gerekli(0 <= indeks._zaman(s["olusturuldu"]) < 2**63, "Geçersiz soru zamanı")
                h = s["hedef"]
                anahtar = ust["hedef_anahtari"]
                if h["sayfa"]:
                    alanlar_ = {PurePosixPath(p).stem: a for p, a in sayfalar.items()}
                    gerekli(h["alan"] in alanlar_.get(h["sayfa"], [])
                            and anahtar == f"sayfa:{h['sayfa']}:{h['alan']}", "İzinsiz soru hedefi")
                else:
                    gerekli(any(h["koordinat"] == n["koordinat"] and h["yil"] == n["yil"]
                                and anahtar == n.get("anahtar", anahtar) for n in noktalar),
                            "İzinsiz sınır hedefi")
                sorular[yol] = anahtar
    # Beceri sorunun kimliğini ister; eski ajanlar dosya yolunu da yazabilir.
    listelenen = [s if isinstance(s, str) and s.endswith(".md") else f"atlas/sorular/{s}.md"
                  for s in sonuc["sorular"]]
    gerekli(not gruplar and sorted(sorular) == sorted(listelenen), "Eksik çıktı")
    if sorular:
        anahtarlar, hedefler = set(), set()
        for p in v.yol("atlas/sorular").glob("*.md"):
            ust, _ = belge(oku(v.yol(p.relative_to(v.dizin).as_posix())))
            soru = indeks.Soru.model_validate(ust)
            h = soru.hedef
            hedef = (h.sayfa, h.alan, h.koordinat, h.yil)
            gerekli(soru.hedef_anahtari not in anahtarlar and hedef not in hedefler, "Yinelenen soru")
            anahtarlar.add(soru.hedef_anahtari)
            hedefler.add(hedef)
    if sinir:
        gerekli(noktalar, "Sınır kontrolü yok")
        _duzeltmeler(*sinir, noktalar, sorular.values())
    return agac, sonuc["notlar"]
