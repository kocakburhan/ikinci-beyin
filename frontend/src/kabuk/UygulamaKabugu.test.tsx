import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UygulamaYollari } from '../App';
import { TemaSaglayici } from '../tema/tema';

function uygulamayiAc(baslangicYolu = '/') {
  return render(
    <TemaSaglayici>
      <MemoryRouter initialEntries={[baslangicYolu]}>
        <UygulamaYollari />
      </MemoryRouter>
    </TemaSaglayici>,
  );
}

describe('UygulamaKabugu', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('aktif menü öğesini aria-current="page" ile işaretler', async () => {
    const kullanici = userEvent.setup();
    uygulamayiAc('/');

    const anaMenu = screen.getByRole('navigation', { name: 'Ana menü' });
    const anaSayfaLinki = within(anaMenu).getByRole('link', { name: 'Ana sayfa' });
    const projelerLinki = within(anaMenu).getByRole('link', { name: 'Projeler' });

    expect(anaSayfaLinki).toHaveAttribute('aria-current', 'page');
    expect(projelerLinki).not.toHaveAttribute('aria-current');

    await kullanici.click(projelerLinki);

    expect(projelerLinki).toHaveAttribute('aria-current', 'page');
    expect(anaSayfaLinki).not.toHaveAttribute('aria-current');
    expect(await screen.findByRole('heading', { level: 1, name: 'Projeler' })).toBeInTheDocument();
  });

  it('dar ekranda alt sekme çubuğunu ve Daha fazla menüsünü sunar', async () => {
    const kullanici = userEvent.setup();
    uygulamayiAc('/ansiklopedi');

    const anaMenu = screen.getByRole('navigation', { name: 'Ana menü' });
    const altMenu = screen.getByRole('navigation', { name: 'Alt menü' });

    // Responsive sınıflar: >= 768 px sol menü, < 768 px alt çubuk
    expect(anaMenu.className).toContain('hidden');
    expect(anaMenu.className).toContain('md:flex');
    expect(altMenu.className).toContain('md:hidden');

    expect(within(altMenu).getByRole('link', { name: 'Ana sayfa' })).toBeInTheDocument();
    expect(within(altMenu).getByRole('link', { name: 'Projeler' })).toBeInTheDocument();
    expect(within(altMenu).getByRole('link', { name: 'Ansiklopedi' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(altMenu).getByRole('link', { name: 'Takvim' })).toBeInTheDocument();
    expect(within(altMenu).queryByRole('link', { name: 'Gelen' })).not.toBeInTheDocument();

    const dahaFazlaDugmesi = within(altMenu).getByRole('button', { name: 'Daha fazla' });
    expect(dahaFazlaDugmesi).toHaveAttribute('aria-expanded', 'false');

    await kullanici.click(dahaFazlaDugmesi);

    expect(dahaFazlaDugmesi).toHaveAttribute('aria-expanded', 'true');
    const digerSayfalar = screen.getByRole('region', { name: 'Diğer sayfalar' });
    expect(within(digerSayfalar).getByRole('link', { name: 'Gelen' })).toBeInTheDocument();
    expect(within(digerSayfalar).getByRole('link', { name: 'Kütüphane' })).toBeInTheDocument();
    expect(within(digerSayfalar).getByRole('link', { name: 'Atlas' })).toBeInTheDocument();
    expect(within(digerSayfalar).getByRole('link', { name: 'Sitem' })).toBeInTheDocument();
    expect(within(digerSayfalar).getByRole('link', { name: 'Ayarlar' })).toBeInTheDocument();
  });

  it('yan menüde Takvim, Projeler\'in hemen altında yer alır', () => {
    uygulamayiAc('/');
    const adlar = within(screen.getByRole('navigation', { name: 'Ana menü' }))
      .getAllByRole('link')
      .map((l) => l.textContent);
    expect(adlar.indexOf('Takvim')).toBe(adlar.indexOf('Projeler') + 1);
    expect(within(screen.getByRole('navigation', { name: 'Ana menü' })).getByRole('link', { name: 'Takvim' }))
      .toHaveAttribute('href', '/takvim');
  });

  it('alt çubuk sırası: Ana sayfa, Projeler, Takvim, Ansiklopedi, Daha fazla', () => {
    uygulamayiAc('/');
    const alt = screen.getByRole('navigation', { name: 'Alt menü' });
    const adlar = [...alt.querySelectorAll('a, button')].map((e) => e.textContent);
    expect(adlar).toEqual(['Ana sayfa', 'Projeler', 'Takvim', 'Ansiklopedi', 'Daha fazla']);
  });

  it('Gelen\'de bekleyen varsa Daha fazla düğmesinde ve menüdeki Gelen satırında rozet gösterir', async () => {
    const kullanici = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/gelen-kutusu')
          ? Response.json([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
          : Response.json(null),
      ),
    ));
    uygulamayiAc('/ansiklopedi');
    const alt = screen.getByRole('navigation', { name: 'Alt menü' });
    const dugme = await within(alt).findByRole('button', { name: 'Daha fazla, 3 bekleyen' });
    expect(within(dugme).getByTestId('daha-fazla-rozeti')).toHaveTextContent('3');
    await kullanici.click(dugme);
    const menu = screen.getByRole('region', { name: 'Diğer sayfalar' });
    expect(within(within(menu).getByRole('link', { name: /Gelen/ })).getByTestId('gelen-rozeti'))
      .toHaveTextContent('3');
    const sol = screen.getByRole('navigation', { name: 'Ana menü' });
    expect(within(sol).getByTestId('sol-gelen-rozeti')).toHaveTextContent('3');
  });

  it('önem 1 eksik bilgi varken yan ve alt menüde ana sayfa rozeti gösterir', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/gelen-kutusu')
          ? Response.json([])
          : url.startsWith('/api/eksik-bilgiler')
            ? Response.json({
                toplam: 3, onemli: 2,
                ogeler: [
                  { anahtar: 'ders:1:sinav', onem: 1 },
                  { anahtar: 'ders:2:sinav', onem: 1 },
                  { anahtar: 'profil:okul', onem: 2 },
                ],
              })
            : Response.json(null),
      ),
    ));
    uygulamayiAc('/ansiklopedi');
    const sol = screen.getByRole('navigation', { name: 'Ana menü' });
    const alt = screen.getByRole('navigation', { name: 'Alt menü' });
    expect(await within(sol).findByTestId('sol-ana-sayfa-rozeti')).toHaveTextContent('2');
    expect(await within(alt).findByTestId('alt-ana-sayfa-rozeti')).toHaveTextContent('2');
  });

  it('eksik bilgi değişince ana sayfa rozeti yeniden sayılır', async () => {
    let onemli = 1;
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/gelen-kutusu')
          ? Response.json([])
          : url.startsWith('/api/eksik-bilgiler')
            ? Response.json({
                toplam: onemli, onemli,
                ogeler: Array.from({ length: onemli }, (_, i) => ({ anahtar: `ders:${i}:sinav`, onem: 1 })),
              })
            : Response.json(null),
      ),
    ));
    uygulamayiAc('/ansiklopedi');
    const sol = screen.getByRole('navigation', { name: 'Ana menü' });
    expect(await within(sol).findByTestId('sol-ana-sayfa-rozeti')).toHaveTextContent('1');
    onemli = 0;
    act(() => {
      window.dispatchEvent(new Event('eksik-bilgi-degisti'));
    });
    await waitFor(() => {
      expect(within(sol).queryByTestId('sol-ana-sayfa-rozeti')).not.toBeInTheDocument();
    });
  });

  it('gelen kutusu değişince rozet yeniden sayılır', async () => {
    let adet = 1;
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith('/api/gelen-kutusu')
          ? Response.json(Array.from({ length: adet }, (_, i) => ({ id: String(i) })))
          : Response.json(null),
      ),
    ));
    uygulamayiAc('/ansiklopedi');
    const sol = screen.getByRole('navigation', { name: 'Ana menü' });
    expect(await within(sol).findByTestId('sol-gelen-rozeti')).toHaveTextContent('1');
    adet = 2;
    act(() => {
      window.dispatchEvent(new Event('gelen-degisti'));
    });
    await waitFor(() => expect(within(sol).getByTestId('sol-gelen-rozeti')).toHaveTextContent('2'));
  });
});
