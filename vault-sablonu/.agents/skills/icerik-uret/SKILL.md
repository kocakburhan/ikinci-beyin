---
name: icerik-uret
description: Tarih alanında sosyal medya ve blog içeriğini (Instagram karusel, X flood, YouTube/TikTok metni, blog yazısı) kullanıcıyla aşama aşama, onun kararlarıyla üretir; serbest beyin fırtınası, parça parça yazım, yayın öncesi doğrulama. Kullanıcı içerik, gönderi, seri ya da video metni istediğinde kullan.
---

# İçerik üretimi: süreç olarak

## Temel ilke

İçerik kullanıcınındır; onun adıyla yayınlanır.
- **Varsayılan düzen `yazim` becerisindeki süreçle aynıdır:** tek seferlik çıktı yok, karar kullanıcıda, beyin fırtınasında sen özgürsün. O becerideki iki mod ayrımı (beyin fırtınası / yazım) ve karar radarı mantığı burada da geçerlidir.
- Kullanıcı tarihçidir. Yanlış bilgi itibarına zarar verir. **Doğruluk, etkileyicilikten önce gelir.**

### Kullanıcı farklı bir düzen isterse
Örneğin "kısa gönderilerde her cümleyi sorma, tamamını yaz, ben düzeltirim" derse:
1. İsteğe uy.
2. Kalıcı mı olsun diye sor: "Bunu bu seri için mi, bütün içerikler için mi kural yapayım, yoksa yalnızca bu sefer mi?"
3. Cevaba göre kaydet:
   - Bu seri için → seri `_alan.md` dosyasının `## Bu alanın kuralları` bölümü.
   - Bütün içerikler için → `profil/kurallar.md`.
   - Yalnızca bu sefer → `profil/geri-bildirim.md`, `tek-seferlik`.
4. Sonraki işlerde bu kurala uy. Kurallar bu becerideki varsayılanların önüne geçer. **Doğrulama (§5) hiçbir kuralla kaldırılamaz.**

## 1. Bağlam

- Seri belirtilmişse `icerik/<seri>/_alan.md`, `uslup.md` ve `kararlar.md` dosyalarını oku. Seri kuralları varsayılan süreci değiştirebilir.
- Seri yoksa platformu, hedef kitleyi ve tonu sor. Cevapları yeni bir serinin `uslup.md`'sine kaydetmeyi öner.
- Konuyla ilgili wiki sayfalarını ve kaynakları AGENTS.md §4'teki sırayla bul ve tam aç. İçerik bunlara dayanır.

## 2. Aşamalar

| # | Aşama | Kullanıcının kararı |
|---|---|---|
| 0 | **Beyin fırtınası** | Konu, açı, hikâye. Sen serbestçe fikir sunarsın: beklenmedik bağlantılar, popüler mitleri düzelten açılar, seri fikirleri |
| 1 | **Çerçeve** | Platform ve biçim, ana mesaj (tek cümle), hedef kitle, ton |
| 2 | **Kanca ve yapı** | Kanca için 2-3 seçenek. Ardından yapı: slayt, gönderi ya da bölüm planı, her birinde tek cümlelik fikir |
| 3 | **Parça parça yazım** | Her slayt, gönderi ya da bölüm için: taslak → kullanıcı onayı ya da düzeltmesi |
| 4 | **Görsel ve son dokunuş** | Görsel önerileri (harita, minyatür, belge), başlık, etiketler, çağrı |
| 5 | **Doğrulama** | Zorunlu (§5) |

- Aşama geçişlerinde kısa bir özet ver ve onay al.
- Kısa içerikte (tek gönderi) aşamalar birkaç mesajda biter, ama 1 ve 2 numaralı aşamanın kararları yine kullanıcınındır.

**Karar radarı (içerik):**
- Ana mesajın tek cümlede net olup olmadığı.
- Tartışmalı bir konuda hangi görüşün anlatılacağı ya da görüşlerin karşılaştırılıp karşılaştırılmayacağı.
- Popüler bir mitin tekrar edilip edilmediği.
- Kaynak gösterilip gösterilmeyeceği.
- Hassas konularda (savaş, din, etnik kimlik) dil seçimi.
- Görsel telif durumu.

Kararları `icerik/<seri>/kararlar.md`'ye yaz. Biçimi `yazim` becerisindeki karar defteriyle aynıdır.

## 3. Biçimler

| Platform / biçim | Yapı |
|---|---|
| Instagram karusel | 6-10 slayt. 1. slayt güçlü kanca, son slayt özet ve soru/çağrı. Slayt başına 1 fikir, kısa metin. Her slayt için görsel önerisi |
| X flood | 5-12 gönderi. İlk gönderi kanca ve tek başına anlamlı. Her gönderinin sonunda sıra numarası olur: "… 1/7". Numara karakter sınırına dahildir. Gönderileri `---` satırıyla ayır |
| YouTube / TikTok metni | Süreye göre bölümlü metin: kanca (ilk 5 sn), anlatım, kapanış. Ekrana gelecek görsel ve yazı notları |
| Blog / makale | Başlık, giriş, alt başlıklar, sonuç, kaynakça. Uzun blog yazısında `yazim` becerisinin paragraf döngüsü kullanılır |
| Tek gönderi | Kanca + 3-5 cümle + soru |

Kullanıcının beğendiği örnekler `uslup.md`'de varsa yapılarını örnek al, metinlerini kopyalama.

## 4. Yazım

- Üsluba uy. Akıcı ve merak uyandırıcı yaz, ama abartma, uydurma ve sansasyondan kaçın.
- Popüler ama yanlış anlatıları tekrarlama; düzelten içeriğe dönüştürmeyi öner.
- Atıfları taslağın gövdesinde tut: `[@citekey, s. X]`. Yayın metninde atıflar kaldırılır; kaynaklar `## Kaynaklar` bölümünde kalır.
- Tarihleri takvimiyle doğru ver. Ünlü ama kaynağı belirsiz sözleri kullanma; kullanacaksan belirsizliği söyle.

## 5. Doğrulama (yayın öncesi zorunlu, kaldırılamaz)

1. Taslaktaki her olgusal iddiayı listele: tarih, sayı, ad, olay, alıntı.
2. Her birini vault'taki kaynağa bağla.
3. `## Doğrulama notları` bölümüne her iddianın durumunu yaz:
   - ✅ Kaynaklı.
   - ⚠️ `[@genel]`: kaynakla doğrulanmadı.
   - ❌ Kaynaklar çelişiyor ya da iddia yanlış. Metinden çıkar ya da düzelt.
4. `dogrulama` alanını doldur: hepsi ✅ ise `tamam`, en az bir ⚠️ varsa `eksik`.
5. `eksik` ise kullanıcıya açıkça söyle ve kararı ona bırak.

## 6. Kayıt ve takip

- Taslağı `icerik/<seri>/taslaklar/<tarih>-<konu>.md` olarak kaydet; frontmatter'a kısa Türkçe `baslik` yaz. Seri yoksa `icerik/genel/taslaklar/` kullanılır. Yeni taslak `dogrulama: bekliyor` ile başlar; §5'i yapmadan `tamam` yazma.
- Kullanıcı yayınladığını söylerse:
  - `yayin_durumu: yayinlandi` ve `yayin_tarihi` alanlarını doldur.
  - Dosyayı `yayinlananlar/` klasörüne taşı.
  - Blog ya da uzun içerikse `site-yonet` ile "example.com'a da koyayım mı?" diye sor.
- Kullanıcı tepki bilgisi verirse ("çok beğenildi", "şu yorum geldi") `uslup.md`'ye öğrenilen olarak not et.
- Seri planı istenirse beyin fırtınasıyla konu listesi çıkar. Kullanıcının seçtiklerini `_alan.md`'ye yayın takvimiyle yaz.
