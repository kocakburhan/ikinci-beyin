from collections import Counter
from datetime import date
from functools import cached_property

from . import calisma
from .bicim import DOSYALAR
from .kaynaklar import TakvimKaynaklari
from .zaman import GUN, an, etkinlik_ornekleri, etkinlik_saatleri, gunler, hafta_basi


def gecikmis(oge, bugun):
    return oge["durum"] == "acik" and any(
        oge[alan] and oge[alan] < bugun for alan in ("gun", "son_gun")
    )


def gorev_sirasi(oge):
    return (oge["gun"] or oge["son_gun"] or "9999-99-99", oge["saat"] or "24:00", oge["id"])


def oneri_mi(oge):
    return bool(oge["oneri"] or oge.get("oneri_gun") or oge.get("oneri_saat"))


def davetler(db):
    return [dict(satir) for satir in db.execute("""
        SELECT id, tur, baslik, metin, hedef_mesaj, olusturuldu
        FROM takvim_daveti WHERE kapandi IS NULL ORDER BY olusturuldu DESC, id DESC
    """)]


def ayarlar(db):
    veri = dict(db.execute("SELECT * FROM takvim_ayari WHERE id = 1").fetchone())
    del veri["id"]
    for ad in ("sabah_ozeti", "aksam_notu", "haftalik_davet", "aylik_davet", "sinav_daveti"):
        veri[ad] = bool(veri[ad])
    return veri


class TakvimGorunumu:
    def __init__(self, depo, db, zaman):
        self.depo, self.db = depo, db
        self.zaman = zaman
        self.bugun = zaman.date()
        self.simdi = int(zaman.timestamp())
        self.kaynaklar = TakvimKaynaklari(depo.goruntu, db, zaman)

    @cached_property
    def gorevler(self):
        return sorted(self.depo.gorevler().values(), key=gorev_sirasi)

    @cached_property
    def gorev_sureleri(self):
        return calisma.gorev_sureleri(self.db, self.simdi)

    def gorev(self, oge):
        return dict(oge, calisilan_dk=self.gorev_sureleri.get(oge["id"], 0))

    def hedef(self, oge):
        olcu, hedef = oge["olcu"], oge["hedef_deger"]
        bas, son, proje = oge["baslangic"], oge["bitis"], oge["proje"]
        if olcu == "gorev":
            bagli = [g for g in self.gorevler if g["hedef"] == oge["id"] and g["durum"] != "iptal"]
            ilerleme = sum(g["durum"] == "tamam" for g in bagli)
            payda = len(bagli)
        elif olcu == "kelime":
            ilerleme = self.kaynaklar.kelime_farki(proje, date.fromisoformat(bas))
            payda = hedef
        elif olcu == "kart":
            ilerleme = self.db.execute("""
                SELECT COUNT(*) FROM kart_tekrar_gunlugu
                WHERE yerel_gun BETWEEN ? AND ? AND (? IS NULL OR proje_id = ?)
            """, (bas, son, proje, proje)).fetchone()[0]
            payda = hedef
        elif olcu == "sure":
            sureler = calisma.gunluk_sureler(self.db, self.simdi, date.fromisoformat(bas), date.fromisoformat(son))
            ilerleme = sum(s for (_, pid), s in sureler.items() if proje is None or pid == proje) // 60
            payda = hedef
        else:
            ilerleme, payda = oge["ilerleme"] or 0, hedef
        oran = min(1, max(0, ilerleme / payda)) if payda else 0
        return dict(oge, ilerleme=ilerleme, oran=oran)

    def etkinlikler(self, baslangic, bitis):
        return etkinlik_ornekleri(self.depo.belge("etkinlik").ogeler.values(), baslangic, bitis)

    def gun_ozetleri(self, baslangic, bitis, etkinlikler, sureler):
        planlanan = Counter()
        for oge in self.gorevler:
            if oge["gun"] and oge["sure"] and oge["durum"] != "iptal":
                planlanan[oge["gun"]] += oge["sure"]
        for oge in etkinlikler:
            if not oge["baslangic"]:
                continue
            gun = date.fromisoformat(oge["tekrar_gunu"])
            bas, son = etkinlik_saatleri(oge, gun)
            sinir = an(gun + GUN)
            planlanan[gun.isoformat()] += int((min(son, sinir) - bas).total_seconds()) // 60
            if son > sinir:
                planlanan[(gun + GUN).isoformat()] += int((son - sinir).total_seconds()) // 60
        calisilan = Counter()
        for (gun, _), saniye in sureler.items():
            calisilan[gun] += saniye
        return [
            dict(gun=gun.isoformat(), planlanan_dk=planlanan[gun.isoformat()], calisilan_dk=calisilan[gun] // 60,
                 tekrar_karti=self.kaynaklar.kart_yuku[gun] if 0 <= (gun - self.bugun).days <= 30 else None)
            for gun in gunler(baslangic, bitis)
        ]

    def aralik(self, baslangic, bitis):
        bas, son = baslangic.isoformat(), bitis.isoformat()
        etkinlikler = self.etkinlikler(baslangic, bitis)
        sureler = calisma.gunluk_sureler(self.db, self.simdi, baslangic, bitis)
        return dict(
            baslangic=bas, bitis=son, bugun=self.bugun.isoformat(), etkinlikler=etkinlikler,
            gorevler=[self.gorev(g) for g in self.gorevler if g["durum"] == "acik" or araliktaki_gorev(g, bas, son)],
            hedefler=[self.hedef(h) for h in self.depo.belge("hedef").ogeler.values()
                      if h["durum"] == "acik" or (h["baslangic"] <= son and h["bitis"] >= bas)],
            kendiliginden=self.kaynaklar.tarihler(bas, son),
            gunler=self.gun_ozetleri(baslangic, bitis, etkinlikler, sureler),
            oneri_sayisi=sum(oneri_mi(oge) for tur in DOSYALAR for oge in self.depo.belge(tur).ogeler.values()),
            uyarilar=self.depo.uyarilar(),
        )

    def bugun_ozeti(self):
        bugun = self.bugun
        gun = bugun.isoformat()
        etkinlikler = self.etkinlikler(bugun, bugun)
        sureler = calisma.gunluk_sureler(self.db, self.simdi, bugun, bugun)
        return dict(
            bugun=gun, etkinlikler=etkinlikler,
            gorevler=[self.gorev(g) for g in self.gorevler if g["gun"] == gun or gecikmis(g, gun)],
            hedefler=[self.hedef(h) for h in self.depo.belge("hedef").ogeler.values()
                      if h["durum"] == "acik" and h["baslangic"] <= gun <= h["bitis"]],
            kendiliginden=self.kaynaklar.tarihler(gun, (bugun + 7 * GUN).isoformat()),
            gun=self.gun_ozetleri(bugun, bugun, etkinlikler, sureler)[0],
            aktif_oturum=calisma.aktif(self.db, self.simdi, self.depo.gorevler()),
            davetler=davetler(self.db),
        )

    def hafta_ozeti(self, gun):
        ilk = hafta_basi(gun)
        son = ilk + 6 * GUN
        bas, bitis = ilk.isoformat(), son.isoformat()
        sureler = calisma.gunluk_sureler(self.db, self.simdi, ilk, son)
        ozetler = self.gun_ozetleri(ilk, son, self.etkinlikler(ilk, son), sureler)
        proje_sureleri = Counter()
        for (_, proje), saniye in sureler.items():
            proje_sureleri[proje] += saniye
        aciklar = [g for g in self.gorevler if g["durum"] == "acik" and araliktaki_gorev(g, bas, bitis)]
        return dict(
            baslangic=bas, bitis=bitis, gunler=ozetler,
            planlanan_dk=sum(g["planlanan_dk"] for g in ozetler),
            calisilan_dk=sum(sureler.values()) // 60,
            tamamlanan_gorev=sum(g["durum"] == "tamam" and bas <= (g["tamamlandi"] or g["gun"] or "") <= bitis
                                 for g in self.gorevler),
            acik_gorev=len(aciklar),
            gecikmis_gorev=sum(gecikmis(g, self.bugun.isoformat()) for g in aciklar),
            projeye_gore=[dict(proje=p, calisilan_dk=s // 60)
                         for p, s in sorted(proje_sureleri.items(), key=lambda kayit: (-kayit[1], kayit[0] or ""))],
        )


def araliktaki_gorev(oge, bas, son):
    return any(bas <= (oge[alan] or "") <= son for alan in ("gun", "son_gun", "tamamlandi"))
