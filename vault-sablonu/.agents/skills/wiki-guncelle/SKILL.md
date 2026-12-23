---
name: wiki-guncelle
description: Wiki'ye (kişi, olay, yer, kurum, kavram, dönem, tartışma sayfaları) yeni bilgi ekler ya da yeni sayfa oluşturur; mükerrer sayfayı önler, atıf ve tarih kurallarını uygular. Kaynak işlenirken, kullanıcı "bunu wiki'ye ekle" dediğinde ya da sohbette kalıcı değeri olan bilgi çıktığında kullan.
---

# Wiki güncelleme

Wiki, kullanıcının zamanla büyüyen ansiklopedisidir. Her cümlesi kaynağa dayanır.

## 1. Önce ara, sonra yaz

1. Varlığın zaten bir sayfası var mı diye bak:
   - `id` ile ara.
   - `baslik` ve `esanlamlar` alanlarında ara.
   - Şapkalı/şapkasız, Türkçe/İngilizce ve unvanlı/unvansız yazımları dene.
   - Örnek: "Kanunî", "Kanuni", "Süleyman I" ve "Suleiman" aynı kişidir.
   - Bulamazsan `beyin-ara "varlık adı" --tur wiki` ile anlamla ara ve bulunan sayfayı tam aç.
2. **Sayfa varsa** güncelle. Yeni bir yazım bulduysan `esanlamlar`'a ekle.
3. **Sayfa yoksa** `.agents/SEMA.md` §4'teki tipe göre yeni sayfa aç: doğru klasör, ortak alanlar, tipe özel alanlar, gövde başlıkları.
4. İki varlığın aynı mı farklı mı olduğundan emin değilsen (aynı adlı iki paşa gibi) ayrı tut ve raporda sor.

## 2. Ekleme kuralları

- **Her iddia atıflı.** `[@citekey, s. X]`. Vault'ta kaynağı olmayan bilgi `[@genel]` ile işaretlenir. Wiki'de `[@genel]` en aza indirilir; yalnızca bağlam için kullanılır.
- **Doğru başlığa ekle.** Bilgiyi sayfanın sonuna yığma; ilgili bölüme yerleştir. Örneğin olayın sonucu `## Sonuçlar` başlığına gider.
- **Mevcut metni koru.**
  - Kullanıcının yazdığı cümleleri değiştirme.
  - Senin daha önce yazdığın metni yeni kaynakla geliştirebilirsin. Önceki atıfları silme.
- **Kaynaklar çelişirse ikisini de yaz:** "A'ya göre 1526'da [@a, s. 3], B ise 1527 tarihini verir [@b, s. 40]."
  - Çelişki önemliyse (tarih, sebep, yorum) bir `tartisma` sayfası açmayı ya da mevcut tartışma sayfasına eklemeyi öner.
- **Tarihler:** Özgün tarih ve Miladî karşılık birlikte yazılır, ör. "h. 932 (M. 1526)". Frontmatter'a `tarih`, `tarih_ozgun` ve `tarih_cevrim` girilir.
- **Atlas alanları:** Kaynak bir kişinin, olayın ya da kurumun yerini ve zamanını açıkça veriyorsa `konumlar` (ve seferlerde `guzergah`) alanına SEMA "Atlas alanları" biçiminde yaz; `dayanak` kaynağın atfıdır. Koordinatı kaynak vermiyorsa ve yer sayfasında `koordinat` yoksa konum yazma; eksikleri sistemin atlas araştırması tamamlar. Web'de araştırma yapma.
- **Kısa ve öz.** Wiki bir ders kitabı değil, başvuru sayfasıdır. `## Özet` 3-5 cümleyi geçmez; ayrıntı alt bölümlere.
- **Dil:** Türkçe. İngilizce kaynaktan alıntı yaparsan orijinal metni ve altına çevirisini yaz.

## 3. Bağlantılar

- Metinde geçen ve wiki'de sayfası olan varlıkları ilk geçtikleri yerde `[[id|metin]]` ile bağla. Aynı sayfayı tekrar tekrar bağlama.
- Sayfası olmayan ama önemli olan varlıklar için sayfa açmayı öner. Her geçen ada sayfa açma.
- `## İlgili` başlığına en fazla 5-8 güçlü ilişki yaz. Geri bağlantıları sistem otomatik gösterir; karşı sayfaya elle geri bağlantı ekleme.
- Frontmatter ilişki alanlarını (`iliskiler`, `taraflar`, `yerler`, `donemler`, `ilgili`) doldur. Zaman çizelgesi ve ansiklopedi görünümü bu alanlardan beslenir.

## Dönemler

- `donemler` alanına önce `wiki/donemler/` altındaki mevcut dönemlerden `id` ile seçim yap. Madde gerçekten birden çok döneme aitse birkaçını yazabilirsin; emin değilsen boş bırak.
- Kaynak işlenirken madde mevcut dönemlerin hiçbirine gerçekten uymuyorsa (ör. kullanıcı listede olmayan yeni bir dönem/bölge çalışmaya başladıysa) yeni bir dönem sayfası açabilirsin: `baslangic` ve `bitis` yılı zorunlu, `## Özet` atıflı, varsa `ust_donem`.
- Açmadan önce aynı ya da büyük ölçüde örtüşen bir dönem (eşanlamlar dahil) var mı bak; varsa onu kullan.
- Dönem sayfasının `id`'si bütün wiki'de tek olmalı: aynı adlı bir kavram ya da başka madde varsa (ör. `aydinlanma` kavramı) dönem için `-cagi` ya da `-donemi` ekle (`aydinlanma-cagi`).
- Tek bir olay ya da kısa bir savaş dönem değildir. Dönem en az birkaç on yıllık, birden çok maddeyi kapsayan bir çağdır.
- Mevcut bir dönemi daha ince bölmek gerekiyorsa yeni sayfa alt dönem olur: `ust_donem: <üst-donem-id>`.
- `donem-ata` becerisi yeni dönem açmaz; yalnızca mevcut dönemlerden seçer, uymayanı boş bırakır (kaynak işleme ya da sonraki tur halleder).

## 4. Durum

- Yeni açtığın sayfa: `durum: taslak`, `olusturan: ai`.
- Kullanıcının sayfasına eklediysen: `olusturan: karma`.
- Her değişiklikte `guncellendi` alanını bugünün tarihiyle güncelle.
- Bir sayfayı başka bir sayfayla birleştirdiysen eskisini silme: `durum: eskimis` ve `yerine: <yeni-id>`.

## 5. Rapor

Kullanıcıya sade bir liste ver: açılan sayfalar, güncellenen sayfalar (her biri için ne eklendiği, tek cümle), sorular.
Sistem bunu değişiklik kartı olarak gösterecek; kullanıcı onaylar ya da geri alır.
