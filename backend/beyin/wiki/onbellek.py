import logging

import yaml

from beyin.arama.normallestir import arama_bicimi
from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.kaynak.depo import json_yaz

from . import zaman
from .metin import (
    BAGLANTI, KIMLIK, KLASOR_TIPLERI, atiflar, baglanti_metni, dizin_metin, ozet,
    turkce_sira, wiki_ayir,
)


def _metin_listesi(deger):
    return [s for s in deger if isinstance(s, str)] if isinstance(deger, list) else []


def _sayfa(yol, metin):
    parcalar = yol.split("/")
    if len(parcalar) != 3 or parcalar[1] not in KLASOR_TIPLERI or not yol.endswith(".md"):
        return None
    id = parcalar[2][:-3]
    if metin is None or not KIMLIK.fullmatch(id):
        return None
    try:
        ust, govde = wiki_ayir(metin)
        tip, baslik = ust.get("tip"), ust.get("baslik")
        if ust.get("id") != id or tip != KLASOR_TIPLERI[parcalar[1]]:
            return None
        if not isinstance(baslik, str) or not baslik.strip():
            return None
        frontmatter = json_yaz(ust)
    except (Hata, TypeError, ValueError, yaml.YAMLError, RecursionError) as hata:
        kaydet(logging.WARNING, "wiki_onbellek_okunamadi", yol=yol, istisna=type(hata).__name__)
        return None
    govde = dizin_metin(govde)
    baglantili = baglanti_metni(govde)
    esanlamlar = _metin_listesi(ust.get("esanlamlar"))
    harf, sira = turkce_sira(baslik)
    olay = zaman.olay(ust, yol)
    return (
        yol, id, tip, baslik, frontmatter, sira, harf,
        json_yaz([arama_bicimi(s) for s in [baslik, *esanlamlar]]),
        json_yaz(esanlamlar), ust.get("durum") if isinstance(ust.get("durum"), str) else None,
        ust.get("guncellendi") if isinstance(ust.get("guncellendi"), str) else None,
        ozet(govde), json_yaz(list(dict.fromkeys(m[1] for m in BAGLANTI.finditer(baglantili)))),
        json_yaz(list(atiflar(baglantili))), json_yaz(olay) if olay else None,
        olay["baslangic_sayi"] if olay else None, olay["bitis_sayi"] if olay else None,
    )


def guncelle(indeks, bas, yollar=None, onceki=None):
    """Vault kilidi altında, aynı Git görünümünden önbelleği atomik olarak güncelle."""
    with indeks.vt.baglan() as db:
        kayitli = db.execute("SELECT git_bas FROM wiki_onbellek_bas").fetchone()[0]
        dolu = db.execute("SELECT 1 FROM wiki_sayfa LIMIT 1").fetchone() is not None
    if kayitli == bas and (yollar is not None or dolu):
        return
    git, dizin = indeks.vault._git, indeks.vault.dizin
    tam = yollar is None or not kayitli or not onceki
    if not tam and kayitli != onceki:
        # FTS, wiki dışındaki bir commit için işi çalıştırmadan kendi başını ilerletebilir.
        tam = git(dizin, "diff", "--quiet", kayitli, onceki, "--", "wiki",
                  kontrol=False).returncode != 0
    if tam:
        veri = git(dizin, "ls-tree", "-rz", "--name-only", bas, "--", "wiki").stdout
        yollar = [yol for yol in veri.decode("utf-8", errors="replace").split("\0")
                  if yol.endswith(".md")]

    sayfalar = [_sayfa(yol, indeks._wiki_blob(bas, yol)) for yol in yollar]
    with indeks.vt.baglan(yaz=True) as db:
        if tam:
            db.execute("DELETE FROM wiki_sayfa")
        else:
            db.executemany("DELETE FROM wiki_sayfa WHERE yol = ?", ((yol,) for yol in yollar))
        # Aynı kimliği taşıyan ikinci dosya (ör. ajanın başka klasörde açtığı aynı adlı sayfa)
        # api'nin açılmasını engellemesin: ilk gelen kalır, diğeri günlüğe yazılır.
        for sayfa in sayfalar:
            if sayfa is None:
                continue
            if not db.execute("""
                INSERT OR IGNORE INTO wiki_sayfa (
                    yol, id, tip, baslik, frontmatter, sira, harf, arama, esanlamlar, durum, guncellendi,
                    ozet, baglantilar, citekeyler, zaman, baslangic_sayi, bitis_sayi
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, sayfa).rowcount:
                kaydet(logging.WARNING, "wiki_kimligi_yineleniyor", yol=sayfa[0], id=sayfa[1])
        db.execute("UPDATE wiki_onbellek_bas SET git_bas = ? WHERE tek = 1", (bas,))


def baslat(indeks):
    with indeks.vault.kilit():
        guncelle(indeks, indeks._git_bas())
