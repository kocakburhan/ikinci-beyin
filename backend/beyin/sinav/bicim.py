"""Vault şemasındaki sınav başlıkları ve makinece okunan alanlar."""

import re
from dataclasses import dataclass
from datetime import date

from beyin.kaynak.depo import ayir

KIMLIK_DESENI = r"[a-z0-9]+(?:-[a-z0-9]+)*"
KIMLIK = re.compile(KIMLIK_DESENI)
SINAVLAR = ("vize", "final", "quiz", "butunleme")
SORU = re.compile(r"## Soru ([1-9][0-9]{0,8}) \(([0-9]{1,9}) puan\)[ \t]*")
BOLUM = re.compile(r"### (Cevap|Değerlendirme|Örnek cevap)[ \t]*")
SIK = re.compile(r"([A-E])\)[ \t]+(.+)")
KONU = re.compile(r"\[\[(" + KIMLIK_DESENI + r")\]\]")
CIT = re.compile(r" {0,3}(`{3,}|~{3,})(.*)")
PUAN = r"(?P<alinan>[0-9]{1,9})/(?P<tam>[0-9]{1,9})"
CEVAP_ISARETI = "beyin-cevap"


def _basliklar(metin, desen):
    """Üst düzey yapısal satırları ve metindeki konumlarını bul."""
    cit = ""
    konum = 0
    for satir in metin.splitlines(keepends=True):
        yazi = satir.rstrip("\r\n")
        if eslesme := CIT.fullmatch(yazi):
            isaret, ek = eslesme.groups()
            if not cit:
                cit = isaret
            elif isaret[0] == cit[0] and len(isaret) >= len(cit) and not ek.strip():
                cit = ""
        elif not cit and (baslik := desen.fullmatch(yazi)):
            yield baslik, konum, konum + len(satir)
        konum += len(satir)


def _bloklar(metin, desen):
    basliklar = list(_basliklar(metin, desen))
    for i, (baslik, bas, icerik) in enumerate(basliklar):
        son = basliklar[i + 1][1] if i + 1 < len(basliklar) else len(metin)
        yield baslik, bas, metin[icerik:son]


def _puan(eslesme):
    if eslesme:
        alinan, tam = int(eslesme["alinan"]), int(eslesme["tam"])
        if 0 <= alinan <= tam and tam > 0:
            return alinan, tam
    return None


def _degerlendirme(metin, soru_puani, siklar):
    if not metin:
        return None
    puan = olcutler = dogru_sik = None
    geri_bildirim = {}
    alanlar = set()
    etkin = None
    for satir in metin.splitlines():
        if satir.startswith("Puan:"):
            alan = "puan"
            puan = _puan(re.fullmatch(PUAN, satir[5:].strip()))
        elif satir.startswith("Ölçütler:"):
            alan = "olcutler"
            olcutler = []
            for parca in satir[9:].split("·"):
                eslesme = re.fullmatch(r"(.+?)\s+" + PUAN, parca.strip())
                if not (deger := _puan(eslesme)):
                    return None
                olcutler.append(dict(ad=eslesme[1], puan=deger[0], tam=deger[1]))
        elif satir.startswith("Doğru şık:"):
            alan = "dogru_sik"
            dogru_sik = satir.partition(":")[2].strip()
        elif eslesme := re.fullmatch(r"\*\*(Güçlü|Eksik|Yanlış):\*\*(.*)", satir):
            alan = {"Güçlü": "guclu", "Eksik": "eksik", "Yanlış": "yanlis"}[eslesme[1]]
            geri_bildirim[alan] = eslesme[2].lstrip()
        else:
            if etkin in geri_bildirim:
                geri_bildirim[etkin] += "\n" + satir
            elif satir.strip():
                return None
            continue
        if alan in alanlar:
            return None
        alanlar.add(alan)
        etkin = alan

    if not puan or puan[1] != soru_puani or len(geri_bildirim) != 3:
        return None
    if any(not deger.strip() for deger in geri_bildirim.values()):
        return None
    if siklar:
        if olcutler is not None or dogru_sik not in {sik["harf"] for sik in siklar}:
            return None
    elif not olcutler or dogru_sik is not None:
        return None
    return dict(puan=puan[0], tam_puan=puan[1], olcutler=olcutler or [], dogru_sik=dogru_sik,
                **{alan: deger.strip() for alan, deger in geri_bildirim.items()})


def _soru_metni(metin):
    satirlar = metin.strip("\r\n").splitlines()
    while satirlar and not satirlar[-1].strip():
        satirlar.pop()
    konular = []
    if satirlar and satirlar[-1].startswith("Konu:"):
        konu_satiri = satirlar.pop().partition(":")[2]
        konular = list(dict.fromkeys(
            eslesme[1] for parca in konu_satiri.split("·") if (eslesme := KONU.fullmatch(parca.strip()))
        ))
    while satirlar and not satirlar[-1].strip():
        satirlar.pop()
    siklar = []
    while satirlar and (sik := SIK.fullmatch(satirlar[-1])):
        siklar.append(dict(harf=sik[1], metin=sik[2]))
        satirlar.pop()
    siklar.reverse()
    if siklar and (len(siklar) < 2 or len({sik["harf"] for sik in siklar}) != len(siklar)):
        raise ValueError("Sınav şıkları geçersiz.")
    return "\n".join(satirlar).strip("\r\n"), siklar or None, konular


def _cevabi_oku(metin):
    metin = metin.strip("\r\n")
    eslesme = re.fullmatch(r"(`{3,})" + CEVAP_ISARETI + r"\n(.*)\n\1", metin, re.DOTALL)
    return eslesme[2] if eslesme else metin


def _cevabi_yaz(metin):
    # Markdown başlığı ve açık kod bloğu içeren cevaplar çevredeki soru sınırlarını değiştiremez.
    if (metin != metin.strip() or any(
        SORU.fullmatch(satir) or BOLUM.fullmatch(satir) or CIT.fullmatch(satir)
        for satir in metin.splitlines()
    )):
        uzunluk = max((len(m[0]) for m in re.finditer(r"`+", metin)), default=2)
        cit = "`" * max(3, uzunluk + 1)
        return f"{cit}{CEVAP_ISARETI}\n{metin}\n{cit}"
    return metin


@dataclass
class Sinav:
    ust: dict
    sorular: list[dict]
    konu_sonuclari: dict[str, float]
    degerlendirme_sayisi: int
    metin: str
    cevap_konumlari: dict[int, int]

    @property
    def degerlendirildi(self):
        return self.degerlendirme_sayisi == len(self.sorular)

    @property
    def dosyada_cevap_var(self):
        return len(self.cevap_konumlari) < len(self.sorular)

    def cevaplari_yaz(self, taslaklar):
        metin = self.metin
        for no, konum in reversed(list(self.cevap_konumlari.items())):
            cevap = taslaklar.get(no, "")
            cevap = _cevabi_yaz(cevap) if cevap.strip() else "(Cevap verilmedi)"
            once = metin[:konum].rstrip("\r\n")
            sonra = metin[konum:]
            metin = f"{once}\n\n### Cevap\n{cevap}\n\n{sonra}"
        return metin


def _tarih(deger):
    if isinstance(deger, str):
        try:
            if date.fromisoformat(deger).isoformat() == deger:
                return deger
        except ValueError:
            pass
    return None


def _sayi(deger, en_az=0):
    return deger if type(deger) is int and en_az <= deger <= 2**31 - 1 else None


def ayristir(metin: str, proje_id: str) -> Sinav:
    ust, govde = ayir(metin)
    if (ust.get("tip") != "sinav" or ust.get("ders") != proje_id
            or ust.get("sinav_turu") not in ("deneme", "cikmis")):
        raise ValueError("Sınav üst bilgisi geçersiz.")
    alanlar = dict(
        sinav_turu=ust["sinav_turu"],
        sinav=ust.get("sinav") if ust.get("sinav") in SINAVLAR else None,
        tarih=_tarih(ust.get("tarih")),
        bicim=ust.get("bicim") if ust.get("bicim") in ("klasik", "test", "karma") else None,
        sure_dakika=_sayi(ust.get("sure_dakika"), 1),
        toplam_puan=_sayi(ust.get("toplam_puan")),
        alinan_puan=_sayi(ust.get("alinan_puan")),
    )
    sorular = []
    gorulen = set()
    konumlar = {}
    degerlendirilen = 0
    for baslik, bas, ham in _bloklar(govde, SORU):
        no, puan = map(int, baslik.groups())
        bolumler = list(_bloklar(ham, BOLUM))
        bolum_baslangici = bolumler[0][1] if bolumler else len(ham)
        soru, siklar, konular = _soru_metni(ham[:bolum_baslangici])
        if no in gorulen or not soru:
            raise ValueError("Sınav soru bloğu geçersiz.")
        gorulen.add(no)
        icerikler = {}
        for ad, _, icerik in bolumler:
            anahtar = ad[1]
            icerikler[anahtar] = None if anahtar in icerikler else icerik
        if "Cevap" not in icerikler:
            baslik_sonu = govde.index("\n", bas) + 1
            konumlar[no] = len(metin) - len(govde) + baslik_sonu + bolum_baslangici
        degerlendirilen += "Değerlendirme" in icerikler
        cevap = icerikler.get("Cevap")
        ornek = icerikler.get("Örnek cevap")
        sorular.append(dict(
            no=no, puan=puan, metin=soru, siklar=siklar, konular=konular,
            cevap=_cevabi_oku(cevap) if cevap is not None else None,
            degerlendirme=_degerlendirme(icerikler.get("Değerlendirme"), puan, siklar),
            ornek_cevap=ornek.strip("\r\n") if ornek is not None else None,
        ))
    if not sorular:
        raise ValueError("Sınavda soru bulunamadı.")

    sonuclar = {}
    ham_sonuclar = ust.get("konu_sonuclari")
    if isinstance(ham_sonuclar, list):
        for sonuc in ham_sonuclar:
            if not isinstance(sonuc, dict):
                continue
            konu, oran = sonuc.get("konu"), sonuc.get("oran")
            if isinstance(konu, str) and KIMLIK.fullmatch(konu) and type(oran) in (int, float) and 0 <= oran <= 1:
                sonuclar.setdefault(konu, float(oran))
    return Sinav(alanlar, sorular, sonuclar, degerlendirilen, metin, konumlar)
