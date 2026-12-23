import logging
import re
import threading
from dataclasses import dataclass

import yaml

from beyin.gunluk import kaydet
from beyin.vault import Vault

KART_YORUM = re.compile(r"<!-- kart:([0-9a-f]{6}) -->")
WIKILINK = re.compile(r"\[\[([^\]|]+)(?:\|[^\]]*)?\]\]")
FRONTMATTER = re.compile(r"\A---\n.*?\n---[ \t]*(?:\n|\Z)", re.DOTALL)
AYIRICI = re.compile(r"(?m)^---[ \t]*$")
BOYUT_SINIRI = 10 * 1024 * 1024


@dataclass(frozen=True)
class Kart:
    proje_id: str
    kart_id: str
    soru: str
    cevap: str
    konu_id: str | None
    kaynak: str | None


@dataclass(frozen=True)
class DersKartlari:
    kartlar: tuple[Kart, ...]
    gecersiz: int
    harita: dict[str, Kart]


BOS_DERS = DersKartlari(kartlar=(), gecersiz=0, harita={})


def _meta_ayristir(satir: str) -> tuple[str | None, str | None]:
    konu_id: str | None = None
    kaynak: str | None = None
    for parca in re.split(r"\s*·\s*", satir.strip()):
        if parca.startswith("Konu:") and konu_id is None:
            eslesme = WIKILINK.search(parca[len("Konu:"):])
            if eslesme:
                deger = eslesme.group(1).strip()
                if deger:
                    konu_id = deger
        elif parca.startswith("Kaynak:") and kaynak is None:
            deger = parca[len("Kaynak:"):].strip()
            if deger:
                kaynak = deger
    return konu_id, kaynak


def _on_eki_kaldir(satir: str, onek: str) -> str:
    temiz = satir.lstrip()
    return temiz[len(onek):].lstrip()


def _frontmatter_soy(metin: str) -> str:
    eslesme = FRONTMATTER.match(metin)
    if eslesme is None:
        return metin
    ic = eslesme.group(0).splitlines()[1:-1]
    ham = "\n".join(ic)
    if not ham.strip():
        return metin[eslesme.end():]
    try:
        veri = yaml.safe_load(ham)
    except yaml.YAMLError:
        return metin
    if isinstance(veri, dict):
        return metin[eslesme.end():]
    return metin


def kartlari_ayristir(proje_id: str, metin: str) -> DersKartlari:
    metin = metin.replace("\r\n", "\n").replace("\r", "\n")
    govde = _frontmatter_soy(metin)
    bloklar = AYIRICI.split(govde)

    kartlar: list[Kart] = []
    harita: dict[str, Kart] = {}
    gecersiz = 0

    for blok in bloklar:
        if not blok.strip():
            continue
        satirlar = blok.splitlines()
        while satirlar and not satirlar[0].strip():
            satirlar.pop(0)
        while satirlar and not satirlar[-1].strip():
            satirlar.pop()
        if not satirlar:
            continue

        yorum = KART_YORUM.fullmatch(satirlar[0].strip())
        if yorum is None:
            gecersiz += 1
            continue
        kart_id = yorum.group(1)
        if kart_id in harita:
            gecersiz += 1
            continue

        kalan = satirlar[1:]
        s_indeks = next(
            (i for i, satir in enumerate(kalan) if satir.lstrip().startswith("**S:**")),
            None,
        )
        if s_indeks is None:
            gecersiz += 1
            continue
        c_indeks = next(
            (i for i in range(s_indeks + 1, len(kalan)) if kalan[i].lstrip().startswith("**C:**")),
            None,
        )
        if c_indeks is None:
            gecersiz += 1
            continue

        soru_satirlari = [_on_eki_kaldir(kalan[s_indeks], "**S:**"), *kalan[s_indeks + 1:c_indeks]]
        soru = "\n".join(soru_satirlari).strip()
        if not soru:
            gecersiz += 1
            continue

        c_sonrasi = kalan[c_indeks:]
        konu_id: str | None = None
        kaynak: str | None = None
        if len(c_sonrasi) > 1:
            son = c_sonrasi[-1].strip()
            if son.startswith("Konu:") or son.startswith("Kaynak:"):
                konu_id, kaynak = _meta_ayristir(son)
                c_sonrasi = c_sonrasi[:-1]

        cevap_satirlari = [_on_eki_kaldir(c_sonrasi[0], "**C:**"), *c_sonrasi[1:]]
        cevap = "\n".join(cevap_satirlari).strip()
        if not cevap:
            gecersiz += 1
            continue

        kart = Kart(
            proje_id=proje_id,
            kart_id=kart_id,
            soru=soru,
            cevap=cevap,
            konu_id=konu_id,
            kaynak=kaynak,
        )
        kartlar.append(kart)
        harita[kart_id] = kart

    return DersKartlari(kartlar=tuple(kartlar), gecersiz=gecersiz, harita=harita)


class KartOnbellegi:
    def __init__(self) -> None:
        self._kilit = threading.Lock()
        self._bas: str | None = None
        self._dersler: dict[str, DersKartlari] = {}

    @staticmethod
    def _git_bas(vault: Vault) -> str:
        sonuc = vault._git(vault.dizin, "rev-parse", "HEAD")
        return sonuc.stdout.decode("ascii").strip()

    @staticmethod
    def _blob_oku(vault: Vault, bas: str, yol: str) -> str | None:
        kayit = vault._git(vault.dizin, "ls-tree", "-z", bas, "--", yol).stdout
        if not kayit.startswith((b"100644 blob ", b"100755 blob ")):
            return None
        nesne = kayit.split(b"\t", 1)[0].rsplit(b" ", 1)[-1].decode("ascii")
        if int(vault._git(vault.dizin, "cat-file", "-s", nesne).stdout) > BOYUT_SINIRI:
            kaydet(logging.WARNING, "kartlar_boyut_siniri", yol=yol)
            return None
        return vault._git(vault.dizin, "cat-file", "blob", nesne).stdout.decode("utf-8", errors="replace")

    def dersler(self, vault: Vault) -> dict[str, DersKartlari]:
        bas = self._git_bas(vault)
        with self._kilit:
            if self._bas == bas:
                return self._dersler

        veri = vault._git(vault.dizin, "ls-tree", "-rz", "--name-only", bas, "--", "dersler").stdout
        yeni_dersler: dict[str, DersKartlari] = {}
        for yol in veri.decode("utf-8", errors="replace").split("\0"):
            parcalar = yol.split("/")
            if len(parcalar) == 3 and parcalar[0] == "dersler" and parcalar[2] == "kartlar.md":
                proje_id = parcalar[1]
                metin = self._blob_oku(vault, bas, yol)
                if metin is not None:
                    yeni_dersler[proje_id] = kartlari_ayristir(proje_id, metin)

        with self._kilit:
            self._bas = bas
            self._dersler = yeni_dersler
            return self._dersler
