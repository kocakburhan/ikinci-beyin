"""Sınav dosyalarını kasanın tutarlı bir Git görünümünden okur."""

import re

import yaml

from beyin.http import Hata
from beyin.projeler import KOKLER, proje_bul

from .bicim import KIMLIK_DESENI, ayristir

DERS_KOKU = KOKLER["ders"][0]
DOSYA_YOLU = re.compile(rf"{DERS_KOKU}/({KIMLIK_DESENI})/sinavlar/({KIMLIK_DESENI})\.md")


def ders_bul(db, proje_id):
    proje = proje_bul(db, proje_id)
    if proje["tur"] != "ders":
        raise Hata(404, "proje_bulunamadi", "Ders projesi bulunamadı.")
    return proje


def sinav_dizini(proje_id):
    return f"{DERS_KOKU}/{proje_id}/sinavlar"


def sinav_yolu(proje_id, dosya):
    return f"{sinav_dizini(proje_id)}/{dosya}.md"


def git_bas(vault):
    vault._hazirlik_kontrolu()
    return vault._git(vault.dizin, "rev-parse", "HEAD").stdout.decode().strip()


def git_metin(vault, bas, yol):
    kayit = vault._git(vault.dizin, "ls-tree", "-l", "-z", bas, "--", yol).stdout
    if not kayit.startswith((b"100644 blob ", b"100755 blob ")):
        return None
    _, _, nesne, boyut = kayit.split(b"\t", 1)[0].split()
    if int(boyut) > 4_000_000:
        return None
    return vault._git(vault.dizin, "cat-file", "blob", nesne.decode("ascii")).stdout.decode("utf-8")


def sinav_oku(vault, bas, proje_id, dosya):
    try:
        metin = git_metin(vault, bas, sinav_yolu(proje_id, dosya))
        if metin is not None:
            return ayristir(metin, proje_id)
    except (ValueError, yaml.YAMLError, RecursionError):
        return None
    except Hata as hata:
        if hata.kod != "metin_siniri":
            raise
    return None


def sinav_bul(vault, bas, proje_id, dosya):
    sinav = sinav_oku(vault, bas, proje_id, dosya)
    if sinav is None:
        raise Hata(404, "sinav_bulunamadi", "Sınav bulunamadı veya dosya biçimi okunamadı.")
    return sinav


def sinavlari_oku(vault, bas, proje_id=None):
    kok = sinav_dizini(proje_id) if proje_id else DERS_KOKU
    yollar = vault._git(vault.dizin, "ls-tree", "-rz", "--name-only", bas, "--", kok).stdout
    for yol in yollar.decode(errors="replace").split("\0"):
        if eslesme := DOSYA_YOLU.fullmatch(yol):
            proje, dosya = eslesme.groups()
            if sinav := sinav_oku(vault, bas, proje, dosya):
                yield proje, dosya, sinav


def wiki_konulari(db):
    return {satir["id"]: dict(satir) for satir in db.execute("SELECT id, baslik, yol FROM wiki_sayfa")}


def wiki_konusu(konular, id):
    return konular.get(id, dict(id=id, baslik=None, yol=None))
