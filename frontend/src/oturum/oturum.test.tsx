import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UygulamaYollari } from '../App';
import { TemaSaglayici } from '../tema/tema';

function uygulamayiAc() {
  return render(
    <TemaSaglayici>
      <MemoryRouter initialEntries={['/']}>
        <UygulamaYollari />
      </MemoryRouter>
    </TemaSaglayici>,
  );
}

describe('Oturum ve giriş ekranı', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('oturum yokken (401) giriş ekranını gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ hata: 'oturum_gerekli', mesaj: 'Devam etmek için giriş yapın.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    uygulamayiAc();

    expect(
      await screen.findByRole('button', { name: 'Parmak izi ya da ekran kilidiyle gir' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Şifreyle gir' })).toBeInTheDocument();
  });

  it('429 kilit yanıtında kalan süreyi Türkçe gösterir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ hata: 'oturum_gerekli', mesaj: 'Devam etmek için giriş yapın.' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            hata: 'giris_kilitli',
            mesaj: 'Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin.',
          }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json',
              'Retry-After': '900',
            },
          },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    uygulamayiAc();

    await kullanici.click(await screen.findByRole('button', { name: 'Şifreyle gir' }));
    await kullanici.type(screen.getByLabelText('Yedek şifre'), 'yanlis-sifre');
    await kullanici.click(screen.getByRole('button', { name: 'Giriş yap' }));

    const uyari = await screen.findByRole('alert');
    expect(uyari).toHaveTextContent('15 dakika');
  });
});
