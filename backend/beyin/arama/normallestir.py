"""Türkçe ve Osmanlıca arama normalleştirme ve güvenli SQLite FTS5 sorgu üretimi."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Mapping, Sequence

# Osmanlıca / Arapça çeviri yazıda geçen ayın, hemze ve kesme işaretleri
_KALDIRILACAK_ISARETLER = str.maketrans(
    {
        "\u02bf": "",  # ʿ (ayın)
        "\u02be": "",  # ʾ (hemze)
        "\u02bb": "",  # ʻ
        "\u02bc": "",  # ʼ
        "'": "",
        "\u2019": "",  # ’
        "\u2018": "",  # ‘
    }
)

# Türkçe harf katlama ve Osmanlıca çeviri yazı sadeleştirme tablosu
_HARF_SADELESTIRME = str.maketrans(
    {
        "ı": "i",
        "ş": "s",
        "ç": "c",
        "ğ": "g",
        "ö": "o",
        "ü": "u",
        "â": "a",
        "î": "i",
        "û": "u",
        "ḥ": "h",
        "ṣ": "s",
        "ẓ": "z",
        "ṭ": "t",
        "ḳ": "k",
        "ḫ": "h",
        "ẖ": "h",
        "ḍ": "d",
        "ḏ": "d",
        "ġ": "g",
        "ṯ": "t",
        "ż": "z",
        "ñ": "n",
    }
)

_TIRNAK_DESENI = re.compile(r'"([^"]*)"')


def kucult(metin: str) -> str:
    """Türkçe kurallarına uygun küçük harfe çevirir (İ→i, I→ı).

    Python'un ``str.lower()`` yönteminin ``İ`` harfini ``i\\u0307`` ve
    ``I`` harfini ``i`` yapması hatasından kaçınır.
    """
    if not metin:
        return ""
    # Ayrışmış İ (I + combining dot above) karakterini de tek i'ye çevir
    duzenlenmis = metin.replace("I\u0307", "i").replace("İ", "i").replace("I", "ı")
    return duzenlenmis.lower()


def arama_bicimi(metin: str) -> str:
    """Metinden arama ve indeksleme için sadeleştirilmiş arama anahtarı üretir.

    - Türkçe küçük harfe çevirir.
    - Osmanlıca çeviri yazı işaretlerini (``ʿ``, ``ʾ``, ``'``, ``’``, ``‘``) kaldırır.
    - Şapka, nokta altı ve Türkçe özel harfleri sadeleştirir
      (``â→a``, ``î→i``, ``û→u``, ``ḥ→h``, ``ṣ→s``, ``ẓ→z``, ``ṭ→t``, ``ḳ→k``,
      ``ı→i``, ``ş→s``, ``ç→c``, ``ğ→g``, ``ö→o``, ``ü→u``).
    - Noktalama işaretlerini boşluğa çevirir, rakamları korur, art arda
      boşlukları teke indirir.
    """
    if not metin:
        return ""

    kucuk = kucult(metin)
    isaretsiz = kucuk.translate(_KALDIRILACAK_ISARETLER)
    sadelesmis = isaretsiz.translate(_HARF_SADELESTIRME)

    # Kalan aksan ve birleşik işaretleri Unicode NFKD ile temizle
    ayristirilmis = unicodedata.normalize("NFKD", sadelesmis)
    aksansiz = "".join(
        ch for ch in ayristirilmis if not unicodedata.combining(ch)
    )

    # Harf (L*) ve rakam (N*) dışındaki karakterleri (noktalama, sembol vb.) boşluğa çevir
    temiz = "".join(
        ch if unicodedata.category(ch)[0] in ("L", "N") else " "
        for ch in aksansiz
    )
    return " ".join(temiz.split())


def kelimeler(metin: str) -> list[str]:
    """Metni arama biçiminde normalize edilmiş kelime listesine böler."""
    bicim = arama_bicimi(metin)
    if not bicim:
        return []
    return bicim.split()


def _unquoted_terimler(parca: str) -> list[str]:
    return [f'"{kelime}"*' for kelime in kelimeler(parca)]


def fts_sorgusu(kullanici_girdisi: str) -> str | None:
    """Kullanıcı girdisinden güvenli bir SQLite FTS5 MATCH ifadesi üretir.

    - Normal kelimeler önek araması (``"kelime"*``) olarak eklenir.
    - Çift tırnak içindeki ifadeler sabit öbek (``"kelime1 kelime2"``) olur.
    - FTS5 özel karakterleri ve ``AND``/``OR``/``NOT``/``NEAR`` anahtar kelimeleri
      tırnaklanıp sadeleştirilerek enjeksiyon ve sözdizimi hatası önlenir.
    - Boş veya yalnızca noktalama içeren girdide ``None`` döner.
    """
    if not kullanici_girdisi or not kullanici_girdisi.strip():
        return None

    terimler: list[str] = []
    son_konum = 0

    for eslesme in _TIRNAK_DESENI.finditer(kullanici_girdisi):
        bas, bit = eslesme.span()
        if bas > son_konum:
            terimler.extend(_unquoted_terimler(kullanici_girdisi[son_konum:bas]))

        obek = arama_bicimi(eslesme.group(1))
        if obek:
            terimler.append(f'"{obek}"')
        son_konum = bit

    if son_konum < len(kullanici_girdisi):
        terimler.extend(_unquoted_terimler(kullanici_girdisi[son_konum:]))

    if not terimler:
        return None
    return " ".join(terimler)


def esanlam_genislet(
    kelime_listesi: Sequence[str] | str,
    esanlam_sozlugu: Mapping[str, Iterable[str]] | None,
) -> str | None:
    """Verilen kelimeleri dışarıdan sağlanan eşanlam sözlüğüyle OR ile genişletir.

    Birden fazla kelime varsa her kelimenin eşanlam grubu ``AND`` ile birleştirilir.
    Boş girdi durumunda ``None`` döner.
    """
    if isinstance(kelime_listesi, str):
        arananlar = kelimeler(kelime_listesi)
    else:
        arananlar = []
        for oge in kelime_listesi:
            arananlar.extend(kelimeler(oge))

    if not arananlar:
        return None

    norm_sozluk: dict[str, list[str]] = {}
    if esanlam_sozlugu:
        for anahtar, degerler in esanlam_sozlugu.items():
            norm_anahtar = arama_bicimi(anahtar)
            if not norm_anahtar:
                continue
            hedef = norm_sozluk.setdefault(norm_anahtar, [])
            for deger in degerler:
                norm_deger = arama_bicimi(deger)
                if norm_deger and norm_deger not in hedef:
                    hedef.append(norm_deger)

    gruplar: list[str] = []
    for kelime in arananlar:
        secenekler = [f'"{kelime}"*']
        gorulen = {kelime}
        for esanlam in norm_sozluk.get(kelime, ()):
            if esanlam in gorulen:
                continue
            gorulen.add(esanlam)
            if " " in esanlam:
                secenekler.append(f'"{esanlam}"')
            else:
                secenekler.append(f'"{esanlam}"*')

        if len(secenekler) == 1:
            gruplar.append(secenekler[0])
        else:
            gruplar.append("(" + " OR ".join(secenekler) + ")")

    return " AND ".join(gruplar)
