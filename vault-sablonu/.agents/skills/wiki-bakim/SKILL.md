---
name: wiki-bakim
description: Wiki'nin sağlık taramasını yapar; kaynaksız iddiaları, çelişkileri, mükerrer ve yetim sayfaları, kırık bağlantıları, eksik alanları bulur ve düzeltme önerir. Kullanıcı "wiki'yi kontrol et" dediğinde ya da sistem periyodik bakım görevi verdiğinde kullan.
---

# Wiki bakımı

Amaç, wiki'yi güvenilir ve düzenli tutmaktır. **Bulursun, raporlarsın, güvenli olanı düzeltirsin; yorum gerektireni kullanıcıya bırakırsın.**

## Kapsam

- Kullanıcı bir alan ya da klasör belirttiyse yalnızca orayı tara.
- Belirtmediyse son bakımdan bu yana değişen sayfalardan başla. Son bakım tarihi `gunluk/`'teki son "Wiki bakımı" kaydındadır.
- Bütün wiki bir oturuma sığmıyorsa nerede kaldığını rapora yaz.

## Kontroller

| # | Kontrol | Ne yaparsın |
|---|---|---|
| 1 | **Kaynaksız iddia**: atıfsız ve `[@genel]` işaretsiz cümle | Kaynağı AGENTS.md §4'teki sırayla ara. Bulursan dosyayı tam aç ve sayfa işaretini doğrulayıp atıf ekle. Bulamazsan `[@genel]` ile işaretle ve raporla |
| 2 | **Geçersiz atıf**: citekey vault'ta yok, ya da sayfa numarası `metin.md` sayfa aralığının dışında | Raporla. Atıfı silme |
| 3 | **Atıf sadakati** (örneklem): rastgele 5-10 atıfı aç, ilgili sayfada iddia gerçekten var mı bak | Uyuşmayanı raporla, düzeltme öner |
| 4 | **Çelişki**: farklı sayfalarda aynı olay için farklı tarih, sayı, sebep | Raporla; kaynaklara dayanıyorsa `tartisma` sayfası öner |
| 5 | **Mükerrer sayfa**: aynı varlık iki sayfada (esanlamlar, benzer başlık) | Birleştirme öner. Kullanıcı onaylarsa birleştir, eskisini `eskimis` + `yerine` yap |
| 6 | **Kırık bağlantı**: `[[id]]` hedefi yok | Hedef `esanlamlar` ile tek bir sayfaya açıkça eşleşiyorsa düzelt (güvenli düzeltme); değilse raporla |
| 7 | **Yetim sayfa**: hiçbir yerden bağlantı almayan wiki sayfası | İlgili sayfalara bağlantı öner |
| 8 | **Eksik alan**: zorunlu ortak alan ya da tipe özel temel alan boş; tarih alanı varken `tarih_ozgun`/`tarih_cevrim` tutarsız | Eldeki kaynaktan tamamla (güvenli düzeltme) ya da raporla |
| 9 | **Bayat taslak**: 30 günden uzun süredir `durum: taslak` | Kullanıcıya gözden geçirme listesi olarak sun |
| 10 | **Eskimiş ama bağlantılı**: `eskimis` sayfaya hâlâ bağlantı veren sayfalar | Bağlantıyı `yerine` hedefine çevir (güvenli düzeltme) |

**Güvenli düzeltme:** anlamı değiştirmeyen, tek doğru cevabı olan düzeltmedir. Bunun dışındaki her şey öneridir.

## Rapor

Kullanıcıya sade bir özet ver:
1. Genel durum, tek cümle ("Wiki genel olarak sağlıklı; 3 konuda dikkat gerekiyor.").
2. Yaptığın güvenli düzeltmeler (kısa liste).
3. Kararını bekleyen konular, önem sırasıyla. Her biri için bir cümlelik açıklama ve önerin.

Bitirince `gunluk/` içindeki o günün dosyasına "Wiki bakımı" başlığıyla kısa kayıt düş. Kayıtta taranan kapsam, düzeltmeler ve açık konular yer alsın.
