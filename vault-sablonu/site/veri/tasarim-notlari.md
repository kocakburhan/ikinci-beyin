Pastel, sade bir görünüm kullanılır: açık lila-pembe zemin, şeftali ve nane tonlu
geçişli giriş alanı, gül kurusu bağlantılar. Koyu görünüm cihaz tercihine uyar.
Başlıklar serif, menü ve künye alanları sans-serif dizilir. Dil düğmesi üst sağdadır.
Site tek sayfalıdır; üst menü sabit kalır, bölümlere yumuşak kaydırmayla gidilir ve
bölümler kaydırdıkça yavaşça belirir (hareket azaltma tercihine uyulur).
Yazı sayfalarında satır uzunluğu yaklaşık 66 karakterle sınırlıdır.

Yayınlar listesi ve sosyal bağlantılar kullanıcı bilgisi gelene kadar boş
kalır. `dosyalar/paylasim.png` genel paylaşım görselidir. Yazı kapağı veya yayına özel
paylaşım görseli varsa ilgili yayının alanına `dosyalar/…` yolu yazılır.

`yayinlar.yaml` bir listedir. Her yayın için benzersiz `slug`, `baslik` ve
`kunye` kullanılır. `baslik`, `kunye`, `tur` ve `ozet` iki dilli bir
`{tr: ..., en: ...}` sözlük ya da ortak bir metin olabilir. İsteğe bağlı
alanlar `yazarlar` (liste), `yil`, `dergi`, `cilt`, `sayi`, `ilk_sayfa`,
`son_sayfa`, `doi`, `baglanti`, `pdf` ve `paylasim_gorseli`dir.
İngilizce yazı kopyaları yayımlanmadan önce `ceviri_onayli: true` alanı alır.

Markdown içinde site dosyalarına `/dosyalar/...` adresiyle bağlanılır. Tema bu
bağlantıları hem canlı kökte hem önizleme adresinde çalışacak şekilde üretir.
