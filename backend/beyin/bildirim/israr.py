"""Israrlı tekrar ve eksik bilgi bildirimlerinin vakit hesabı.

Vakit fonksiyonları saati parametre olarak alır; veritabanına ve duvar
saatine yalnızca `kontrol_et` dokunur.
"""

from collections.abc import Callable
from datetime import date, datetime, time, timedelta
from urllib.parse import quote

from beyin.bilgi.api import gorunur_ogeler
from beyin.kartlar.zamanlama import ISTANBUL
from beyin.takvim.zaman import sessiz_mi

from .olaylar import kuyruga_al

TEKRAR_ARALIGI = timedelta(hours=2, minutes=30)
SON_CEVAP_PENCERESI = 45 * 60
GECIKME_DK = 20  # Yoğunluk ya da yeniden başlatma yüzünden kaçan vakit bu süre içinde telafi edilir.


def _yerel(simdi: datetime) -> datetime:
    return simdi.astimezone(ISTANBUL).replace(second=0, microsecond=0)


def _gunun_saati(gun: date, saat: str) -> datetime:
    return datetime.combine(gun, time.fromisoformat(saat), ISTANBUL)


def tekrar_slotlari(anchor_gun: date, tekrar_saati: str, mod: str, yakin_sinav: bool = False):
    """Çıpa günü `tekrar_saati`nde başlayan dizinin vakitleri.

    Dizi gece yarısını aşabilir; her vakit çıpa gününe ve sıradaki
    yerine (0'dan başlayarak) göre tekilleştirilir.
    """
    if mod == "sakin":
        return [_gunun_saati(anchor_gun, tekrar_saati)]
    baslangic_saati = tekrar_saati
    en_fazla = 4
    if yakin_sinav:
        baslangic_saati = min(baslangic_saati, "10:00")
        en_fazla = 6
    baslangic = _gunun_saati(anchor_gun, baslangic_saati)
    return [baslangic + i * TEKRAR_ARALIGI for i in range(en_fazla)]


def tekrar_slotu(simdi: datetime, tekrar_saati: str, mod: str, yakin_sinav: bool = False):
    """`simdi` bir tekrar vaktindeyse (çıpa günü, sıra), değilse None."""
    yerel = _yerel(simdi)
    for gercek_gun in (yerel.date() - timedelta(days=1), yerel.date()):
        for sira, vakit in enumerate(tekrar_slotlari(gercek_gun, tekrar_saati, mod, yakin_sinav)):
            if vakit == yerel:
                return gercek_gun, sira
    return None


def bilgi_slotlari(gun: date, mod: str, en_kucuk_onem: int | None):
    if en_kucuk_onem is None:
        return []
    if mod == "sakin":
        return [_gunun_saati(gun, "15:00")]
    if en_kucuk_onem == 1:
        return [_gunun_saati(gun, saat) for saat in ("11:00", "15:00", "20:00")]
    if en_kucuk_onem == 2:
        return [_gunun_saati(gun, "15:00")]
    return []


def bilgi_slotu(simdi: datetime, mod: str, en_kucuk_onem: int | None) -> int | None:
    yerel = _yerel(simdi)
    for sira, vakit in enumerate(bilgi_slotlari(yerel.date(), mod, en_kucuk_onem)):
        if vakit == yerel:
            return sira
    return None


def _son_vakit(slot, yerel: datetime):
    """Son `GECIKME_DK` dakika içindeki vakit; tekilleştirme çağıranındır."""
    for dakika in range(GECIKME_DK):
        bulunan = slot(yerel - timedelta(minutes=dakika))
        if bulunan is not None:
            return bulunan
    return None


def tekrar_metni(sira: int, gun: date, kart_sayisi: int, sinav=None, zayif_konu=None) -> str:
    kart_cumleleri = (
        f"Bugün çalışabileceğin {kart_sayisi} kartın hazır.",
        f"{kart_sayisi} tekrar kartın seni bekliyor.",
        f"Tekrar için {kart_sayisi} kart hazır.",
        f"Çalışma sırası geldi: {kart_sayisi} kartın var.",
        f"{kart_sayisi} kartla kısa bir tekrar yapalım.",
        f"Bugünün tekrarında {kart_sayisi} kart var.",
    )
    cumleler = [kart_cumleleri[(gun.toordinal() + sira) % len(kart_cumleleri)]]
    if sinav:
        kalan = sinav["kalan_gun"]
        if kalan == 0:
            cumleler.append(f"{sinav['ders']} sınavı bugün.")
        elif kalan == 1:
            cumleler.append(f"{sinav['ders']} sınavına 1 gün kaldı.")
        else:
            cumleler.append(f"{sinav['ders']} sınavına {kalan} gün kaldı.")
    if zayif_konu:
        cumleler.append(f"Önce {zayif_konu} konusuna bakabilirsin.")
    return " ".join(cumleler)


def bilgi_metni(oge, sira: int = 0, toplam: int = 1) -> str:
    acilislar = (
        "Eksik bilgini tamamlayalım:",
        "Küçük bir eksiğin var:",
        "Bunu bilirsen her şey daha kolay ilerler:",
    )
    baslik = oge["baslik"]
    if oge.get("proje_adi"):
        baslik = f"{oge['proje_adi']}: {baslik}"
    metin = f"{acilislar[sira % len(acilislar)]} {baslik}. {oge['neden']}"
    if toplam > 1:
        metin += f" Toplam {toplam} eksik bilgin var."
    return metin


def _en_yakin_sinav(db, vault, yerel: datetime):
    from beyin.takvim.kaynaklar import TakvimKaynaklari
    from beyin.yazim.depo import Goruntu

    bugun = yerel.date()
    adaylar = []
    for giris in TakvimKaynaklari(Goruntu(vault), db, yerel).sinavlar:
        try:
            tarih = date.fromisoformat(giris["tarih"])
        except (KeyError, TypeError, ValueError):
            continue
        if tarih >= bugun:
            adaylar.append((tarih, giris["proje"], giris))
    if not adaylar:
        return None
    adaylar.sort(key=lambda kayit: (kayit[0], kayit[1]))
    tarih, proje_id, giris = adaylar[0]
    return {
        "proje_id": proje_id,
        "ders": giris["ders_adi"],
        "tur": giris["sinav_turu"],
        "tarih": tarih.isoformat(),
        "kalan_gun": (tarih - bugun).days,
    }


def _zayif_konu_metni(vt, vault, proje_id) -> str | None:
    try:
        from beyin.sinav.zayif import listele

        kayitlar = listele(vt, vault, proje_id)
    except Exception:  # noqa: BLE001
        return None
    if not kayitlar:
        return None
    return kayitlar[0].get("baslik") or kayitlar[0].get("konu")


def kontrol_et(vt, vault, simdi: datetime, kart_sayisi) -> None:
    yerel = _yerel(simdi)
    simdi_ts = int(simdi.timestamp())
    with vt.baglan() as db:
        tercih = db.execute(
            "SELECT tekrar, bilgi, israr, tekrar_saati FROM bildirim_tercih WHERE id = 1"
        ).fetchone()
        sessiz = db.execute(
            "SELECT sessiz_baslangic, sessiz_bitis FROM takvim_ayari WHERE id = 1"
        ).fetchone()
    if tercih is None or sessiz is None:
        return
    if sessiz_mi(yerel.strftime("%H:%M"), sessiz[0], sessiz[1]):
        return
    tekrar_acik, bilgi_acik, mod, tekrar_saati = (
        bool(tercih[0]), bool(tercih[1]), tercih[2], tercih[3],
    )

    olasi_slotlar = {
        slot for yakin in (False, True)
        if (slot := _son_vakit(
            lambda an, yakin=yakin: tekrar_slotu(an, tekrar_saati, mod, yakin_sinav=yakin), yerel,
        )) is not None
    } if tekrar_acik else set()
    tekrar_aday = bool(olasi_slotlar)
    bilgi_aday = bilgi_acik and _son_vakit(lambda an: bilgi_slotu(an, "israrli", 1), yerel) is not None
    if not tekrar_aday and not bilgi_aday:
        return

    bekleyenler = []

    if tekrar_aday:
        olasi_anahtarlar = [
            f"tekrar:{gun.isoformat()}:{sira}" for gun, sira in olasi_slotlar
        ]
        zaten_var = False
        if olasi_anahtarlar:
            with vt.baglan() as db:
                bulunan = {
                    satir[0] for satir in db.execute(
                        "SELECT anahtar FROM israr_kaydi WHERE anahtar IN "
                        f"({','.join('?' * len(olasi_anahtarlar))})",
                        olasi_anahtarlar,
                    )
                }
            zaten_var = bulunan == set(olasi_anahtarlar)
        if not zaten_var:
            with vt.baglan() as db:
                sinav = _en_yakin_sinav(db, vault, yerel)
            yakin = bool(sinav and sinav["kalan_gun"] <= 7)
            slot = _son_vakit(
                lambda an: tekrar_slotu(an, tekrar_saati, mod, yakin_sinav=yakin), yerel,
            )
            if slot is not None:
                anchor_gun, sira = slot
                adet = kart_sayisi() if callable(kart_sayisi) else kart_sayisi
                adet = int(adet or 0)
                if adet > 0:
                    with vt.baglan() as db:
                        son_cevap = db.execute(
                            "SELECT MAX(zaman) FROM kart_tekrar_gunlugu"
                        ).fetchone()[0]
                    if son_cevap is None or son_cevap <= simdi_ts - SON_CEVAP_PENCERESI:
                        zayif = _zayif_konu_metni(vt, vault, sinav["proje_id"] if sinav else None)
                        metin = tekrar_metni(sira, anchor_gun, adet, sinav=sinav, zayif_konu=zayif)
                        bekleyenler.append((
                            "tekrar", f"tekrar:{anchor_gun.isoformat()}:{sira}", "/tekrar",
                            metin, simdi_ts + 3600,
                        ))
                    else:
                        # Az önce çalışmış; bu vakit gecikmeli olarak da gönderilmez.
                        with vt.baglan(yaz=True) as db:
                            db.execute(
                                "INSERT OR IGNORE INTO israr_kaydi (anahtar, zaman) VALUES (?, ?)",
                                (f"tekrar:{anchor_gun.isoformat()}:{sira}", simdi_ts),
                            )

    if bilgi_aday:
        with vt.baglan() as db:
            ogeler = gorunur_ogeler(db, vault, yerel)
        if ogeler:
            en_kucuk_onem = min(oge["onem"] for oge in ogeler)
            sira = _son_vakit(lambda an: bilgi_slotu(an, mod, en_kucuk_onem), yerel)
            if sira is not None:
                oge = ogeler[0]
                hedef = "/?bilgi=" + quote(oge["anahtar"], safe="")
                yarin = datetime.combine(
                    yerel.date() + timedelta(days=1), time.min, ISTANBUL
                )
                bekleyenler.append((
                    "bilgi", f"bilgi:{yerel.date().isoformat()}:{sira}", hedef,
                    bilgi_metni(oge, sira, toplam=len(ogeler)), int(yarin.timestamp()),
                ))

    if not bekleyenler:
        return
    with vt.baglan(yaz=True) as db:
        for tur, anahtar, hedef, metin, bitis in bekleyenler:
            if db.execute(
                "INSERT OR IGNORE INTO israr_kaydi (anahtar, zaman) VALUES (?, ?)",
                (anahtar, simdi_ts),
            ).rowcount:
                kuyruga_al(db, tur, hedef, simdi_ts, metin=metin, bitis=bitis)
