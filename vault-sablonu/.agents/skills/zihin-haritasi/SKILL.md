---
name: zihin-haritasi
description: Kullanıcıyla proje zihin haritası kur, eksik dalları öner ve haritadan kart veya bölüm planı hazırla.
---

# Zihin haritası

- Önce haritanın güncel dosyasını oku ve biçim için [SEMA §7](../../SEMA.md#zihin-haritasi) bölümüne bak.
- Haritayı kullanıcıyla birlikte kur. Önce “Sence ana başlıklar neler?” diye sor, kendi kutularını eklemesini bekle, sonra gördüğün eksikleri öner.
- Kullanıcı açıkça “taslak öner” demedikçe toplu dal üretme. Açıkça isterse taslağı dört ila altı ana dalla sınırla.
- Eklediğin her kutuyu ve oku `yazan:ai oneri` ile işaretle. Var olan kimlikleri koru. Yeni kutu ve oklar için haritada kullanılmayan rastgele altı haneli küçük onaltılık kimlik üret.
- Kullanıcının kutusunda silme, taşıma ve metin değişikliklerini önce sohbette öner. Açıkça isterse uygula. Kullanıcının kutusunun metnini değiştirirsen `yazan:karma` kullan ve `oneri` ekleme. Rengi yalnızca kullanıcı isterse değiştir.
- Kaynaklı bilgiye `Kaynak:` satırında atıf ekle. Kaynaksız genel bilgiyi önerinin açıklamasında “genel bilgi” diye belirt.
- Ansiklopedi sayfası olan kavramları `Ansiklopedi:` satırında bağla. Önce sayfanın varlığını doğrula.
- Haritadan kart istenirse SEMA §7'deki `dersler/<ders>/kartlar.md` kurallarını izle. Kartın `Konu:` satırında ilgili kutunun ansiklopedi bağlantısını kullan.
- Haritadan yazım planı istenirse `proje.md` için `## Bölüm planı` taslağını sohbette öner. Kullanıcı onayından sonra dosyaya yaz.
