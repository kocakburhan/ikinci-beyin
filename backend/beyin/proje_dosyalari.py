"""Proje dosyalarını kasanın son kayıtlı sürümünden gösterir."""

import re
from itertools import islice
from pathlib import PurePosixPath
from typing import NamedTuple
from urllib.parse import quote, urlencode

import yaml
from fastapi import Response

from beyin.http import Hata
from beyin.icerik.taslaklar import dosya_adi_gecerli
from beyin.harita.depo import dosya_kimligi as harita_dosya_kimligi
from beyin.kaynak.bicim import BICIMLER
from beyin.kaynak.depo import CITEKEY, ayir
from beyin.projeler import KOKLER
from beyin.sinav.bicim import KIMLIK
from beyin.sinav.depo import git_bas

LISTE_SINIRI = 100
METIN_SINIRI = 2_000_000
BELGE_SINIRI = 32_000_000
UZANTILAR = {".md"} | {uzanti for uzanti, _, tur, _ in BICIMLER.values() if tur in {"belge", "pptx"}}
GECERSIZ_YOL = re.compile(r"[\\\x00-\x1f\x7f]")


class Dosya(NamedTuple):
    yol: str
    blob: str
    boyut: int


def _agac(vault, bas, kok):
    veri = vault._git(vault.dizin, "ls-tree", "-rlz", bas, "--", kok).stdout
    for kayit in veri.split(b"\0"):
        if not kayit:
            continue
        ust, yol = kayit.split(b"\t", 1)
        kip, _, blob, boyut = ust.decode("ascii").split()
        if kip not in {"100644", "100755"}:
            continue
        try:
            yield Dosya(yol.decode("utf-8"), blob, int(boyut))
        except UnicodeDecodeError:
            continue


def _grup(yol, alt_dizinler):
    parcalar = yol.split("/")
    if GECERSIZ_YOL.search(yol) or any(not parca or parca.startswith(".") for parca in parcalar):
        return None
    if len(parcalar) == 1:
        return "belgeler" if yol != "_alan.md" else None
    return parcalar[0] if parcalar[0] in alt_dizinler else None


def _izinli(yol, boyut):
    uzanti = PurePosixPath(yol).suffix.lower()
    sinir = METIN_SINIRI if uzanti == ".md" else BELGE_SINIRI
    return uzanti in UZANTILAR and boyut <= sinir


def _oku(vault, dosya):
    return vault._git(vault.dizin, "cat-file", "blob", dosya.blob).stdout


def _ust_bilgi(metin):
    try:
        return ayir(metin)[0]
    except (Hata, ValueError, yaml.YAMLError, RecursionError):
        return {}


AYLAR = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz",
         "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")
BILINEN_ADLAR = {
    "_alan": "Proje kartı", "proje": "Proje kartı", "ders": "Ders kartı", "kartlar": "Kartlar",
    "kararlar": "Karar defteri", "literatur-matrisi": "Literatür matrisi", "uslup": "Üslup",
}


def okunur_ad(ad):
    """Başlığı olmayan dosyanın adını kullanıcıya gösterilecek sade bir ada çevirir."""
    if ad in BILINEN_ADLAR:
        return BILINEN_ADLAR[ad]
    if eslesme := re.fullmatch(r"deneme-(\d{4})-(\d{2})-(\d{2})", ad):
        yil, ay, gun = (int(parca) for parca in eslesme.groups())
        if 1 <= ay <= 12 and 1 <= gun <= 31:
            return f"Deneme sınavı · {gun} {AYLAR[ay - 1]} {yil}"
    if eslesme := re.fullmatch(r"cikmis-(\d{4})-(.+)", ad):
        return f"Çıkmış sınav · {eslesme[1]} {eslesme[2].replace('-', ' ')}"
    metin = re.sub(r"^\d+-", "", ad).replace("-", " ").replace("_", " ").strip() or ad
    return metin[:1].upper() + metin[1:]


def _baslik(ust, yedek, *, sade=True):
    baslik = ust.get("baslik")
    if isinstance(baslik, str) and baslik.strip():
        return baslik.strip()
    return okunur_ad(yedek) if sade else yedek


def _dosya_ogesi(vault, proje, dosya, yol, grup):
    id, tur = proje["id"], proje["tur"]
    adres = f"/projeler/{id}"
    dosya_yolu = PurePosixPath(yol)
    uzanti = dosya_yolu.suffix.lower()
    sorgu = urlencode({"yol": yol})
    if uzanti != ".md":
        return dict(grup=grup, yol=yol, baslik=dosya_yolu.name, indir=True,
                    hedef=f"/api{adres}/dosya?{sorgu}")

    try:
        ust = _ust_bilgi(_oku(vault, dosya).decode("utf-8"))
    except UnicodeDecodeError:
        return None
    hedef = f"{adres}/not?{sorgu}"
    if grup == "sinavlar" and yol == f"sinavlar/{dosya_yolu.stem}.md" and KIMLIK.fullmatch(dosya_yolu.stem):
        hedef = f"{adres}/sinav/{quote(dosya_yolu.stem)}"
    elif tur == "yazim" and (grup == "bolumler" or yol in {"proje.md", "literatur-matrisi.md", "kararlar.md"}):
        hedef = f"{adres}/yazim"
    elif tur == "icerik":
        if (grup in {"taslaklar", "yayinlananlar"} and yol == f"{grup}/{dosya_yolu.name}"
                and dosya_adi_gecerli(dosya_yolu.name) and ust.get("tip") == "icerik"
                and ust.get("seri", id) == id):
            hedef = f"{adres}/icerik?{urlencode({'taslak': dosya_yolu.name})}"
        elif yol in {"uslup.md", "kararlar.md"}:
            hedef = f"{adres}/icerik"
    return dict(grup=grup, yol=yol, baslik=_baslik(ust, dosya_yolu.stem), hedef=hedef, indir=False)


def _proje_dosyalari(vault, bas, proje):
    kok, alt_dizinler = KOKLER[proje["tur"]]
    dizin = f"{kok}/{proje['id']}/"
    for dosya in _agac(vault, bas, dizin):
        if not dosya.yol.startswith(dizin):
            continue
        yol = dosya.yol.removeprefix(dizin)
        grup = _grup(yol, alt_dizinler)
        if grup and _izinli(yol, dosya.boyut):
            if oge := _dosya_ogesi(vault, proje, dosya, yol, grup):
                yield oge


def _kaynaklar(db, vault, bas, proje_id):
    kayitlar = {s["citekey"]: s for s in db.execute("""
        SELECT k.citekey, k.durum, i.durum AS is_durumu FROM kaynak k
        LEFT JOIN is_kuyrugu i ON i.id = k.is_id WHERE k.durum != 'kaydet'
    """)}
    if not kayitlar:
        return
    eski_kimlik = f"alan-{proje_id}"
    # Gerçek bir proje kimliğiyle çakışan eski biçim, doğrudan kimliğe aittir.
    eski_kimlik_bos = db.execute("SELECT 1 FROM proje WHERE id = ?", (eski_kimlik,)).fetchone() is None
    for dosya in _agac(vault, bas, "kaynaklar"):
        parcalar = dosya.yol.split("/")
        if len(parcalar) != 3 or parcalar[0] != "kaynaklar" or parcalar[2] != "kaynak.md":
            continue
        citekey = parcalar[1]
        kaynak = kayitlar.get(citekey)
        if kaynak is None or not CITEKEY.fullmatch(citekey) or dosya.boyut > METIN_SINIRI:
            continue
        try:
            kart = _ust_bilgi(_oku(vault, dosya).decode("utf-8"))
        except UnicodeDecodeError:
            continue
        alanlar = kart.get("alanlar")
        if not isinstance(alanlar, list):
            continue
        if proje_id not in alanlar and not (eski_kimlik_bos and eski_kimlik in alanlar):
            continue
        tur, isleme = kart.get("tur"), kart.get("isleme")
        bolumler = kart.get("islenen_bolumler")
        neden = kart.get("kismi_nedeni")
        yield dict(citekey=citekey, baslik=_baslik(kart, "Başlıksız kaynak", sade=False), tur=tur if isinstance(tur, str) else None,
                   isleme=isleme if isinstance(isleme, str) else None, durum=kaynak["durum"],
                   islenen_bolumler=[str(b) for b in bolumler if isinstance(b, (str, int))][:50]
                   if isleme == "kismi" and isinstance(bolumler, list) else [],
                   kismi_nedeni=neden.strip()[:500] if isleme == "kismi" and isinstance(neden, str) else None,
                   is_durumu=kaynak["is_durumu"], hedef=f"/kutuphane?kaynak={quote(citekey)}")


def dosya_sayisi(vault, proje, bas=None):
    """Proje dosyalarını içeriklerini okumadan sayar (bağlı kaynaklar hariç)."""
    kok, alt_dizinler = KOKLER[proje["tur"]]
    dizin = f"{kok}/{proje['id']}/"
    bas = bas or git_bas(vault)
    sayi = 0
    for dosya in _agac(vault, bas, dizin):
        if not dosya.yol.startswith(dizin):
            continue
        yol = dosya.yol.removeprefix(dizin)
        if _grup(yol, alt_dizinler) and _izinli(yol, dosya.boyut):
            sayi += 1
    return sayi


def listele(db, vault, proje):
    bas = git_bas(vault)
    dosyalar = list(islice(_proje_dosyalari(vault, bas, proje), LISTE_SINIRI + 1))
    kaynaklar = list(islice(_kaynaklar(db, vault, bas, proje["id"]), LISTE_SINIRI + 1))
    return dict(dosyalar=dosyalar[:LISTE_SINIRI], kaynaklar=kaynaklar[:LISTE_SINIRI],
                sinir_asildi=max(len(dosyalar), len(kaynaklar)) > LISTE_SINIRI)


def dosyayi_ac(vault, proje, yol):
    kok, alt_dizinler = KOKLER[proje["tur"]]
    # Not araması kasa kökünden yol verir; proje köküne göre yola çevrilir.
    yol = yol.removeprefix(f"{kok}/{proje['id']}/")
    # Arama sonuçları haritaları da salt okunur not görüntüleyicide açar.
    harita = yol.startswith("haritalar/") and harita_dosya_kimligi(yol.removeprefix("haritalar/"))
    if _grup(yol, alt_dizinler) or harita:
        tam_yol = f"{kok}/{proje['id']}/{yol}"
        for dosya in _agac(vault, git_bas(vault), tam_yol):
            if dosya.yol == tam_yol and _izinli(yol, dosya.boyut):
                return _dosya_yaniti(vault, dosya)
    raise Hata(404, "dosya_bulunamadi", "Proje dosyası bulunamadı.")


def _dosya_yaniti(vault, dosya):
    icerik = _oku(vault, dosya)
    ad = PurePosixPath(dosya.yol).name
    if ad.lower().endswith(".md"):
        try:
            metin = icerik.decode("utf-8")
        except UnicodeDecodeError as hata:
            raise Hata(404, "dosya_okunamadi", "Proje dosyası okunamadı.") from hata
        return {"metin": metin, "ad": _baslik(_ust_bilgi(metin), ad[:-3])}
    return Response(icerik, media_type="application/octet-stream", headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(ad, safe='')}",
        "X-Content-Type-Options": "nosniff",
    })
