# Yedek ve geri yükleme

Komutları İkinci Beyin deposunun `deploy/` dizininde çalıştırın.

## Zamanlama ve içerik

Compose'daki `yedek` servisi uygulama sağlıklı olduktan sonra ilk yedeği alır
ve varsayılan olarak 24 saatte bir tekrarlar. Compose döngüsü,
zamanlamayı aynı proje ve imajla taşır ve ana makinede ayrı cron yapılandırması
gerektirmez. Başarısız denemeler en geç beş dakika sonra tekrar denenir.
`BEYIN_YEDEK_ARALIK_SANIYE` ve `BEYIN_YEDEK_YEREL_ADET` değerleri `.env`
dosyasındadır. Varsayılan ayar son yedi yerel anlığı saklar.

Her anlık, `yedek` volume'unda UTC tarihli bir dizindir:

- `veri/app.db` SQLite çevrimiçi yedekleme API'siyle elde edilir ve denetlenir.
  Canlı veritabanının WAL ve diğer yan dosyaları kopyalanmaz.
- `veri/` kalıcı yüklemeleri ve bekleyen kaynak işlemlerinin çalışma dosyalarını içerir.
- `vault.bundle` Git geçmişini ve referansları taşır. `vault-head` kasanın
  etkin dalını veya ayrık HEAD kimliğini kaydeder. Git'e işlenmemiş çalışma
  kopyası değişiklikleri ve Codex oturumu yedeğin kapsamında değildir.

Yedek, SQLite ve Git kopyalarını alırken uygulamanın kasa kilidini paylaşır.
SQLite bağlantısı salt okunurdur. WAL eşgüdümü için SQLite yan dosyaları
oluşturabildiğinden `veri` volume'u yazılabilir bağlanır. Kasa volume'u salt
okunur bağlanır. Eşzamanlı işlerde geçici dosyalar değişebilir. Kesin bir sürüm
geçişi noktası için yazan servisleri durdurup tek seferlik yedek alın.

```sh
docker compose run --rm --no-deps yedek python /opt/yedek/yedekle.py tek
docker compose logs --tail=30 yedek
```

## Google Drive yedeği (okunur klasör yapısı)

Her yerel anlıktan sonra yedek Drive'daki `BEYIN_DRIVE_HEDEFI` klasörüne aynalanır:

- `Notlar/`: çalışma kasası, uygulamadaki gibi klasörler ve Markdown dosyaları (son kaydedilmiş hâl).
- `Uygulama verisi/`: veritabanı (`app.db`), yüklenen özgün kaynak dosyaları, site sürümleri.
- `Not geçmişi/`: notların tüm geçmişi (`vault.bundle`, geri yükleme bununla yapılır).
- `Eski sürümler/<anlık>/`: o yedekte değişen ya da silinen dosyaların önceki hâlleri. Drive'da hiçbir şey kendiliğinden silinmez.

Bu yedek şifresizdir; dosyalar Drive'da okunabilir durur. Bağlantı yalnızca kendi
oluşturduğu dosyalara erişir (`drive.file` izni).

Kurulum (giriş bilgisi ekrana yazdırılmaz):

1. Tarayıcısı olan bir bilgisayarda Drive hesabıyla bağlantı oluşturun:
   `rclone config create beyin-drive drive scope=drive.file`
   Tarayıcıda hesabı seçip izin verin.
2. Yalnızca bu bölümü sunucuya kopyalayın:
   `rclone config show beyin-drive | ssh sunucu 'install -d -m 700 /opt/ikinci-beyin/surum/deploy/yedek-drive && cat > /opt/ikinci-beyin/surum/deploy/yedek-drive/rclone.conf'`
   Sonra dosyanın sahibini konteyner kullanıcısı yapın: `chown -R 10001:10001 deploy/yedek-drive`.
3. `.env`'de `BEYIN_DRIVE_HEDEFI=beyin-drive:İkinci Beyin Yedek` yazın, `yedek` servisini yeniden başlatın
   ve bir kez `docker compose run --rm --no-deps yedek python /opt/yedek/yedekle.py tek` çalıştırın.

Drive'daki izin kaldırılırsa ya da hesap şifresi değişirse yedek hata verir; Ayarlar'daki
yedek kartı bunu gösterir. Bu durumda 1-2. adımları tekrarlayın.

## Sunucu dışı şifreli yedek

Owner sunucu dışı hedefi, erişim bilgilerini ve uzak saklama süresini belirler.
`.env` dosyasında `RESTIC_REPOSITORY`, `RESTIC_PASSWORD` ve seçilen sağlayıcı
için gerekli değişkenleri doldurun. Desteklenen örnekler `.env.example`
dosyasındadır. Yeni bir depoyu bir kez hazırlayın:

```sh
docker compose run --rm --no-deps yedek restic init
docker compose up -d yedek
docker compose run --rm --no-deps yedek restic snapshots --tag ikinci-beyin
docker compose run --rm --no-deps yedek restic check
```

Uzak depoya gönderim, yerel anlık tamamlandıktan sonra yapılır. Uzak gönderim
başarısız olursa yerel anlık saklanır ve hata yedek günlüğüne yazılır. Uzak
anlıkların saklama süresini owner'ın seçtiği restic politikası belirler.
Sunucu kaybında kurtarma için depo parolası ve sağlayıcı erişim bilgilerini
sunucudan bağımsız bir yerde saklayın. Yerel yedekler Docker volume erişim
izinlerine tabidir. Restic şifrelemesi uzak depoya uygulanır.

## Geri yükleme

1. Yerel anlığı seçin:

   ```sh
   docker compose run --rm --no-deps yedek ls -1 /yedek
   ```

   Uzak depodan geri dönülecekse yeni makinede imajları derleyin, `beyin-proxy`
   ağını hazırlayın ve aynı restic hedefi ile parolasını ayarlayın.
   `restic snapshots --tag ikinci-beyin` çıktısından tamamlanmış bir anlığın
   kimliğini seçin. Aşağıdaki örnekte `ANLIK_KIMLIGI` yerine onu yazın:

   ```sh
   docker compose run --rm --no-deps yedek restic restore ANLIK_KIMLIGI --target /yedek/uzaktan
   docker compose run --rm --no-deps yedek find /yedek/uzaktan -name vault.bundle
   ```

   Sonraki adımda, `vault.bundle`, `vault-head` ve `veri/` dosyalarını içeren
   dizinin tam konteyner yolunu kullanın.

2. Geri yükleme için yeni, boş volume'lar oluşturun. `ANLIK_DIZINI` yerine
   örneğin `/yedek/20261207T030000.123456Z` yazın. Betik SQLite kopyasını ve
   Git deposunu denetler, eski volume'ları korur.

   ```sh
   docker volume create ikinci-beyin-geri-vault
   docker volume create ikinci-beyin-geri-veri
   docker compose run --rm --no-deps \
       -v ikinci-beyin-geri-vault:/geri-kasa \
       -v ikinci-beyin-geri-veri:/geri-veri \
       yedek python /opt/yedek/geri_yukle.py ANLIK_DIZINI
   ```

   İşlem yarıda kalırsa yeni ve boş hedef adlarıyla yeniden deneyin. Sonraki
   adımda başarılı denemenin volume adlarını kullanın.

3. Aşağıdaki içeriği `geri-yukleme.yaml` adıyla dağıtım dizininde saklayın.
   Yalnızca geri yüklenen vault ve veri volume'larının adlarını yönlendirir.

   ```yaml
   volumes:
     vault:
       external: true
       name: ikinci-beyin-geri-vault
     veri:
       external: true
       name: ikinci-beyin-geri-veri
   ```

   Ardından yazan servisleri durdurun ve yeni volume'larla başlatın:

   ```sh
   docker compose stop
   docker compose -f compose.yaml -f geri-yukleme.yaml up -d
   docker compose -f compose.yaml -f geri-yukleme.yaml exec web wget -S -O - http://127.0.0.1/api/saglik
   ```

   Uygulama sağlığını, bir vault notunu ve bir kaynak dosyasını doğrulayın.
   Sonraki Compose komutlarında iki dosyayı da kullanın. Kesimden geri dönmek
   gerekirse bu düzenle servisleri durdurup yalnız `compose.yaml` ile eski
   volume'ları yeniden bağlayın. Yeni makinede Codex girişini tekrarlayın.
