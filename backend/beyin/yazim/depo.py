import os
import re
from collections import Counter
from pathlib import Path, PurePosixPath
from tempfile import NamedTemporaryFile

import yaml

from beyin.http import Hata
from beyin.kaynak.depo import CITEKEY, markdown
from beyin.projeler import atomik_yaz
from beyin.wiki.metin import BAGLANTI, KLASOR_TIPLERI, dizin_metin, wiki_ayir, wiki_bol

from .metin import editor_metni, karar_defteri, kelime_sayisi, koken_ozeti, matris, parcalar, ust_harita

BOLUM_ADI = re.compile(r"\d+-[^/\\\x00-\x1f]+\.md")
METIN_SINIRI = 2_000_000
SABLON_SINIRI = 25_000_000
STILLER = ("isnad", "chicago", "apa")
CSL_TURLERI = {
    "kitap": "book", "makale": "article-journal", "bolum": "chapter", "tez": "thesis",
    "slayt": "speech", "ders-notu": "manuscript", "web": "webpage",
    "video": "motion_picture", "ses": "song", "gorsel": "graphic",
}


def _dosyayi_yaz(hedef, veri, dizin):
    if isinstance(veri, str):
        atomik_yaz(hedef, veri, dizin)
        return
    with NamedTemporaryFile(dir=dizin, delete=False) as dosya:
        gecici = Path(dosya.name)
        try:
            dosya.write(veri)
            dosya.flush()
            os.fsync(dosya.fileno())
            dosya.close()
            gecici.replace(hedef)
        finally:
            gecici.unlink(missing_ok=True)


class Goruntu:
    def __init__(self, vault, surum="HEAD"):
        self.vault = vault
        self.git = vault._git
        vault._hazirlik_kontrolu()
        if surum == "HEAD":
            self.surum = self.git(vault.dizin, "rev-parse", "HEAD").stdout.decode().strip()
        else:
            self.surum = vault._commit_kimligi(surum)

    def dosyalar(self, kok):
        veri = self.git(self.vault.dizin, "ls-tree", "-rz", self.surum, "--", kok).stdout
        for kayit in veri.split(b"\0"):
            if kayit.startswith((b"100644 blob ", b"100755 blob ")):
                sol, yol = kayit.split(b"\t", 1)
                yield yol.decode("utf-8", errors="replace"), sol.split()[-1].decode("ascii")

    def blob(self, nesne, sinir):
        if int(self.git(self.vault.dizin, "cat-file", "-s", nesne).stdout) > sinir:
            raise Hata(413, "yazim_dosya_buyuk", "Yazım dosyası boyut sınırını aşıyor.")
        return self.git(self.vault.dizin, "cat-file", "blob", nesne).stdout

    def metin(self, nesne):
        try:
            return self.blob(nesne, METIN_SINIRI).decode("utf-8")
        except UnicodeError as hata:
            raise Hata(422, "yazim_dosya_gecersiz", "Yazım dosyası okunamadı.") from hata

    def degisiklikleri_kaydet(self, degisiklikler, mesaj):
        """Kilit altındayken yalnızca işleme ait, değişmemiş dosyaları kaydet."""
        vault = self.vault
        if not degisiklikler:
            return
        hedefler = {}
        for yol, (eski, yeni) in degisiklikler.items():
            hedef = vault.yol(yol)
            yerel = hedef.read_bytes() if hedef.is_file() else None
            beklenen = eski.encode() if isinstance(eski, str) else eski
            if (yerel != beklenen or (yerel is None and hedef.exists())
                    or self.git(vault.dizin, "diff", "--cached", "--quiet", "--", yol, kontrol=False).returncode):
                raise Hata(409, "yazim_dosyasi_degismis", "Dosya değişti. Sayfayı yenileyip tekrar deneyin.")
            hedefler[yol] = (hedef, eski, yeni)
        yazilanlar = []
        try:
            for yol, (hedef, _, yeni) in hedefler.items():
                if yeni is None:
                    hedef.unlink()
                else:
                    hedef.parent.mkdir(parents=True, exist_ok=True)
                    _dosyayi_yaz(hedef, yeni, vault.dizin / ".git")
                yazilanlar.append(yol)
            vault._commit(mesaj, "kullanici", tuple(yazilanlar))
        except (Hata, OSError):
            if yazilanlar:
                self.git(vault.dizin, "reset", "--quiet", self.surum, "--", *yazilanlar)
            for yol in yazilanlar:
                hedef, eski, _ = hedefler[yol]
                if eski is None:
                    hedef.unlink()
                else:
                    _dosyayi_yaz(hedef, eski, vault.dizin / ".git")
            raise


def ust_oku(metin):
    try:
        return wiki_ayir(metin)
    except (ValueError, yaml.YAMLError, RecursionError) as hata:
        raise Hata(422, "yazim_ust_bilgi", "Yazım dosyasının üst bilgisi okunamadı.") from hata


def proje_alanini_yaz(id, onceki, alan, deger):
    if onceki is None:
        return markdown({"id": id, "tip": "yazim", "asama": 0, alan: deger},
                        "\n## Amaç ve kapsam\n\n## Argüman haritası\n\n## Bölüm planı\n")
    metin = onceki.replace("\r\n", "\n")
    ust, govde = ust_oku(metin)
    if ust.get(alan) == deger:
        return onceki
    ham, _ = wiki_bol(metin)
    if ham:
        satir = f"{alan}: {deger}"
        kisa, degisti = re.subn(rf"^{alan}:[^\n]*$", satir, ham, flags=re.M)
        if not degisti:
            kisa = f"{ham}{satir}\n"
        sonuc = f"---\n{kisa}---\n{govde}"
        if ust_oku(sonuc)[0] == {**ust, alan: deger}:
            return sonuc
    return markdown({**ust, alan: deger}, govde)


def sayi(deger):
    return deger if type(deger) is int and deger >= 0 else None


def bolum(metin, yol, nesne):
    metin = metin.replace("\r\n", "\n")
    ust, _ = ust_oku(metin)
    _, govde, harita = ust_harita(metin)
    paragraflar = [p for p in parcalar(govde) if p.paragraf]
    ad = PurePosixPath(yol).stem
    sira, _, kisa_ad = ad.partition("-")
    baslik = ust.get("baslik")
    if not isinstance(baslik, str) or not baslik.strip():
        baslik = kisa_ad.replace("-", " ")
        baslik = baslik[:1].upper() + baslik[1:]
    return {
        "id": ad + ".md", "surum": nesne, "baslik": baslik,
        "sira": sayi(ust.get("sira")) if sayi(ust.get("sira")) is not None else int(sira),
        "hedef_kelime": sayi(ust.get("hedef_kelime")), "durum": ust.get("durum"),
        "metin": editor_metni(govde).strip("\n"), "harita": harita, "kelime": kelime_sayisi(govde),
        "koken": koken_ozeti(paragraflar),
        "paragraflar": [{"id": p.id, "koken": p.koken, "ozet": p.metin.splitlines()[0][:220]}
                       for p in paragraflar],
    }


class YazimProjesi:
    def __init__(self, goruntu, id):
        self.goruntu = goruntu
        self.id = id
        self.kok = f"yazim/{id}"
        self.dosyalar = dict(goruntu.dosyalar(self.kok))
        self.ust, self.plan = ust_oku(self.metin("proje.md"))

    def metin(self, ad):
        nesne = self.dosyalar.get(f"{self.kok}/{ad}")
        return self.goruntu.metin(nesne) if nesne else ""

    def bolumler(self):
        kok = f"{self.kok}/bolumler/"
        bolumler = [
            bolum(self.goruntu.metin(nesne), yol, nesne)
            for yol, nesne in self.dosyalar.items()
            if yol.startswith(kok) and BOLUM_ADI.fullmatch(yol[len(kok):])
        ]
        return sorted(bolumler, key=lambda b: (b["sira"], b["id"]))

    def sablon_yolu(self):
        secim = self.ust.get("sablon")
        kok = f"{self.kok}/"
        adaylar = [yol for yol in self.dosyalar if yol.startswith(kok + "sablon/")
                   and yol.count("/") == 3 and yol.lower().endswith(".docx")]
        if isinstance(secim, str) and secim:
            yol = kok + secim
            if yol not in adaylar:
                raise Hata(422, "yazim_sablon", "Proje için seçilen belge şablonu bulunamadı.")
        elif len(adaylar) == 1:
            yol = adaylar[0]
        elif len(adaylar) > 1:
            raise Hata(422, "yazim_sablon", "Proje için bir belge şablonu seçin.")
        else:
            return None
        return yol

    def sablon(self):
        yol = self.sablon_yolu()
        return self.goruntu.blob(self.dosyalar[yol], SABLON_SINIRI) if yol else None

    def atif_stili(self):
        stil = self.ust.get("atif_stili")
        return stil if stil in STILLER else None

    def beyan(self):
        sayilar = Counter()
        for bolum in self.bolumler():
            sayilar.update(bolum["koken"]["sayilar"])
        sayilar = {k: sayilar[k] for k in ("ai", "kullanici", "karma", "belirsiz")}
        toplam = sum(sayilar.values())
        mesaj = (
            f"Bu çalışmadaki {toplam} paragrafın {sayilar['ai']} tanesi yapay zekâ tarafından "
            f"hazırlanıp kullanıcı tarafından onaylandı, {sayilar['kullanici']} tanesi kullanıcı "
            f"tarafından yazıldı ve {sayilar['karma']} tanesi ortak düzenlendi."
        ) if toplam else "Yazım projesinde henüz beyana alınacak paragraf bulunmuyor."
        if sayilar["belirsiz"]:
            mesaj += f" {sayilar['belirsiz']} paragrafın yazım kökeni işaretlenmemiştir."
        return {"metin": mesaj, "toplam": toplam, "sayilar": sayilar}

    def gorunum(self, ad):
        bolumler = self.bolumler()
        kararlar = karar_defteri(self.metin("kararlar.md"))
        notlar = [
            {"baslik": ust.get("baslik") or PurePosixPath(yol).stem, "metin": govde}
            for yol, nesne in self.dosyalar.items()
            if yol.startswith(f"{self.kok}/notlar/") and yol.endswith(".md")
            for ust, govde in [ust_oku(self.goruntu.metin(nesne))]
        ]
        _, kart = ust_oku(self.metin("_alan.md"))
        sorular = re.search(r"^## Açık sorular[ \t]*\n(.*?)(?=^#{1,2} |\Z)", kart, re.M | re.S)
        ilgili = {m[1] for ham in [self.plan, kart, kararlar["metin"],
                                   *(b["harita"] + "\n" + b["metin"] for b in bolumler),
                                   *(n["metin"] for n in notlar)]
                  for m in BAGLANTI.finditer(dizin_metin(ham))}
        wiki = []
        if ilgili:
            for yol, nesne in self.goruntu.dosyalar("wiki"):
                parcalar_ = yol.split("/")
                if len(parcalar_) != 3 or parcalar_[1] not in KLASOR_TIPLERI:
                    continue
                kimlik = PurePosixPath(yol).stem
                if yol.endswith(".md") and kimlik in ilgili:
                    ust, _ = ust_oku(self.goruntu.metin(nesne))
                    wiki.append({"id": kimlik, "tip": KLASOR_TIPLERI[parcalar_[1]],
                                 "baslik": ust.get("baslik") or kimlik})
        asama = sayi(self.ust.get("asama"))
        try:
            sablon = self.sablon_yolu()
        except Hata:
            sablon_durumu = "secim_gerekli"
        else:
            sablon_durumu = "proje" if sablon else "varsayilan"
        return {
            "id": self.id, "ad": ad, "asama": min(asama or 0, 8),
            "atif_stili": self.atif_stili(), "sablon_durumu": sablon_durumu,
            "hedef_kelime": sayi(self.ust.get("hedef_kelime")),
            "kelime": sum(b["kelime"] for b in bolumler), "bolumler": bolumler,
            "arastirma_sorusu": self.ust.get("arastirma_sorusu"),
            "tez_cumlesi": self.ust.get("tez_cumlesi"), "plan": self.plan.strip(),
            "kararlar": kararlar, "acik_sorular": sorular[1].strip() if sorular else "", "matris": matris(self.metin("literatur-matrisi.md")),
            "wiki": wiki, "notlar": notlar, "kaynaklar": [
                {"citekey": key, "baslik": kart["baslik"], "projede": self.id in (kart.get("alanlar") or [])}
                for key, kart in kaynaklar(self.goruntu)
            ],
        }


def kaynaklar(goruntu, anahtarlar=None):
    for yol, nesne in goruntu.dosyalar("kaynaklar"):
        parcalar_ = yol.split("/")
        if len(parcalar_) != 3 or parcalar_[2] != "kaynak.md":
            continue
        key = parcalar_[1]
        if not CITEKEY.fullmatch(key) or (anahtarlar is not None and key not in anahtarlar):
            continue
        try:
            ust, _ = ust_oku(goruntu.metin(nesne))
        except Hata as hata:
            if hata.durum >= 500:
                raise
            continue
        if isinstance(ust.get("baslik"), str) and ust["baslik"].strip():
            yield key, ust


def csl_kaydi(key, kart):
    ham = kart.get("csl")
    csl = dict(ham) if isinstance(ham, dict) else {}
    csl["id"] = key
    csl.setdefault("title", kart["baslik"])
    csl.setdefault("type", CSL_TURLERI.get(kart.get("tur"), "document"))
    if isinstance(kart.get("dil"), str):
        csl.setdefault("language", kart["dil"])
    if (yil := sayi(kart.get("yil"))) is not None:
        csl.setdefault("issued", {"date-parts": [[yil]]})
    yazarlar = kart.get("yazarlar")
    if isinstance(yazarlar, list):
        yazarlar = [y for y in yazarlar if isinstance(y, str) and y.strip()]
        if yazarlar:
            csl.setdefault("author", [csl_ad(y) for y in yazarlar])
    return csl


def csl_ad(ad):
    soyad, virgul, diger = ad.partition(",")
    if virgul:
        return {"family": soyad.strip(), "given": diger.strip()}
    return {"literal": ad.strip()}
