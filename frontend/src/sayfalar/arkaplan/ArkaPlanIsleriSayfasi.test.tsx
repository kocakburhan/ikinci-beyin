import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArkaPlanIsKarti, ArkaPlanIsleriYaniti } from '../../api';
import ArkaPlanIsleriSayfasi from '../ArkaPlanIsleriSayfasi';
import { ArkaPlanIsleriKarti } from '../ayarlar/ArkaPlanIsleriKarti';

const SIMDI = Math.floor(new Date(2026, 11, 14, 17, 0, 0).getTime() / 1000);

function ornekYanit(ek?: Partial<ArkaPlanIsleriYaniti>): ArkaPlanIsleriYaniti {
  return {
    simdi: SIMDI,
    arka_plan: {
      baglanti: 'opencode',
      baglanti_adi: 'OpenCode',
      model: 'opencode-go/muse-ember-1.1-free',
      model_adi: 'Muse Ember 1.1',
      effort: 'max',
    },
    sayilar: {
      suren: 1,
      siradaki: 2,
      son_24_saat_biten: 35,
      son_24_saat_hata: 1,
    },
    suren: [
      {
        id: 512,
        tur: 'ajan_kaynak_isle',
        ad: 'Kaynak işleme',
        konu: 'Osmanlı Askeri Teşkilatı',
        ayrinti: 'Baştan işleme',
        durum: 'calisiyor',
        yapay_zeka: true,
        ilerleme: 28,
        ilerleme_metni: 'Görüntü okunuyor · 7 / 25',
        hata_mesaji: null,
        deneme: 1,
        en_fazla_deneme: 3,
        olusturuldu: SIMDI - 3000,
        basladi: SIMDI - 42 * 60,
        bitti: null,
        sonraki_deneme: null,
        kota_bekliyor: false,
        ertelendi: false,
        calistiran: {
          baglanti: 'opencode',
          baglanti_adi: 'OpenCode',
          model: 'opencode-go/muse-ember-1.1-free',
          model_adi: 'Muse Ember 1.1',
          effort: 'max',
        },
      },
    ],
    siradaki: [
      {
        id: 513,
        tur: 'ajan_kaynak_isle',
        ad: 'Kaynağı yeniden okuma',
        konu: 'Tanzimat Fermanı Metni',
        ayrinti: null,
        durum: 'bekliyor',
        yapay_zeka: true,
        ilerleme: 0,
        ilerleme_metni: null,
        hata_mesaji: null,
        deneme: 1,
        en_fazla_deneme: 3,
        olusturuldu: SIMDI - 600,
        basladi: null,
        bitti: null,
        sonraki_deneme: Math.floor(new Date(2026, 11, 14, 18, 30, 0).getTime() / 1000),
        kota_bekliyor: true,
        ertelendi: true,
        calistiran: null,
      },
      {
        id: 514,
        tur: 'pdf_indeksle',
        ad: 'Arama dizini güncelleme',
        konu: 'Selçuklu Kronikleri',
        ayrinti: null,
        durum: 'bekliyor',
        yapay_zeka: false,
        ilerleme: 0,
        ilerleme_metni: null,
        hata_mesaji: null,
        deneme: 1,
        en_fazla_deneme: 3,
        olusturuldu: SIMDI - 300,
        basladi: null,
        bitti: null,
        sonraki_deneme: null,
        kota_bekliyor: false,
        ertelendi: false,
        calistiran: null,
      },
    ],
    biten: [
      {
        id: 510,
        tur: 'ajan_kart_uret',
        ad: 'Kart üretimi',
        konu: 'Lale Devri Islahatları',
        ayrinti: null,
        durum: 'bitti',
        yapay_zeka: true,
        ilerleme: 100,
        ilerleme_metni: null,
        hata_mesaji: null,
        deneme: 1,
        en_fazla_deneme: 3,
        olusturuldu: SIMDI - 1200,
        basladi: SIMDI - 900,
        bitti: SIMDI - 720,
        sonraki_deneme: null,
        kota_bekliyor: false,
        ertelendi: false,
        calistiran: {
          baglanti: 'codex',
          baglanti_adi: 'ChatGPT',
          model: 'gpt-6-luna',
          model_adi: 'GPT-6 Luna',
          effort: 'max',
        },
      },
      {
        id: 509,
        tur: 'ajan_ansiklopedi',
        ad: 'Ansiklopedi bakımı',
        konu: 'II. Mahmut Dönemi',
        ayrinti: null,
        durum: 'hata',
        yapay_zeka: true,
        ilerleme: 40,
        ilerleme_metni: null,
        hata_mesaji: 'Bağlantı zaman aşımına uğradı.',
        deneme: 3,
        en_fazla_deneme: 3,
        olusturuldu: SIMDI - 4000,
        basladi: SIMDI - 3645,
        bitti: SIMDI - 3600,
        sonraki_deneme: null,
        kota_bekliyor: false,
        ertelendi: false,
        calistiran: null,
      },
    ],
    ...ek,
  };
}

function gorunurlukAyarla(durum: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: durum,
  });
}

describe('ArkaPlanIsleriSayfasi', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    gorunurlukAyarla('visible');
  });

  it('özet, süren, sıradaki ve tamamlanan işleri doğru rozet ve ilerleme ile gösterir', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(ornekYanit()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <ArkaPlanIsleriSayfasi />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Osmanlı Askeri Teşkilatı')).toBeInTheDocument();
    expect(screen.getByText('Görüntü okunuyor · 7 / 25')).toBeInTheDocument();
    expect(screen.getByText('42 dk')).toBeInTheDocument();

    const cubuk = screen.getByRole('progressbar');
    expect(cubuk).toHaveAttribute('aria-valuenow', '28');
    expect(cubuk).toHaveAttribute('aria-valuemin', '0');
    expect(cubuk).toHaveAttribute('aria-valuemax', '100');

    expect(
      screen.getAllByText('OpenCode · Muse Ember 1.1 · en yüksek düşünme').length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.queryByText('OpenCode · Muse Ember 1.1 · en yüksek düşünme tarafından yapılacak'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Uygulama')).toBeInTheDocument();
    expect(
      screen.getByText('ChatGPT · GPT-6 Luna · en yüksek düşünme'),
    ).toBeInTheDocument();
    expect(screen.getByText('Bilinmiyor')).toBeInTheDocument();

    // Sıradaki iş özet çipleri ve kota bekliyor açıklaması
    expect(screen.getByText('Kaynağı yeniden okuma · 1')).toBeInTheDocument();
    expect(
      screen.getByText("Kullanım sınırı bekleniyor · 18:30'da sürecek"),
    ).toBeInTheDocument();

    // Tamamlananlarda göreli zaman, süre ve hata mesajı
    expect(screen.getByText('12 dk önce')).toBeInTheDocument();
    expect(screen.getByText('3 dk sürdü')).toBeInTheDocument();
    expect(screen.getByText('45 sn sürdü')).toBeInTheDocument();
    expect(screen.getByText('Tamamlanamadı')).toBeInTheDocument();
    expect(screen.getByText('Bağlantı zaman aşımına uğradı.')).toBeInTheDocument();
  });

  it('işler boşken anlaşılır Türkçe boş durum mesajları gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              ornekYanit({
                sayilar: {
                  suren: 0,
                  siradaki: 0,
                  son_24_saat_biten: 0,
                  son_24_saat_hata: 0,
                },
                suren: [],
                siradaki: [],
                biten: [],
              }),
            ),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      ),
    );

    render(
      <MemoryRouter>
        <ArkaPlanIsleriSayfasi />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Şu an çalışan iş yok.')).toBeInTheDocument();
    expect(screen.getByText('Sırada iş yok.')).toBeInTheDocument();
    expect(screen.getByText('Henüz tamamlanan iş yok.')).toBeInTheDocument();
  });

  it('sıradaki 20’den fazla işte ilk 20’yi gösterir ve Tümünü göster ile açar', async () => {
    const kullanici = userEvent.setup();
    const cokIs: ArkaPlanIsKarti[] = Array.from({ length: 25 }, (_, i) => ({
      id: 1000 + i,
      tur: 'ajan_kaynak_isle',
      ad: 'Kaynağı yeniden okuma',
      konu: `Kaynak ${i + 1}`,
      ayrinti: null,
      durum: 'bekliyor',
      yapay_zeka: true,
      ilerleme: 0,
      ilerleme_metni: null,
      hata_mesaji: null,
      deneme: 1,
      en_fazla_deneme: 3,
      olusturuldu: SIMDI - 100,
      basladi: null,
      bitti: null,
      sonraki_deneme: null,
      kota_bekliyor: false,
      ertelendi: false,
      calistiran: null,
    }));

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              ornekYanit({
                sayilar: { suren: 0, siradaki: 25, son_24_saat_biten: 0, son_24_saat_hata: 0 },
                suren: [],
                siradaki: cokIs,
                biten: [],
              }),
            ),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      ),
    );

    render(
      <MemoryRouter>
        <ArkaPlanIsleriSayfasi />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Kaynağı yeniden okuma · 25')).toBeInTheDocument();
    expect(screen.getByText('Kaynak 20')).toBeInTheDocument();
    expect(screen.queryByText('Kaynak 25')).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Tümünü göster (25)' }));
    expect(screen.getByText('Kaynak 25')).toBeInTheDocument();
  });

  it('hata durumunda Türkçe uyarı gösterir ve Yeniden dene ile yükler', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ hata: 'sunucu_hatasi', mesaj: 'Sunucu geçici olarak yanıt vermiyor.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(ornekYanit()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <ArkaPlanIsleriSayfasi />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sunucu geçici olarak yanıt vermiyor.',
    );

    await kullanici.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(await screen.findByText('Osmanlı Askeri Teşkilatı')).toBeInTheDocument();
  });

  it('sayfa görünürken 5 saniyede bir yeniler, gizlenince durur', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(ornekYanit()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <ArkaPlanIsleriSayfasi />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Gizlenince yenileme durmalı
    gorunurlukAyarla('hidden');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Tekrar görünür olunca hemen yenilemeli
    gorunurlukAyarla('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('ArkaPlanIsleriKarti', () => {
  it('router içinde ve dışında /arka-plan bağlantısını render eder', async () => {
    const { unmount } = render(
      <MemoryRouter>
        <ArkaPlanIsleriKarti />
      </MemoryRouter>,
    );
    const baglanti = screen.getByRole('link', { name: 'Görüntüle' });
    expect(baglanti).toHaveAttribute('href', '/arka-plan');
    unmount();

    render(<ArkaPlanIsleriKarti />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Görüntüle' })).toHaveAttribute(
        'href',
        '/arka-plan',
      );
    });
  });
});
