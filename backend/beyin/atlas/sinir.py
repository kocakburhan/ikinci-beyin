"""Atlas sınır verisi derleyici istemcisi, worker işi ve Cliopatria sınır sorgusu."""

from __future__ import annotations

import json
import logging
import math
import os
import socket
from pathlib import Path
from typing import Any

import yaml

from beyin.ayarlar import Ayarlar
from beyin.gunluk import kaydet
from beyin.isler import isleyici, simdi
from beyin.isler.oncelik import oncelik
from beyin.kaynak.depo import json_yaz, oku
from beyin.vault import Vault
from beyin.wiki import zaman
from beyin.wiki.metin import wiki_bol

from . import indeks

KANAL = "/atlas-kanal/atlas.sock"
DUZELTMELER = "atlas/sinir-duzeltmeleri.yaml"
DERLEME_SURESI = 600
SORGU_SURESI = 30
MAX_YANIT_BAYT = 4 * 1024 * 1024


def kanal_yolu(kanal: str | None = None) -> str:
    return kanal or os.environ.get("BEYIN_ATLAS_KANAL") or KANAL


def istek_gonder(
    istek: dict[str, Any],
    *,
    kanal: str | None = None,
    sure: float = SORGU_SURESI,
) -> dict[str, Any]:
    """Unix soket üzerinden ``atlas-derleyici`` hizmetine tek bir JSON isteği gönderir."""
    yol = kanal_yolu(kanal)
    girdi = json.dumps(istek, ensure_ascii=False, allow_nan=False).encode("utf-8")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as baglanti:
        baglanti.settimeout(sure)
        baglanti.connect(yol)
        baglanti.sendall(girdi)
        baglanti.shutdown(socket.SHUT_WR)
        parcalar: list[bytes] = []
        toplam = 0
        while True:
            parca = baglanti.recv(65536)
            if not parca:
                break
            toplam += len(parca)
            if toplam > MAX_YANIT_BAYT:
                raise ValueError("Atlas derleyici yanıtı boyut sınırını aştı.")
            parcalar.append(parca)
    ham = b"".join(parcalar)
    if not ham:
        raise ValueError("Atlas derleyici boş yanıt döndü.")
    yanit = json.loads(ham.decode("utf-8"))
    if not isinstance(yanit, dict):
        raise ValueError("Atlas derleyici yanıtı geçersiz.")
    if not yanit.get("tamam"):
        raise ValueError(str(yanit.get("hata") or "Atlas derleyici işlemi başarısız oldu."))
    return yanit


def derleme_gerekirse_ekle(
    db,
    onceki_commit: str | None,
    yeni_commit: str | None,
    *,
    vault: Vault | None = None,
) -> bool:
    """``onceki_commit`` ile ``yeni_commit`` arasında ``sinir-duzeltmeleri.yaml`` değiştiyse iş ekler."""
    if not onceki_commit or not yeni_commit or onceki_commit == yeni_commit:
        return False
    if vault is None:
        ayarlar = Ayarlar()
        vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    sonuc = vault._git(
        vault.dizin,
        "diff",
        "--quiet",
        onceki_commit,
        yeni_commit,
        "--",
        DUZELTMELER,
        kontrol=False,
    )
    if sonuc.returncode == 0:
        return False
    zaman_damgasi = simdi()
    cur = db.execute(
        """
        INSERT INTO is_kuyrugu (tur, yuk, en_fazla_deneme, sonraki_deneme, olusturuldu, guncellendi, oncelik)
        SELECT 'atlas_sinir_derle', ?, 3, ?, ?, ?, ?
        WHERE NOT EXISTS (
            SELECT 1 FROM is_kuyrugu WHERE tur = 'atlas_sinir_derle' AND durum = 'bekliyor'
        )
        """,
        (
            json_yaz({"commit": yeni_commit}),
            zaman_damgasi,
            zaman_damgasi,
            zaman_damgasi,
            oncelik("atlas_sinir_derle"),
        ),
    )
    return bool(cur.rowcount)


def _yer_koordinatlari_topla(vault: Vault) -> dict[str, list[float]]:
    yerler_dizini = vault.yol("wiki/yerler")
    if not yerler_dizini.is_dir():
        return {}
    sonuc: dict[str, list[float]] = {}
    for yol in sorted(yerler_dizini.glob("*.md")):
        try:
            ust = yaml.load(wiki_bol(oku(yol))[0], Loader=indeks._AtlasYAML)
        except (OSError, *indeks.HATALAR):
            continue
        if not isinstance(ust, dict):
            continue
        yer_id = ust.get("id") or yol.stem
        koord = ust.get("koordinat")
        if (
            isinstance(yer_id, str)
            and isinstance(koord, (list, tuple))
            and len(koord) == 2
            and not isinstance(koord[0], bool)
            and not isinstance(koord[1], bool)
        ):
            try:
                enlem, boylam = float(koord[0]), float(koord[1])
            except (TypeError, ValueError):
                continue
            if (
                math.isfinite(enlem)
                and math.isfinite(boylam)
                and -90.0 <= enlem <= 90.0
                and -180.0 <= boylam <= 180.0
            ):
                sonuc[yer_id] = [enlem, boylam]
    return sonuc


@isleyici("atlas_sinir_derle")
def atlas_sinir_derle(yuk: dict[str, Any], ilerleme) -> None:
    ayarlar = Ayarlar()
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    ilerleme(10, "Sınır düzeltmeleri okunuyor.")
    with vault.kilit():
        duz_yolu = vault.yol(DUZELTMELER)
        duzeltmeler_yaml = oku(duz_yolu) if duz_yolu.is_file() else ""
        yer_koord = _yer_koordinatlari_topla(vault) if duzeltmeler_yaml.strip() else {}
    ilerleme(30, "Sınır verisi yeniden derleniyor.")
    istek_gonder(
        {
            "islem": "derle",
            "duzeltmeler_yaml": duzeltmeler_yaml,
            "yer_koordinatlari": yer_koord,
            "sadece_siyasi": True,
        },
        sure=DERLEME_SURESI + 30,
    )
    ilerleme(100, "Sınır verisi güncellendi.")


def _konum_noktalari(ust: dict[str, Any]) -> list[dict[str, Any]]:
    if not isinstance(ust, dict):
        return []
    sayfa_id = str(ust.get("id") or "")
    noktalar: list[dict[str, Any]] = []
    gorulen: set[tuple[float, float, int]] = set()
    for alan in ("konumlar", "guzergah"):
        ogeler = ust.get(alan)
        if not isinstance(ogeler, list):
            continue
        for oge in ogeler:
            if not isinstance(oge, dict):
                continue
            koord = oge.get("koordinat")
            tarih_ham = oge.get("tarih")
            if (
                not isinstance(koord, (list, tuple))
                or len(koord) != 2
                or isinstance(koord[0], bool)
                or isinstance(koord[1], bool)
                or tarih_ham is None
            ):
                continue
            try:
                enlem, boylam = float(koord[0]), float(koord[1])
            except (TypeError, ValueError):
                continue
            if not (
                math.isfinite(enlem)
                and math.isfinite(boylam)
                and -90.0 <= enlem <= 90.0
                and -180.0 <= boylam <= 180.0
            ):
                continue
            tarih = zaman.olay({"tip": "olay", "tarih": str(tarih_ham)}, sayfa_id)
            if tarih is None:
                continue
            yil = math.floor(float(tarih["baslangic_sayi"]))
            anahtar = (round(enlem, 6), round(boylam, 6), yil)
            if anahtar in gorulen:
                continue
            gorulen.add(anahtar)
            noktalar.append({"koordinat": [enlem, boylam], "yil": yil})
    return noktalar


def sinir_kontrolu(ust: dict[str, Any], *, kanal: str | None = None) -> list[dict[str, Any]]:
    """Sayfanın konumları için o yıldaki Cliopatria devletini derleyici soketinden sorgular.

    Soket erişilemiyorsa (derleyici bağlı değilse) boş liste döner.
    """
    noktalar = _konum_noktalari(ust)
    if not noktalar:
        return []
    yol = kanal_yolu(kanal)
    if not Path(yol).exists():
        return []
    try:
        yanit = istek_gonder(
            {"islem": "sorgu", "noktalar": noktalar},
            kanal=yol,
            sure=SORGU_SURESI,
        )
    except (OSError, ValueError) as hata:
        kaydet(logging.WARNING, "atlas_sinir_sorgu_hatasi", hata=type(hata).__name__)
        return []
    sonuclar: list[dict[str, Any]] = []
    for oge in yanit.get("sonuclar") or []:
        if not isinstance(oge, dict):
            continue
        sonuclar.append(
            {
                "koordinat": oge["koordinat"],
                "yil": oge["yil"],
                "cliopatria": oge.get("cliopatria"),
            }
        )
    return sonuclar
