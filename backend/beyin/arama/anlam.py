"""Yerel çok dilli gömme ve parça sıralaması."""

import ctypes
import gc
import logging
import time
from collections import defaultdict
from pathlib import Path
from threading import Lock

import numpy as np

from beyin.gunluk import kaydet

from .model_dosyalari import _MODELLER, _model_olustur

SONUC_SINIRI = 50
GOMME_METIN_SINIRI = 6000
VEKTOR_TURU = np.dtype("<f4")
_MODEL_KILIDI = Lock()


# Model kullanılmadığında bu kadar saniye sonra bellekten atılır.
BOSTA_BIRAKMA_SANIYE = 600


def gomulecek_metin(model, metin, *, sorgu=False):
    ayar = _MODELLER.get(model.lower())
    onek = (ayar.sorgu_oneki if sorgu else ayar.parca_oneki) if ayar else ""
    return onek + metin[:GOMME_METIN_SINIRI - len(onek)]


# Süreçteki tek model. Kilit _MODEL_KILIDI ile korunur.
_durum = {"anahtar": None, "model": None, "son": 0.0}


def _yerel_model(ad, onbellek):
    anahtar = (ad, onbellek)
    if _durum["anahtar"] != anahtar:
        _durum.update(anahtar=anahtar, model=None)
        if ad and onbellek.is_dir():
            try:
                _durum["model"] = _model_olustur(ad, onbellek, sadece_yerel=True, tembel=True)
            except Exception as hata:
                kaydet(logging.DEBUG, "anlam_modeli_kullanilamiyor", istisna=type(hata).__name__)
    return _durum["model"]


def bosta_birak(sure=BOSTA_BIRAKMA_SANIYE, *, simdi=None):
    """Belirtilen süre kullanılmayan modeli bellekten atar; sonraki kullanımda yeniden açılır."""
    simdi = time.monotonic() if simdi is None else simdi
    with _MODEL_KILIDI:
        if _durum["model"] is None or simdi - _durum["son"] < sure:
            return False
        _durum.update(anahtar=None, model=None)
    gc.collect()
    _bellegi_iade_et()
    return True


def _bellegi_iade_et():
    # glibc serbest kalan büyük bellek bloklarını kendiliğinden işletim sistemine vermez.
    try:
        ctypes.CDLL("libc.so.6").malloc_trim(0)
    except (OSError, AttributeError):
        pass


class YerelGomucu:
    def __init__(self, ayarlar):
        self.ad = ayarlar.anlam_modeli
        self.onbellek = ayarlar.anlam_onbellegi

    def hazir_mi(self):
        # Tembel açılış: ONNX oturumu ilk çıkarımda yüklenir, burada bellek ayrılmaz.
        with _MODEL_KILIDI:
            return _yerel_model(self.ad, self.onbellek) is not None

    def gom(self, metinler):
        # İlk çıkarım ONNX oturumunu açar. Eşzamanlı sorgular aynı oturumu paylaşır.
        with _MODEL_KILIDI:
            model = _yerel_model(self.ad, self.onbellek)
            if model is None:
                return None
            _durum["son"] = time.monotonic()
            try:
                return list(model.embed(metinler, batch_size=2))
            finally:
                _durum["son"] = time.monotonic()


def birim_vektor(deger):
    vektor = np.asarray(deger, dtype=VEKTOR_TURU)
    if vektor.ndim != 1:
        raise ValueError("Gömme vektörü tek boyutlu olmalı.")
    norm = np.linalg.norm(vektor)
    if not np.isfinite(norm) or norm == 0:
        raise ValueError("Gömme vektörü sonlu ve sıfırdan farklı olmalı.")
    return vektor / norm


def benzerleri_sirala(satirlar, sorgu):
    # İki taraf da birim uzunlukta olduğu için iç çarpım kosinüs benzerliğidir.
    kimlikler, vektorler = [], []
    for parca_id, blob in satirlar:
        if len(blob) == sorgu.nbytes:
            kimlikler.append(parca_id)
            vektorler.append(np.frombuffer(blob, dtype=VEKTOR_TURU))
    if not vektorler:
        return []
    benzerlik = np.stack(vektorler) @ sorgu
    sira = np.argsort(-benzerlik, kind="stable")
    return [kimlikler[i] for i in sira if np.isfinite(benzerlik[i]) and benzerlik[i] > 0][:SONUC_SINIRI]


def siralari_birlestir(fts, anlam):
    puanlar = defaultdict(float)
    for siralama in (fts, anlam):
        for sira, parca_id in enumerate(siralama, 1):
            puanlar[parca_id] += 1 / (60 + sira)
    return sorted(puanlar, key=puanlar.__getitem__, reverse=True)[:SONUC_SINIRI]
