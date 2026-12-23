[Türkçe](README.md) | [English](README.en.md)

# İkinci Beyin

Sosyal bilimciler için yapay zekâ destekli çalışma ve araştırma uygulaması. Kaynaklarını yüklersin;
uygulama bunlardan birbirine bağlı bir ansiklopedi kurar, sorularını kaynak göstererek cevaplar,
olayları tarih atlasında gösterir ve sınava hazırlar.

İlk kullanıcısı bir tarih öğrencisi. Tablet ve telefonda PWA olarak çalışıyor, Aralık 2026'dan beri kullanımda.

![Tarih Atlası: 1900 yılının sınırları, kurumlar ve zaman çizelgesi](docs/ekran/atlas.jpg)

## Neden yapıldı

Sohbet araçlarında bağlam kayboluyor: her yeni konuşmada kim olduğunu, ne çalıştığını ve hangi kaynağı
kullandığını yeniden anlatman gerekiyor. Burada hafıza modelde değil, uygulamada duruyor.

## Neler yapıyor

- **Tarih Atlası:** yıla göre değişen sınırlar, olay, kişi ve kurumlar, iki yılı yan yana karşılaştırma, adım adım anlatılar.
- **Kaynağa dayalı sohbet:** cevaptaki kaynağa dokununca belgenin ilgili sayfası açılır.
- **Ansiklopedi:** yüklenen kaynaklardan oluşan, birbirine bağlı kişi, olay, kurum ve kavram sayfaları.
- **Kütüphane ve okuyucu:** PDF, PPTX, DOCX, EPUB, görsel ve web sayfası.
- **Çalışma:** sınav modu, aralıklı tekrar, takvim, zihin haritası.
- **Yazım:** makale ve tez için yazım masası, atıf ve dışa aktarma.

| İki yılı karşılaştırma | Ansiklopedi haritası |
|---|---|
| ![1800 ve 1900 sınırları yan yana](docs/ekran/atlas-karsilastir.jpg) | ![Dönemlere göre gruplanmış ansiklopedi maddeleri](docs/ekran/ansiklopedi.jpg) |

## Nasıl çalışıyor

Uygulama kendi sohbet modelini yazmak yerine, sunucuda çalışan kodlama ajanlarını (Codex ve OpenCode)
ürünün motoru olarak kullanır.

```mermaid
flowchart LR
    P[PWA<br>React] <--> A[API<br>FastAPI]
    A <--> D[(SQLite<br>sohbet, arama, iş kuyruğu)]
    A <--> V[(Kasa<br>Markdown + git)]
    A <--> H{Ortak ajan<br>arayüzü}
    H <--> C[Codex]
    H <--> O[OpenCode]
```

- **Ajan değişir, bağlam kalır.** Codex ve OpenCode aynı arayüzü uygular. Her oturumun açılış bağlamını backend kurar:
  profil, proje, sohbet geçmişi ve ilgili notlar.
- **Ajan asıl kasaya yazmaz.** Sohbet ve arka plan ajanları kasanın kopyasında çalışır. Değişiklikleri backend aktarır,
  git'e kaydeder; kullanıcı farkı görür ve geri alabilir.
- **Ajanlar yalıtılmıştır.** Sohbet, arka plan ve içerik işleri salt okunur dosya sistemli ayrı konteynerlerde, ayrı ağlarda çalışır.
- **Arama iki yolludur.** Türkçe ve Osmanlıca yazımları normalleştiren tam metin araması ile yerelde çalışan vektör araması birlikte kullanılır.

## Teknolojiler

Python 3.12, FastAPI, SQLite (FTS5) · React, TypeScript, Vite, MapLibre GL, PDF.js · Codex, OpenCode · Docker Compose, Caddy

## Depo

| Klasör | İçerik |
|---|---|
| `backend/` | API, ajan bağlantıları, kaynak işleme, arama (`uv run pytest`) |
| `frontend/` | React PWA (`pnpm test`, `pnpm build`, `pnpm e2e`) |
| `deploy/` | Docker Compose ve kurulum: [KURULUM.md](deploy/KURULUM.md), [YEDEK.md](deploy/YEDEK.md) |
| `vault-sablonu/` | Yeni kullanıcı kasasının şablonu |

Bu depo, geliştirme deposunun temizlenmiş kopyasıdır. Alan adları, kişi adları ve sunucu adresleri örnektir.
Kod yorumlarında adı geçen `tasarim/` klasörü ve geliştirme belgeleri burada yer almaz.

## Teşekkür

- Atlas sınırları: [Cliopatria (Seshat)](https://github.com/Seshat-Global-History-Databank/cliopatria), CC BY 4.0. Zemin: Natural Earth.
- Fikir kaynakları: Andrej Karpathy'nin LLM Wiki yaklaşımı ve [avenoxbeyin](https://github.com/avenoxai/avenoxbeyin).
