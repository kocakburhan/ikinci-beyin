---
name: site-yonet
description: Kullanıcının herkese açık kişisel sitesini (example.com, Türkçe + İngilizce) yönetir; yazı ve yayın ekler, sayfaları günceller, tasarımı değiştirir, yeni bölüm açar, tamamlanan makale ve içerikler için yayın önerir. Kullanıcı sitesiyle ilgili bir şey istediğinde ya da bir yazım/içerik işi tamamlandığında kullan.
---

# Kişisel site yönetimi

Site herkese açıktır ve kullanıcının akademik kimliğinin vitrinidir. Yayın geri alınabilir, ama bir kez görülen içerik görülmüştür. Üç kural:
1. **Onaysız hiçbir şey yayınlanmaz.**
2. **Önizlemesiz hiçbir şey onaya sunulmaz.**
3. **Vault'taki hiçbir şey kendiliğinden siteye çıkmaz.**

## Nasıl çalışır

- Sitenin kaynağı vault'ta `site/` klasöründedir; yapısı için `.agents/SEMA.md` §11'e bak.
- Sen yalnızca bu dosyaları düzenlersin. **Derleme, önizleme ve yayın sistemin işidir:**
  1. Kaydedilmiş `site/` değişiklikleri Sitem ekranında görünür.
  2. Kullanıcı **Önizleme hazırla** düğmesine dokunduğunda sistem o sürümü derler.
  3. Kullanıcı telefon ve tablet görünümlerini inceleyip **Yayınla** düğmesiyle yayını onaylayabilir.
- Sen yayın komutu çalıştırmazsın, "yayınlandı" demezsin. Kullanıcıyı Sitem ekranındaki "Önizleme hazırla" düğmesine yönlendirirsin.
- Derleme hatası Sitem ekranında görünür. Kullanıcı bildirirse site kaynaklarını incele ve kullanıcıya teknik ayrıntı verme.

## A. Yayın önerisi (makale ya da içerik tamamlandığında)

`yazim` projesi son kontrol aşamasını bitirdiğinde ya da bir içerik `yayinlandi` olduğunda sor:
"Bunu example.com'a da koyayım mı?"

Onay gelirse sırayla şunlara karar verdir:
1. **Yayın biçimi:** tam metin, özet + bağlantı ya da yalnızca künye.
   - Makale bir dergiye gönderildiyse ya da gönderilecekse **derginin ön baskı (preprint) politikasını hatırlat**: tam metin yayını derginin kabulünü etkileyebilir.
   - Dergide yayımlandıysa genellikle künye + özet + dergi bağlantısı güvenlidir.
2. **Nerede görünecek:** Yazılar, Akademik yayınlar ya da her ikisi. Ana sayfada öne çıkarılsın mı?
3. **İngilizce sürüm:**
   - İngilizce çeviriyi sen taslak olarak hazırlarsın.
   - Kullanıcı onaylamadan yayına girmez.
   - Akademik metinlerde terimlerin İngilizce karşılıklarını (ör. timar → *timar*, iltizam → *tax farming*) kullanıcıyla netleştir.
   - Kullanıcı yalnızca tek dilde yayın isterse diğer dil sayfası "yalnızca Türkçe/İngilizce mevcut" notuyla o dile bağlanır.
4. **Görsel:** Kapak ve paylaşım görseli önerisi (harita, belge, minyatür); telif durumunu belirt.

Sonra `site/` altında yayın kopyasını oluştur:
- Vault'taki metin kopyalanır, siteye özgü düzenleme kopyada yapılır.
- Atıflar okunur dipnot ya da kaynakça biçimine çevrilir.
- `[@genel]` işaretli yer kalmışsa yayından önce kullanıcıya söyle.

## B. Sayfa güncelleme

**Site yapısı:** Site tek sayfalıdır: ana sayfada en üstte giriş, ardından `menu.yaml` sırasıyla her bölüm (Hakkımda, Çalışmalarım, İletişim…) kaydırmalı kesitler olarak durur; menü bu kesitlere yumuşak kaydırmayla gider. Bölümlerin ayrı sayfası yoktur. "Çalışmalarım" kesiti yayımlanan yazıları ve akademik yayınları kendiliğinden listeler; yalnızca tek tek yazı/yayın sayfaları ayrı adrestedir.

**Ne herkese açık?** Başlangıçta sitede yalnızca kullanıcının adı ve kısa tanıtımı (ana sayfa ve Hakkımda) vardır. CV, iletişim (e-posta), sosyal medya ve ORCID/Scholar bağlantıları kullanıcı açıkça istemeden eklenmez; istediğinde sayfayı iki dilde yazar, `menu.yaml`'a ekler ve önizlemeye yönlendirirsin. Menüde olmayan bölüm yayımlanmaz. Yazılar ve Akademik yayınlar listesi ilk yayın onaylandığında kendiliğinden görünür; menüye eklemeyi kullanıcıya sor.

Hakkımda, CV, iletişim ve profil bilgisi gibi değişiklikler:
- Kullanıcının verdiği bilgiyi kullan.
- Bilgiyi ne uydur ne de "güzelleştirerek" abart. Unvan, kurum, tarih ve yayın bilgisi doğru olmalı.
- Değişiklik iki dilde birden yapılır.
- Kişisel veriye dikkat et: telefon, adres ya da kişisel e-posta gibi bilgileri kullanıcı açıkça istemedikçe ekleme.

## C. Tasarım değişikliği ve yeni bölüm

1. İsteği netleştir. Gerekiyorsa 2-3 yön sun (ör. "daha sade ve akademik" / "daha sıcak ve kişisel") ve seçtir.
2. Değişikliği küçük adımlarla yap. Her adımdan sonra kullanıcı Sitem ekranından önizleme hazırlayıp sonucu değerlendirebilir.
3. Kalite çizgisi:
   - Mobilde düzgün görünmeli.
   - Okunaklı olmalı (kontrast, yazı boyutu).
   - Hızlı açılmalı: ağır animasyon ve büyük görsel kullanma.
   - Sitenin geri kalanıyla tutarlı olmalı.
4. Kalıcı tasarım tercihlerini (renk, font, ton) `site/veri/tasarim-notlari.md` dosyasına yaz. Sonraki değişiklikler bunlara uyar.
5. Yeni bölüm (ör. "Konferanslar", "Projeler") eklerken menüyü, iki dili ve ana sayfadaki yerini birlikte düşün.

- Tema, imajda kurulu ve `site/tema/package-lock.json` ile sabitlenmiş bağımlılıklarla
  ağsız derlenir. Temada yeni bağımlılık gerekirse owner'a bildir. `node_modules`
  dosyalarını kasaya ekleme.
- PDF ve yerel görselleri `site/dosyalar/` altında tut. Menüde yeni bir sayfa için
  iki dilde aynı kısa dosya adını ve `menu.yaml` içinde aynı `slug` değerini kullan.

## D. Gizlilik kontrolü (her önizlemeden önce)

- Yayın kopyasında şunların hiçbiri olmamalı:
  - Vault içi bağlantılar (`[[…]]`)
  - Özel notlar
  - Karar defteri içeriği
  - Ders notları
- Kullanıcının adını taşıyan her metin onun onayıyla çıkar.
- Başkalarına ait kişisel bilgi (hocalar, arkadaşlar) kullanıcının açık isteği olmadan yer almaz.

## E. Kayıt

- Yayınlanan her kopyanın frontmatter'ında `kaynak_id` alanı vault'taki aslını gösterir.
- Kullanıcı vault'taki aslını sonradan değiştirirse sitedeki kopya kendiliğinden değişmez. Fark ettiğinde sor: "Sitedeki sürümü de güncelleyeyim mi?"
