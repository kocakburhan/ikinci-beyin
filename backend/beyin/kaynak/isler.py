"""Worker kaydı: python -m beyin.isler.calistirici --isleyici-modulu beyin.kaynak.isler."""

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.isler import isleyici
from beyin.vault import Vault

from .ajan import kaynagi_isle
from .indeks import ANLAM_ISI
from .servis import Kaynaklar


def servis():
    ayarlar = Ayarlar()
    return Kaynaklar(ayarlar, Veritabani(ayarlar.db_yolu),
                     Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini))


@isleyici("donustur")
def donustur(yuk, ilerleme):
    servis().donustur(yuk["alim_id"], ilerleme)


@isleyici("kunye")
def kunye(yuk, ilerleme):
    servis().kunye(yuk["alim_id"], ilerleme)


@isleyici("kaydet")
def kaydet(yuk, ilerleme):
    servis().kaydet(yuk["alim_id"], ilerleme)


@isleyici("indeksle")
def indeksle(yuk, ilerleme):
    servis().indeksle(yuk["alim_id"], ilerleme)


@isleyici("ajan_kaynak_isle")
def ajan_kaynak_isle(yuk, ilerleme):
    kaynagi_isle(servis(), yuk, ilerleme)


@isleyici("kaynak_yeniden_oku")
def kaynak_yeniden_oku(yuk, ilerleme):
    servis().kaynagi_yeniden_oku(yuk["citekey"], ilerleme, zorla=bool(yuk.get("zorla")))


@isleyici("wiki_indeksle")
def wiki_indeksle(yuk, ilerleme):
    servis().indeks.wiki_indeksle(ilerleme)


@isleyici(ANLAM_ISI)
def anlam_indeksle(yuk, ilerleme):
    # Eski sürümden kuyrukta kalmış iş. Vektörleri artık api süreci üretir (model tek yerde açılır).
    ilerleme(100, "Arama dizini api tarafından güncelleniyor")


@isleyici("gelen_kutusu_kaydet")
def gelen_kutusu_kaydet(yuk, ilerleme):
    ilerleme(30, "Paylaşım gelen kutusuna yazılıyor")
    servis().yakalama_yaz(yuk["id"])
