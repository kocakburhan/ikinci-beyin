import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OturumSaglayici } from '../../oturum';
import EslestirSayfasi from '../EslestirSayfasi';

function eslestirAc(yol = '/eslestir#test-kod-123') {
  return render(
    <OturumSaglayici>
      <MemoryRouter initialEntries={[yol]}>
        <Routes>
          <Route path="/eslestir" element={<EslestirSayfasi />} />
          <Route path="/" element={<div>Ana sayfa açıldı</div>} />
        </Routes>
      </MemoryRouter>
    </OturumSaglayici>,
  );
}

describe('EslestirSayfasi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('başarılı eşleştirme sonrasında giriş anahtarı ekleme adımına geçer', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/oturum') {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 1, ad: 'Tabletim', olusturuldu: 1, son_kullanim: 1, bitis: 2 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/giris/eslestir') {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 1, ad: 'Tabletim' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    eslestirAc('/eslestir#gecerli-kod');

    const girdi = screen.getByLabelText('Cihaz adı');
    await kullanici.clear(girdi);
    await kullanici.type(girdi, 'Tabletim');
    await kullanici.click(screen.getByRole('button', { name: 'Cihazı bağla' }));

    expect(
      await screen.findByRole('heading', {
        name: 'Parmak izi ya da ekran kilidiyle giriş ekleyelim mi?',
      }),
    ).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Şimdi değil' }));
    expect(await screen.findByText('Ana sayfa açıldı')).toBeInTheDocument();
  });

  it('geçersiz veya süresi dolmuş kodda sade açıklama gösterir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/oturum') {
        return Promise.resolve(
          new Response(JSON.stringify({ hata: 'oturum_gerekli', mesaj: 'Devam etmek için giriş yapın.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ hata: 'giris_basarisiz', mesaj: 'Kod veya şifre geçersiz.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    eslestirAc('/eslestir#bozuk-kod');

    await kullanici.click(screen.getByRole('button', { name: 'Cihazı bağla' }));

    const uyari = await screen.findByRole('alert');
    expect(uyari).toHaveTextContent('Yöneticiden yeni bağlantı iste');
  });
});
