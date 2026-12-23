"""Hicrî, Rumî ve Miladî tarih metinlerini ayrıştırma modülü."""

from __future__ import annotations

import re

from .modeller import AyristirilmisTarih, AyristirmaHatasi, KaynakTakvimTuru

HICRI_AY_ADLARI: tuple[str, ...] = (
    "",
    "Muharrem",
    "Safer",
    "Rebiülevvel",
    "Rebiülahir",
    "Cemaziyelevvel",
    "Cemaziyelahir",
    "Recep",
    "Şaban",
    "Ramazan",
    "Şevval",
    "Zilkade",
    "Zilhicce",
)

# Standart güneş ayı sırasıyla Rumî ay adları (1=Kânunusani .. 12=Kânunuevvel)
RUMI_AY_ADLARI: tuple[str, ...] = (
    "",
    "Kânunusani",
    "Şubat",
    "Mart",
    "Nisan",
    "Mayıs",
    "Haziran",
    "Temmuz",
    "Ağustos",
    "Eylül",
    "Teşrinievvel",
    "Teşrinisani",
    "Kânunuevvel",
)

MILADI_AY_ADLARI: tuple[str, ...] = (
    "",
    "Ocak",
    "Şubat",
    "Mart",
    "Nisan",
    "Mayıs",
    "Haziran",
    "Temmuz",
    "Ağustos",
    "Eylül",
    "Ekim",
    "Kasım",
    "Aralık",
)

_TR_CEVIRI = str.maketrans(
    {
        "İ": "i",
        "I": "i",
        "ı": "i",
        "Â": "a",
        "â": "a",
        "Î": "i",
        "î": "i",
        "Û": "u",
        "û": "u",
        "Ç": "c",
        "ç": "c",
        "Ğ": "g",
        "ğ": "g",
        "Ö": "o",
        "ö": "o",
        "Ş": "s",
        "ş": "s",
        "Ü": "u",
        "ü": "u",
    }
)

_AYIRICI_RE = re.compile(r"[\s'\u2019\u2018`\u02bb\u02bc\-\.]+")


def _normallestir_anahtar(metin: str) -> str:
    """Türkçe büyük/küçük harf, şapka, kesme işareti ve boşlukları sadeleştirir."""
    sade = metin.translate(_TR_CEVIRI).lower()
    return _AYIRICI_RE.sub("", sade)


_HICRI_AY_HARITASI: dict[str, int] = {
    "muharrem": 1,
    "safer": 2,
    "rebiulevvel": 3,
    "rebielevvel": 3,
    "rebiulahir": 4,
    "rebielahir": 4,
    "cemaziyelevvel": 5,
    "cemaziyulevvel": 5,
    "cemazielevvel": 5,
    "cemaziyelahir": 6,
    "cemaziyulahir": 6,
    "cemazielahir": 6,
    "recep": 7,
    "receb": 7,
    "saban": 8,
    "ramazan": 9,
    "sevval": 10,
    "zilkade": 11,
    "zilhicce": 12,
}

# Yalnızca Rumî takvimde kullanılan ay adları
_RUMI_OZGU_AY_HARITASI: dict[str, int] = {
    "kanunusani": 1,
    "kanunisani": 1,
    "ikincikanun": 1,
    "tesrinievvel": 10,
    "tesrinievel": 10,
    "birincitesrin": 10,
    "ilktesrin": 10,
    "tesrinisani": 11,
    "ikincitesrin": 11,
    "kanunuevvel": 12,
    "kanunievvel": 12,
    "birincikanun": 12,
    "ilkkanun": 12,
}

# Rumî ve Miladî takvimlerde ortak ay adları
_ORTAK_GUNES_AY_HARITASI: dict[str, int] = {
    "subat": 2,
    "mart": 3,
    "nisan": 4,
    "mayis": 5,
    "haziran": 6,
    "temmuz": 7,
    "agustos": 8,
    "eylul": 9,
}

# Modern Türkçe Miladî ay adları
_MILADI_OZGU_AY_HARITASI: dict[str, int] = {
    "ocak": 1,
    "ekim": 10,
    "kasim": 11,
    "aralik": 12,
}

_TAKVIM_ISARETLERI: dict[str, KaynakTakvimTuru] = {
    "h": "hicri",
    "hicri": "hicri",
    "r": "rumi",
    "rumi": "rumi",
    "mali": "rumi",
    "m": "miladi",
    "miladi": "miladi",
}

_ON_ISARET_RE = re.compile(
    r"^(h\.?|hicr[iî]|r\.?|rum[iî]|mal[iî]|m\.?|milad[iî])\s+(.+)$",
    re.IGNORECASE,
)
_SON_ISARET_RE = re.compile(
    r"^(.+?)\s+(h\.?|hicr[iî]|r\.?|rum[iî]|mal[iî]|m\.?|milad[iî])$",
    re.IGNORECASE,
)

_YIL_RE = re.compile(r"^(\d{1,4})$")
_GUN_AY_YIL_RE = re.compile(r"^(\d{1,2})\s+([^\d]+?)\s+(\d{1,4})$")
_AY_YIL_RE = re.compile(r"^([^\d]+?)\s+(\d{1,4})$")


def _takvim_isareti_coz(token: str) -> KaynakTakvimTuru | None:
    return _TAKVIM_ISARETLERI.get(_normallestir_anahtar(token))


def ayristir(metin: str) -> AyristirilmisTarih:
    """Tarih metnini yapılandırılmış ``AyristirilmisTarih`` nesnesine çevirir.

    Örnekler:
        - ``"h. 932"`` → Hicrî yıl 932
        - ``"20 Zilkade 932"`` → Hicrî 20 Zilkade 932
        - ``"r. 1293"`` → Rumî yıl 1293
        - ``"29 Teşrinievvel 1339 R"`` → Rumî 29 Teşrinievvel 1339
        - ``"1 Mart 1333 R"`` → Rumî 1 Mart 1333

    Tanınmayan, çelişkili veya takvimi belirsiz girdiler için
    ``AyristirmaHatasi`` fırlatır.
    """
    if not isinstance(metin, str):
        raise AyristirmaHatasi("Tarih girdisi metin (str) olmalıdır.")

    ozgun = " ".join(metin.strip().split())
    if not ozgun:
        raise AyristirmaHatasi("Boş tarih metni ayrıştırılamaz.")

    belirsiz = False
    calisma = ozgun
    if calisma.endswith("?"):
        belirsiz = True
        calisma = calisma[:-1].strip()
        if not calisma:
            raise AyristirmaHatasi(f"Geçersiz tarih metni: {metin!r}")

    on_takvim: KaynakTakvimTuru | None = None
    son_takvim: KaynakTakvimTuru | None = None

    m_on = _ON_ISARET_RE.match(calisma)
    if m_on:
        on_takvim = _takvim_isareti_coz(m_on.group(1))
        calisma = m_on.group(2).strip()

    m_son = _SON_ISARET_RE.match(calisma)
    if m_son:
        son_takvim = _takvim_isareti_coz(m_son.group(2))
        calisma = m_son.group(1).strip()

    if on_takvim is not None and son_takvim is not None and on_takvim != son_takvim:
        raise AyristirmaHatasi(
            f"Çelişkili takvim işaretleri ({on_takvim} ve {son_takvim}): {metin!r}"
        )

    isaret_takvim = on_takvim or son_takvim

    # 1. Yalnız yıl
    m_yil = _YIL_RE.match(calisma)
    if m_yil:
        if isaret_takvim is None:
            raise AyristirmaHatasi(
                f"Takvim belirtilmeden yalnızca yıl ayrıştırılamaz: {metin!r}"
            )
        yil = int(m_yil.group(1))
        return AyristirilmisTarih(
            takvim=isaret_takvim,
            yil=yil,
            ay=None,
            gun=None,
            ozgun=ozgun,
            belirsiz=belirsiz,
        )

    # 2. Gün + Ay + Yıl veya Ay + Yıl
    gun: int | None = None
    ay_metni: str
    yil: int

    m_gay = _GUN_AY_YIL_RE.match(calisma)
    if m_gay:
        gun = int(m_gay.group(1))
        ay_metni = m_gay.group(2).strip()
        yil = int(m_gay.group(3))
    else:
        m_ay = _AY_YIL_RE.match(calisma)
        if not m_ay:
            raise AyristirmaHatasi(f"Tarih biçimi tanınamadı: {metin!r}")
        ay_metni = m_ay.group(1).strip()
        yil = int(m_ay.group(2))

    ay_anahtar = _normallestir_anahtar(ay_metni)
    takvim, ay_no = _ay_coz(ay_anahtar, isaret_takvim, metin, ay_metni)

    return AyristirilmisTarih(
        takvim=takvim,
        yil=yil,
        ay=ay_no,
        gun=gun,
        ozgun=ozgun,
        belirsiz=belirsiz,
    )


def _ay_coz(
    ay_anahtar: str,
    isaret_takvim: KaynakTakvimTuru | None,
    ham_metin: str,
    ay_metni: str,
) -> tuple[KaynakTakvimTuru, int]:
    """Normalize edilmiş ay adını takvim işaretiyle birlikte çözümler."""
    if ay_anahtar in _HICRI_AY_HARITASI:
        if isaret_takvim is not None and isaret_takvim != "hicri":
            raise AyristirmaHatasi(
                f"Hicrî ay adı ({ay_metni!r}) {isaret_takvim} takvimiyle "
                f"kullanılamaz: {ham_metin!r}"
            )
        return ("hicri", _HICRI_AY_HARITASI[ay_anahtar])

    if ay_anahtar in _RUMI_OZGU_AY_HARITASI:
        if isaret_takvim is not None and isaret_takvim != "rumi":
            raise AyristirmaHatasi(
                f"Rumî ay adı ({ay_metni!r}) {isaret_takvim} takvimiyle "
                f"kullanılamaz: {ham_metin!r}"
            )
        return ("rumi", _RUMI_OZGU_AY_HARITASI[ay_anahtar])

    if ay_anahtar in _MILADI_OZGU_AY_HARITASI:
        if isaret_takvim is not None and isaret_takvim != "miladi":
            raise AyristirmaHatasi(
                f"Miladî ay adı ({ay_metni!r}) {isaret_takvim} takvimiyle "
                f"kullanılamaz: {ham_metin!r}"
            )
        return ("miladi", _MILADI_OZGU_AY_HARITASI[ay_anahtar])

    if ay_anahtar in _ORTAK_GUNES_AY_HARITASI:
        if isaret_takvim == "hicri":
            raise AyristirmaHatasi(
                f"Güneş takvimi ayı ({ay_metni!r}) Hicrî takvimle "
                f"kullanılamaz: {ham_metin!r}"
            )
        if isaret_takvim is None:
            raise AyristirmaHatasi(
                f"Ay adı ({ay_metni!r}) hem Rumî hem Miladî takvimde kullanılır; "
                f"lütfen takvim işareti (R veya M) ekleyin: {ham_metin!r}"
            )
        return (isaret_takvim, _ORTAK_GUNES_AY_HARITASI[ay_anahtar])

    raise AyristirmaHatasi(f"Tanınmayan ay adı ({ay_metni!r}): {ham_metin!r}")
