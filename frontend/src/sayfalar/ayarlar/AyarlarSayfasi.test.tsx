import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OturumSaglayici } from '../../oturum';
import { TemaSaglayici } from '../../tema/tema';
import AyarlarSayfasi from '../AyarlarSayfasi';

function ayarlariAc() {
  return render(
    <TemaSaglayici>
      <OturumSaglayici>
        <AyarlarSayfasi />
      </OturumSaglayici>
    </TemaSaglayici>,
  );
}

describe('AyarlarSayfasi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('yedek şifre doğrulamasında kısa ve uyuşmayan şifreleri reddeder', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/giris/anahtarlar') {
        return Promise.resolve(Response.json([]));
      }
      if (url === '/api/oturum') {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 1, ad: 'Tablet', olusturuldu: 1, son_kullanim: 1, bitis: 2 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/oturumlar') {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    ayarlariAc();

    await kullanici.click(screen.getByRole('button', { name: 'Şifre belirle / değiştir' }));

    await kullanici.type(screen.getByLabelText('Yeni şifre (en az 10 karakter)'), 'kisa123');
    await kullanici.type(screen.getByLabelText('Şifre (tekrar)'), 'kisa123');
    await kullanici.click(screen.getByRole('button', { name: 'Şifreyi kaydet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Yedek şifre en az 10 karakter olmalı.',
    );

    await kullanici.clear(screen.getByLabelText('Yeni şifre (en az 10 karakter)'));
    await kullanici.clear(screen.getByLabelText('Şifre (tekrar)'));
    await kullanici.type(screen.getByLabelText('Yeni şifre (en az 10 karakter)'), 'uzun-sifre-123');
    await kullanici.type(screen.getByLabelText('Şifre (tekrar)'), 'baska-sifre-123');
    await kullanici.click(screen.getByRole('button', { name: 'Şifreyi kaydet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Yazdığın şifreler birbiriyle uyuşmuyor.',
    );
  });

  it('açık oturumları listeler ve başka bir oturumu iptal eder', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/giris/anahtarlar') {
        return Promise.resolve(Response.json([]));
      }
      if (url === '/api/oturum') {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 1, ad: 'Tablet', olusturuldu: 1, son_kullanim: 100, bitis: 200 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/oturumlar') {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { id: 1, ad: 'Tablet', olusturuldu: 1, son_kullanim: 100, bitis: 200, bu_cihaz: true },
              { id: 2, ad: 'Telefon', olusturuldu: 1, son_kullanim: 90, bitis: 200, bu_cihaz: false },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url === '/api/oturumlar/2' && init?.method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    ayarlariAc();

    expect(await screen.findByText('Telefon')).toBeInTheDocument();
    expect(screen.getByText('Bu cihaz')).toBeInTheDocument();

    const iptalDugmeleri = screen.getAllByRole('button', { name: 'İptal et' });
    await kullanici.click(iptalDugmeleri[1]!);

    await waitFor(() => {
      expect(screen.queryByText('Telefon')).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/oturumlar/2',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
