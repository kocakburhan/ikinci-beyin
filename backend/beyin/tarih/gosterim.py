"""EDTF biçimlendirme, okunur Türkçe gösterim ve üst düzey ``cevir`` işlevi."""

from __future__ import annotations

from .ayristir import MILADI_AY_ADLARI, ayristir
from .hicri import hicri_to_miladi
from .jdn import (
    gregoryen_ay_gun_sayisi,
    jdn_to_miladi,
    julian_ay_gun_sayisi,
    miladi_to_jdn,
)
from .modeller import CevrimSonucu, GecersizTarihHatasi, MiladiTarih
from .rumi import rumi_to_miladi


def _yil_edtf(yil: int) -> str:
    return f"{yil:04d}"


def edtf(sonuc: CevrimSonucu) -> str:
    """``CevrimSonucu`` nesnesini EDTF dizgisine çevirir (SEMA §3).

    Örnekler:
        - Gün: ``"1526-08-28"``, belirsizse ``"1835-03-13?"``
        - Ay (tek Miladî ay): ``"1923-10"``
        - Ay (iki Miladî aya yayılan): ``"1519-12/1520-01"``
        - Yıl (tek Miladî yıl): ``"1923"``
        - Yıl (iki Miladî yıla yayılan): ``"1519/1520"``, ``"1877/1878"``
    """
    b = sonuc.baslangic
    s = sonuc.bitis

    if sonuc.duzey == "gun" or s is None:
        metin = f"{_yil_edtf(b.yil)}-{b.ay:02d}-{b.gun:02d}"
    elif sonuc.duzey == "ay":
        if (b.yil, b.ay) == (s.yil, s.ay):
            metin = f"{_yil_edtf(b.yil)}-{b.ay:02d}"
        else:
            metin = f"{_yil_edtf(b.yil)}-{b.ay:02d}/{_yil_edtf(s.yil)}-{s.ay:02d}"
    else:
        if b.yil == s.yil:
            metin = _yil_edtf(b.yil)
        else:
            metin = f"{_yil_edtf(b.yil)}/{_yil_edtf(s.yil)}"

    if sonuc.belirsiz:
        return f"{metin}?"
    return metin


def goster(ozgun: str, sonuc: CevrimSonucu) -> str:
    """Özgün tarih ve Miladî karşılığını Türkçe metin biçiminde döndürür.

    Örnekler:
        - ``"h. 932 (M. 28 Ağustos 1526)"``
        - ``"h. 926 (M. 1519-1520)"``
        - ``"r. 1293 (M. 1877-1878)"``
    """
    b = sonuc.baslangic
    s = sonuc.bitis

    if sonuc.duzey == "gun" or s is None:
        miladi_metin = f"{b.gun} {MILADI_AY_ADLARI[b.ay]} {b.yil}"
    elif sonuc.duzey == "ay":
        if (b.yil, b.ay) == (s.yil, s.ay):
            miladi_metin = f"{MILADI_AY_ADLARI[b.ay]} {b.yil}"
        elif b.yil == s.yil:
            miladi_metin = f"{MILADI_AY_ADLARI[b.ay]}-{MILADI_AY_ADLARI[s.ay]} {b.yil}"
        else:
            miladi_metin = (
                f"{MILADI_AY_ADLARI[b.ay]} {b.yil}-{MILADI_AY_ADLARI[s.ay]} {s.yil}"
            )
    else:
        if b.yil == s.yil:
            miladi_metin = f"{b.yil}"
        else:
            miladi_metin = f"{b.yil}-{s.yil}"

    if sonuc.belirsiz:
        miladi_metin = f"{miladi_metin}?"

    return f"{ozgun} (M. {miladi_metin})"


def _miladi_sonuc(
    yil: int,
    ay: int | None,
    gun: int | None,
    *,
    belirsiz: bool = False,
) -> CevrimSonucu:
    """Doğrudan Miladî olarak girilen tarihi ``CevrimSonucu`` nesnesine çevirir."""
    if yil < 1:
        raise GecersizTarihHatasi(f"Miladî yıl 1 veya daha büyük olmalıdır: {yil}")

    if ay is None:
        baslangic = jdn_to_miladi(miladi_to_jdn(yil, 1, 1))
        bitis = jdn_to_miladi(miladi_to_jdn(yil, 12, 31))
        return CevrimSonucu(
            baslangic=baslangic,
            bitis=bitis,
            duzey="yil",
            yaklasik_gun=False,
            belirsiz=belirsiz,
        )

    if gun is None:
        baslangic = jdn_to_miladi(miladi_to_jdn(yil, ay, 1))
        if baslangic.takvim == "julian":
            son_gun = julian_ay_gun_sayisi(yil, ay)
        else:
            son_gun = gregoryen_ay_gun_sayisi(yil, ay)
        bitis = jdn_to_miladi(miladi_to_jdn(yil, ay, son_gun))
        return CevrimSonucu(
            baslangic=baslangic,
            bitis=bitis,
            duzey="ay",
            yaklasik_gun=False,
            belirsiz=belirsiz,
        )

    baslangic: MiladiTarih = jdn_to_miladi(miladi_to_jdn(yil, ay, gun))
    return CevrimSonucu(
        baslangic=baslangic,
        bitis=None,
        duzey="gun",
        yaklasik_gun=False,
        belirsiz=belirsiz,
    )


def cevir(metin: str) -> dict[str, str]:
    """Tarih metnini ayrıştırır, Miladî'ye çevirir ve SEMA §3 alanlarıyla döndürür."""
    parca = ayristir(metin)
    if parca.takvim == "hicri":
        sonuc = hicri_to_miladi(
            parca.yil,
            parca.ay,
            parca.gun,
            belirsiz=parca.belirsiz,
        )
        cevrim_kaynagi = "otomatik"
    elif parca.takvim == "rumi":
        sonuc = rumi_to_miladi(
            parca.yil,
            parca.ay,
            parca.gun,
            belirsiz=parca.belirsiz,
        )
        cevrim_kaynagi = "otomatik"
    else:
        sonuc = _miladi_sonuc(
            parca.yil,
            parca.ay,
            parca.gun,
            belirsiz=parca.belirsiz,
        )
        cevrim_kaynagi = "kaynak"

    return {
        "tarih": edtf(sonuc),
        "tarih_ozgun": parca.ozgun,
        "tarih_cevrim": cevrim_kaynagi,
        "gosterim": goster(parca.ozgun, sonuc),
    }
