import logging
import re
from dataclasses import dataclass

from beyin.gunluk import kaydet
from beyin.tarih import CevrimSonucu, MILADI_AY_ADLARI, goster, jdn_to_miladi, miladi_to_jdn
from beyin.tarih.jdn import gregoryen_ay_gun_sayisi, julian_ay_gun_sayisi

EDTF = re.compile(
    r"(?P<yil>-?(?:[0-9]{1,4}|[0-9]{2}XX|[0-9]{3}X))"
    r"(?:-(?P<ay>[0-9]{2}|XX)(?:-(?P<gun>[0-9]{2}|XX))?)?(?P<isaret>[?~%]?)"
)
ALANLAR = {
    "olay": ("tarih",), "kisi": ("dogum", "olum"),
    "kurum": ("baslangic", "bitis"), "donem": ("baslangic", "bitis"),
}


@dataclass(frozen=True)
class Uc:
    edtf: str
    ilk_gun: int
    son_gun: int
    duzey: str
    yaklasik: bool
    belirsiz: bool
    maskeli: bool

    def metin(self):
        if self.maskeli:
            return self.edtf.rstrip("?~%")
        tarih = jdn_to_miladi(self.ilk_gun)
        yil = str(tarih.yil) if tarih.yil > 0 else f"MÖ {1 - tarih.yil}"
        if self.duzey == "gun":
            return f"{tarih.gun} {MILADI_AY_ADLARI[tarih.ay]} {yil}"
        if self.duzey == "ay":
            return f"{MILADI_AY_ADLARI[tarih.ay]} {yil}"
        return yil


def _uc(metin):
    eslesme = EDTF.fullmatch(metin)
    if eslesme is None:
        raise ValueError("EDTF tarihi geçersiz.")
    yil, ay, gun, isaret = eslesme.groups()
    maskeli = "X" in metin
    if ("X" in yil and ay is not None) or (ay == "XX" and gun not in {None, "XX"}):
        raise ValueError("EDTF tarih kesinliği geçersiz.")
    yil_araligi = sorted((int(yil.replace("X", "0")), int(yil.replace("X", "9"))))
    yil_ilk, yil_son = yil_araligi
    ay_ilk = 1 if ay in {None, "XX"} else int(ay)
    ay_son = 12 if ay in {None, "XX"} else int(ay)
    gun_ilk = 1 if gun in {None, "XX"} else int(gun)
    ilk_gun = miladi_to_jdn(yil_ilk, ay_ilk, gun_ilk)
    if gun in {None, "XX"}:
        ay_gun_sayisi = (julian_ay_gun_sayisi if (yil_son, ay_son) < (1582, 10)
                         else gregoryen_ay_gun_sayisi)
        gun_son = ay_gun_sayisi(yil_son, ay_son)
    else:
        gun_son = int(gun)
    son_gun = miladi_to_jdn(yil_son, ay_son, gun_son)
    duzey = "gun" if gun else "ay" if ay else "yil"
    return Uc(metin, ilk_gun, son_gun, duzey, isaret in {"~", "%"},
              maskeli or isaret in {"?", "%"}, maskeli)


def _sayi(jdn):
    yil = jdn_to_miladi(jdn).yil
    yil_ilk = miladi_to_jdn(yil, 1, 1)
    yil_son = miladi_to_jdn(yil + 1, 1, 1)
    return yil + (jdn - yil_ilk) / (yil_son - yil_ilk)


def sinir(metin, *, bitis=False):
    uc = _uc(metin)
    return _sayi(uc.son_gun if bitis else uc.ilk_gun)


def _aralik(ham):
    if not isinstance(ham, str):
        raise ValueError("EDTF tarihi metin olmalıdır.")
    uclar = [_uc(parca) for parca in ham.split("/")]
    if len(uclar) > 2 or uclar[0].ilk_gun > uclar[-1].son_gun:
        raise ValueError("EDTF aralığı geçersiz.")
    return uclar


def _goster(ozgun, uclar):
    ilk, son = uclar[0], uclar[-1]
    if len(uclar) == 1 and not ilk.maskeli and jdn_to_miladi(ilk.ilk_gun).yil > 0:
        sonuc = CevrimSonucu(
            jdn_to_miladi(ilk.ilk_gun), jdn_to_miladi(ilk.son_gun), ilk.duzey,
            belirsiz=ilk.belirsiz,
        )
        metin = goster(ozgun or "", sonuc)
        if not ozgun:
            metin = metin.removeprefix(" (").removesuffix(")")
        return metin + (" ~" if ilk.yaklasik else "")
    metin = ilk.metin() if len(uclar) == 1 else f"{ilk.metin()}–{son.metin()}"
    if not metin.startswith("MÖ "):
        metin = f"M. {metin}"
    if any(uc.belirsiz and not uc.maskeli for uc in uclar):
        metin += "?"
    if any(uc.yaklasik for uc in uclar):
        metin += " ~"
    return f"{ozgun} ({metin})" if ozgun else metin


def olay(ust, yol):
    try:
        alanlar = ALANLAR.get(ust["tip"], ())
        uclar = []
        ozgunler = []
        gosterimler = []
        for alan in alanlar:
            if ust.get(alan) is None:
                continue
            tarih = _aralik(ust[alan])
            ozgun = ust.get(f"{alan}_ozgun")
            ozgun = ozgun.strip() if isinstance(ozgun, str) else ""
            uclar.append(tarih)
            ozgunler.append(ozgun)
            gosterimler.append(_goster(ozgun, tarih))
        if not uclar:
            return None

        ilk, son = uclar[0][0], uclar[-1][-1]
        if ilk.ilk_gun > son.son_gun:
            raise ValueError("Tarih alanları ters sırada.")
        aralik = len(uclar) > 1 or len(uclar[0]) > 1
        return {
            "tarih": f"{ilk.edtf}/{son.edtf}" if aralik else ilk.edtf,
            "tarih_baslangic": ilk.edtf,
            "tarih_bitis": son.edtf if aralik else None,
            "yaklasik": any(uc.yaklasik for tarih in uclar for uc in tarih),
            "belirsiz": any(uc.belirsiz for tarih in uclar for uc in tarih),
            "tarih_ozgun": " – ".join(filter(None, ozgunler)) or None,
            "gosterim": " – ".join(gosterimler),
            "baslangic_sayi": _sayi(ilk.ilk_gun),
            "bitis_sayi": _sayi(son.son_gun),
            "serit": ust["tip"],
        }
    except ValueError:
        kaydet(logging.WARNING, "wiki_tarih_okunamadi", yol=yol)
        return None
