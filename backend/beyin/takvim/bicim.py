"""Takvim bloklarını okur. Hatalı kayıtları düzenleme sırasında korur."""

import re
from dataclasses import dataclass, field
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator, model_validator

from beyin.harita.bicim import ALTI_HEX, UST_BILGI, aciklamayi_duzenle, tek_satir
from beyin.icerik.taslaklar import tarih_oku

SAAT_DESENI = r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$"
Saat = Annotated[str, Field(pattern=SAAT_DESENI)]
Kimlik = Annotated[str, Field(pattern=r"^[0-9a-f]{6}$")]
Proje = Annotated[str, Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=80)]
DogalSayi = Annotated[int, Field(ge=0, le=2**53 - 1)]
# Hatırlatma: başlangıçtan kaç dakika önce (0 başlangıçta), "kapali" ya da None (ayardaki varsayılan).
Hatirlatma = Literal["kapali"] | Annotated[int, Field(ge=0, le=1440)] | None
Tur = Literal["etkinlik", "gorev", "hedef"]
YAZANLAR = ("kullanici", "ai", "karma")
ISARET = re.compile(r"^[ \t]*<!--[ \t]*(?:etkinlik|gorev|hedef)(?=[:\s]|$)[^\r\n]*", re.M)
ADIM = re.compile(r"- \[([x ])\] (.+)")
BASLIK = re.compile(r"##[ \t]+(.+)")
DOSYALAR = {
    "etkinlik": "takvim/etkinlikler.md",
    "gorev": "takvim/gorevler.md",
    "hedef": "takvim/hedefler.md",
}


class Girdi(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Adim(Girdi):
    metin: str
    tamam: StrictBool

    @field_validator("metin")
    @classmethod
    def metin_duzenle(cls, deger):
        deger = tek_satir(deger).strip()
        if not deger:
            raise ValueError("Adım boş olamaz.")
        return deger


class Oge(Girdi):
    baslik: str
    aciklama: str = ""
    proje: Proje | None = None

    @field_validator("baslik")
    @classmethod
    def baslik_duzenle(cls, deger):
        deger = tek_satir(deger).strip()
        if not deger:
            raise ValueError("Başlık boş olamaz.")
        return deger

    @field_validator("aciklama")
    @classmethod
    def aciklama_duzenle(cls, deger):
        return aciklamayi_duzenle(deger)

    @field_validator("tarih", "gun", "son_gun", "tamamlandi", "oneri_gun", "son", check_fields=False)
    @classmethod
    def tarih_dogrula(cls, deger):
        if deger is not None and not tarih_oku(deger):
            raise ValueError("Tarih geçersiz.")
        return deger


class Etkinlik(Oge):
    tarih: str
    baslangic: Saat | None = None
    bitis: Saat | None = None
    tekrar: Literal["gunluk", "haftalik", "iki-haftalik", "aylik"] | None = None
    son: str | None = None
    istisna: list[str] = Field(default_factory=list)
    hatirlat: Hatirlatma = None

    @model_validator(mode="after")
    def araligi_dogrula(self):
        if self.bitis and not self.baslangic:
            raise ValueError("Bitiş saati için başlangıç saati gerekli.")
        if self.son and self.son < self.tarih:
            raise ValueError("Son gün ilk günden önce olamaz.")
        if any(not tarih_oku(gun) for gun in self.istisna):
            raise ValueError("İstisna tarihi geçersiz.")
        return self


class Gorev(Oge):
    durum: Literal["acik", "tamam", "iptal"]
    gun: str | None = None
    saat: Saat | None = None
    sure: Annotated[int, Field(ge=5, le=1440)] | None = None
    son_gun: str | None = None
    tamamlandi: str | None = None
    hedef: Kimlik | None = None
    oneri_gun: str | None = None
    oneri_saat: Saat | None = None
    hatirlat: Hatirlatma = None
    adimlar: list[Adim] = Field(default_factory=list)


class Hedef(Oge):
    donem: Literal["hafta", "ay", "serbest"]
    baslangic: str
    bitis: str
    olcu: Literal["gorev", "kelime", "kart", "sure", "elle"]
    hedef_deger: DogalSayi | None = None
    ilerleme: DogalSayi | None = None
    durum: Literal["acik", "birakildi"] = "acik"

    @model_validator(mode="after")
    def degerleri_dogrula(self):
        if not tarih_oku(self.baslangic) or not tarih_oku(self.bitis) or self.bitis < self.baslangic:
            raise ValueError("Hedefin tarih aralığı geçersiz.")
        if self.olcu != "gorev" and not self.hedef_deger:
            raise ValueError("Sıfırdan büyük bir hedef değeri gir.")
        if self.olcu == "kelime" and self.proje is None:
            raise ValueError("Kelime hedefi için bir yazım projesi seç.")
        if self.olcu != "elle" and self.ilerleme is not None:
            raise ValueError("İlerleme yalnızca elle takip edilen hedeflere girilebilir.")
        return self


MODELLER = {"etkinlik": Etkinlik, "gorev": Gorev, "hedef": Hedef}
ISARET_ALANLARI = {
    tur: tuple(ad for ad in model.model_fields if ad not in {"baslik", "aciklama", "adimlar"})
    for tur, model in MODELLER.items()
}
SAYI_ALANLARI = {"sure", "hedef_deger", "ilerleme"}


@dataclass
class Belge:
    ust: str = ""
    giris: str = ""
    ogeler: dict[str, dict] = field(default_factory=dict)
    atlananlar: list[str] = field(default_factory=list)
    uyarilar: list[str] = field(default_factory=list)
    ek_alanlar: dict[str, dict] = field(default_factory=dict)


def _ayrilmis(satir, tur):
    satir = satir.lstrip("\\")
    return ISARET.match(satir) or (tur == "gorev" and ADIM.fullmatch(satir))


def _blok_oku(tur, ham):
    ilk, _, govde = ham.partition("\n")
    yorum = re.fullmatch(r"[ \t]*<!--[ \t]*(.*?)[ \t]*-->[ \t]*", ilk)
    if not yorum or "-->" in yorum[1]:
        raise ValueError
    kimlik, *belirtecler = yorum[1].split()
    bas, _, kimlik = kimlik.partition(":")
    if bas != tur or not ALTI_HEX.fullmatch(kimlik):
        raise ValueError
    alanlar = {}
    for belirtec in belirtecler:
        ad, ayrac, veri = belirtec.partition(":")
        if ad in alanlar or ad == tur:
            raise ValueError
        alanlar[ad] = veri if ayrac else None
    oneri = "oneri" in alanlar
    if alanlar.pop("oneri", None) is not None:
        raise ValueError
    yazan = alanlar.pop("yazan", "kullanici")
    if yazan not in YAZANLAR:
        raise ValueError
    temiz = aciklamayi_duzenle(govde).lstrip("\n")
    satirlar = temiz.split("\n")
    baslik = BASLIK.fullmatch(satirlar.pop(0))
    if not baslik:
        raise ValueError
    adimlar = []
    if tur == "gorev":
        while satirlar and (adim := ADIM.fullmatch(satirlar[-1])):
            adimlar.append(dict(metin=adim[2], tamam=adim[1] == "x"))
            satirlar.pop()
    veri = dict(baslik=baslik[1], aciklama="\n".join(
        satir[1:] if satir.startswith("\\") and _ayrilmis(satir, tur) else satir for satir in satirlar
    ))
    if tur == "gorev":
        veri["adimlar"] = adimlar[::-1]
    for ad in ISARET_ALANLARI[tur]:
        if ad not in alanlar:
            continue
        deger = alanlar.pop(ad)
        if not deger:
            raise ValueError
        if ad in SAYI_ALANLARI or (ad == "hatirlat" and deger.isdigit()):
            deger = int(deger)
        elif ad == "istisna":
            deger = deger.split(",")
        veri[ad] = deger
    oge = MODELLER[tur].model_validate(veri).model_dump()
    return dict(oge, id=kimlik, yazan=yazan, oneri=oneri), alanlar


def ayristir(tur, metin):
    belge = Belge()
    metin = metin.replace("\r\n", "\n").replace("\r", "\n")
    if ust := UST_BILGI.match(metin):
        belge.ust, metin = ust[0].strip(), metin[ust.end():]
    isaretler = list(ISARET.finditer(metin))
    giris = metin[:isaretler[0].start()] if isaretler else metin
    if giris.strip():
        belge.giris = giris.strip("\n")
        belge.uyarilar.append("İşaret dışındaki metin atlandı.")
    for i, isaret in enumerate(isaretler):
        son = isaretler[i + 1].start() if i + 1 < len(isaretler) else len(metin)
        ham = metin[isaret.start():son].rstrip("\n")
        try:
            ham.encode("utf-8")
            oge, ek = _blok_oku(tur, ham)
            kimlik = oge["id"]
            if kimlik in belge.ogeler:
                raise ValueError
        except (ValueError, UnicodeError):
            belge.uyarilar.append(f"{i + 1}. blok geçersiz veya tekrar ediyor. Blok atlandı.")
            belge.atlananlar.append(ham)
            continue
        belge.ogeler[kimlik], belge.ek_alanlar[kimlik] = oge, ek
    return belge


def yaz(tur, belge):
    ad = DOSYALAR[tur].split("/")[-1].removesuffix(".md")
    bloklar = [belge.ust or f"---\ntip: takvim-{ad}\n---"]
    if belge.giris:
        bloklar.append(belge.giris)
    for kimlik, oge in sorted(belge.ogeler.items()):
        alanlar = [f"{tur}:{kimlik}"]
        for ad in ISARET_ALANLARI[tur]:
            deger = oge[ad]
            if deger is not None and deger != []:
                yazim = ",".join(deger) if isinstance(deger, list) else deger
                alanlar.append(f"{ad}:{yazim}")
        alanlar.append(f"yazan:{oge['yazan']}")
        if oge["oneri"]:
            alanlar.append("oneri")
        for ad, deger in sorted(belge.ek_alanlar.get(kimlik, {}).items()):
            alanlar.append(ad if deger is None else f"{ad}:{deger}")
        satirlar = ["<!-- " + " ".join(alanlar) + " -->", f"## {oge['baslik']}"]
        if oge["aciklama"]:
            satirlar.extend("\\" + satir if _ayrilmis(satir, tur) else satir
                            for satir in oge["aciklama"].split("\n"))
        for adim in oge.get("adimlar", []):
            isaret = "x" if adim["tamam"] else " "
            satirlar.append(f"- [{isaret}] {adim['metin']}")
        bloklar.append("\n".join(satirlar))
    # Bozuk bloklar sonda kalır. Yeniden yazma, kullanıcının onarabileceği metni saklar.
    bloklar.extend(belge.atlananlar)
    return "\n\n".join(bloklar) + "\n"
