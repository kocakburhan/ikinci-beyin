"""Ağsız atlas-derleyici konteyneri için tek işli Unix soket hizmeti.

Protokol (tek bağlantı = tek istek + SHUT_WR -> tek JSON yanıt):
1. ``{"islem": "derle", "duzeltmeler_yaml": "...", "yer_koordinatlari": {...}, "sadece_siyasi": true}``
   -> ``{"tamam": true, "surum": "<12-hex>", "dizin": {...}}``
2. ``{"islem": "sorgu", "noktalar": [{"koordinat": [enlem, boylam], "yil": 1141}]}``
   -> ``{"tamam": true, "sonuclar": [{"koordinat": [...], "yil": 1141, "cliopatria": "...", "devletler": [...]}]}``
Hata hâlinde: ``{"tamam": false, "hata": "<açıklama>"}``.
"""

from __future__ import annotations

import json
import logging
import math
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Callable

import yaml
from shapely.geometry import Point, shape
from shapely.strtree import STRtree

from duzeltme import SiyasiKayit, _poligon_temizle, cliopatria_yili_to_astronomik

LOG = logging.getLogger(__name__)

KANAL = Path(os.environ.get("ATLAS_KANAL", "/kanal/atlas.sock"))
CIKTI_DIZINI = Path(os.environ.get("ATLAS_CIKTI", "/atlas-veri"))
KAYNAK_DIZINI = Path(os.environ.get("ATLAS_KAYNAK", "/kaynak"))
DERLEME_SURESI = int(os.environ.get("ATLAS_DERLEME_SURESI", "600"))
ADRES_ONEKI = os.environ.get("ATLAS_ADRES_ONEKI", "/atlas-veri/")

MAX_ISTEK_BAYT = 1024 * 1024  # 1 MiB
MAX_SORGU_NOKTA = 200
TUTULAN_SURUM = 2
SURUMLER_DOSYASI = ".surumler.json"
YONETILEN_ONEKLER = (
    "siyasi-",
    "etiketler-",
    "kabartma-",
    "kara-",
    "sehirler-",
    "glifler-",
)
HAT_BETIGI = Path(__file__).resolve().parent / "hat.py"


def _cliopatria_kaynak_yolu(kaynak_dizini: Path) -> Path:
    for ad in ("cliopatria.geojson.zip", "cliopatria.geojson"):
        aday = kaynak_dizini / ad
        if aday.is_file():
            return aday
    raise FileNotFoundError(f"Cliopatria kaynağı bulunamadı: {kaynak_dizini}")


def duzeltmeler_yaml_dogrula(metin: str, *, max_bayt: int = MAX_ISTEK_BAYT) -> list[dict[str, Any]]:
    """``sinir-duzeltmeleri.yaml`` içeriğini boyut ve güvenli YAML açısından doğrular."""
    if not isinstance(metin, str):
        raise ValueError("duzeltmeler_yaml metin olmalıdır.")
    if len(metin.encode("utf-8")) > max_bayt:
        raise ValueError("Düzeltme dosyası boyut sınırını aştı.")
    if not metin.strip():
        return []
    veri = yaml.safe_load(metin)
    if veri is None:
        return []
    if isinstance(veri, dict):
        liste = veri.get("duzeltmeler", [])
        if liste is None:
            return []
    elif isinstance(veri, list):
        liste = veri
    else:
        raise ValueError("Geçersiz düzeltme YAML biçimi.")
    if not isinstance(liste, list) or not all(isinstance(o, dict) for o in liste):
        raise ValueError("duzeltmeler listesi nesnelerden oluşmalıdır.")
    return liste


def yer_koordinatlari_dogrula(ham: Any) -> dict[str, list[float]]:
    """İsteğe bağlı ``yer_koordinatlari`` eşlemesini doğrular."""
    if ham is None:
        return {}
    if not isinstance(ham, dict):
        raise ValueError("yer_koordinatlari bir sözlük olmalıdır.")
    sonuc: dict[str, list[float]] = {}
    for anahtar, deger in ham.items():
        if not isinstance(anahtar, str) or not anahtar.strip():
            continue
        if not isinstance(deger, (list, tuple)) or len(deger) != 2:
            raise ValueError(f"Geçersiz yer koordinatı: {anahtar}")
        enlem, boylam = float(deger[0]), float(deger[1])
        if not (math.isfinite(enlem) and math.isfinite(boylam)):
            raise ValueError(f"Geçersiz yer koordinatı: {anahtar}")
        if not (-90.0 <= enlem <= 90.0 and -180.0 <= boylam <= 180.0):
            raise ValueError(f"Koordinat aralık dışında: {anahtar}")
        sonuc[anahtar] = [enlem, boylam]
    return sonuc


def dizin_dosyalari(dizin: dict[str, Any], adres_oneki: str = ADRES_ONEKI) -> set[str]:
    """Bir ``dizin.json`` nesnesinin başvurduğu üst düzey dosya/dizin adlarını döner."""
    adlar: set[str] = set()

    def ekle(adres: Any) -> None:
        if not isinstance(adres, str) or not adres.startswith(adres_oneki):
            return
        goreli = adres[len(adres_oneki) :]
        if not goreli:
            return
        adlar.add(goreli.split("/", 1)[0])

    ekle(dizin.get("siyasi"))
    for dilim in dizin.get("siyasi_dilimler") or []:
        if isinstance(dilim, dict):
            ekle(dilim.get("adres"))
    ekle(dizin.get("etiketler"))
    zemin = dizin.get("zemin")
    if isinstance(zemin, dict):
        for anahtar in ("kabartma", "kara", "sehirler"):
            ekle(zemin.get(anahtar))
    ekle(dizin.get("glifler"))
    return adlar


def _dizin_oku(cikti_dizini: Path) -> dict[str, Any] | None:
    yol = cikti_dizini / "dizin.json"
    if not yol.is_file():
        return None
    try:
        veri = json.loads(yol.read_text(encoding="utf-8"))
        return veri if isinstance(veri, dict) else None
    except (OSError, ValueError):
        return None


def surumleri_guncelle_ve_temizle(
    cikti_dizini: Path,
    yeni_dizin: dict[str, Any],
    onceki_dizin: dict[str, Any] | None = None,
    *,
    tutulan_surum: int = TUTULAN_SURUM,
    adres_oneki: str = ADRES_ONEKI,
) -> list[str]:
    """Son ``tutulan_surum`` sürümü korur, daha eski sürümlere ait dosyaları temizler."""
    kayit_yolu = cikti_dizini / SURUMLER_DOSYASI
    surumler: list[dict[str, Any]] = []
    if kayit_yolu.is_file():
        try:
            ham = json.loads(kayit_yolu.read_text(encoding="utf-8"))
            if isinstance(ham, list):
                surumler = [s for s in ham if isinstance(s, dict) and isinstance(s.get("dizin"), dict)]
        except (OSError, ValueError):
            surumler = []
    elif onceki_dizin and isinstance(onceki_dizin.get("surum"), str):
        surumler = [{"surum": onceki_dizin["surum"], "dizin": onceki_dizin}]

    yeni_surum = str(yeni_dizin.get("surum", ""))
    surumler = [s for s in surumler if s.get("surum") != yeni_surum]
    surumler.insert(0, {"surum": yeni_surum, "dizin": yeni_dizin})
    surumler = surumler[: max(1, tutulan_surum)]

    gecici = cikti_dizini / f"{SURUMLER_DOSYASI}.tmp"
    gecici.write_text(json.dumps(surumler, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    gecici.replace(kayit_yolu)

    korunan: set[str] = set()
    for s in surumler:
        korunan.update(dizin_dosyalari(s["dizin"], adres_oneki=adres_oneki))

    silinenler: list[str] = []
    for yol in sorted(cikti_dizini.iterdir(), key=lambda p: p.name):
        ad = yol.name
        if ad.startswith(".") or ad in {"dizin.json", "kaynak-ozeti.json"}:
            continue
        if not ad.startswith(YONETILEN_ONEKLER):
            continue
        if ad in korunan:
            continue
        if yol.is_dir():
            shutil.rmtree(yol)
        else:
            yol.unlink(missing_ok=True)
        silinenler.append(ad)
    return silinenler


def _cliopatria_kayitlarini_oku(kaynak_yolu: Path) -> list[SiyasiKayit]:
    """Cliopatria GeoJSON veya .zip içindeki POLITY kayıtlarını bellekten okur."""
    if kaynak_yolu.suffix.lower() == ".zip":
        with zipfile.ZipFile(kaynak_yolu, "r") as zf:
            adlar = [n for n in zf.namelist() if n.lower().endswith(".geojson")]
            if not adlar:
                raise ValueError(f"Zip içinde .geojson bulunamadı: {kaynak_yolu}")
            with zf.open(adlar[0]) as f:
                veri = json.load(f)
    else:
        with kaynak_yolu.open("r", encoding="utf-8") as f:
            veri = json.load(f)

    kayitlar: list[SiyasiKayit] = []
    for ozellik in veri.get("features", []):
        props = ozellik.get("properties") or {}
        if props.get("Type") != "POLITY":
            continue
        geom_raw = ozellik.get("geometry")
        if not geom_raw:
            continue
        geom = _poligon_temizle(shape(geom_raw))
        if geom is None:
            continue
        bas = cliopatria_yili_to_astronomik(int(props["FromYear"]))
        son = cliopatria_yili_to_astronomik(int(props["ToYear"]))
        if bas > son:
            bas, son = son, bas
        kayitlar.append(
            SiyasiKayit(
                ad=str(props.get("Name") or "").strip(),
                wd=str(props.get("Wikidata") or "").strip(),
                bas=bas,
                son=son,
                geom=geom,
            )
        )
    return kayitlar


class SinirSorgulayici:
    """Cliopatria kayıtları üzerinde tembel yüklü (nokta, yıl) -> devlet sorgulayıcısı."""

    def __init__(self, kaynak_dizini: Path) -> None:
        self._kaynak_dizini = kaynak_dizini
        self._kayitlar: list[SiyasiKayit] | None = None
        self._agac: STRtree | None = None

    def _yukle(self) -> tuple[list[SiyasiKayit], STRtree]:
        if self._kayitlar is None or self._agac is None:
            kaynak_yolu = _cliopatria_kaynak_yolu(self._kaynak_dizini)
            LOG.info("Sorgu için Cliopatria yükleniyor: %s", kaynak_yolu)
            self._kayitlar = _cliopatria_kayitlarini_oku(kaynak_yolu)
            self._agac = STRtree([k.geom for k in self._kayitlar])
        return self._kayitlar, self._agac

    def sorgula(self, noktalar: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not isinstance(noktalar, list):
            raise ValueError("noktalar bir liste olmalıdır.")
        if len(noktalar) > MAX_SORGU_NOKTA:
            raise ValueError(f"En fazla {MAX_SORGU_NOKTA} nokta sorgulanabilir.")
        if not noktalar:
            return []

        dogrulanmis: list[tuple[float, float, int]] = []
        for oge in noktalar:
            if not isinstance(oge, dict):
                raise ValueError("Her sorgu öğesi bir nesne olmalıdır.")
            koord = oge.get("koordinat")
            yil_ham = oge.get("yil")
            if not isinstance(koord, (list, tuple)) or len(koord) != 2:
                raise ValueError("koordinat [enlem, boylam] biçiminde olmalıdır.")
            if isinstance(koord[0], bool) or isinstance(koord[1], bool):
                raise ValueError("Koordinat sayısal olmalıdır.")
            if isinstance(yil_ham, bool) or not isinstance(yil_ham, (int, float)):
                raise ValueError("yil sayısal olmalıdır.")
            enlem, boylam = float(koord[0]), float(koord[1])
            if not (math.isfinite(enlem) and math.isfinite(boylam) and math.isfinite(float(yil_ham))):
                raise ValueError("Koordinat veya yıl geçersiz.")
            if not (-90.0 <= enlem <= 90.0 and -180.0 <= boylam <= 180.0):
                raise ValueError("Koordinat aralık dışında.")
            yil = math.floor(float(yil_ham))
            dogrulanmis.append((enlem, boylam, yil))

        kayitlar, agac = self._yukle()
        sonuclar: list[dict[str, Any]] = []
        for enlem, boylam, yil in dogrulanmis:
            pt = Point(boylam, enlem)
            adaylar = agac.query(pt, predicate="intersects").tolist()
            devletler = sorted(
                {
                    kayitlar[idx].ad
                    for idx in adaylar
                    if kayitlar[idx].bas <= yil <= kayitlar[idx].son
                    and kayitlar[idx].geom.covers(pt)
                }
            )
            sonuclar.append(
                {
                    "koordinat": [enlem, boylam],
                    "yil": yil,
                    "cliopatria": ", ".join(devletler) if devletler else None,
                    "devletler": devletler,
                }
            )
        return sonuclar


def derlemeyi_calistir(
    *,
    kaynak_dizini: Path,
    cikti_dizini: Path,
    duzeltmeler_yaml: str = "",
    yer_koordinatlari: dict[str, list[float]] | None = None,
    sadece_siyasi: bool = True,
    sure_siniri: int = DERLEME_SURESI,
    adres_oneki: str = ADRES_ONEKI,
    tutulan_surum: int = TUTULAN_SURUM,
) -> dict[str, Any]:
    """``hat.py`` alt sürecini süre sınırı ile çalıştırır ve eski sürümleri temizler."""
    duzeltmeler_yaml_dogrula(duzeltmeler_yaml)
    yer_koord = yer_koordinatlari_dogrula(yer_koordinatlari)
    kaynak_yolu = _cliopatria_kaynak_yolu(kaynak_dizini)

    cikti_dizini.mkdir(parents=True, exist_ok=True)
    onceki_dizin = _dizin_oku(cikti_dizini)

    with (
        tempfile.TemporaryDirectory(prefix="atlas-girdi-") as girdi_tmp,
        tempfile.TemporaryDirectory(prefix=".atlas-onbellek-", dir=cikti_dizini) as onbellek_tmp,
    ):
        komut = [
            sys.executable,
            str(HAT_BETIGI),
            "--kaynak",
            str(kaynak_yolu),
            "--cikti",
            str(cikti_dizini),
            "--zemin-dizini",
            str(kaynak_dizini),
            "--font-dizini",
            str(kaynak_dizini),
            "--onbellek",
            onbellek_tmp,
            "--adres-oneki",
            adres_oneki,
            "--agsiz",
        ]
        if sadece_siyasi:
            komut.append("--sadece-siyasi")
        if duzeltmeler_yaml.strip():
            duz_yol = Path(girdi_tmp) / "sinir-duzeltmeleri.yaml"
            duz_yol.write_text(duzeltmeler_yaml, encoding="utf-8")
            komut.extend(["--duzeltmeler", str(duz_yol)])
        if yer_koord:
            yer_yol = Path(girdi_tmp) / "yer-koordinatlari.yaml"
            yer_yol.write_text(
                yaml.safe_dump(yer_koord, allow_unicode=True, sort_keys=True),
                encoding="utf-8",
            )
            komut.extend(["--yer-koordinatlari", str(yer_yol)])

        LOG.info("Atlas derleme başlıyor (sadece_siyasi=%s, sure=%ds).", sadece_siyasi, sure_siniri)
        try:
            subprocess.run(
                komut,
                check=True,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=sure_siniri,
            )
        except subprocess.TimeoutExpired as hata:
            LOG.error("Atlas derleme süre sınırını aştı (%ds).", sure_siniri)
            raise TimeoutError("Atlas derleme süresi aşıldı.") from hata
        except subprocess.CalledProcessError as hata:
            hata_cikti = (hata.stderr or "").strip().splitlines()
            ozet = hata_cikti[-1] if hata_cikti else f"çıkış kodu {hata.returncode}"
            LOG.error("Atlas derleme başarısız: %s", ozet)
            raise RuntimeError(f"Atlas derleme başarısız: {ozet}") from hata

    yeni_dizin = _dizin_oku(cikti_dizini)
    if not yeni_dizin:
        raise RuntimeError("Derleme sonrasında dizin.json okunamadı.")

    silinenler = surumleri_guncelle_ve_temizle(
        cikti_dizini,
        yeni_dizin,
        onceki_dizin,
        tutulan_surum=tutulan_surum,
        adres_oneki=adres_oneki,
    )
    if silinenler:
        LOG.info("Eski sürümlerden %d öğe temizlendi.", len(silinenler))
    return yeni_dizin


def istek_isle(
    ham: bytes,
    *,
    kaynak_dizini: Path,
    cikti_dizini: Path,
    sorgulayici: SinirSorgulayici,
    derleyici: Callable[..., dict[str, Any]] = derlemeyi_calistir,
    max_istek_bayt: int = MAX_ISTEK_BAYT,
    sure_siniri: int = DERLEME_SURESI,
) -> dict[str, Any]:
    """Tek bir soket isteğini işler ve JSON-uyumlu yanıt sözlüğü döner."""
    try:
        if len(ham) > max_istek_bayt:
            raise ValueError("İstek boyut sınırını aştı.")
        istek = json.loads(ham.decode("utf-8"))
        if not isinstance(istek, dict):
            raise ValueError("İstek bir JSON nesnesi olmalıdır.")
        islem = istek.get("islem")
        if islem == "derle":
            duz_yaml = istek.get("duzeltmeler_yaml", "")
            yer_koord = istek.get("yer_koordinatlari")
            sadece_siyasi = bool(istek.get("sadece_siyasi", True))
            duzeltmeler_yaml_dogrula(duz_yaml, max_bayt=max_istek_bayt)
            yer_koordinatlari_dogrula(yer_koord)
            dizin = derleyici(
                kaynak_dizini=kaynak_dizini,
                cikti_dizini=cikti_dizini,
                duzeltmeler_yaml=duz_yaml,
                yer_koordinatlari=yer_koord,
                sadece_siyasi=sadece_siyasi,
                sure_siniri=sure_siniri,
            )
            return {"tamam": True, "surum": dizin["surum"], "dizin": dizin}
        if islem == "sorgu":
            sonuclar = sorgulayici.sorgula(istek.get("noktalar", []))
            return {"tamam": True, "sonuclar": sonuclar}
        raise ValueError(f"Bilinmeyen işlem: {islem!r}")
    except (
        ValueError,
        TypeError,
        KeyError,
        UnicodeDecodeError,
        yaml.YAMLError,
        TimeoutError,
        RuntimeError,
        OSError,
    ) as hata:
        LOG.warning("Soket isteği başarısız (%s): %s", type(hata).__name__, hata)
        return {"tamam": False, "hata": str(hata) or type(hata).__name__}


def _istek_oku(baglanti: socket.socket, max_bayt: int) -> bytes:
    parcalar: list[bytes] = []
    toplam = 0
    while True:
        veri = baglanti.recv(65536)
        if not veri:
            break
        toplam += len(veri)
        if toplam > max_bayt:
            return b"x" * (max_bayt + 1)
        parcalar.append(veri)
    return b"".join(parcalar)


def _artik_gecicileri_temizle(cikti_dizini: Path) -> None:
    if not cikti_dizini.is_dir():
        return
    for yol in cikti_dizini.iterdir():
        if yol.is_dir() and yol.name.startswith((".atlas-onbellek-", "atlas-")):
            shutil.rmtree(yol, ignore_errors=True)


def hizmet_calistir(
    *,
    kanal: Path = KANAL,
    kaynak_dizini: Path = KAYNAK_DIZINI,
    cikti_dizini: Path = CIKTI_DIZINI,
    sure_siniri: int = DERLEME_SURESI,
    max_istek_bayt: int = MAX_ISTEK_BAYT,
    ilk_derleme: bool = True,
) -> None:
    """İlk açılış kontrolünü yapar ve Unix soket üzerinde tek işli döngüyü başlatır."""
    os.umask(0o022)
    cikti_dizini.mkdir(parents=True, exist_ok=True)
    _artik_gecicileri_temizle(cikti_dizini)

    if ilk_derleme and not (cikti_dizini / "dizin.json").is_file():
        LOG.info("dizin.json bulunamadı; düzeltmesiz ilk tam derleme başlatılıyor.")
        derlemeyi_calistir(
            kaynak_dizini=kaynak_dizini,
            cikti_dizini=cikti_dizini,
            duzeltmeler_yaml="",
            sadece_siyasi=False,
            sure_siniri=sure_siniri,
        )

    sorgulayici = SinirSorgulayici(kaynak_dizini)
    kanal.parent.mkdir(parents=True, exist_ok=True)
    kanal.unlink(missing_ok=True)

    dur = False

    def _durdur(_sig: int, _frame: Any) -> None:
        nonlocal dur
        dur = True

    signal.signal(signal.SIGTERM, _durdur)
    signal.signal(signal.SIGINT, _durdur)

    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sunucu:
        sunucu.bind(str(kanal))
        os.chmod(kanal, 0o660)
        sunucu.listen(1)
        sunucu.settimeout(1.0)
        LOG.info("Atlas derleyici hizmeti dinliyor: %s", kanal)
        try:
            while not dur:
                try:
                    baglanti, _ = sunucu.accept()
                except socket.timeout:
                    continue
                except OSError:
                    if dur:
                        break
                    raise
                with baglanti:
                    baglanti.settimeout(15.0)
                    try:
                        ham = _istek_oku(baglanti, max_istek_bayt)
                        yanit = istek_isle(
                            ham,
                            kaynak_dizini=kaynak_dizini,
                            cikti_dizini=cikti_dizini,
                            sorgulayici=sorgulayici,
                            max_istek_bayt=max_istek_bayt,
                            sure_siniri=sure_siniri,
                        )
                        baglanti.sendall(
                            json.dumps(yanit, ensure_ascii=False).encode("utf-8")
                        )
                    except OSError as hata:
                        LOG.warning("Soket bağlantı hatası: %s", hata)
        finally:
            kanal.unlink(missing_ok=True)


def main() -> int:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s"
    )
    hizmet_calistir()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
