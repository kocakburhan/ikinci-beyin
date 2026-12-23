from datetime import date, datetime, time, timedelta

from beyin.kartlar.zamanlama import ISTANBUL, simdi_utc

GUN = timedelta(days=1)
OTURUM_SINIRI = 12 * 60 * 60


def simdi():
    return simdi_utc().astimezone(ISTANBUL)


def gunler(baslangic, bitis):
    for fark in range((bitis - baslangic).days + 1):
        yield baslangic + timedelta(days=fark)


def hafta_basi(gun):
    return gun - timedelta(days=gun.weekday())


def an(gun, saat="00:00"):
    return datetime.combine(gun, time.fromisoformat(saat), ISTANBUL)


def zaman_damgasi(gun):
    return int(an(gun).timestamp())


def yerel_gun(zaman):
    return datetime.fromtimestamp(zaman, ISTANBUL).date()


def tekrar_var(oge, gun):
    ilk = date.fromisoformat(oge["tarih"])
    if gun < ilk or (oge["son"] and gun.isoformat() > oge["son"]) or gun.isoformat() in oge["istisna"]:
        return False
    tekrar = oge["tekrar"]
    if tekrar == "aylik":
        return gun.day == ilk.day
    if tekrar is None:
        return gun == ilk
    aralik = {"gunluk": 1, "haftalik": 7, "iki-haftalik": 14}[tekrar]
    return (gun - ilk).days % aralik == 0


def etkinlik_saatleri(oge, gun):
    baslangic = an(gun, oge["baslangic"])
    if oge["bitis"] is None:
        return baslangic, baslangic + timedelta(hours=1)
    bitis = an(gun, oge["bitis"])
    return baslangic, bitis + GUN if bitis < baslangic else bitis


def etkinlik_ornekleri(ogeler, baslangic, bitis):
    sonuc = []
    onceki = baslangic - GUN if baslangic > date.min else baslangic
    for oge in ogeler:
        for gun in gunler(onceki, bitis):
            if not tekrar_var(oge, gun):
                continue
            if gun < baslangic and (
                not oge["baslangic"] or etkinlik_saatleri(oge, gun)[1] <= an(baslangic)
            ):
                continue
            sonuc.append(dict(oge, tekrar_gunu=gun.isoformat()))
    return sorted(sonuc, key=lambda oge: (oge["tekrar_gunu"], oge["baslangic"] or "", oge["id"]))


def sessiz_mi(saat, baslangic, bitis):
    if baslangic <= bitis:
        return baslangic <= saat < bitis
    return saat >= baslangic or saat < bitis
