"""Dakikalık takvim işleri. Aynı kontrol birden çok kez güvenle çalıştırılabilir."""

import logging
from datetime import date

from beyin.bildirim.olaylar import kuyruga_al
from beyin.gunluk import kaydet
from beyin.yazim.depo import Goruntu

from . import calisma, hatirlatma, zaman
from .depo import TakvimDeposu
from .gorunum import TakvimGorunumu, ayarlar, gecikmis
from .kaynaklar import TakvimKaynaklari

HEDEF = "/takvim"
BUGUN_HEDEFI = "/takvim?gorunum=bugun"
AYLAR = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz",
         "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")


def _ilk_kayit(db, anahtar):
    return db.execute("INSERT OR IGNORE INTO takvim_bildirimi VALUES (?)", (anahtar,)).rowcount == 1


def _bildirim(db, anahtar, metin, saniye, adres=HEDEF, *, bitis=None):
    if _ilk_kayit(db, anahtar):
        kuyruga_al(db, "takvim", adres, saniye, metin=metin, bitis=bitis)


def _davet(db, anahtar, tur, baslik, metin, mesaj, saniye, gonder):
    if _ilk_kayit(db, anahtar):
        db.execute("""
            INSERT INTO takvim_daveti (tur, baslik, metin, hedef_mesaj, olusturuldu)
            VALUES (?, ?, ?, ?, ?)
        """, (tur, baslik, metin, mesaj, saniye))
        if gonder:
            kuyruga_al(db, "takvim", BUGUN_HEDEFI, saniye, metin=metin)


def _duzenli_davetler(db, ayar, gun, dakika, saniye, gonder):
    if dakika != ayar["haftalik_davet_saati"]:
        return
    if gun.weekday() == 6 and ayar["haftalik_davet"]:
        yil, hafta, _ = gun.isocalendar()
        _davet(db, f"haftalik:{yil}-W{hafta:02}", "haftalik", "Haftalık plan",
               "Geçen haftayı değerlendirip önümüzdeki haftayı planlayalım mı?",
               "Geçen haftayı özetleyip bu haftayı birlikte planlayalım. Önce önceliklerimi sor.", saniye, gonder)
    if gun.day == 1 and ayar["aylik_davet"]:
        _davet(db, f"aylik:{gun:%Y-%m}", "aylik", "Aylık hedefler",
               "Bu ayın hedeflerini birlikte belirleyelim mi?",
               "Bu ayın hedeflerini birlikte belirleyelim. Önce bana sor.", saniye, gonder)


def _sinav_davetleri(db, kaynaklar, gun, saniye, gonder):
    for oge in kaynaklar.sinavlar:
        if oge["tarih"] <= gun.isoformat():
            continue
        tarih = date.fromisoformat(oge["tarih"])
        ders, tur = oge["ders_adi"], oge["sinav_turu"]
        kalan = (tarih - gun).days
        ekler = {"vize": ("vizesi", "vizesine"), "final": ("finali", "finaline")}
        sinav, sinav_yonelme = ekler.get(tur, (f"{tur} sınavı", f"{tur} sınavına"))
        anahtar = f"sinav:{oge['proje']}:{tur}:{oge['tarih']}"
        _davet(db, anahtar, "sinav", oge["baslik"],
               f"{ders} {sinav_yonelme} {kalan} gün var. Çalışma planı çıkarayım mı?",
               f"{ders} {sinav} ({tarih.day} {AYLAR[tarih.month - 1]}) için çalışma planı çıkar; "
               "önce bana kaç saat ayırabileceğimi ve zayıf konularımı sor.", saniye, gonder)


def _gunluk_bildirimler(db, ayar, takvim, dakika):
    gun, saniye = takvim.bugun, takvim.simdi
    tarih = gun.isoformat()
    bugunun_gorevleri = [g for g in takvim.gorevler if g["gun"] == tarih and g["durum"] == "acik"]
    sabah = ayar["sabah_saati"]
    if zaman.sessiz_mi(sabah, ayar["sessiz_baslangic"], ayar["sessiz_bitis"]):
        sabah = ayar["sessiz_bitis"]
    anahtar = f"sabah:{tarih}"
    if ayar["sabah_ozeti"] and dakika >= sabah and not _isaretli(db, anahtar):
        etkinlik = sum(not e["oneri"] for e in takvim.etkinlikler(gun, gun))
        gorev = sum(not g["oneri"] for g in bugunun_gorevleri)
        kart = takvim.kaynaklar.kart_yuku[gun]
        geciken = sum(not g["oneri"] and gecikmis(g, tarih) for g in takvim.gorevler)
        metin = f"Bugün {etkinlik} etkinlik, {gorev} görev, {kart} kart."
        if geciken:
            metin += f" · {geciken} geciken"
        _bildirim(db, anahtar, metin, saniye, bitis=zaman.zaman_damgasi(gun + zaman.GUN))

    kalan = sum(not g["oneri"] for g in bugunun_gorevleri)
    if ayar["aksam_notu"] and dakika == ayar["aksam_saati"] and kalan:
        _bildirim(db, f"aksam:{tarih}", f"Bugün için {kalan} görev kaldı. Yarına taşıyalım mı?",
                  saniye, BUGUN_HEDEFI, bitis=zaman.zaman_damgasi(gun + zaman.GUN))


def _hatirlatmalar(db, ayar, takvim):
    simdi_sn = takvim.simdi
    for aday in hatirlatma.adaylar(takvim, ayar, simdi_sn - 599, simdi_sn):
        if aday["dk"] > 0:
            if aday["baslangic"] <= simdi_sn:
                continue
            bitis = aday["baslangic"]
        else:
            if simdi_sn >= aday["baslangic"] + 60:
                continue
            bitis = aday["baslangic"] + 300
        tekil = f"hatirlat:{aday['anahtar']}:{aday['dk']}"
        if _ilk_kayit(db, tekil):
            kuyruga_al(
                db, "takvim",
                hatirlatma.hedef_adresi(aday["tur"], aday["id"], aday["gun"], tekrarli=aday["tekrarli"]),
                simdi_sn,
                metin=hatirlatma.bildirim_metni(aday["saat"], aday["dk"]),
                bitis=bitis,
                veri=hatirlatma.bildirim_verisi(aday["anahtar"], aday["baslik"], aday["zaman"]),
            )

    ertelenenler = db.execute(
        "SELECT anahtar, tur, oge_id, gun, saat, zaman FROM takvim_erteleme WHERE zaman <= ? ORDER BY zaman, anahtar",
        (simdi_sn,),
    ).fetchall()
    for satir in ertelenenler:
        oge = hatirlatma.ornegi_bul(takvim, satir["tur"], satir["oge_id"], satir["gun"], satir["saat"])
        bitis = satir["zaman"] + 1800
        if oge is not None and bitis > simdi_sn:
            kuyruga_al(
                db, "takvim",
                hatirlatma.hedef_adresi(satir["tur"], satir["oge_id"], satir["gun"], tekrarli=oge["tekrarli"]),
                simdi_sn,
                metin=hatirlatma.bildirim_metni(satir["saat"], 0, ertelendi=True),
                bitis=bitis,
                veri=hatirlatma.bildirim_verisi(satir["anahtar"], oge["baslik"], satir["zaman"]),
            )
        db.execute("DELETE FROM takvim_erteleme WHERE anahtar = ?", (satir["anahtar"],))


def _isaretli(db, anahtar):
    return db.execute("SELECT 1 FROM takvim_bildirimi WHERE anahtar = ?", (anahtar,)).fetchone() is not None


def _arsivi_tasi(vt, vault, bugun):
    anahtar = f"arsiv:{bugun.isoformat()}"
    with vt.baglan() as db:
        if _isaretli(db, anahtar):
            return
    try:
        with vault.kilit(bekle=False):
            with vt.baglan() as db:
                if _isaretli(db, anahtar):
                    return
            depo = TakvimDeposu(vault)
            depo.kaydet(depo.arsivle(bugun), "Eski görevler arşivlendi")
            with vt.baglan(yaz=True) as db:
                _ilk_kayit(db, anahtar)
    except BlockingIOError:
        # Bir sohbet turu veya kullanıcı yazması sürerken sonraki dakikada yeniden dene.
        pass


def kontrol_et(vt, vault, simdi):
    simdi = simdi.astimezone(zaman.ISTANBUL)
    dakika, saniye = simdi.strftime("%H:%M"), int(simdi.timestamp())
    with vt.baglan(yaz=True) as db:
        calisma.zaman_asimini_kapat(db, saniye)
        ayar = ayarlar(db)
        sessiz = zaman.sessiz_mi(dakika, ayar["sessiz_baslangic"], ayar["sessiz_bitis"])
        tercih = db.execute("SELECT takvim FROM bildirim_tercih WHERE id = 1").fetchone()[0]
        gonder = not sessiz and bool(tercih)
        _duzenli_davetler(db, ayar, simdi.date(), dakika, saniye, gonder)
        takvim = None
        if gonder:
            takvim = TakvimGorunumu(TakvimDeposu(vault, arsiv_dahil=False), db, simdi)
            _gunluk_bildirimler(db, ayar, takvim, dakika)
            _hatirlatmalar(db, ayar, takvim)
        if ayar["sinav_daveti"]:
            kaynaklar = takvim.kaynaklar if takvim else TakvimKaynaklari(Goruntu(vault), db, simdi)
            _sinav_davetleri(db, kaynaklar, simdi.date(), saniye, gonder)
    _arsivi_tasi(vt, vault, simdi.date())


def dongu(vt, vault, dur):
    son_dakika = None
    while not dur.is_set():
        simdi = zaman.simdi()
        dakika = int(simdi.timestamp()) // 60
        if dakika != son_dakika:
            try:
                kontrol_et(vt, vault, simdi)
                son_dakika = dakika
            except Exception as hata:
                kaydet(logging.WARNING, "takvim_worker_hatasi", istisna=type(hata).__name__)
        dur.wait(5)
