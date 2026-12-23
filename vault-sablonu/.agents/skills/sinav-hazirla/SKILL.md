---
name: sinav-hazirla
description: Bir ders için sınava hazırlık materyali üretir; çalışma planı, sınav odaklı konu özeti, hocanın tarzında deneme sınavı ve flashcard. Kullanıcı sınava çalışmak, plan yapmak, deneme sınavı ya da kart istediğinde kullan.
---

# Sınav hazırlığı

Önce bağlamı topla:
- `dersler/<ders-id>/ders.md`: sınav tarihi, biçimi, kapsamı, haftalık konular, `## Hocanın vurguları`.
- Dersin `_alan.md`'si: şu anki durum, açık sorular, alan kuralları.
- `profil/zayif-konular.md` ve `profil/calisma-tarzi.md`.
- `sinavlar/` altındaki çıkmış sorular. Hocanın soru tarzını en iyi bunlar gösterir.

Hangi sınava çalışıldığı belli değilse (vize mi final mi) sor.

## A. Çalışma planı

1. Sınava kalan gün sayısını ve kapsamdaki konuları çıkar.
2. Konuları önceliklendir:
   - Hocanın vurgusu ve çıkmış sorularda sıklık.
   - Zayıf konular.
   - Henüz çalışılmamış konular.
3. Gün gün plan yap. Her güne bir konu, tekrar ve kısa deneme koy. Son 1-2 günü genel tekrara ve tam deneme sınavına ayır.
4. Kullanıcının günlük ayırabileceği süreyi bilmiyorsan sor. Planı gerçekçi tut.
5. Planı `_alan.md`'deki `## Şu anki durum` bölümüne kısaca, ayrıntısını `dersler/<ders-id>/notlar/calisma-plani.md` dosyasına yaz.

## B. Sınav odaklı konu özeti

Wiki'deki sayfalardan ve ders kaynaklarından derle. Kopyalama; sınav için yeniden düzenle:
- **Ana fikir**: 2-3 cümle.
- **Kronoloji**: önemli tarihler, takvimiyle ("h. 932 (M. 1526)").
- **Neden-sonuç**: sebepler → olay → kısa ve uzun vadeli sonuçlar.
- **Kavramlar**: terimler ve tek cümlelik tanımları.
- **Tartışmalar**: konu historiyografik bir tartışma içeriyorsa görüşler ve temsilcileri.
- **Hocanın vurguları**: bu konuda hocanın özellikle üzerinde durduğu noktalar.
- **Sık karıştırılanlar**.
- **Olası sorular**: 2-3 tane.

Atıflı yaz. Özeti `dersler/<ders-id>/notlar/<konu-id>-ozet.md` olarak (`tip: not`) kaydet.

## C. Deneme sınavı

1. Sorular `ders.md`'deki sınav biçimine uymalı: klasik, test ya da karma, kapsam, puan dağılımı.
2. Çıkmış sorular varsa hocanın tarzını taklit et: soru uzunluğu, "açıklayınız / karşılaştırınız / değerlendiriniz" gibi kalıplar, kapsam genişliği. Çıkmış soruların aynısını sorma.
3. Soru dağılımı:
   - Zayıf konulara ağırlık ver.
   - Kapsamın tamamından da soru koy.
   - Test sorularında çeldiriciler makul olmalı; doğru cevap şıklara rastgele dağılmalı.
   - Deneme seçeneklerinde `konular` varsa denemeyi **yalnızca o konulardan** hazırla; başka konudan soru koyma. `haftalar` girdilerinde `konular` boşsa, haftanın kaynaklarına bakıp wiki'de gerçekten var olan sayfaları `konular`a işle; sayfası olmayan konuyu uydurma. Kaynağı yetersiz haftadan soru alma.
4. Her soru vault'taki kaynaklarla cevaplanabilir olmalı. Kaynağı olmayan konudan soru sorma.
5. `sinavlar/deneme-YYYY-AA-GG.md` dosyasını `.agents/SEMA.md` §7 biçiminde yaz (aynı gün ikinci deneme: `deneme-YYYY-AA-GG-2.md`). Frontmatter'da `sinav` ve `sure_dakika` alanlarını doldur; her sorunun sonuna `Konu:` satırını yaz. `Konu:` bağlantıları wiki'de var olan sayfaları göstermeli; sayfa kimliğini wiki'de arayarak bul. Konunun sayfası yoksa ve kaynaklar yeterliyse `wiki-guncelle` ile aç; değilse raporda söyle. **Yalnızca soru bloklarını yaz; cevap ve örnek cevap yazma.**
6. Kullanıcıya sınavı sun. Süre öner (gerçek sınav süresiyle orantılı). Cevaplarını yazılı ya da sesli verebileceğini söyle.
7. Cevaplar gelince `sinav-degerlendir` becerisine geç.

## D. Flashcard

1. Kart kaynağı: konu özetleri, wiki sayfaları, kullanıcının işaretlediği yerler.
2. İyi kartın özellikleri:
   - Tek bilgi sorar.
   - Cevabı kısadır.
   - Bağlam içerir: "Mohaç'ta Osmanlı ordusunun komutanı kimdi?" iyi, "Komutan kimdi?" kötü.
3. Türler:
   - Kavram → tanım
   - Olay → tarih (takvimiyle)
   - Olay → sebep/sonuç
   - Kişi → rol
   - Görüş → temsilci
4. Yeni kart eklemeden önce `kartlar.md`'deki mevcut kartlarla tekrar olup olmadığına bak.
5. Biçim `.agents/SEMA.md` §7'deki gibidir: yeni rastgele kart kimliği, `Konu`, `Kaynak`. **Mevcut kartların kimliklerini asla değiştirme.**
6. Bir seferde en fazla ~20 kart ekle. Fazlası tekrar edilemez.

## Öğretme tarzı

- Kullanıcının `calisma-tarzi.md`'sine uy.
- Ezberden çok anlamayı hedefle: "neden", "sonra ne oldu", "bunu neyle karşılaştırabilirsin".
- Kullanıcı bir konuyu anlamadıysa farklı bir yoldan anlat: örnek, benzetme, zaman çizelgesi, karşılaştırma tablosu. Aynı açıklamayı tekrarlama.
