"""Kart ekleme, düzenleme ve silme (`dersler/<proje_id>/kartlar.md`).

Kasa yazmaları `vault.kilit()` altında, `kullanici` yazarıyla commit edilir.
Sözleşme: docs/OGRENME-SOZLESMESI.md §3.
"""

from __future__ import annotations

import re
import secrets

from beyin.http import Hata
from beyin.vault import Vault
from beyin.yazim.depo import Goruntu

from .ayristir import KART_YORUM, Kart, _frontmatter_soy, kartlari_ayristir

KARTLAR_YOLU = "dersler/{}/kartlar.md"
AYIRICI_BOL = re.compile(r"(?m)(^---[ \t]*$)")


def _satir_sonlarini_normallestir(metin: str) -> str:
    return metin.replace("\r\n", "\n").replace("\r", "\n").strip()


def kart_metnini_dogrula(
    soru: str,
    cevap: str,
    konu_id: str | None = None,
    kaynak: str | None = None,
) -> tuple[str, str, str | None, str | None]:
    temiz_soru = _satir_sonlarini_normallestir(soru)
    temiz_cevap = _satir_sonlarini_normallestir(cevap)
    if not temiz_soru or not temiz_cevap:
        raise Hata(422, "gecersiz_kart", "Soru ve cevap boş olamaz.")

    for metin in (temiz_soru, temiz_cevap):
        for satir in metin.splitlines():
            temiz = satir.strip()
            sol = satir.lstrip()
            if (
                temiz == "---"
                or sol.startswith("**S:**")
                or sol.startswith("**C:**")
                or sol.startswith("<!-- kart:")
            ):
                raise Hata(
                    422,
                    "gecersiz_kart",
                    "Soru veya cevap geçersiz kart biçimi içeriyor.",
                )

    temiz_konu: str | None = None
    if konu_id is not None:
        temiz_konu = konu_id.strip() or None
        if temiz_konu is not None and any(c in temiz_konu for c in ("\n", "\r", "[", "]", "|")):
            raise Hata(422, "gecersiz_kart", "Konu kimliği geçersiz.")

    temiz_kaynak: str | None = None
    if kaynak is not None:
        temiz_kaynak = kaynak.strip() or None
        if temiz_kaynak is not None and any(c in temiz_kaynak for c in ("\n", "\r")):
            raise Hata(422, "gecersiz_kart", "Kaynak bilgisi tek satır olmalıdır.")

    return temiz_soru, temiz_cevap, temiz_konu, temiz_kaynak


def _meta_satiri(konu_id: str | None, kaynak: str | None) -> str | None:
    parcalar = []
    if konu_id:
        parcalar.append(f"Konu: [[{konu_id}]]")
    if kaynak:
        parcalar.append(f"Kaynak: {kaynak}")
    return " · ".join(parcalar) if parcalar else None


def _blok_metni(kart_id: str, soru: str, cevap: str, meta_satiri: str | None) -> str:
    satirlar = [
        f"<!-- kart:{kart_id} -->",
        f"**S:** {soru}",
        f"**C:** {cevap}",
    ]
    if meta_satiri:
        satirlar.append(meta_satiri)
    return "\n".join(satirlar)


def _geri_okunur_mu(kart: Kart, blok: str) -> None:
    """Cevabın son satırı "Kaynak:" gibi başlarsa kart dosyadan farklı okunur; böyle metin yazılmaz."""
    if kartlari_ayristir(kart.proje_id, blok).harita.get(kart.kart_id) != kart:
        raise Hata(
            422, "gecersiz_kart",
            "Cevabın son satırı “Konu:” ya da “Kaynak:” ile başlayamaz; konu ve kaynağı kendi alanına yaz.",
        )


def _frontmatter_ve_govde(metin: str) -> tuple[str, str]:
    norm = metin.replace("\r\n", "\n").replace("\r", "\n")
    govde = _frontmatter_soy(norm)
    ust = norm[: len(norm) - len(govde)]
    return ust, govde


def _varsayilan_ust(proje_id: str) -> str:
    return f"---\nid: {proje_id}-kartlar\ntip: kartlar\nders: {proje_id}\n---\n"


def _blok_kart_id(blok: str) -> str | None:
    for satir in blok.splitlines():
        temiz = satir.strip()
        if not temiz:
            continue
        eslesme = KART_YORUM.fullmatch(temiz)
        return eslesme.group(1) if eslesme is not None else None
    return None


def _mevcut_meta_satiri(blok: str) -> str | None:
    satirlar = blok.splitlines()
    while satirlar and not satirlar[0].strip():
        satirlar.pop(0)
    while satirlar and not satirlar[-1].strip():
        satirlar.pop()
    if len(satirlar) < 3:
        return None
    kalan = satirlar[1:]
    c_indeks = next(
        (i for i, s in enumerate(kalan) if s.lstrip().startswith("**C:**")),
        None,
    )
    if c_indeks is None:
        return None
    c_sonrasi = kalan[c_indeks:]
    if len(c_sonrasi) > 1:
        son = c_sonrasi[-1].strip()
        if son.startswith("Konu:") or son.startswith("Kaynak:"):
            return son
    return None


def _kartlar_dosyasi_oku(goruntu: Goruntu, proje_id: str) -> tuple[str, str | None]:
    yol = KARTLAR_YOLU.format(proje_id)
    nesne = dict(goruntu.dosyalar(yol)).get(yol)
    if nesne is None:
        return yol, None
    return yol, goruntu.metin(nesne)


def kart_ekle(
    vault: Vault,
    proje_id: str,
    soru: str,
    cevap: str,
    *,
    konu_id: str | None = None,
    kaynak: str | None = None,
    kullanilan_idler: set[str] | None = None,
) -> Kart:
    temiz_soru, temiz_cevap, temiz_konu, temiz_kaynak = kart_metnini_dogrula(
        soru, cevap, konu_id, kaynak
    )
    with vault.kilit():
        goruntu = Goruntu(vault)
        yol, eski = _kartlar_dosyasi_oku(goruntu, proje_id)
        mevcut_dk = kartlari_ayristir(proje_id, eski) if eski is not None else None
        mevcut_idler = set(mevcut_dk.harita) if mevcut_dk is not None else set()
        if kullanilan_idler:
            mevcut_idler.update(kullanilan_idler)

        kart_id = secrets.token_hex(3)
        while kart_id in mevcut_idler:
            kart_id = secrets.token_hex(3)

        blok = _blok_metni(kart_id, temiz_soru, temiz_cevap, _meta_satiri(temiz_konu, temiz_kaynak))
        kart = Kart(
            proje_id=proje_id,
            kart_id=kart_id,
            soru=temiz_soru,
            cevap=temiz_cevap,
            konu_id=temiz_konu,
            kaynak=temiz_kaynak,
        )
        _geri_okunur_mu(kart, blok)
        if eski is None or not eski.strip():
            yeni = _varsayilan_ust(proje_id) + "\n---\n" + blok + "\n"
        else:
            temel = eski.rstrip("\n")
            yeni = temel + "\n\n---\n" + blok + "\n"

        goruntu.degisiklikleri_kaydet({yol: (eski, yeni)}, f"Yeni kart eklendi ({kart_id})")

    return kart


def kart_guncelle(
    vault: Vault,
    proje_id: str,
    kart_id: str,
    soru: str,
    cevap: str,
    beklenen_soru: str,
    beklenen_cevap: str,
) -> Kart:
    temiz_soru, temiz_cevap, _, _ = kart_metnini_dogrula(soru, cevap)
    norm_beklenen_soru = _satir_sonlarini_normallestir(beklenen_soru)
    norm_beklenen_cevap = _satir_sonlarini_normallestir(beklenen_cevap)

    with vault.kilit():
        goruntu = Goruntu(vault)
        yol, eski = _kartlar_dosyasi_oku(goruntu, proje_id)
        if eski is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

        ust, govde = _frontmatter_ve_govde(eski)
        parcalar = AYIRICI_BOL.split(govde)
        hedef_idx = next(
            (i for i in range(0, len(parcalar), 2) if _blok_kart_id(parcalar[i]) == kart_id),
            None,
        )
        if hedef_idx is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

        dk = kartlari_ayristir(proje_id, parcalar[hedef_idx])
        mevcut = dk.harita.get(kart_id)
        if mevcut is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

        if mevcut.soru != norm_beklenen_soru or mevcut.cevap != norm_beklenen_cevap:
            raise Hata(409, "kart_degisti", "Bu kart başka bir yerde değiştirildi.")

        meta = _mevcut_meta_satiri(parcalar[hedef_idx])
        kart = Kart(
            proje_id=proje_id,
            kart_id=kart_id,
            soru=temiz_soru,
            cevap=temiz_cevap,
            konu_id=mevcut.konu_id,
            kaynak=mevcut.kaynak,
        )
        yeni_blok = "\n" + _blok_metni(kart_id, temiz_soru, temiz_cevap, meta) + "\n"
        _geri_okunur_mu(kart, yeni_blok)
        if hedef_idx + 1 < len(parcalar):
            yeni_blok += "\n"
        parcalar[hedef_idx] = yeni_blok
        yeni = ust + "".join(parcalar)
        if yeni != eski:
            try:
                goruntu.degisiklikleri_kaydet({yol: (eski, yeni)}, f"Kart güncellendi ({kart_id})")
            except Hata as hata:
                if hata.kod == "yazim_dosyasi_degismis":
                    raise Hata(409, "kart_degisti", "Bu kart başka bir yerde değiştirildi.") from hata
                raise

    return kart


def kart_sil(vault: Vault, proje_id: str, kart_id: str) -> None:
    with vault.kilit():
        goruntu = Goruntu(vault)
        yol, eski = _kartlar_dosyasi_oku(goruntu, proje_id)
        if eski is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

        ust, govde = _frontmatter_ve_govde(eski)
        parcalar = AYIRICI_BOL.split(govde)
        hedef_idx = next(
            (i for i in range(0, len(parcalar), 2) if _blok_kart_id(parcalar[i]) == kart_id),
            None,
        )
        if hedef_idx is None:
            raise Hata(404, "kart_bulunamadi", "Kart bulunamadı.")

        if hedef_idx > 0:
            del parcalar[hedef_idx - 1 : hedef_idx + 1]
        elif len(parcalar) > 1:
            del parcalar[0:2]
        else:
            parcalar[0] = ""

        yeni_govde = "".join(parcalar)
        yeni = ust + yeni_govde
        if yeni and not yeni.endswith("\n"):
            yeni += "\n"
        goruntu.degisiklikleri_kaydet({yol: (eski, yeni)}, f"Kart silindi ({kart_id})")
