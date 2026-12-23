import re
from datetime import date
from secrets import token_hex

from beyin.http import Hata
from beyin.yazim.depo import Goruntu

from .bicim import DOSYALAR, Belge, ayristir, yaz

ARSIV = re.compile(r"takvim/arsiv/[0-9]{4}\.md")


class TakvimDeposu:
    def __init__(self, vault, *, arsiv_dahil=True):
        self.goruntu = Goruntu(vault)
        self.ham = {}
        self.belgeler = {}
        for yol, nesne in self.goruntu.dosyalar("takvim"):
            if yol not in DOSYALAR.values() and not (arsiv_dahil and ARSIV.fullmatch(yol)):
                continue
            self.ham[yol] = self.goruntu.git(vault.dizin, "cat-file", "blob", nesne).stdout
        for tur, yol in DOSYALAR.items():
            self._oku(tur, yol)
        for yol in self.ham:
            if ARSIV.fullmatch(yol):
                self._oku("gorev", yol)

    def _oku(self, tur, yol):
        ham = self.ham.get(yol)
        self.belgeler[yol] = ayristir(tur, ham.decode("utf-8", "surrogateescape")) if ham else Belge()

    def belge(self, tur):
        return self.belgeler[DOSYALAR[tur]]

    def gorevler(self):
        # Geçerli bir kimliğin asıl dosyadaki kaydı her zaman önceliklidir.
        gorevler = dict(self.belge("gorev").ogeler)
        for yol, belge in self.belgeler.items():
            if ARSIV.fullmatch(yol):
                for kimlik, oge in belge.ogeler.items():
                    gorevler.setdefault(kimlik, oge)
        return gorevler

    def uyarilar(self):
        return [f"{yol}: {uyari}" for yol, belge in self.belgeler.items() for uyari in belge.uyarilar]

    def kimlik(self):
        ayrilmis = {kimlik for belge in self.belgeler.values() for kimlik in belge.ogeler}
        kimlik = token_hex(3)
        while kimlik in ayrilmis:
            kimlik = token_hex(3)
        return kimlik

    def arsivle(self, bugun):
        degisen = set()
        kaynak = self.belge("gorev")
        for kimlik, oge in list(kaynak.ogeler.items()):
            tarih = oge["tamamlandi"] or oge["gun"]
            if oge["durum"] == "acik" or not tarih or (bugun - date.fromisoformat(tarih)).days <= 90:
                continue
            yol = f"takvim/arsiv/{tarih[:4]}.md"
            hedef = self.belgeler.setdefault(yol, Belge())
            if kimlik in hedef.ogeler:
                continue
            hedef.ogeler[kimlik] = kaynak.ogeler.pop(kimlik)
            hedef.ek_alanlar[kimlik] = kaynak.ek_alanlar.pop(kimlik, {})
            degisen.update((DOSYALAR["gorev"], yol))
        return degisen

    def proje_silme_degisiklikleri(self, proje_id):
        """Proje silinince takvim kayıtlarından proje bağını keser, kelime hedeflerini siler.
        Değişen dosyaların yeni içeriklerini bayt olarak döndürür; dosyaları yazmaz."""
        degisen = {}
        for yol, belge in self.belgeler.items():
            tur = next((tur for tur, ad in DOSYALAR.items() if ad == yol), None)
            if tur is None:
                if not ARSIV.fullmatch(yol):
                    continue
                tur = "gorev"
            degisti = False
            if tur in ("gorev", "etkinlik"):
                for oge in belge.ogeler.values():
                    if oge.get("proje") == proje_id:
                        oge["proje"] = None
                        degisti = True
            elif tur == "hedef":
                for kimlik, oge in list(belge.ogeler.items()):
                    if oge.get("proje") != proje_id:
                        continue
                    if oge.get("olcu") == "kelime":
                        del belge.ogeler[kimlik]
                        belge.ek_alanlar.pop(kimlik, None)
                    else:
                        oge["proje"] = None
                    degisti = True
            if not degisti:
                continue
            yeni = yaz(tur, belge).encode("utf-8", "surrogateescape")
            if yeni != self.ham.get(yol):
                degisen[yol] = yeni
        return degisen

    def kaydet(self, yollar, mesaj):
        degisiklikler = {}
        for yol in sorted(yollar):
            tur = next((tur for tur, ad in DOSYALAR.items() if ad == yol), "gorev")
            yeni = yaz(tur, self.belgeler[yol]).encode("utf-8", "surrogateescape")
            eski = self.ham.get(yol)
            if yeni != eski:
                degisiklikler[yol] = (eski, yeni)
        try:
            self.goruntu.degisiklikleri_kaydet(degisiklikler, f"Takvim: {mesaj}")
        except Hata as hata:
            if hata.kod == "yazim_dosyasi_degismis":
                raise Hata(409, "takvim_degismis", "Takvim bu sırada değişti. Tekrar deneyin.") from hata
            raise
