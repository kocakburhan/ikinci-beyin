# Tarih Atlası P4a — Ön Deney Raporu (Karar Kapısı)

Bu deney, gerçek Cliopatria verisi (`cliopatria.geojson`, SHA-256: `b099e8dd5efb1e7572b3ad59f5b69e2229fcd1688a46aaaefcb45cd99eb6d8d9`, 170 MiB / 177 MB, 13.246 özellik, `Type == POLITY` 12.869 kayıt, 1.594 benzersiz devlet) üzerinde `atlas-derleyici` Docker imajında (tippecanoe 2.79.0, pmtiles 1.31.2, GDAL 3.6.2, Shapely 2.0.7, ağsız) yapılmıştır.

Hedef eşikler (`docs/TARIH-ATLASI-PLANI.md` §1.3, R3):
- Toplam arşiv boyutu: **< 60 MB**
- `z0–z3` karo başına boyut: **< 500 KB**
- Küçük devletlerde (`Area < 20.000 km²`) `z5` görünürlük kaybı olmaması

---

## 1. Yıl sözleşmesi bulgusu (Cliopatria ↔ astronomik yıl)

`backend/beyin/wiki/zaman.py` astronomik yıl kullanır (`1 = MS 1`, `0 = MÖ 1`, `-1 = MÖ 2`, `-3399 = MÖ 3400`).

Cliopatria README *"negative for BCE, positive for CE"* der; ham veri incelendiğinde şu kesin yapı görüldü:
- `FromYear == 0`: **0 kayıt**
- `ToYear == -1`: **0 kayıt**
- `ToYear == 0`: **5 kayıt** — `Yuezhi (-50, 0)`, `Parthian Empire (-36, 0)`, `Indo-Scythians (-27, 0)`, `Indo-Greeks (-25, 0)`, `Roman Empire (-14, 0)`. Beşinin de hemen ardından `FromYear == 1` kaydı gelir (`Roman Empire (1, 5)` vb.).
- Negatif yıllar tarihsel MÖ'dür: `Roman Empire (-31, -31)` (Actium, MÖ 31), `(-27, -26)` (Augustus, MÖ 27), `Roman Republic (-44, -43)` (MÖ 44), `Sumerian City-States (-3400, -3201)` (MÖ 3400). `ToYear` değerleri `sonraki_FromYear - 1` kuralıyla üretildiği için `1 - 1 = 0` olmuş ve 1 CE öncesi bitişlerde `ToYear = 0` oluşmuştur.

**Uygulanan dönüşüm (`duzeltme.cliopatria_yili_to_astronomik`):**
- `y >= 0` → `y` (pozitifler MS; `0` zaten MÖ 1 = astronomik `0`)
- `y < 0` → `y + 1` (`-3400 → -3399`, `-31 → -30`, `-14 → -13`, `-1 → 0`)

Bu dönüşümle `Roman Empire (-14, 0)` + `(1, 5)` aralıkları boşluksuz ve örtüşmesiz biçimde `(-13, 0)` + `(1, 5)` olur.

---

## 2. Ölçüm sonuçları (z0–z8)

Tüm senaryolarda ortak tippecanoe ayarları: `-Z0 -z8 --detect-shared-borders --simplification=4 --no-tiny-polygon-reduction`. Renklendirme: 1.594 devlet, 7.989 eşzamanlı komşuluk kenarı, 12 renkte yalnızca **1 çakışma**. Etiket katmanı (`etiketler` nokta arşivi, tek PMTiles): **2.60 MB**.

### Özet karşılaştırma

| Senaryo | Siyasi toplam | Etiketler dahil | Maks `z0–z3` karo | 1141 dünya görünümü (`z2` tüm karolar) | Küçük devlet (`< 20.000 km²`) `z5` kaybı | Hedef durumu |
|---|---:|---:|---:|---:|---:|---|
| **A. Tek PMTiles (özellik düşürmesiz)** | 43.27 MB | 45.87 MB | **1.408.3 KB** | 1.612.8 KB | 0 / 1.884 (%0.0) | **BAŞARISIZ** (`z0–z3` > 500 KB) |
| **B. Tek PMTiles (500 KB karo sınırlı, `--drop-densest-as-needed`)** | 38.14 MB | 40.74 MB | 481.7 KB | 847.7 KB | 0 / 1.884 (%0.0) | Sınırda; `z0–z2`'de özellik düşürüyor |
| **C. Sabit 500 yıllık dilimler (12 arşiv, düşürmesiz)** | 45.92 MB | 48.52 MB | **833.2 KB** (`1500..1999`) | 236.9 KB | 0 / 1.884 (%0.0) | **BAŞARISIZ** (`1500..1999` > 500 KB) |
| **D. Yoğunluğa dengeli 6 zaman dilimi (düşürmesiz)** | **42.82 MB** | **45.42 MB** | **289.3 KB** | **236.9 KB** | **0 / 1.884 (%0.0)** | **GEÇTİ (tüm hedefler)** |

### Senaryo A — Tek PMTiles (özellik düşürmesiz) en büyük 10 `z0–z3` karosu

| Sıra | Karo (`z/x/y`) | Sıkıştırılmış boyut |
|---:|---|---:|
| 1 | `0/0/0` | 1.408.3 KB (1.442.132 B) |
| 2 | `1/1/0` | 1.108.0 KB (1.134.599 B) |
| 3 | `2/2/1` | 937.8 KB (960.293 B) |
| 4 | `3/4/2` | 491.0 KB (502.756 B) |
| 5 | `1/0/0` | 364.3 KB (373.075 B) |
| 6 | `3/4/3` | 269.4 KB (275.912 B) |
| 7 | `2/1/1` | 267.4 KB (273.835 B) |
| 8 | `2/3/1` | 221.7 KB (226.992 B) |
| 9 | `3/5/3` | 215.2 KB (220.329 B) |
| 10 | `3/6/3` | 182.8 KB (187.207 B) |

### Senaryo C — Sabit 500 yıllık dilimler (12 arşiv)

11 dilimde maks `z0–z3` karo `0.3–173.1 KB` arasındadır (`1000..1499` dilimi: 6.51 MB, maks karo 173.1 KB, `z2` toplam 236.9 KB). Ancak Cliopatria kayıtlarının neredeyse yarısı (`5.934 / 12.869`) `1500..1999` aralığında yoğunlaştığı için yalnızca bu dilim tek başına **26.49 MB** ve `0/0/0` karosu **833.2 KB** olmuştur.

### Senaryo D — Yoğunluğa dengeli 6 zaman dilimi (önerilen ve uygulanan)

| Dilim (astronomik yıl) | Kayıt | PMTiles | Maks `z0–z3` karo | `z2` tüm karolar |
|---|---:|---:|---:|---:|
| `-3399..-1` (MÖ 3400–MÖ 2) | 1.049 | 2.57 MB | 68.0 KB (`2/2/1`) | 84.9 KB |
| `0..999` (MÖ 1–MS 999) | 2.731 | 7.12 MB | 168.1 KB (`1/1/0`) | 225.1 KB |
| `1000..1499` | 3.373 | 6.51 MB | 173.1 KB (`2/2/1`) | 236.9 KB |
| `1500..1749` | 2.254 | 7.57 MB | 206.1 KB (`0/0/0`) | 251.8 KB |
| `1750..1899` | 2.404 | 9.66 MB | 289.3 KB (`0/0/0`) | 330.3 KB |
| `1900..2024` | 1.535 | 9.38 MB | 202.7 KB (`0/0/0`) | 238.7 KB |
| **Toplam** | — | **42.82 MB** | **289.3 KB** | **236.9 KB (1141)** |

---

## 3. Karar ve öneri

**Karar: Yoğunluğa dengeli 6 zaman dilimli PMTiles (`siyasi_dilimler`) uygulanır; `etiketler` tek PMTiles (2.60 MB) olarak kalır.**

Gerekçe:
1. Tek arşivde (`A`) 5.400 yıllık tüm poligonların aynı karoda birikmesi `z0–z2` karolarını **938–1.408 KB**'a çıkararak 500 KB hedefini neredeyse 3 kat aşar. 500 KB sınırına zorlandığında (`B`) ise `tippecanoe` düşük yakınlaştırmada devletleri düşürmek zorunda kalır ve yine 1141 dünya görünümünde 848 KB indirilir.
2. Sabit 500 yıllık dilimlerde (`C`) `1500..1999` tek başına 833 KB ile 500 KB sınırını aşar.
3. Yoğunluğa dengeli 6 dilim (`D`) ile:
   - En büyük `z0–z3` karo **289.3 KB** (500 KB hedefinin %42 altında).
   - 1141 dünya görünümü (`z2` tüm karolar) yalnızca **236.9 KB** (tek arşive göre **6.8 kat** az).
   - Toplam arşiv boyutu **42.82 MB** + etiketler **2.60 MB** = **45.42 MB** (60 MB hedefinin rahatça altında).
   - Hiçbir yakınlaştırma düzeyinde özellik düşürülmez (`--no-tile-size-limit --no-feature-limit`, `z5` küçük devlet kaybı **%0**).
   - Aynı çağ içinde (ör. 1000–1499 Selçuklu/Erken Osmanlı ya da 1500–1749 Klasik Osmanlı) yıl kaydırılırken yeni arşiv inmez; istemci MapLibre `bas <= yil <= son` filtresiyle anında çizer.
   - `SinirVerisiDizini` sözleşmesindeki `siyasi_dilimler` alanı bu yapıyı doğrudan destekler.
