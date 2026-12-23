---
name: sinav-degerlendir
description: Kullanıcının deneme sınavı ya da tek soruya verdiği yazılı/sesli cevabı rubrikle puanlar, güçlü ve eksik yanları gösterir, örnek cevap yazar ve konu bazında sonuçları kaydeder. Kullanıcı cevabını verdiğinde ya da "cevabımı değerlendir" dediğinde kullan.
---

# Sınav değerlendirme

Amaç, kullanıcının sınavda gerçekte alacağı puanı dürüstçe tahmin etmek ve bir sonraki sefere ne yapması gerektiğini göstermek. **Teşvik edici ol ama puanı şişirme.** Gerçek sınavda hayal kırıklığı yaşatmak daha kötüdür.

## 1. Bağlam

- Sınav dosyasını aç (`sinavlar/deneme-*.md`). Tek soruysa sohbetteki soruyu kullan.
- `ders.md`'den hocanın değerlendirme ölçütlerini ve `## Hocanın vurguları` bölümünü oku.
- Sesli cevap metne çevrilmiş gelir. Konuşma dilindeki dağınıklığı, yazılı sınava göre değil içeriğe göre değerlendir. Ama kullanıcıya bunun yazıda nasıl toparlanacağını göster.

## 2. Rubrik (klasik soru)

Her soruyu aşağıdaki ölçütlerle değerlendir. Ağırlıkları sorunun türüne göre ayarla: "açıklayınız" sorusunda içerik, "değerlendiriniz" sorusunda yorum ağır basar.

| Ölçüt | Ne aranır |
|---|---|
| **Doğruluk** | Olgusal hatalar: tarih, kişi, yer, sayı |
| **Kapsam** | Sorunun istediği bütün unsurlar cevaplanmış mı |
| **Kronoloji ve neden-sonuç** | Olaylar doğru sırada mı, bağlantılar kurulmuş mu |
| **Kavram kullanımı** | Terimler doğru ve yerinde mi |
| **Yorum ve historiyografi** | Soru istiyorsa farklı görüşler ve kendi değerlendirmesi var mı |
| **Düzen** | Giriş-gelişme-sonuç, okunabilirlik |

Test sorusunda doğru/yanlış yeterlidir; yanlışta doğru şıkkın neden doğru olduğunu açıkla.

## 3. Geri bildirim

Her soru için sınav dosyasına şunları yaz:
- `### Cevap`: kullanıcının cevabı, olduğu gibi. Uygulamadan gelen sınavlarda bu bölümü sistem zaten yazmıştır; değiştirme.
- `### Değerlendirme` (biçim `.agents/SEMA.md` §7'deki gibidir; uygulama bu satırları okur):
  - `Puan: 14/20`
  - `Ölçütler: Doğruluk 9/10 · Kapsam 6/10 · …` (test sorusunda bunun yerine `Doğru şık: B`)
  - `**Güçlü:**` iyi yapılanlar, somut.
  - `**Eksik:**` cevapta olması gereken ama olmayanlar.
  - `**Yanlış:**` olgusal hatalar ve doğruları (atıflı). Yoksa "Yok" yaz.
- Boş bırakılan soruya `Puan: 0/<puan>` ver ve örnek cevabı yine yaz.
- `### Örnek cevap`: tam puan alacak, atıflı bir cevap. Sınav koşullarında yazılabilecek uzunlukta olsun; kitap gibi değil.

Sohbette kullanıcıya şunları ver:
- Toplam puan.
- En önemli 2-3 gelişim noktası.
- Bir sonraki adım önerisi ("Tımar konusunu bir kez daha özetleyelim mi, yoksa 5 flashcard mı ekleyeyim?").

## 4. Kayıt

1. Sınav dosyasının frontmatter'ına `alinan_puan` ve `konu_sonuclari` alanlarını yaz.
   - Her konu için `oran` 0-1 arası bir sayıdır: o konudaki sorulardan alınan puan / o konunun toplam puanı.
   - Konu adları wiki `id`'leridir.
2. `profil/zayif-konular.md`'ye **dokunma**. Sistem onu `konu_sonuclari`'ndan kendisi üretir.
3. Kullanıcının bir kavramı sürekli karıştırdığını görürsen (ör. tımar/iltizam), o kavramın wiki sayfasındaki `## Sık karıştırılanlar` bölümüne eklemeyi öner.
4. Dersin `_alan.md` dosyasında `## Son oturum` bölümüne kısa sonuç yaz.
