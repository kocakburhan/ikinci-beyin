---
name: oturum-kapat
description: Bir çalışma oturumunu kapatır; proje kartını ve günlüğü günceller, geri bildirimleri kaydeder, kaydedilmemiş kalıcı bilgiyi wiki'ye eklemeyi önerir. Kullanıcı "bitirelim", "kapat", "bugünlük bu kadar" dediğinde ya da sistem oturum sonu görevi verdiğinde kullan.
---

# Oturumu kapatma

Bu adımın amacı, bir sonraki oturumun (hangi araçla açılırsa açılsın) kaldığı yerden eksiksiz devam edebilmesidir. **Sohbette kalan, unutulur. Kalıcı olması gereken her şey dosyaya geçmeli.**

## 1. Gözden geçir

Oturumu baştan sona tara ve şunları çıkar:
- Ne üzerinde çalışıldı, ne öğrenildi?
- Hangi dosyalar oluşturuldu ya da değiştirildi?
- **Kaydedilmemiş kalıcı bilgi:** sohbette geçen ama wiki'ye ya da notlara girmemiş önemli bilgi, açıklama, tablo.
- **Geri bildirim:** kullanıcının tercih, düzeltme, beğeni ifadeleri ("şöyle anlatma", "bu iyi oldu").
- Açık kalan sorular ve bir sonraki adım.

## 2. Kaydedilmemiş bilgi

Varsa kullanıcıya kısa bir liste halinde sor:
"Bu oturumdan şunları wiki'ye eklememi ister misin? 1) … 2) …"

Onay gelirse `wiki-guncelle` becerisiyle ekle. Kullanıcı sohbeti kapatıp gittiyse sorma; önerileri `_alan.md`'deki `## Açık sorular` bölümüne "Wiki'ye eklenebilir: …" olarak yaz.

## 3. Geri bildirim

- Her geri bildirimi `profil/geri-bildirim.md`'ye `.agents/SEMA.md` §10 biçiminde ekle.
- Aynı yönde en az 3 geri bildirim birikmişse (ör. üçüncü kez "maddele" dendiyse) bunu `profil/kurallar.md`'ye kalıcı kural olarak eklemeyi öner. İlgili kayıtların durumunu `kurala-tasindi` yap.
- Tek seferlik bağlama özgü istekleri ("bu cevapta kısa tut") `tek-seferlik` olarak kaydet.

## 4. Proje kartı

Aktif alanın `_alan.md` dosyasını güncelle:
- `## Şu anki durum`: güncel tablo, 2-5 madde. Eski durumu sil; bu bölüm her zaman şimdiyi anlatır.
- `## Açık sorular`: yeni sorular eklenir, çözülenler çıkarılır.
- `## Bu alanın kuralları`: oturumda bu alana özgü bir kural çıktıysa ekle ("hoca kronolojiye önem veriyor").
- `## Son oturum`: en üste bu oturumun 1-2 cümlelik özeti, **sohbet adıyla** eklenir. Aynı projenin diğer sohbetleri bu özetten haberdar olur. 3'ten fazla kayıt varsa en eskisi silinir.

Oturum birden çok alana dokunduysa hepsini güncelle.

## 5. Günlük

`gunluk/YYYY-AA-GG.md` dosyasına ekle. Dosya yoksa `tip: gunluk` frontmatter'ıyla oluştur.

```markdown
## 14:32 · Osmanlı Tarihi II
- **Çalışılan:** Tımar sistemi, deneme sınavı (72/100)
- **Öğrenilen:** Tımar ile iltizam farkı netleşti
- **Kaydedilen:** wiki: timar (güncellendi), iltizam (yeni); 8 flashcard
- **Sonraki adım:** Hafta 5 konusu, cumartesi tam deneme
```

## 6. Kullanıcıya kapanış

Kısa ve sıcak bir kapanış yaz:
- Bugün ne yapıldı.
- Sıradaki adım.
- Varsa onay bekleyen bir şey.

Teknik ayrıntı verme.

## Otomatik arka plan özeti

Sistem oturum kapandıktan sonra bu beceriyi arka planda otomatik çalıştırdığında:
- Kullanıcı orada değildir; soru sorma ve onay bekleme.
- Yalnızca `gunluk/YYYY-AA-GG.md`, ilgili projenin `_alan.md` dosyası (genel sohbette yalnızca `gunluk/`) ve gerçekten kalıcı bir tercih çıktıysa `profil/calisma-tarzi.md` ya da `profil/kurallar.md` dosyalarını güncelle. Başka hiçbir dosyaya (wiki, kaynaklar, kartlar, `profil/ben.md`, `profil/geri-bildirim.md` dâhil) dokunma.
- Wiki'ye eklenebilecek kalıcı bilgi varsa doğrudan ekleme; `_alan.md` içindeki `## Açık sorular` bölümüne "Wiki'ye eklenebilir: …" olarak yaz.
- Git komutu çalıştırma; kaydı sistem yapar.
