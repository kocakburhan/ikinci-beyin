"""Anlam araması modelinin dosyaları: tanımlar, önbellekten açma ve imaj derlenirken hazırlama.

Bu modül beyin paketinden hiçbir şey içe aktarmaz. İmaj derlenirken tek başına
çalıştırılır; böylece uygulama kodu ya da ayarlar değişince model yeniden indirilmez.
"""

import os
import shutil
import tempfile
from pathlib import Path
from typing import NamedTuple

# 8 bite sıkıştırılmış BAAI/bge-m3 (imaj derlenirken üretilir).
BGE_M3_MODELI = "BAAI/bge-m3-int8"

_INT8_DOSYALARI = ("config.json", "special_tokens_map.json", "tokenizer_config.json", "tokenizer.json")


class _ModelAyari(NamedTuple):
    model: str
    pooling: str
    boyut: int
    ek_dosyalar: tuple[str, ...]
    sorgu_oneki: str = ""
    parca_oneki: str = ""
    # int8: Hugging Face'teki özgün ağırlıklar imaj derlenirken 8 bite sıkıştırılır.
    kaynak: str | None = None


_MODELLER = {
    BGE_M3_MODELI.lower(): _ModelAyari(BGE_M3_MODELI, "CLS", 1024, (), kaynak="BAAI/bge-m3"),
    "baai/bge-m3": _ModelAyari("BAAI/bge-m3", "CLS", 1024, ("onnx/model.onnx_data",)),
    "intfloat/multilingual-e5-small": _ModelAyari(
        "intfloat/multilingual-e5-small", "MEAN", 384, (), "query: ", "passage: ",
    ),
}


def _int8_dizini(onbellek, ayar):
    return Path(onbellek) / ayar.model.replace("/", "--")


def _kaydet_ozel_model(TextEmbedding, ayar):
    from fastembed.common.model_description import ModelSource, PoolingType

    if not any(m["model"].lower() == ayar.model.lower() for m in TextEmbedding.list_supported_models()):
        TextEmbedding.add_custom_model(
            model=ayar.model,
            pooling=PoolingType[ayar.pooling],
            normalization=True,
            sources=ModelSource(hf=ayar.kaynak or ayar.model),
            dim=ayar.boyut,
            model_file="onnx/model.onnx",
            additional_files=list(ayar.ek_dosyalar),
        )


def _model_olustur(ad, onbellek, *, sadece_yerel, tembel):
    from fastembed import TextEmbedding

    ayar = _MODELLER.get(ad.lower())
    secenekler = dict(lazy_load=tembel, threads=2, cuda=False, enable_cpu_mem_arena=False)
    if ayar:
        _kaydet_ozel_model(TextEmbedding, ayar)
        if ayar.kaynak:
            dizin = _int8_dizini(onbellek, ayar)
            if not (dizin / "onnx" / "model.onnx").is_file():
                raise FileNotFoundError("Sıkıştırılmış model önbellekte yok.")
            return TextEmbedding(model_name=ayar.model, specific_model_path=str(dizin), **secenekler)
    return TextEmbedding(model_name=ad, cache_dir=str(onbellek), local_files_only=sadece_yerel, **secenekler)


def _int8_hazirla(ayar, onbellek):
    """Özgün ağırlıkları indirir, 8 bite sıkıştırır, yalnızca sonucu önbellekte bırakır."""
    from huggingface_hub import snapshot_download
    from onnxruntime.quantization import QuantType, quantize_dynamic

    hedef = _int8_dizini(onbellek, ayar)
    with tempfile.TemporaryDirectory() as gecici:
        ozgun = Path(snapshot_download(
            ayar.kaynak, local_dir=Path(gecici) / "ozgun",
            allow_patterns=[*_INT8_DOSYALARI, "onnx/model.onnx", "onnx/model.onnx_data"],
        ))
        (hedef / "onnx").mkdir(parents=True, exist_ok=True)
        for ad in _INT8_DOSYALARI:
            shutil.copyfile(ozgun / ad, hedef / ad)
        quantize_dynamic(str(ozgun / "onnx" / "model.onnx"), str(hedef / "onnx" / "model.onnx"),
                         weight_type=QuantType.QInt8)


def hazirla(ad, onbellek):
    """İmaj derlenirken model dosyalarını önbelleğe alır."""
    if not ad:
        return
    onbellek = Path(onbellek)
    ayar = _MODELLER.get(ad.lower())
    if ayar and ayar.kaynak:
        _int8_hazirla(ayar, onbellek)
        _model_olustur(ad, onbellek, sadece_yerel=True, tembel=False)
    else:
        # Dış ağırlık dosyasının bağlantısını imajın yazılabilir derleme katmanında hazırla.
        _model_olustur(ad, onbellek, sadece_yerel=False, tembel=False)


if __name__ == "__main__":
    hazirla(os.environ.get("BEYIN_ANLAM_MODELI", BGE_M3_MODELI), os.environ["BEYIN_ANLAM_ONBELLEGI"])
