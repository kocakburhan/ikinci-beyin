"""Zotero kaynakça dosyalarını ortak künye modeline dönüştürür."""

import json
import subprocess

from beyin.http import Hata

from .modeller import Kunye

TURLER = {
    "book": "kitap", "article-journal": "makale", "article-magazine": "makale",
    "article-newspaper": "makale", "article": "makale", "chapter": "bolum",
    "paper-conference": "bolum", "thesis": "tez", "motion_picture": "video",
    "broadcast": "video", "song": "ses", "graphic": "gorsel", "speech": "slayt",
    "manuscript": "ders-notu",
}


def ice_aktar(metin: str, bicim: str) -> list[Kunye]:
    if bicim not in {"bibtex", "ris"}:
        raise ValueError("Geçersiz kaynakça biçimi.")
    try:
        sonuc = subprocess.run(
            ["pandoc", "--sandbox", "-f", bicim, "-t", "csljson"],
            input=metin.lstrip("\ufeff").encode(), capture_output=True, timeout=30, check=True,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired) as hata:
        raise Hata(503, "kunye_aktarim_hatasi", "Kaynakça şu anda okunamadı.") from hata
    except subprocess.CalledProcessError as hata:
        raise Hata(422, "kunye_dosya_gecersiz", "Kaynakça dosyasının biçimi okunamadı.") from hata
    kayitlar = json.loads(sonuc.stdout)
    if not 1 <= len(kayitlar) <= 1000:
        raise Hata(422, "kunye_adet", "Dosya 1 ile 1.000 arasında künye içermeli.")

    sonuc = []
    for kayit in kayitlar:
        baslik = kayit.get("title")
        if not isinstance(baslik, str) or not baslik.strip():
            raise Hata(422, "kunye_baslik", "Dosyada başlığı eksik bir künye var.")
        yazarlar = tuple(
            yazar.get("literal") or ", ".join(
                yazar[alan] for alan in ("family", "given") if yazar.get(alan)
            ) for yazar in kayit.get("author", [])
        )
        tarihler = kayit.get("issued", {}).get("date-parts") or []
        yil = tarihler[0][0] if tarihler and tarihler[0] else None
        tur = TURLER.get(kayit.get("type"), "web")
        csl = {alan: deger for alan, deger in kayit.items() if alan != "id"}
        sonuc.append(Kunye(baslik, yazarlar, yil, tur, kayit.get("language"), csl))
    return sonuc
