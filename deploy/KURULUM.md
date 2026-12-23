# İkinci Beyin kurulumu

Docker Engine ve Compose
v5 gereklidir. Komutları aksi belirtilmedikçe İkinci Beyin deposunun `deploy/`
dizininde çalıştırın.

## 1. DNS

DNS sağlayıcısında `beyin.example.com` için **A** kaydını `203.0.113.10`
adresine yöneltin.

## 2. Sistem kullanıcısı ve dizin

Sunucuda ayrı bir sistem kullanıcısı ve sürüm dosyaları için çalışma dizini oluşturun.
Onaylı depo sürümünün tamamını bu dizine yerleştirin. İmajların derleme bağlamı
deponun köküdür.

```sh
sudo useradd --system --user-group --shell /usr/sbin/nologin --home-dir /opt/ikinci-beyin ikinci-beyin
sudo install -d -m 0750 -o ikinci-beyin -g ikinci-beyin /opt/ikinci-beyin
cd /opt/ikinci-beyin/deploy
```

Docker işlemlerini yetkili yönetici hesabından çalıştırın. Docker soketine erişim
ana makinede yönetici yetkisine denktir. Konteyner içindeki sabit UID ve GID
`10001:10001`, sunucudaki sistem hesabının kimliğinden bağımsızdır.

## 3. Paylaşılan ağ

```sh
docker network create beyin-proxy
```

Ağ zaten varsa `docker network inspect beyin-proxy` ile üyelerini kontrol edin.
Bu ağın üyeleri sunucudaki dış Caddy ve İkinci Beyin `web` servisidir. `web`,
bu özel ağdan gelen iletilmiş istemci başlıklarına güvenir.

## 4. Dış Caddy ayarı

80 ve 443 portlarını sunucudaki ayrı bir Caddy konteynerinin tuttuğu varsayılır.
Bu Caddy'nin Caddyfile dosyasına eklenecek site bloğu:

```caddyfile
beyin.example.com {
    reverse_proxy ikinci-beyin-web:80
}
```

Dış Caddy'nin Compose dosyasındaki mevcut `caddy` servisinin ağ listesine
`beyin-proxy` ağını ekleyin. Caddy varsayılan Compose ağını örtük kullanıyorsa
açık listeye `default` ağını da ekleyin. Mevcut ağlarla birlikte birleştirilecek örnek:

```yaml
services:
  caddy:
    networks:
      - default
      - beyin-proxy

networks:
  beyin-proxy:
    external: true
    name: beyin-proxy
```

TLS sertifikasını dış Caddy yönetir. İkinci Beyin `web` servisine HTTP
üzerinden ulaşır ve istemcinin iletilmiş IP ve protokol bilgilerini aktarır.
Başka bir erişim katmanı istenirse uygulama erişime açılmadan önce ekleyin. Uygulamanın kendi girişi geçiş anahtarlarıyla çalışır.

## 5. Ortam dosyası

```sh
umask 077
cp .env.example .env
```

`.env` dosyasını düzenleyin. Yerel yedekle başlamak için restic alanlarını boş
bırakın. Uzak hedef için [YEDEK.md](YEDEK.md) adımlarını uygulayın. Parola gibi
değerlerde Compose değişken açılımını önlemek için değeri tek tırnak içine alın.
Mevcut Docker ağlarıyla alt ağ çakışması olursa `.env` içindeki alt ağ ve o ağın
adreslerini birlikte değiştirin. Üretimde uygulama kökeni
`https://beyin.example.com`, geçiş anahtarı RP ID'si `example.com` olur.

## 6. İmajları derleme ve başlatma

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
docker compose exec web wget -S -O - http://127.0.0.1/api/saglik
```

İlk açılışta `vault-hazirla` kasa alt dizinini uygulamanın kendi şablonundan
oluşturur ve başarıyla çıkar. Ajan yalnızca bu alt dizini `/vault` olarak
bağlar. API ve worker kasayı `/vault` yolundan da görür ve uygulamanın paylaşılan
kilidi için üst dizini kullanır.

Sağlık isteğinde HTTP 200 ve veritabanı ile vault için `hazir` beklenir.
Dış erişim tamamlandığında aynı yolu HTTPS üzerinden kontrol edin.

## 7. Ajan girişleri

### Codex girişi

ChatGPT hesabında cihaz koduyla oturum açmayı etkinleştirin. Aşağıdaki komutun
verdiği adresi tarayıcıda açıp cihaz kodunu girin. İşlem tamamlanınca hesap
ayarındaki geçici izni kapatabilirsiniz.

Ajan sabit bir IP adresi kullandığı için giriş, çalışan `agent` konteynerinin içinde (`exec`) yapılır; `run` ile ayrı konteyner açmak adres çakışmasıyla başarısız olur.

```sh
docker compose exec agent codex login --device-auth -c 'cli_auth_credentials_store="file"'
docker compose exec agent codex login status -c 'cli_auth_credentials_store="file"'
docker compose restart agent api worker
```

Oturum `codex-home` volume'unda saklanır. Ajan konteynerinde vault ve bu giriş
dizini bulunur. Codex komutları aynı UID ile çalıştığı için oturum dosyası da bu
konteynerin güven sınırındadır.

### OpenCode Go girişi

`.env` dosyasında `BEYIN_OPENCODE_MODEL` değerini `opencode-go/<model-kimliği>#<seviye>`
biçiminde belirleyin. Virgülle ikinci bir model yazılırsa o modelin yedeğidir: ana
model bir işte hata verirse sonraki işler 30 dakika yedek modelle yürür. Örnek:
`opencode-go/muse-spark-1.3-contributor#xhigh,opencode-go/deepseek-v4.1-flash#max`. İç ağdaki OpenCode sunucusu için `BEYIN_OPENCODE_PAROLA`
değerine ayrı bir parola girin. Model boşsa OpenCode bağlantısı devre dışıdır.

```sh
docker compose up -d --force-recreate agent api worker
docker compose exec -w /vault agent sh -c 'exec opencode auth login --server "http://$BEYIN_AJAN_IP:4501"'
```

Giriş menüsünde **OpenCode Console** seçeneğini seçin. Go aboneliğinizin bağlı
olduğu hesapla giriş yapın veya **API key (service account)** seçeneğiyle Go
erişimi olan anahtarı istemde kendiniz girin. Giriş ve oturumlar
`opencode-home` volume'unda kalır. Sonra `docker compose restart agent api worker`
komutuyla servisleri yeniden başlatın. Parola veya model ayarı sonradan
değişirse yeni ortam değerlerini almak için ilk komutu yeniden çalıştırın.

#### Terminal menüsü kullanılamıyorsa: tarayıcı onayıyla giriş

Giriş, OpenCode sunucusunun API'si üzerinden de başlatılabilir. Bu yolda anahtar
hiçbir yere yazılmaz; hesap sahibi yalnızca tarayıcıda onay verir.

```sh
docker compose exec -T agent node -e '
const h={Authorization:"Basic "+Buffer.from("opencode:"+process.env.OPENCODE_PASSWORD).toString("base64"),"Content-Type":"application/json"};
fetch("http://"+process.env.BEYIN_AJAN_IP+":4501/api/integration/opencode/connect/oauth?location[directory]=/vault",
  {method:"POST",headers:h,body:JSON.stringify({methodID:"device",label:"ikinci-beyin"})})
  .then(r=>r.json()).then(j=>console.log(j.data.attemptID, j.data.url, j.data.instructions))'
```

Çıktıdaki bağlantıyı hesap sahibi açar, Go aboneliğinin bağlı olduğu OpenCode
hesabıyla giriş yapar ve gösterilen kodu onaylar. Bağlantı tek kullanımlıktır ve
kısa sürede geçersiz olur; kimseyle paylaşmayın, kayda geçirmeyin. Onaydan sonra
`GET /api/integration/opencode/connect/oauth/<attemptID>` yanıtında `status`
`complete` olur ve `GET /api/model` listesinde `opencode-go` modelleri `enabled`
görünür. Ardından `docker compose restart api worker` komutunu çalıştırın.

## 8. İlk eşleştirme

```sh
docker compose exec api python -m beyin.yonetim eslestirme-linki
```

Çıkan tek kullanımlık bağlantıyı doğrudan kullanıcının cihazında açın. Bağlantıyı
kurulum günlüklerine veya herkese açık bir kanala eklemeyin.

### Testten sonra ilk kurulum hâline dönme

Denemeler bittiğinde, uygulamayı kullanıcıya vermeden önce sıfırlayın. Bu işlem
veritabanını (cihazlar, projeler, sohbetler), yüklenen dosyaları, yazım
çıktılarını, site sürümlerini (yayındaki dahil) ve çalışma kasasını siler; kasa şablondan yeniden
kurulur. `.env`, ajan girişleri ve yedekler korunur.

```sh
docker compose stop web worker api agent agent-icerik site-derleyici
docker compose run --rm --no-deps yedek python /opt/yedek/yedekle.py tek
docker compose run --rm --no-deps api python -m beyin.yonetim sifirla --onay SIFIRLA
docker compose up -d --no-build --pull never
```

Komut son bir saat içinde başarılı yedek yoksa çalışmaz. Ardından 8. adımdaki
gibi yeni bir eşleştirme bağlantısı üretin.

## 9. Güncelleme ve geri alma

Güncelleme öncesi mevcut depo sürümünü, `.env` ayarlarını ve dört imajın
kimliğini kaydedin. Aşağıdaki örnek varsayılan yerel imaj etiketlerini kullanır.
İmaj etiketlerini değiştirdiyseniz kendi etiketlerinizi kullanın.

```sh
surum=onceki-20261207
for imaj in web backend agent yedek; do
    docker image tag "ikinci-beyin-${imaj}:local" "ikinci-beyin-${imaj}:${surum}"
done
docker compose stop web worker api agent yedek
docker compose run --rm --no-deps yedek python /opt/yedek/yedekle.py tek
```

İmajlar sunucuda, kaynakları sınırlı ayrı bir derleyicide derlenir (varsayılan
3 çekirdek, 7 GB bellek; aynı sunucudaki diğer uygulamalar etkilenmesin diye).
Derleme canlı sürüm dizininden ayrı `/opt/ikinci-beyin/derleme` altında yapılır;
canlıdaki kapsayıcılar yeniden başlatılana kadar eski imajlarla çalışır.

```sh
# Yerel depodan:
git archive HEAD | ssh SUNUCU 'cat > /var/tmp/ib-surum.tar'
ssh SUNUCU 'bash /opt/ikinci-beyin/surum/deploy/sunucuda-derle.sh /var/tmp/ib-surum.tar api web'
```

Servis verilmezse `api agent web yedek` derlenir. Anlam araması modeli ayrı bir
katmandadır ve yalnızca `beyin/arama/model_dosyalari.py` değişirse yeniden
indirilir. Yerelde derleyip imaj taşımaya gerek yoktur.

Derleme ve yedek başarılı olduktan sonra arşivi canlı dizine açın
(`tar -xf /var/tmp/ib-surum.tar -C /opt/ikinci-beyin/surum`), commit'i `SURUM`
dosyasına yazın, `docker compose up -d --no-build --pull never` ile başlatın ve
6. adımdaki sağlık kontrolünü tekrarlayın.

Geri almak için önce yeni sürümü durdurun. Eski depo sürümünü ve önceki ayarları
geri getirin. `BEYIN_WEB_IMAGE`, `BEYIN_BACKEND_IMAGE`, `BEYIN_AGENT_IMAGE`
ve `BEYIN_YEDEK_IMAGE` değerlerini kaydettiğiniz etiketlere ayarlayın.
Yeni sürüm veritabanı veya vault biçimini değiştirmişse güncelleme öncesi
yedeği yeni volume'lara geri yükleyin. Son olarak
`docker compose up -d --no-build --pull never` ile eski imajları başlatın.
[Yedekten geri yükleme adımları](YEDEK.md)

## 10. Kişisel site

Bu blok dış Caddy'nin Caddyfile dosyasına eklenir. Önceki proxy ağ adımı
kişisel site için de geçerlidir.

```caddyfile
example.com, www.example.com {
    reverse_proxy ikinci-beyin-site:8080
}
```

İki alan adının DNS A kaydı onaylanan sunucuya işaret etmelidir. TLS'i dış
Caddy yönetir. İç `site` servisi yalnızca `veri/site` alt dizinini salt okunur
bağlar ve `canli/icerik` altını sunar. İlk yayına kadar bu kök 404 döndürür.
Uygulamanın Caddy rotası ve oturumu kendi kökeninde kalır.

Yeni vault, `site/` şablonuyla açılır. Mevcut vault'ta bu dizin yoksa owner,
uygulama imajındaki `/uygulama/vault-sablonu/site` ağacını çalışma kasasına
ekleyip uygulamanın kayıt düzeniyle kaydetmelidir. Mevcut bir site ağacı varsa
önce içerikler karşılaştırılır. Profil, iletişim, CV ve akademik künyeler
kullanıcının verdiği bilgilerle doldurulur.

Sitem ekranında **Önizleme hazırla** ile kaydedilmiş site ağacı derlenir.
**Yayınla** onayı veya sürüm geçmişindeki **Bu sürüme dön**, içerik dizinini
ve geçmişi tek bir atomik bağlantı değişimiyle etkinleştirir. Devam eden
taslak değişiklikler canlı dosyaları etkilemez. Önizlemeler ve yayımlanmış
sürümler `veri/site` altında saklanır ve veri yedeğine dahil edilir.

### Derleme ve önizleme yalıtımı

Worker, isteğin alındığı Git kaydındaki normal `site/` dosyalarını boyut
denetimli bir arşiv olarak Unix soketi üzerinden iletir. Derleyici konteyneri
`network_mode: none` ile çalışır. Vault, API verisi, Docker soketi veya oturum
dizini bağlanmaz. Astroyu başlatan süreç ayrı kök dizinine geçer, ayrı kullanıcı
kimliğine düşer ve uygulamayla haberleşen sokete erişemez. İmaj sistemi ile
npm kilidinden kurulmuş bağımlılıklar salt okunurdur. Derleme en fazla
90 saniye çalışır. Kaynak ve çıktı ayrı ayrı 64 MiB ve 4096 arşiv girdisiyle
sınırlıdır. Geçici disk, bellek ve süreç sayısı konteynerde sınırlıdır.
Temanın başlattığı alt süreçler çıktı okunmadan kapatılır. Sembolik bağlantı,
sabit bağlantı ve özel dosyalar çıktı olarak alınmaz.

Önizleme adresleri her istekte uygulama oturumunu doğrular. Önizleme yanıtı
ve iframe ayrı ayrı betikleri, formları ve üst pencereye gezinmeyi kısıtlar.
Salt okunur önizleme kaynaklarının oturum çerezini kullanabilmesi için köken
korunur. Stil, görsel, yazı tipi ve medya istekleri o sürümün önizleme yoluyla
sınırlıdır. Önizleme yanıtları tarayıcı önbelleğine ve arama dizinine alınmaz.
