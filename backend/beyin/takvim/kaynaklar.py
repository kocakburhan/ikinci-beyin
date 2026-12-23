"""Sınav, teslim, yayın, kart yükü ve yazım verilerini kaynaklarından okur."""

from collections import Counter
from functools import cached_property
from urllib.parse import quote

import yaml

from beyin.http import Hata
from beyin.icerik.taslaklar import Seri, tarih_oku
from beyin.kartlar.api import _aktif_dersler, _zamanlamalar, ders_sayilari
from beyin.kartlar.ayristir import BOS_DERS, KartOnbellegi
from beyin.kaynak.depo import ayir
from beyin.projeler import GORUNUR_PROJE
from beyin.yazim.depo import Goruntu, YazimProjesi

from .zaman import GUN, yerel_gun, zaman_damgasi

KARTLAR = KartOnbellegi()


class TakvimKaynaklari:
    def __init__(self, goruntu, db, zaman):
        self.goruntu = goruntu
        self.db = db
        self.zaman = zaman
        self.kelimeler = {}
        self.donem_baslari = {}

    def _ust(self, yol):
        nesne = dict(self.goruntu.dosyalar(yol)).get(yol)
        if nesne is None:
            return {}
        try:
            return ayir(self.goruntu.metin(nesne))[0]
        except (ValueError, OverflowError, RecursionError, yaml.YAMLError):
            return {}
        except Hata as hata:
            if hata.durum in (413, 422):
                return {}
            raise

    @cached_property
    def projeler(self):
        return self.db.execute(GORUNUR_PROJE + " AND p.arsivli = 0 ORDER BY p.id").fetchall()

    @cached_property
    def sinavlar(self):
        sonuc = []
        for proje in self.projeler:
            if proje["tur"] != "ders":
                continue
            pid, ad = proje["id"], proje["ad"]
            sinavlar = self._ust(f"dersler/{pid}/ders.md").get("sinavlar")
            if not isinstance(sinavlar, list):
                continue
            for sinav in sinavlar:
                if not isinstance(sinav, dict) or not (tarih := tarih_oku(sinav.get("tarih"))):
                    continue
                sinav_turu = sinav.get("tur")
                if not isinstance(sinav_turu, str) or not sinav_turu.strip():
                    continue
                sinav_turu = sinav_turu.strip()
                sonuc.append(dict(tur="sinav", tarih=tarih, baslik=f"{ad} · {sinav_turu.capitalize()}",
                                  proje=pid, adres=f"/projeler/{quote(pid, safe='')}/sinav",
                                  sinav_turu=sinav_turu, ders_adi=ad))
        return sonuc

    @cached_property
    def kendiliginden(self):
        sonuc = list(self.sinavlar)
        for proje in self.projeler:
            pid, ad, tur = proje["id"], proje["ad"], proje["tur"]
            adres = f"/projeler/{quote(pid, safe='')}"
            if tur == "yazim":
                if tarih := tarih_oku(self._ust(f"yazim/{pid}/proje.md").get("teslim")):
                    sonuc.append(dict(tur="teslim", tarih=tarih, baslik=f"{ad} · Teslim",
                                      proje=pid, adres=adres + "/yazim"))
            elif tur == "icerik":
                seri = Seri(self.goruntu.vault, pid, head=self.goruntu.surum)
                taslaklar, _ = seri.taslaklar({})
                for taslak in taslaklar:
                    if taslak["yayin_tarihi"] and taslak["yayin_durumu"] != "yayinlandi":
                        sonuc.append(dict(tur="yayin", tarih=taslak["yayin_tarihi"], baslik=taslak["baslik"],
                                          proje=pid, adres=adres + "/icerik"))
        return sorted(sonuc, key=lambda oge: (oge["tarih"], oge["baslik"], oge["proje"]))

    def tarihler(self, baslangic, bitis):
        return [{ad: oge[ad] for ad in ("tur", "tarih", "baslik", "proje", "adres")}
                for oge in self.kendiliginden if baslangic <= oge["tarih"] <= bitis]

    @cached_property
    def kart_yuku(self):
        bugun = self.zaman.date()
        simdi = int(self.zaman.timestamp())
        sinir = zaman_damgasi(bugun + 31 * GUN)
        ders_satirlari = _aktif_dersler(self.db)
        projeler = [p["id"] for p in ders_satirlari]
        if not projeler:
            return Counter()
        dersler = KARTLAR.dersler(self.goruntu.vault)
        zamanlar = _zamanlamalar(self.db, projeler)
        sayilar = ders_sayilari(self.db, self.goruntu.vault, ders_satirlari, dersler, self.zaman)
        sonuc = Counter()
        if bugunku := sum(s.vade for s in sayilar.values()):
            sonuc[bugun] = bugunku
        for pid in projeler:
            for kart in dersler.get(pid, BOS_DERS).kartlar:
                kayit = zamanlar.get((pid, kart.kart_id))
                if kayit is None:
                    continue
                vade = kayit["vade"]
                if simdi < vade < sinir and (gun := yerel_gun(vade)) > bugun:
                    sonuc[gun] += 1
        return sonuc

    def kelime_farki(self, proje, ilk_gun):
        goruntu = self.goruntu
        if ilk_gun not in self.donem_baslari:
            onceki = goruntu.git(goruntu.vault.dizin, "rev-list", "-1", "--first-parent",
                                 f"--before=@{zaman_damgasi(ilk_gun) - 1}", goruntu.surum).stdout.decode().strip()
            self.donem_baslari[ilk_gun] = onceki
        onceki = self.donem_baslari[ilk_gun]
        return self._kelime(proje, goruntu.surum) - (self._kelime(proje, onceki) if onceki else 0)

    def _kelime(self, proje, surum):
        anahtar = proje, surum
        if anahtar not in self.kelimeler:
            goruntu = self.goruntu if surum == self.goruntu.surum else Goruntu(self.goruntu.vault, surum)
            try:
                sayi = sum(b["kelime"] for b in YazimProjesi(goruntu, proje).bolumler())
            except Hata as hata:
                if hata.durum not in (413, 422):
                    raise
                sayi = 0
            self.kelimeler[anahtar] = sayi
        return self.kelimeler[anahtar]
