from dataclasses import dataclass
import re

from beyin.arama.normallestir import arama_bicimi
from beyin.http import Hata

NOT_SINIRI = 100_000
NOT_BASLIK = "## Kullanıcı notları"

_OZET_ANAHTARI = "ozet"
_NOT_ANAHTARI = "kullanici notlari"
_BASLIK_SATIRI = re.compile(r"^([ \t]*)(#{1,2})(?:[ \t]+(.*?))?[ \t]*$")
_UST_BASLIK = re.compile(r"^[ \t]*#{1,2}(?:[ \t]|$)")
_CIT_AC = re.compile(r"^[ ]{0,3}(`{3,}|~{3,})(.*)$")


@dataclass(frozen=True)
class _Bolum:
    duzey: int
    girinti: str
    anahtar: str
    baslik_bas: int
    icerik_bas: int
    icerik_bit: int


def _metin_normallestir(metin: str) -> str:
    satirlar = metin.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    while satirlar and not satirlar[0].strip():
        satirlar.pop(0)
    while satirlar and not satirlar[-1].strip():
        satirlar.pop()
    return "\n".join(satirlar)


def _kapali_cit_satirlari(satirlar: list[str]) -> set[int]:
    """Yalnızca kapanış işareti bulunan kod bloklarının satır indekslerini döndürür."""
    kapali: set[int] = set()
    i = 0
    while i < len(satirlar):
        ac = _CIT_AC.match(satirlar[i].rstrip("\r\n"))
        if ac:
            isaret, bilgi = ac.groups()
            if isaret[0] == "`" and "`" in bilgi:
                i += 1
                continue
            kapanis = re.compile(rf"^[ ]{{0,3}}{re.escape(isaret[0])}{{{len(isaret)},}}[ \t]*$")
            j = i + 1
            while j < len(satirlar):
                if kapanis.match(satirlar[j].rstrip("\r\n")):
                    kapali.update(range(i, j + 1))
                    i = j + 1
                    break
                j += 1
            else:
                i += 1
            continue
        i += 1
    return kapali


def _bolumleri_bul(govde: str) -> list[_Bolum]:
    if not govde:
        return []
    satirlar = govde.splitlines(keepends=True)
    citler = _kapali_cit_satirlari(satirlar)
    baslangiclar: list[tuple[int, str, str, int, int]] = []
    konum = 0
    for i, satir in enumerate(satirlar):
        satir_sonu = konum + len(satir)
        if i not in citler:
            eslesme = _BASLIK_SATIRI.match(satir.rstrip("\r\n"))
            if eslesme:
                girinti, kareler, baslik = eslesme.groups()
                baslangiclar.append((len(kareler), girinti, arama_bicimi(baslik or ""), konum, satir_sonu))
        konum = satir_sonu

    bolumler: list[_Bolum] = []
    for idx, (duzey, girinti, anahtar, baslik_bas, icerik_bas) in enumerate(baslangiclar):
        icerik_bit = baslangiclar[idx + 1][3] if idx + 1 < len(baslangiclar) else len(govde)
        bolumler.append(_Bolum(duzey, girinti, anahtar, baslik_bas, icerik_bas, icerik_bit))
    return bolumler


def _not_bolumu_gecerli_mi(bolum: _Bolum) -> bool:
    return bolum.duzey == 2 and "\t" not in bolum.girinti and len(bolum.girinti) <= 3


def _bolum_metni(govde: str, bolum: _Bolum) -> str:
    return _metin_normallestir(govde[bolum.icerik_bas:bolum.icerik_bit])


def kart_bilgisi_ayristir(govde: str) -> tuple[str, str]:
    """`kaynak.md` gövdesinden `## Özet` ve `## Kullanıcı notları` bölümlerini çıkarır."""
    bolumler = _bolumleri_bul(govde)
    ozet = ""
    for bolum in bolumler:
        if bolum.duzey == 2 and bolum.anahtar == _OZET_ANAHTARI and len(bolum.girinti) <= 3 and "\t" not in bolum.girinti:
            ozet = _bolum_metni(govde, bolum)
            break

    notlar = ""
    for bolum in bolumler:
        if _not_bolumu_gecerli_mi(bolum) and bolum.anahtar == _NOT_ANAHTARI:
            notlar = _bolum_metni(govde, bolum)
            break
    return ozet, notlar


def notu_dogrula(notlar: str) -> str:
    if len(notlar) > NOT_SINIRI:
        raise Hata(422, "not_siniri", "Not en fazla 100.000 karakter olabilir.")
    for satir in notlar.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if _UST_BASLIK.match(satir):
            raise Hata(422, "gecersiz_not", "Not içinde '#' veya '##' üst seviye başlık kullanılamaz.")
    return _metin_normallestir(notlar)


def notlari_guncelle(govde: str, notlar: str, onceki: str) -> str:
    """`## Kullanıcı notları` bölümünü çakışma ve bütünlük denetimiyle günceller."""
    yeni_notlar = notu_dogrula(notlar)
    beklenen = _metin_normallestir(onceki)

    eslesenler = [b for b in _bolumleri_bul(govde) if b.anahtar == _NOT_ANAHTARI]
    if len(eslesenler) > 1:
        raise Hata(
            409,
            "not_bolumu_belirsiz",
            "Kaynak kartında birden fazla kullanıcı notları bölümü var; veri kaybını önlemek için kayıt reddedildi.",
        )
    if len(eslesenler) == 1 and not _not_bolumu_gecerli_mi(eslesenler[0]):
        raise Hata(
            409,
            "not_bolumu_belirsiz",
            "Kaynak kartındaki kullanıcı notları başlığı belirsiz; veri kaybını önlemek için kayıt reddedildi.",
        )

    if not eslesenler:
        if beklenen != "":
            raise Hata(409, "not_cakismasi", "Notlar bu sırada değişmiş. Sayfayı yenileyip tekrar kaydedin.")
        if not govde.strip():
            onek = "\n"
        elif govde.endswith("\n\n"):
            onek = govde
        elif govde.endswith("\n"):
            onek = govde + "\n"
        else:
            onek = govde + "\n\n"
        if not yeni_notlar:
            return f"{onek}{NOT_BASLIK}\n"
        return f"{onek}{NOT_BASLIK}\n\n{yeni_notlar}\n"

    bolum = eslesenler[0]
    mevcut = _bolum_metni(govde, bolum)
    if beklenen != mevcut:
        raise Hata(409, "not_cakismasi", "Notlar bu sırada değişmiş. Sayfayı yenileyip tekrar kaydedin.")

    on_kisim = govde[:bolum.icerik_bas]
    if not on_kisim.endswith("\n"):
        on_kisim += "\n"
    sonra_kisim = govde[bolum.icerik_bit:]

    if sonra_kisim:
        if not yeni_notlar:
            return f"{on_kisim}\n{sonra_kisim}"
        return f"{on_kisim}\n{yeni_notlar}\n\n{sonra_kisim}"

    if not yeni_notlar:
        return on_kisim
    return f"{on_kisim}\n{yeni_notlar}\n"
