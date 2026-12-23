"""Güncel çalışma kopyasından anlatı üyelerini ve değişikliklerini çıkar."""

import hashlib
import json
from collections import defaultdict
from math import floor
from uuid import uuid4

from beyin.kaynak.depo import ayir, oku
from beyin.wiki import zaman
from beyin.wiki.metin import BAGLANTI, baglanti_metni, dizin_metin

from . import indeks

PENCERE = 100


def iz(veri):
    return hashlib.sha256(json.dumps(veri, sort_keys=True, allow_nan=False).encode()).hexdigest()


def bilesenler(araliklar, baglar):
    # Her pencereyi ilk üyesinin yılından başlat. Zincirleme bağlarla
    # pencereyi aşma, daha büyük bir adayın alt kümelerini tekrarlama.
    komsu = defaultdict(set)
    for a, hedefler in baglar.items():
        for b in hedefler:
            komsu[a].add(b)
            komsu[b].add(a)
    adaylar = set()
    for yil in sorted({bas for uclar in araliklar.values() for bas, _ in uclar}):
        kalan = {k for k, uclar in araliklar.items()
                 if any(bas < yil + PENCERE and bitis >= yil for bas, bitis in uclar)}
        while len(kalan) >= 3:
            yigin = [kalan.pop()]
            grup = set()
            while yigin:
                uye = yigin.pop()
                grup.add(uye)
                yeni = komsu[uye] & kalan
                kalan -= yeni
                yigin.extend(yeni)
            if len(grup) >= 3:
                adaylar.add(frozenset(grup))
    return sorted(sorted(g) for g in adaylar if not any(g < b for b in adaylar))


def eslestir(adaylar, eskiler, izler, onceki):
    # Birleşmede en büyük katkı, bölünmede en büyük parça kimliği korur.
    # Eşitlikte grup kimliği ve sıralı üyeler belirleyicidir.
    ciftler = sorted(
        (-len(ortak), grup, i)
        for grup, eski in eskiler.items()
        for i, aday in enumerate(adaylar)
        if (ortak := set(eski["uyeler"]).intersection(aday))
    )
    esler, kalan = {}, set(eskiler)
    for _, grup, i in ciftler:
        if i not in esler and grup in kalan:
            esler[i] = grup
            kalan.remove(grup)
    yaz, ozetler = [], {}
    for i, uyeler in enumerate(adaylar):
        grup = esler.get(i) or "g-" + uuid4().hex
        eski = eskiler.get(grup, {})
        ozetler[grup] = iz([(u, izler[u]) for u in uyeler])
        if sorted(eski.get("uyeler", [])) != uyeler or onceki.get(grup) != ozetler[grup]:
            yaz.append({"grup": grup, "uyeler": uyeler, "mevcut": eski.get("yol")})
    return yaz, sorted(eskiler[g]["yol"] for g in kalan), ozetler


def adaylar(vault, sayfalar, onceki):
    yillar, baglar, izler, eskiler = {}, {}, {}, {}
    for yol, (ust, govde) in sayfalar.items():
        yillar_uye = []
        for alan, model in (("konumlar", indeks.Konum), ("guzergah", indeks.Durak)):
            for _, nokta in indeks._ogeler(ust, alan, model, yol):
                aralik = zaman.olay({"tip": "olay", "tarih": nokta.tarih}, yol)
                if aralik:
                    yillar_uye.append((floor(aralik["baslangic_sayi"]), floor(aralik["bitis_sayi"])))
        if not yillar_uye:
            continue
        tarih = zaman.olay(ust, yol)
        id = ust["id"]
        if tarih:
            yillar_uye.append((floor(tarih["baslangic_sayi"]), floor(tarih["bitis_sayi"])))
        yillar[id] = yillar_uye
        metin = baglanti_metni(dizin_metin(govde))
        baglar[id] = {m[1] for m in BAGLANTI.finditer(metin)}
        izler[id] = iz([tarih, ust.get("koordinat"), ust.get("konumlar"), ust.get("guzergah")])
    for dosya in vault.yol("atlas/anlatilar").glob("*.md"):
        yol = dosya.relative_to(vault.dizin).as_posix()
        ust, _ = ayir(oku(vault.yol(yol)))
        a = indeks.Anlati.model_validate(ust)
        eskiler[a.grup] = {"uyeler": a.uyeler, "yol": yol}
    return eslestir(bilesenler(yillar, baglar), eskiler, izler, onceki)
