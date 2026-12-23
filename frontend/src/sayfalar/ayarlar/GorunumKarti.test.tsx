import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KullaniciAdiSaglayici, MaskotAdiSaglayici } from '../../bilesenler';
import { TemaSaglayici } from '../../tema/tema';
import { GorunumKarti } from './GorunumKarti';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function gorunumKartiniAc() {
  return render(
    <TemaSaglayici>
      <MaskotAdiSaglayici>
        <GorunumKarti />
      </MaskotAdiSaglayici>
    </TemaSaglayici>,
  );
}

describe('GorunumKarti', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('maskot adını kaydeder ve onay mesajı gösterir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/maskot' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit({ ad: null }));
      }
      if (url === '/api/maskot' && init?.method === 'PUT') {
        return Promise.resolve(jsonYanit({ ad: 'Pıtırcık' }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    gorunumKartiniAc();

    const girdi = screen.getByLabelText('Maskotun adı');
    expect(girdi).toHaveAttribute('maxLength', '20');
    expect(screen.queryByRole('button', { name: 'Adı kaldır' })).not.toBeInTheDocument();

    await kullanici.type(girdi, 'Pıtırcık');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Maskotun adı kaydedildi.');
    expect(screen.getByRole('button', { name: 'Adı kaldır' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/maskot',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ ad: 'Pıtırcık' }),
      }),
    );
  });

  it('"Adı kaldır" ile null gönderir ve adı siler', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/maskot' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit({ ad: 'Pamuk' }));
      }
      if (url === '/api/maskot' && init?.method === 'PUT') {
        return Promise.resolve(jsonYanit({ ad: null }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    gorunumKartiniAc();

    const kaldirDugmesi = await screen.findByRole('button', { name: 'Adı kaldır' });
    await kullanici.click(kaldirDugmesi);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Adı kaldır' })).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText('Maskotun adı')).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Maskotun adı kaldırıldı.');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/maskot',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ ad: null }),
      }),
    );
  });

  it('arka uçtan hata dönünce mesajını gösterir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/maskot' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit({ ad: null }));
      }
      if (url === '/api/maskot' && init?.method === 'PUT') {
        return Promise.resolve(
          jsonYanit({ hata: 'gecersiz_ad', mesaj: 'Ad en fazla 20 karakter olabilir.' }, 422),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    gorunumKartiniAc();

    await kullanici.type(screen.getByLabelText('Maskotun adı'), 'Deneme!');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ad en fazla 20 karakter olabilir.',
    );
  });

  it('kullanıcının adını gösterir ve kaydeder', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/maskot') return Promise.resolve(jsonYanit({ ad: null }));
      if (url === '/api/profil' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit({ ad: 'Deniz' }));
      }
      if (url === '/api/profil' && init?.method === 'PUT') {
        expect(JSON.parse(String(init.body))).toEqual({ ad: 'Deniz Nur' });
        return Promise.resolve(jsonYanit({ ad: 'Deniz Nur' }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <TemaSaglayici>
        <KullaniciAdiSaglayici>
          <GorunumKarti />
        </KullaniciAdiSaglayici>
      </TemaSaglayici>,
    );

    const girdi = screen.getByLabelText('Adın');
    await waitFor(() => expect(girdi).toHaveValue('Deniz'));
    await kullanici.type(girdi, ' Nur');
    await kullanici.click(screen.getByRole('button', { name: 'Adını kaydet' }));
    expect(await screen.findByText('Adın kaydedildi. Beyin sana bu adla seslenecek.')).toBeInTheDocument();
    expect(girdi).toHaveValue('Deniz Nur');
  });
});
