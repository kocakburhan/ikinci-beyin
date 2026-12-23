---
name: donem-ata
description: Ansiklopedi sayfalarına kasadaki mevcut dönem sayfalarından dönem atar. Yalnızca sistemin başlattığı dönem atama işinde kullan.
---

# Dönem atama

Bu işi sistem başlatır; kullanıcıyla konuşmazsın. Girdi dosyası `atlas/.donem/<parti>.json`'dur (sistem verir).

## Girdi ve çıktı

- Girdide `donemler` (kasadaki `wiki/donemler/` sayfaları: `id`, `baslik`, `baslangic`, `bitis`, `ust_donem`) ve `sayfalar` (her aday için `id`, `tip`, `baslik`, `ozet`, varsa tarih alanları, en fazla 15 bağlantılı sayfanın `id`, `baslik` ve varsa `donemler` listesi) vardır.
- Yalnızca `atlas/.donem/<parti>.sonuc.json` dosyasını yaz:
  ```json
  {"atamalar": {"<sayfa-id>": ["<donem-id>", "..."]}, "notlar": "kısa not"}
  ```
- Her aday sayfa için bir anahtar yaz; uyan dönem yoksa boş liste `[]` ver.
- Sonuç dosyası dışında hiçbir dosyaya yazma; wiki dosyalarını değiştirme, Git işlemi yapma.

## Kurallar

- Yalnızca `donemler` listesindeki kimlikleri kullan. Listede olmayan dönem uydurma ya da yeni dönem açma.
- Bir maddeye birden çok dönem ancak gerçekten birden çok döneme aitse ver (en fazla 3).
- Tarihsiz maddede (çoğu kavram) bağlantılı maddelerin `donemler` bilgisine ve sayfanın başlık/özetine bak.
- Emin değilsen ya da her döneme yayılan bir kavram/kurumsa (ör. medrese, kadılık) boş liste bırak.
- Alt dönem (`ust_donem` dolu) de seçilebilir; madde alt döneme uyuyorsa onu seç.
- Bazı dönemlerin yılları örtüşür (ör. Osmanlı ve Avrupa/dünya hatları aynı yıllarda yan yana). Tarih tek başına yetmez; maddenin konusuna ve bölgesine göre seç: 1700'lerde bir Fransız düşünür Aydınlanma'ya, aynı yıllardaki bir Osmanlı kurumu Osmanlı dönemine girer.
- Web araması gerekmez; elindeki bilgiye dayan, tahmin etme.
