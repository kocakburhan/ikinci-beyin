import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { YedeklerVeKurallarKarti } from './YedeklerVeKurallarKarti';

function jsonYanit(veri: unknown, status = 200) {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('YedeklerVeKurallarKarti', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('yedek durumunu, yerel yedek uyarısını ve kural özetini gösterir', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/yedek/durum') {
        return Promise.resolve(
          jsonYanit({
            durum: 'basarili',
            son_basarili: new Date().toISOString(),
            son_deneme: new Date().toISOString(),
            uzak_hedef: false,
          }),
        );
      }
      if (url === '/api/kurallar') {
        return Promise.resolve(
          jsonYanit({
            metin:
              '- Karusellerde kancayı ben seçerim\n- Uzun paragraf yazma, maddele\n- Tarihleri hep belirt',
            maddeler: [
              'Karusellerde kancayı ben seçerim',
              'Uzun paragraf yazma, maddele',
              'Tarihleri hep belirt',
            ],
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<YedeklerVeKurallarKarti />);

    expect(await screen.findByText('Güncel')).toBeInTheDocument();
    expect(screen.getByText(/bugün/i)).toBeInTheDocument();
    expect(screen.getByText('Yalnızca sunucuda tutuluyor')).toBeInTheDocument();
    expect(
      screen.getByText('“Karusellerde kancayı ben seçerim” ve 2 kural daha'),
    ).toBeInTheDocument();
  });

  it('uzak yedek varsa yalnızca sunucuda uyarısını göstermez', async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/yedek/durum') {
        return Promise.resolve(
          jsonYanit({
            durum: 'basarili',
            son_basarili: '2026-12-08T01:00:00Z',
            son_deneme: '2026-12-08T01:00:00Z',
            uzak_hedef: true,
          }),
        );
      }
      if (url === '/api/kurallar') {
        return Promise.resolve(jsonYanit({ metin: '', maddeler: [] }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<YedeklerVeKurallarKarti />);

    expect(await screen.findByText('Güncel')).toBeInTheDocument();
    expect(screen.queryByText('Yalnızca sunucuda tutuluyor')).not.toBeInTheDocument();
    expect(screen.getByText('Henüz kalıcı kural eklenmedi')).toBeInTheDocument();
  });

  it('diyalogda kuralları ekler, değiştirir, siler ve kaydeder', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/yedek/durum') {
        return Promise.resolve(jsonYanit({ durum: 'bilinmiyor' }));
      }
      if (url === '/api/kurallar' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          jsonYanit({
            metin: '- İlk kural\n- Silinecek kural',
            maddeler: ['İlk kural', 'Silinecek kural'],
          }),
        );
      }
      if (url === '/api/kurallar' && init?.method === 'PUT') {
        return Promise.resolve(
          jsonYanit({
            metin: '- Güncellenmiş kural\n- Yeni kural',
            maddeler: ['Güncellenmiş kural', 'Yeni kural'],
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<YedeklerVeKurallarKarti />);

    expect(await screen.findByText('“İlk kural” ve 1 kural daha')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Düzenle' }));
    expect(screen.getByRole('dialog', { name: 'Kalıcı kurallarım' })).toBeInTheDocument();

    // İlk kuralı değiştir.
    const ilkGirdi = screen.getByLabelText('Kural 1');
    await kullanici.clear(ilkGirdi);
    await kullanici.type(ilkGirdi, 'Güncellenmiş kural');

    // İkinci kuralı sil.
    await kullanici.click(screen.getByRole('button', { name: 'Kural 2 sil' }));

    // Yeni kural ekle.
    await kullanici.type(screen.getByLabelText('Yeni kural ekle'), 'Yeni kural');
    await kullanici.click(screen.getByRole('button', { name: 'Ekle' }));

    // Kaydet.
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/kurallar',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ 'X-Beyin': '1' }),
        body: JSON.stringify({ metin: '- Güncellenmiş kural\n- Yeni kural' }),
      }),
    );
    expect(screen.getByText('“Güncellenmiş kural” ve 1 kural daha')).toBeInTheDocument();
  });

  it('hepsini indir düğmesi arşivi belleğe almadan doğrudan indirtir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/yedek/durum') {
        return Promise.resolve(jsonYanit({ durum: 'bilinmiyor' }));
      }
      if (url === '/api/kurallar') {
        return Promise.resolve(jsonYanit({ metin: '', maddeler: [] }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);
    const tiklananlar: HTMLAnchorElement[] = [];
    const tikla = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        tiklananlar.push(this);
      });

    try {
      render(<YedeklerVeKurallarKarti />);
      await screen.findByText('Bekleniyor');
      await kullanici.click(screen.getByRole('button', { name: 'İndir' }));

      expect(tikla).toHaveBeenCalledTimes(1);
      expect(tiklananlar[0].getAttribute('href')).toBe('/api/disa-aktar');
      expect(tiklananlar[0].download).toMatch(/^ikinci-beyin-\d{4}-\d{2}-\d{2}\.zip$/);
      expect(fetchMock).not.toHaveBeenCalledWith('/api/disa-aktar', expect.anything());
      expect(document.querySelector('a[href="/api/disa-aktar"]')).toBeNull();
    } finally {
      tikla.mockRestore();
    }
  });
});
