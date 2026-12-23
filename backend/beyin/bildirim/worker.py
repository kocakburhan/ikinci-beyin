import json
import logging
import os
from datetime import datetime
from threading import Event, Thread
from time import time
from types import SimpleNamespace

from cryptography.hazmat.primitives.asymmetric import ec
from pywebpush import WebPushException, webpush
from requests import RequestException, Session

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.gunluk import kaydet
from beyin.isler import calistirici
from beyin.kartlar.api import kartlar_ozet
from beyin.kartlar.zamanlama import ISTANBUL, simdi_utc
from beyin.takvim.zaman import sessiz_mi
from beyin.vault import Vault

from . import israr
from .olaylar import atlas_bildirimi
from .vapid import acik_anahtar, anahtar_coz, endpoint_gecerli

METINLER = {
    "degisiklik": "Onay bekleyen bir değişiklik var.",
    "kaynak": "Bir kaynak işlendi.",
    "tekrar": "Bugünkü tekrarların hazır.",
    "sinav": "Sınav değerlendirildi.",
    "takvim": "Takviminde bir hatırlatma var.",
    "atlas": "Tarih Atlası’nda yanıtını bekleyen sorular var.",
    "bilgi": "Eksik bir bilgin var.",
}


class PushOturumu(Session):
    def post(self, url, **kwargs):
        if not endpoint_gecerli(url):
            raise ValueError("Geçersiz bildirim adresi.")
        return super().post(url, allow_redirects=False, **kwargs)


def gonderilecek_al(vt, zaman):
    with vt.baglan(yaz=True) as db:
        db.execute("DELETE FROM bildirim_abonelik WHERE bitis <= ?", (zaman,))
        db.execute("""
            DELETE FROM bildirim_gonderim
            WHERE bitis <= ? OR (deneme >= 5 AND sonraki_deneme <= ?)
        """, (zaman, zaman))
        sessiz = db.execute("SELECT sessiz_baslangic, sessiz_bitis FROM takvim_ayari").fetchone()
        saat = datetime.fromtimestamp(zaman, ISTANBUL).strftime("%H:%M")
        sessiz_disinda_gonder = not sessiz_mi(saat, *sessiz)
        return db.execute("""
            UPDATE bildirim_gonderim SET deneme = deneme + 1, sonraki_deneme = ?
            WHERE id = (
                SELECT g.id FROM bildirim_gonderim g JOIN bildirim_abonelik a ON a.id = g.abonelik_id
                JOIN oturum o ON o.cihaz_id = a.cihaz_id
                WHERE g.sonraki_deneme <= ? AND o.bitis > ?
                  AND (g.tur NOT IN ('takvim', 'tekrar', 'bilgi') OR ?)
                ORDER BY g.sonraki_deneme, g.id LIMIT 1
            )
            RETURNING *
        """, (zaman + 120, zaman, zaman, sessiz_disinda_gonder)).fetchone()


def _ilet(abonelik, tur, hedef, metin, ttl, ozel, iletisim, oturum, *, veri=None):
    yuk = {}
    if veri:
        ek = json.loads(veri) if isinstance(veri, str) else veri
        if isinstance(ek, dict):
            yuk.update(ek)
    yuk.update({"tur": tur, "metin": metin or METINLER[tur], "hedef": hedef})
    try:
        cevap = webpush(
            {"endpoint": abonelik["endpoint"], "keys": {"p256dh": abonelik["p256dh"], "auth": abonelik["auth"]}},
            data=json.dumps(yuk, ensure_ascii=False),
            vapid_private_key=ozel,
            vapid_claims={"sub": iletisim},
            ttl=ttl,
            timeout=8,
            requests_session=oturum,
        )
        durum = cevap.status_code
    except WebPushException as hata:
        durum = hata.response.status_code if hata.response is not None else 400
    except RequestException:
        durum = 503
    except ValueError:
        durum = 400

    return durum


def atlas_gonder(vt, vault, ozel, iletisim, oturum):
    if os.getenv("BEYIN_ATLAS_YAYINDA", "").lower() not in ("1", "true"):
        return
    # İndeksleyicinin eski bildirildi değerini geri yazmasını önle.
    with vault.kilit(), vt.baglan(yaz=True) as db:
        zaman = int(time())
        bildirim = atlas_bildirimi(db, zaman)
    if not bildirim:
        return
    aboneler, hedef, idler = bildirim
    iletildi = False
    for a in aboneler:
        durum = _ilet(a, "atlas", hedef, None, 86400, ozel, iletisim, oturum)
        if 200 <= durum < 300:
            iletildi = True
        elif durum in (404, 410):
            with vt.baglan(yaz=True) as db:
                db.execute("DELETE FROM bildirim_abonelik WHERE id=? AND endpoint=?", (a["id"], a["endpoint"]))
        else:
            kaydet(logging.WARNING, "atlas_bildirimi_gonderilemedi", durum=durum)
    if not iletildi:
        with vault.kilit(), vt.baglan(yaz=True) as db:
            db.executemany("UPDATE atlas_soru SET bildirildi=NULL WHERE id=? AND bildirildi=?",
                           ((id, zaman) for id in idler))


def siradakini_gonder(vt, ozel, iletisim, oturum) -> bool:
    zaman = int(time())
    gonderim = gonderilecek_al(vt, zaman)
    if gonderim is None:
        return False
    with vt.baglan() as db:
        abonelik = db.execute("""
            SELECT a.endpoint, a.p256dh, a.auth FROM bildirim_abonelik a
            JOIN bildirim_gonderim g ON g.abonelik_id = a.id
            WHERE g.id = ? AND g.deneme = ?
        """, (gonderim["id"], gonderim["deneme"])).fetchone()
    if abonelik is None:
        return True

    tur = gonderim["tur"]
    durum = _ilet(abonelik, tur, gonderim["hedef"], gonderim["metin"],
                  max(1, gonderim["bitis"] - zaman), ozel, iletisim, oturum, veri=gonderim["veri"])

    with vt.baglan(yaz=True) as db:
        if durum in (404, 410):
            db.execute("DELETE FROM bildirim_abonelik WHERE id = ?", (gonderim["abonelik_id"],))
        elif (durum == 429 or durum >= 500) and gonderim["deneme"] < 5:
            sonraki = int(time()) + 60 * 2 ** (gonderim["deneme"] - 1)
            db.execute("""
                UPDATE bildirim_gonderim SET sonraki_deneme = ? WHERE id = ? AND deneme = ?
            """, (sonraki, gonderim["id"], gonderim["deneme"]))
        else:
            db.execute("DELETE FROM bildirim_gonderim WHERE id = ? AND deneme = ?",
                       (gonderim["id"], gonderim["deneme"]))
            if not 200 <= durum < 300:
                kaydet(logging.WARNING, "bildirim_gonderilemedi", durum=durum)
    return True


def _dongu(ayarlar, ozel, dur):
    vt = Veritabani(ayarlar.db_yolu)
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    # Özetin kart seçimi, yeni kart kotası ve gün sınırı API ile aynı kalır.
    istek = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(vt=vt, vault=vault, ayarlar=ayarlar)))

    def kart_sayisi():
        ozet = kartlar_ozet(istek, None)
        return ozet["yeni"] + ozet["vade"]

    with PushOturumu() as oturum:
        son_kontrol = -1
        while not dur.is_set():
            zaman = simdi_utc()
            dakika = int(zaman.timestamp()) // 60
            if dakika != son_kontrol:
                try:
                    israr.kontrol_et(vt, vault, zaman, kart_sayisi)
                    atlas_gonder(vt, vault, ozel, ayarlar.vapid_iletisim or ayarlar.origin, oturum)
                    son_kontrol = dakika
                except Exception as hata:
                    kaydet(logging.WARNING, "israr_bildirimi_hatasi", istisna=type(hata).__name__)
            try:
                if siradakini_gonder(vt, ozel, ayarlar.vapid_iletisim or ayarlar.origin, oturum):
                    continue
            except Exception as hata:
                kaydet(logging.WARNING, "bildirim_worker_hatasi", istisna=type(hata).__name__)
            dur.wait(5)


def main():
    ayarlar = Ayarlar()
    ozel = ayarlar.vapid_ozel_anahtar.get_secret_value()
    if not (ozel or ayarlar.vapid_acik_anahtar):
        calistirici.main()
        return
    try:
        ham = anahtar_coz(ozel, 32)
        anahtar = ec.derive_private_key(int.from_bytes(ham, "big"), ec.SECP256R1())
        if acik_anahtar(anahtar) != ayarlar.vapid_acik_anahtar:
            raise ValueError
    except ValueError:
        kaydet(logging.ERROR, "bildirim_anahtarlari_gecersiz")
        calistirici.main()
        return

    Veritabani(ayarlar.db_yolu).gocleri_uygula()
    dur = Event()
    bildirim = Thread(target=_dongu, args=(ayarlar, ozel, dur), daemon=True)
    bildirim.start()
    try:
        calistirici.main()
    finally:
        dur.set()
        bildirim.join(timeout=10)


if __name__ == "__main__":
    main()
