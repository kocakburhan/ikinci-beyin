"""Tarih Atlası sınır düzeltme uygulayıcısı (SEMA §13).

Yalnızca ``durum: dogrulandi`` kayıtları uygulanır.
Kapsam geometrisi: ``yerler`` (+ ``yaricap_km`` tampon) ve ``bolge``
(Natural Earth admin-1 ``adm1_code`` geometrileri).
Yalnızca ``kaldir`` listesindeki devletlerden çıkarma yapılır; komşu ve
örtüşen diğer devletlerin geometrisi değişmez.
"""

from __future__ import annotations

import json
import logging
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pyproj
import yaml
from shapely.geometry import MultiPolygon, Point, Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import transform, unary_union
from shapely.validation import make_valid

LOG = logging.getLogger(__name__)

_QID_RE = re.compile(r"^Q\d+$")
_WGS84 = pyproj.CRS("EPSG:4326")


@dataclass
class SiyasiKayit:
    """Tek bir devlet-yıl aralığı poligon kaydı (astronomik yıllarla)."""

    ad: str
    wd: str
    bas: int
    son: int
    geom: BaseGeometry
    alan_km2: float | None = None
    belirsiz: bool = False


def cliopatria_yili_to_astronomik(yil: int) -> int:
    """Cliopatria yılını astronomik yıla (0 = MÖ 1, -1 = MÖ 2) çevirir.

    Cliopatria verisinde:
    - Pozitif yıllar MS (1 = MS 1, 1141 = MS 1141).
    - Negatif yıllar tarihsel MÖ (-3400 = MÖ 3400, -31 = MÖ 31, -14 = MÖ 14).
    - 1 CE öncesinde biten 5 kayıtta ToYear = 0 kullanılmıştır (FromYear = 1'den
      önceki yıl, yani MÖ 1).
    Bu nedenle y >= 0 değerleri aynen kalır, y < 0 değerleri y + 1 olur.
    """
    return yil if yil >= 0 else yil + 1


def _poligon_temizle(geom: BaseGeometry | None) -> BaseGeometry | None:
    """Geometriyi geçerli hâle getirir ve yalnızca poligonal parçaları korur."""
    if geom is None or geom.is_empty:
        return None
    if not geom.is_valid:
        geom = make_valid(geom)
    if geom.is_empty:
        return None
    if isinstance(geom, (Polygon, MultiPolygon)):
        return geom if geom.area > 0 else None
    parcalar: list[Polygon] = []
    for parca in getattr(geom, "geoms", []):
        if isinstance(parca, Polygon) and parca.area > 0:
            parcalar.append(parca)
        elif isinstance(parca, MultiPolygon):
            parcalar.extend(p for p in parca.geoms if p.area > 0)
    if not parcalar:
        return None
    if len(parcalar) == 1:
        return parcalar[0]
    return MultiPolygon(parcalar)


def nokta_tampon_km(enlem: float, boylam: float, yaricap_km: float) -> Polygon:
    """Verilen (enlem, boylam) çevresinde ``yaricap_km`` yarıçaplı WGS84 dairesi."""
    if yaricap_km <= 0:
        raise ValueError(f"yaricap_km pozitif olmalıdır: {yaricap_km}")
    aeqd = pyproj.CRS.from_proj4(
        f"+proj=aeqd +lat_0={enlem} +lon_0={boylam} +units=m +datum=WGS84"
    )
    geri = pyproj.Transformer.from_crs(aeqd, _WGS84, always_xy=True).transform
    daire_m = Point(0.0, 0.0).buffer(yaricap_km * 1000.0, quad_segs=24)
    daire_wgs84 = transform(geri, daire_m)
    temiz = _poligon_temizle(daire_wgs84)
    assert isinstance(temiz, Polygon)
    return temiz


def yil_araligi_coz(ham: Any) -> tuple[int, int]:
    """``yillar`` alanını (bas, son) astronomik yıl çiftine çevirir.

    Örnekler: ``"1194/1258"``, ``1141``, ``"-330/-323"``.
    """
    if isinstance(ham, int):
        return ham, ham
    metin = str(ham).strip()
    if "/" in metin:
        parcalar = metin.split("/", 1)
        bas = int(parcalar[0].strip())
        son = int(parcalar[1].strip())
    else:
        bas = son = int(metin)
    if bas > son:
        raise ValueError(f"Geçersiz yıl aralığı: {ham!r}")
    return bas, son


def _eslesir_mi(kayit: SiyasiKayit, hedef: str) -> bool:
    hedef = str(hedef).strip()
    if not hedef:
        return False
    if kayit.wd and kayit.wd == hedef:
        return True
    return kayit.ad == hedef


def _kapsam_geometrisi(
    kapsam: dict[str, Any],
    yer_koordinatlari: dict[str, tuple[float, float]] | None = None,
    bolge_geometrileri: dict[str, BaseGeometry] | None = None,
) -> BaseGeometry | None:
    parcalar: list[BaseGeometry] = []

    bolgeler = kapsam.get("bolge") or []
    for kod in bolgeler:
        if bolge_geometrileri and kod in bolge_geometrileri:
            temiz = _poligon_temizle(bolge_geometrileri[kod])
            if temiz is not None:
                parcalar.append(temiz)
        else:
            LOG.warning(
                "Admin-1 bölge geometrisi bulunamadı: %s", kod
            )

    yerler = kapsam.get("yerler") or []
    for oge in yerler:
        if not isinstance(oge, dict):
            continue
        yaricap = float(oge.get("yaricap_km", 0))
        koord = oge.get("koordinat")
        if koord is None and yer_koordinatlari and oge.get("yer"):
            koord = yer_koordinatlari.get(str(oge["yer"]))
        if koord is None:
            LOG.warning("Yer koordinatı bulunamadı: %r", oge)
            continue
        enlem, boylam = float(koord[0]), float(koord[1])
        parcalar.append(nokta_tampon_km(enlem, boylam, yaricap))

    if not parcalar:
        return None
    birlesik = unary_union(parcalar)
    return _poligon_temizle(birlesik)


def _eksik_araliklar(
    duz_bas: int, duz_son: int, kaplanan: list[tuple[int, int]]
) -> list[tuple[int, int]]:
    """[duz_bas, duz_son] içinden ``kaplanan`` aralıkları çıkarır."""
    if not kaplanan:
        return [(duz_bas, duz_son)]
    sirali = sorted(kaplanan)
    birlesik: list[list[int]] = []
    for a, b in sirali:
        a = max(a, duz_bas)
        b = min(b, duz_son)
        if a > b:
            continue
        if birlesik and a <= birlesik[-1][1] + 1:
            birlesik[-1][1] = max(birlesik[-1][1], b)
        else:
            birlesik.append([a, b])

    eksikler: list[tuple[int, int]] = []
    imlec = duz_bas
    for a, b in birlesik:
        if imlec < a:
            eksikler.append((imlec, a - 1))
        imlec = b + 1
    if imlec <= duz_son:
        eksikler.append((imlec, duz_son))
    return eksikler


def admin1_geometrilerini_yukle(
    kaynak_yolu: str | Path,
    kodlar: set[str] | None = None,
) -> dict[str, BaseGeometry]:
    """Natural Earth admin-1 (1:10m) dosyasından ``adm1_code`` -> geometri sözlüğü yükler.

    ``.zip`` (shapefile arşivi), ``.shp``, ``.geojson`` veya ``.ndjson`` kabul eder.
    ``kodlar`` verilirse yalnızca istenen ``adm1_code`` değerleri belleğe alınır.
    """
    yol = Path(kaynak_yolu)
    if not yol.is_file():
        raise FileNotFoundError(f"Admin-1 kaynağı bulunamadı: {yol}")

    sonuc: dict[str, BaseGeometry] = {}
    if yol.suffix.lower() in {".geojson", ".json"}:
        veri = json.loads(yol.read_text(encoding="utf-8"))
        ozellikler = veri.get("features", [])
        for oz in ozellikler:
            props = oz.get("properties") or {}
            kod = str(props.get("adm1_code") or props.get("ADM1_CODE") or "").strip()
            if not kod or (kodlar is not None and kod not in kodlar):
                continue
            geom_raw = oz.get("geometry")
            if not geom_raw:
                continue
            temiz = _poligon_temizle(shape(geom_raw))
            if temiz is not None:
                sonuc[kod] = temiz
        return sonuc

    ogr_girdi = f"/vsizip/{yol}" if yol.suffix.lower() == ".zip" else str(yol)
    komut = [
        "ogr2ogr",
        "-f",
        "GeoJSONSeq",
        "/vsistdout/",
        ogr_girdi,
        "-select",
        "adm1_code",
    ]
    if kodlar:
        # Yalnızca gerekli adm1_code değerlerini filtrele (hızlı yükleme)
        guvenli_kodlar = [k for k in sorted(kodlar) if re.fullmatch(r"[A-Za-z0-9_+-]+", k)]
        if guvenli_kodlar:
            liste = ",".join(f"'{k}'" for k in guvenli_kodlar)
            komut.extend(["-where", f"adm1_code IN ({liste})"])

    proc = subprocess.run(
        komut,
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    for satir in proc.stdout.splitlines():
        satir = satir.strip().lstrip("\x1e")
        if not satir:
            continue
        oz = json.loads(satir)
        props = oz.get("properties") or {}
        kod = str(props.get("adm1_code") or props.get("ADM1_CODE") or "").strip()
        if not kod or (kodlar is not None and kod not in kodlar):
            continue
        geom_raw = oz.get("geometry")
        if not geom_raw:
            continue
        temiz = _poligon_temizle(shape(geom_raw))
        if temiz is not None:
            sonuc[kod] = temiz
    LOG.info("Admin-1 geometrileri yüklendi: %d bölge (%s)", len(sonuc), yol.name)
    return sonuc


def duzeltmeleri_yukle(yol: str | Path) -> list[dict[str, Any]]:
    """``sinir-duzeltmeleri.yaml`` dosyasını okur."""
    veri = yaml.safe_load(Path(yol).read_text(encoding="utf-8"))
    if not veri:
        return []
    liste = veri.get("duzeltmeler") if isinstance(veri, dict) else veri
    if not isinstance(liste, list):
        raise ValueError("duzeltmeler bir liste olmalıdır.")
    return [oge for oge in liste if isinstance(oge, dict)]


def duzeltmeleri_uygula(
    kayitlar: list[SiyasiKayit],
    duzeltmeler: list[dict[str, Any]],
    *,
    yer_koordinatlari: dict[str, tuple[float, float]] | None = None,
    bolge_geometrileri: dict[str, BaseGeometry] | None = None,
) -> list[SiyasiKayit]:
    """Doğrulanmış sınır düzeltmelerini ``kayitlar`` listesine uygular.

    - Yalnızca ``durum == "dogrulandi"`` olanlar işlenir.
    - ``oncelik`` değerine göre artan sırada uygulanır (yüksek öncelik son sözü söyler).
    - Satır yıl aralıkları düzeltme sınırlarında bölünür.
    - Yalnızca ``kaldir`` listesindeki devletlerden çıkarma yapılır.
    - ``ekle`` hedefi mevcutsa birleştirilir, eksik yıllarda yeni kayıt eklenir;
      ``ekle == "belirsiz"`` ise ``belirsiz=True`` alanı eklenir.
    """
    uygulanacak = [
        d for d in duzeltmeler if str(d.get("durum", "")).strip() == "dogrulandi"
    ]
    uygulanacak.sort(key=lambda d: (int(d.get("oncelik", 0)), str(d.get("id", ""))))

    sonuc = list(kayitlar)
    for duz in uygulanacak:
        kapsam = duz.get("kapsam") or {}
        kapsam_geom = _kapsam_geometrisi(
            kapsam,
            yer_koordinatlari=yer_koordinatlari,
            bolge_geometrileri=bolge_geometrileri,
        )
        if kapsam_geom is None:
            LOG.warning("Düzeltme kapsamı boş, atlandı: %s", duz.get("id"))
            continue

        duz_bas, duz_son = yil_araligi_coz(duz["yillar"])
        kaldir_listesi = [str(k) for k in (duz.get("kaldir") or [])]
        ekle_hedef = str(duz.get("ekle", "")).strip()

        # 1. Yalnızca kaldir listesindeki devletlerden çıkar (yıl bölerek)
        if kaldir_listesi:
            yeni_sonuc: list[SiyasiKayit] = []
            for k in sonuc:
                if (
                    k.bas <= duz_son
                    and k.son >= duz_bas
                    and any(_eslesir_mi(k, h) for h in kaldir_listesi)
                ):
                    if k.bas < duz_bas:
                        yeni_sonuc.append(
                            SiyasiKayit(
                                ad=k.ad,
                                wd=k.wd,
                                bas=k.bas,
                                son=duz_bas - 1,
                                geom=k.geom,
                                alan_km2=k.alan_km2,
                                belirsiz=k.belirsiz,
                            )
                        )
                    ov_bas = max(k.bas, duz_bas)
                    ov_son = min(k.son, duz_son)
                    fark = _poligon_temizle(k.geom.difference(kapsam_geom))
                    if fark is not None:
                        yeni_sonuc.append(
                            SiyasiKayit(
                                ad=k.ad,
                                wd=k.wd,
                                bas=ov_bas,
                                son=ov_son,
                                geom=fark,
                                alan_km2=None,
                                belirsiz=k.belirsiz,
                            )
                        )
                    if k.son > duz_son:
                        yeni_sonuc.append(
                            SiyasiKayit(
                                ad=k.ad,
                                wd=k.wd,
                                bas=duz_son + 1,
                                son=k.son,
                                geom=k.geom,
                                alan_km2=k.alan_km2,
                                belirsiz=k.belirsiz,
                            )
                        )
                else:
                    yeni_sonuc.append(k)
            sonuc = yeni_sonuc

        # 2. ekle hedefine ekle
        if not ekle_hedef:
            continue

        if ekle_hedef == "belirsiz":
            sonuc.append(
                SiyasiKayit(
                    ad="Belirsiz",
                    wd="",
                    bas=duz_bas,
                    son=duz_son,
                    geom=kapsam_geom,
                    alan_km2=None,
                    belirsiz=True,
                )
            )
            continue

        # Hedef devleti diğer yıllardan tanımak için ad/wd örneği bul
        bilinen_ad: str | None = None
        bilinen_wd: str | None = None
        for k in sonuc:
            if _eslesir_mi(k, ekle_hedef):
                bilinen_ad = k.ad
                bilinen_wd = k.wd
                break

        kaplanan: list[tuple[int, int]] = []
        yeni_sonuc = []
        for k in sonuc:
            if k.bas <= duz_son and k.son >= duz_bas and _eslesir_mi(k, ekle_hedef):
                if k.bas < duz_bas:
                    yeni_sonuc.append(
                        SiyasiKayit(
                            ad=k.ad,
                            wd=k.wd,
                            bas=k.bas,
                            son=duz_bas - 1,
                            geom=k.geom,
                            alan_km2=k.alan_km2,
                            belirsiz=k.belirsiz,
                        )
                    )
                ov_bas = max(k.bas, duz_bas)
                ov_son = min(k.son, duz_son)
                kaplanan.append((ov_bas, ov_son))
                birlesik = _poligon_temizle(k.geom.union(kapsam_geom))
                if birlesik is not None:
                    yeni_sonuc.append(
                        SiyasiKayit(
                            ad=k.ad,
                            wd=k.wd,
                            bas=ov_bas,
                            son=ov_son,
                            geom=birlesik,
                            alan_km2=None,
                            belirsiz=k.belirsiz,
                        )
                    )
                if k.son > duz_son:
                    yeni_sonuc.append(
                        SiyasiKayit(
                            ad=k.ad,
                            wd=k.wd,
                            bas=duz_son + 1,
                            son=k.son,
                            geom=k.geom,
                            alan_km2=k.alan_km2,
                            belirsiz=k.belirsiz,
                        )
                    )
            else:
                yeni_sonuc.append(k)

        # Hedef devletin Cliopatria'da hiç olmadığı alt aralıklar için yeni alan ekle
        eksikler = _eksik_araliklar(duz_bas, duz_son, kaplanan)
        if eksikler:
            if bilinen_ad is not None:
                hedef_ad = bilinen_ad
                hedef_wd = bilinen_wd or ""
            elif _QID_RE.fullmatch(ekle_hedef):
                hedef_ad = ekle_hedef
                hedef_wd = ekle_hedef
            else:
                hedef_ad = ekle_hedef
                hedef_wd = ""
            for e_bas, e_son in eksikler:
                yeni_sonuc.append(
                    SiyasiKayit(
                        ad=hedef_ad,
                        wd=hedef_wd,
                        bas=e_bas,
                        son=e_son,
                        geom=kapsam_geom,
                        alan_km2=None,
                        belirsiz=False,
                    )
                )
        sonuc = yeni_sonuc

    return sonuc
