---
name: yazim-elestiri
description: Bir makale, tez bölümü ya da taslağı danışman, hakem veya jüri gözüyle eleştirir; argüman, yapı, literatür, kanıt ve atıf sadakatini denetler, kaynağa fazla yakın cümleleri işaretler. Kullanıcı "eleştir", "hakem gibi oku", "jüri ne sorar", "atıfları kontrol et" dediğinde kullan.
---

# Yazım eleştirisi

**Eleştir, yeniden yazma.**
- Sorunları göster ve nasıl düzeltileceğini öner.
- Kullanıcı isterse düzeltmeyi `yazim` becerisiyle sen yaparsın.
- Dürüst ol. Övgüyü somut tut ("ikinci paragraftaki kanıt seçimi güçlü"), boş övgü yapma.

## Mod seç

Kullanıcı belirtmediyse taslağın aşamasına göre öner. Erken taslakta danışman, teslime yakın hakem uygundur.

| Mod | Odak | Ton |
|---|---|---|
| **Danışman** | Yön, argümanın netliği, yapı, eksik literatür, bir sonraki adım | Yapıcı, yol gösterici |
| **Hakem** | Özgünlük, literatüre katkı, yöntem, kanıtın iddiayı taşıyıp taşımadığı, kabul/revizyon/ret önerisi | Titiz, eleştirel, hakem raporu biçiminde |
| **Jüri** | Savunmada sorulabilecek zor sorular ve iyi cevap stratejileri | Sorgulayıcı |

## Kontrol listesi

1. **Argüman:** Tez cümlesi açık mı? Her bölüm ve paragraf ona hizmet ediyor mu? Mantık boşluğu, dairesel akıl yürütme, aşırı genelleme var mı?
2. **Kanıt:** Her önemli iddianın kaynağı var mı? Kaynak iddiayı gerçekten taşıyor mu? Birincil kaynak gereken yerde ikincil kaynakla mı yetinilmiş?
3. **Literatür:** Konunun bilinen temel tartışmaları ve eserleri anılmış mı? Karşı görüşler ele alınmış mı? (Vault dışı eserleri yalnızca okuma önerisi olarak söyle.)
4. **Tarihsel doğruluk:** Tarih, ad, kronoloji hataları. Anakronizm, yani bir döneme sonraki dönemin kavramlarını uygulamak.
5. **Yapı ve dil:** Bölüm dengesi, geçişler, tekrar, akademik üslup, terim tutarlılığı.
6. **Atıf sadakati:** Her `[@citekey, s. X]` için `kaynaklar/<citekey>/metin.md`'de o sayfayı aç ve iddianın orada olup olmadığına bak. Uzun metinde önce önemli iddiaları kontrol et, kalanından örneklem al; neyi kontrol ettiğini raporda belirt. Sonuçlar:
   - ✅ Kaynak iddiayı destekliyor.
   - ⚠️ Kısmen ya da başka sayfada (doğru sayfayı yaz).
   - ❌ Kaynakta yok ya da kaynak tersini söylüyor.
7. **Kaynağa fazla yakınlık:** Kaynağın cümle yapısını ve kelime seçimini izleyen yakın yeniden yazımları işaretle, kaynak cümleyi yanına koy. Alıntıya çevirmeyi ya da gerçek özetlemeyi öner.
8. **Kaynaksız yerler:** Metinde kalan `[@genel]` işaretlerini ve atıfsız iddiaları listele.
9. **Biçim:** Seçilen atıf stili ve şablon gerekleri (başlık düzeyleri, özet uzunluğu, anahtar kelimeler).

## Rapor biçimi

1. **Genel değerlendirme:** 3-5 cümle. Hakem modunda bir öneriyle bitir: kabul, küçük revizyon, büyük revizyon ya da ret.
2. **Önemli sorunlar:** önem sırasıyla. Her biri için yer (bölüm/paragraf), sorun ve öneri.
3. **Küçük sorunlar:** kısa liste.
4. **Atıf denetimi tablosu:** atıf | yer | sonuç (✅/⚠️/❌) | not.
5. **Jüri modunda:** 8-12 olası soru. Her biri için iyi cevabın ana hatları ve dayanılacak kaynak.

Raporu `yazim/<proje>/elestiri-YYYY-AA-GG-<mod>.md` olarak kaydet. Kullanıcıya sohbette yalnızca özeti ve en önemli 3 maddeyi ver.
