"""Sabit bir git görüntüsünden harita dosyalarını okur."""

from pathlib import PurePosixPath

from beyin.http import Hata
from beyin.projeler import KOKLER
from beyin.yazim.depo import Goruntu

from .bicim import ayristir, kimlik_gecerli


def klasor(proje_id, tur):
    return f"{KOKLER[tur][0]}/{proje_id}/haritalar"


def dosya_kimligi(ad):
    kimlik, uzanti = ad.removesuffix(".md"), ad.endswith(".md")
    return kimlik if uzanti and kimlik_gecerli(kimlik) else None


class HaritaDeposu:
    def __init__(self, vault, proje):
        self.goruntu = Goruntu(vault)
        self.proje_id = proje["id"]
        self.klasor = klasor(self.proje_id, proje["tur"])

    def dosyalar(self):
        for yol, nesne in self.goruntu.dosyalar(self.klasor):
            ad = yol.removeprefix(self.klasor + "/")
            if kimlik := dosya_kimligi(ad):
                yield kimlik, yol, nesne

    def yol(self, harita):
        return f"{self.klasor}/{harita}.md"

    def nesne(self, harita):
        if kimlik_gecerli(harita):
            yol = self.yol(harita)
            nesne = dict(self.goruntu.dosyalar(yol)).get(yol)
            if nesne:
                return nesne
        raise Hata(404, "harita_bulunamadi", "Zihin haritası bulunamadı.")

    def oku(self, yol, nesne):
        ham = self.goruntu.git(self.goruntu.vault.dizin, "cat-file", "blob", nesne).stdout
        try:
            metin, karakter_hatasi = ham.decode("utf-8"), False
        except UnicodeDecodeError:
            metin, karakter_hatasi = ham.decode("utf-8", errors="replace"), True
        harita = ayristir(metin, PurePosixPath(yol).stem, self.proje_id)
        if karakter_hatasi:
            harita.uyarilar.append("Haritadaki bazı karakterler okunamadı.")
        return ham, harita

    def son_commit_zamani(self, yol):
        goruntu = self.goruntu
        sonuc = goruntu.git(goruntu.vault.dizin, "log", "-1", "--format=%ct", goruntu.surum, "--", yol)
        return int(sonuc.stdout)

    def kaydet(self, yol, eski, yeni, mesaj):
        try:
            self.goruntu.degisiklikleri_kaydet({yol: (eski, yeni)}, mesaj)
        except Hata as hata:
            if hata.kod == "yazim_dosyasi_degismis":
                raise harita_degismis() from hata
            raise


def harita_degismis():
    return Hata(409, "harita_degismis", "Harita bu sırada değişti. Son hâli yüklendi.")
