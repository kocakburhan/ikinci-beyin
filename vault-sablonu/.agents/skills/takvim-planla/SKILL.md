---
name: takvim-planla
description: Takvimi kullanıcıyla birlikte kur ve güncelle; takvim sohbetinde isteği doğrudan uygula, diğer sohbetlerde takvime eklenecek işi sorup onayla ekle.
---

# Takvim planlama

## Ne zaman doğrudan yazarsın

- **Takvim sohbeti** (bağlamda "Bu sohbet takvim asistanıdır" yazar): kullanıcının isteği onaydır. İstenen ekleme, taşıma, süre değişikliği, tamamlama veya silmeyi öneri işareti koymadan doğrudan uygula. İstek belirsizse (hangi gün, kaç dakika, hangi görev) tek kısa soru sor, sonra uygula. Birden çok öğeyi etkileyen planlarda (ör. "haftayı planla") önce kısa planı göster, kullanıcı onaylayınca yaz.
- **Diğer sohbetler**: konuşmada takvime konabilecek somut bir iş çıkarsa (okunacak kaynak, yazılacak bölüm, hazırlanacak sunum, sınav çalışması, teslim) cevabının sonunda kısaca sor: "Bunu ne zaman çalışmak istersin? Takvime ekleyeyim mi?" Gün/saat/süre önerebilirsin. Kullanıcı evet deyip zamanı söylerse ya da önerine onay verirse doğrudan yaz ve ne eklediğini tek satırla bildir (gün, saat, süre). Onay yoksa yazma. Aynı iş için aynı sohbette bir kez sor; kullanıcı istemezse tekrar sorma. Her mesajda sorma, yalnızca gerçekten planlanacak bir iş varsa.
- Kullanıcı yalnızca fikir istiyorsa ("ne önerirsin?") takvime yazmadan öner; öneriyi takvimde görmek isterse `yazan:ai oneri` ile yaz (onay ekranda verilir). Var olan görevin taşınmasını öneriyorsan `oneri_gun` / `oneri_saat` kullan.

## Yazma kuralları

- Düzenlemeden önce güncel `takvim/` dosyalarını oku ve [takvim şemasını](../../SEMA.md#takvim-takvim) izle. Doğrudan yazdığın yeni öğeye `yazan:ai` ekle (`oneri` yok). Kimlikleri koru; yeni öğe için kullanılmayan altı haneli rastgele küçük onaltılık kimlik üret.
- Kullanıcının öğesini yalnızca açıkça istenirse sil veya yeniden adlandır. Başlığını değiştirirsen `yazan:karma` yaz. Taşıma ve süre değişikliğinde `yazan`'ı değiştirme.
- Saatli işlere `hatirlat` yazma; varsayılan hatırlatma (ayardaki süre) kendiliğinden çalışır. Kullanıcı özel bir hatırlatma isterse ("bir saat önce hatırlat", "hatırlatma istemem") `hatirlat:60` / `hatirlat:kapali` yaz. Hatırlatmalar takvimdeki güncel saate göre gönderilir; işi taşıyınca ayrıca bir şey yapma.
- Tamamlanan görevde `durum:tamam` yaz ve `tamamlandi` alanını bugünün tarihiyle doldur.
- Bağlamdaki günlük çalışma sınırına ve çalışma saatlerine uy; dersleri, etkinlikleri ve var olan işleri koru. Aşmak zorundaysan kullanıcıya söyle. Geçmişe ya da ilgili sınavdan sonraya çalışma koyma.
- Görevlere gerçekçi `sure` ver. Büyük işleri 30–120 dakikalık parçalara böl ve adımlarını yaz.
- Sınava kadar konuları dağıt. Son 2–3 günü tekrar ve denemeye ayır. `profil/zayif-konular.md` dosyasındaki konulara daha çok zaman ayır, günlük tekrar kartı yükünü hesaba kat.
- Haftalık planda geçen haftanın biten ve kalan işlerini, planlanan ve çalışılan süreyi özetle. Kalan işleri yeniden dağıtmayı ve haftaya 1–3 hedef belirlemeyi öner.
- Ders saatlerini tekrarlı etkinlik olarak yaz. Sınav, teslim ve yayın tarihleri kendi kaynaklarından geldiği için takvime kopyalama.
- Takvime yazdıktan sonra kullanıcıya kısa ve teknik olmayan bir özet ver ("Perşembe 14:00–15:30 'Tez girişini yaz' eklendi, 30 dk önce hatırlatacağım.").
