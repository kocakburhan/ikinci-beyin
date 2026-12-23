"""Tekrar kişiselleştirme arka plan işi."""

from __future__ import annotations

from collections.abc import Callable

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.isler import IsKuyrugu, isleyici
from beyin.vault import Vault

from .cesit import CESIT_IS_TURU, cesit_isi_gerekirse_kuyruga_ekle, cesit_uret
from .kisisellestirme import EgitimSonucu, egit_ve_degerlendir, egitim_gerekli_mi

IS_TURU = "kart_modeli_egit"


def calistir(vt: Veritabani, ilerleme: Callable[[int, str | None], None]) -> EgitimSonucu:
    ilerleme(10, "Tekrar geçmişi inceleniyor.")
    sonuc = egit_ve_degerlendir(vt)
    ilerleme(95, "Tekrar uyarlaması tamamlandı.")
    return sonuc


@isleyici(IS_TURU)
def kart_modeli_egit(yuk: dict, ilerleme: Callable[[int, str | None], None]) -> None:
    del yuk
    ayarlar = Ayarlar()
    vt = Veritabani(ayarlar.db_yolu)
    calistir(vt, ilerleme)


@isleyici(CESIT_IS_TURU)
def ajan_kart_cesidi(yuk: dict, ilerleme: Callable[[int, str | None], None]) -> None:
    del yuk
    ayarlar = Ayarlar()
    vt = Veritabani(ayarlar.db_yolu)
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    cesit_uret(ayarlar, vt, vault, ilerleme)


def egitim_gerekirse_kuyruga_ekle(vt: Veritabani, kuyruk: IsKuyrugu) -> int | None:
    """Kuyrukta bekleyen/çalışan iş yoksa ve yeterli yeni veri biriktiyse eğitim işi ekler."""
    with vt.baglan() as db:
        mevcut = db.execute("""
            SELECT 1
            FROM is_kuyrugu
            WHERE tur = ? AND durum IN ('bekliyor', 'calisiyor')
            LIMIT 1
        """, (IS_TURU,)).fetchone()
        if mevcut is not None:
            return None
        if not egitim_gerekli_mi(db):
            return None
    return kuyruk.ekle(IS_TURU, {})


__all__ = [
    "CESIT_IS_TURU",
    "IS_TURU",
    "ajan_kart_cesidi",
    "calistir",
    "cesit_isi_gerekirse_kuyruga_ekle",
    "egitim_gerekirse_kuyruga_ekle",
    "kart_modeli_egit",
]
