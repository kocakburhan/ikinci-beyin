import argparse
import importlib
import logging
import signal
import sqlite3
from collections.abc import Callable
from threading import Event, Thread

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.gunluk import kaydet
from beyin.isler import CALISTIRAN_KAYDI, ISLEYICILER, IsErtelendi, IsKuyrugu
from beyin.isler.oncelik import HIZLI_SERIT
from beyin.wiki.bakim import zamanlamayi_kur
from beyin.zamanlayici import vadesi_gelenleri_ekle


class IsSuresiDoldu(Exception):
    pass


def calistir(kuyruk: IsKuyrugu, is_: dict) -> None:
    id, deneme = is_["id"], is_["deneme"]
    dur = Event()

    def kira_yenile():
        while not dur.wait(kuyruk.kira_suresi / 3):
            try:
                if not kuyruk.yenile(id, deneme):
                    return
            except sqlite3.Error:
                kaydet(logging.WARNING, "is_suresi_yenilenemedi", is_id=id)

    def ilerleme(yuzde: int, metin: str | None = None):
        if not kuyruk.ilerleme(id, deneme, yuzde, metin):
            raise IsSuresiDoldu

    fonksiyon = ISLEYICILER.get(is_["tur"])
    if fonksiyon is None:
        kuyruk.hata(id, deneme, "Bu iş türü için bir işleyici bulunamadı.")
        return

    def calistiran(bilgi: dict):
        try:
            kuyruk.calistiran(id, deneme, bilgi)
        except sqlite3.Error:
            kaydet(logging.WARNING, "is_calistirani_yazilamadi", is_id=id)

    kalp = Thread(target=kira_yenile, daemon=True)
    kalp.start()
    belirtec = CALISTIRAN_KAYDI.set(calistiran)
    try:
        fonksiyon(is_["yuk"], ilerleme)
        if not kuyruk.bitir(id, deneme):
            raise IsSuresiDoldu
    except IsSuresiDoldu:
        kaydet(logging.WARNING, "is_suresi_doldu", is_id=id, deneme=deneme)
    except IsErtelendi as erteleme:
        if not kuyruk.ertele(id, deneme, erteleme.sonraki_deneme, erteleme.metin):
            kaydet(logging.WARNING, "is_suresi_doldu", is_id=id, deneme=deneme)
    except Exception:
        kaydet(logging.ERROR, "is_basarisiz", is_id=id, deneme=deneme)
        kuyruk.hata(id, deneme, "İş tamamlanamadı.")
    finally:
        CALISTIRAN_KAYDI.reset(belirtec)
        dur.set()
        kalp.join()


def serit(kuyruk: IsKuyrugu, dur: Event, turler: frozenset[str] | None = None,
          once: Callable[[], None] | None = None) -> None:
    """Kuyruktan iş alıp çalıştırır; ``turler`` verilirse yalnızca o türleri alır."""
    while not dur.is_set():
        try:
            if once is not None:
                once()
            is_ = kuyruk.al(turler)
            if is_ is not None:
                calistir(kuyruk, is_)
                continue
        except sqlite3.Error:
            kaydet(logging.ERROR, "is_kuyrugu_gecici_hata")
        dur.wait(1)


def main():
    from beyin.takvim.worker import dongu as takvim_dongusu
    from beyin.vault import Vault

    parser = argparse.ArgumentParser()
    parser.add_argument("--isleyici-modulu", action="append", default=[],
                        help="İşleyicileri kaydeden Python modülü (tekrarlanabilir).")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    for modul in args.isleyici_modulu:
        importlib.import_module(modul)

    ayarlar = Ayarlar()
    vt = Veritabani(ayarlar.db_yolu)
    vt.gocleri_uygula()
    zamanlamayi_kur(vt, ayarlar)
    kuyruk = IsKuyrugu(vt)
    dur = Event()
    for sinyal in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sinyal, lambda *_: dur.set())
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    takvim = Thread(target=takvim_dongusu, args=(vt, vault, dur), daemon=True)
    takvim.start()
    # Yükleme adımları uzun ajan işlerinin (kaynak işleme, atlas) arkasında beklemesin:
    # ikinci şerit yalnızca kısa alım adımlarını alır, ana şerit her işi alır.
    hizli = Thread(target=serit, args=(kuyruk, dur, HIZLI_SERIT), daemon=True)
    hizli.start()
    try:
        serit(kuyruk, dur, once=lambda: vadesi_gelenleri_ekle(vt))
    finally:
        dur.set()
        hizli.join(timeout=290)
        takvim.join(timeout=10)


if __name__ == "__main__":
    main()
