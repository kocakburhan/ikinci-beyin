import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import SitemSayfasi from '../SitemSayfasi';

afterEach(() => vi.unstubAllGlobals());

it('başarısız önizlemede şaşırmış maskotu gösterir', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(
    url.endsWith('/surumler') ? [] : {
      canli: null, son_onizleme: null, onizleme_guncel: false,
      bekleyen_degisiklik: true, son_is: { durum: 'hata' },
    },
  )));
  const { container } = render(<SitemSayfasi />);
  expect(await screen.findByText('Son önizleme hazırlanamadı.')).toBeInTheDocument();
  expect(container.querySelector('[data-hal="sasirmis"]')).toBeInTheDocument();
});

it('önizlemeyi ister, dil ve cihaz seçer, yayını onayla başlatır ve eski sürüme döner', async () => {
  const kullanici = userEvent.setup();
  const ilk = { surum: 'a'.repeat(32), zaman: 1700000000 };
  const ikinci = { surum: 'b'.repeat(32), zaman: 1700000120 };
  let canli = ilk;
  let onizleme: typeof ikinci | null = null;
  let yayinlar = [ilk];
  const postlar: [string, unknown][] = [];

  vi.stubGlobal('fetch', vi.fn(async (url: string, istek: RequestInit) => {
    if (istek.method === 'POST') {
      postlar.push([url, istek.body ? JSON.parse(String(istek.body)) : undefined]);
      if (url.endsWith('/onizleme')) {
        onizleme = ikinci;
        return Response.json({ is_id: 2 }, { status: 202 });
      }
      canli = url.endsWith('/yayinla') ? ikinci : ilk;
      yayinlar = canli === ikinci ? [ikinci, ilk] : [ilk, ikinci];
      return Response.json(canli);
    }
    if (url.endsWith('/surumler')) return Response.json(yayinlar);
    return Response.json({
      canli, son_onizleme: onizleme, onizleme_guncel: !!onizleme,
      bekleyen_degisiklik: canli === ilk, son_is: onizleme ? { durum: 'bitti' } : null,
    });
  }));

  const { container } = render(<SitemSayfasi />);
  const diyalog = container.querySelector('dialog')!;
  diyalog.showModal = () => diyalog.setAttribute('open', '');
  diyalog.close = () => diyalog.removeAttribute('open');
  await screen.findByText('Yayımlanmamış değişiklikler var.');
  expect(screen.queryByRole('button', { name: 'Yayınla' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Önizleme hazırla' }));
  expect(container.querySelector('[data-hal="dusunceli"]')).toBeInTheDocument();
  const yayinla = await screen.findByRole('button', { name: 'Yayınla' });
  await waitFor(() => expect(container.querySelector('[data-hal="mutlu"]')).toBeInTheDocument());
  expect(postlar).toEqual([['/api/site/onizleme', undefined]]);
  await kullanici.click(screen.getByRole('button', { name: 'İngilizce' }));
  await kullanici.click(screen.getByRole('button', { name: 'Telefon' }));
  await kullanici.click(screen.getByRole('button', { name: 'Çalışmalarım' }));
  const cerceve = screen.getByTitle('Kişisel site önizlemesi');
  expect(cerceve).toHaveAttribute('src', `/api/site/onizleme/${ikinci.surum}/en/#calismalar`);
  expect(cerceve).toHaveAttribute('sandbox', 'allow-same-origin allow-downloads');
  expect(cerceve).toHaveStyle({ width: '390px' });

  await kullanici.click(yayinla);
  const onay = screen.getByRole('dialog', { name: 'Site yayımlansın mı?' });
  expect(postlar).toHaveLength(1);
  await kullanici.click(within(onay).getByRole('button', { name: 'Siteyi yayınla' }));
  expect(await screen.findByText('Site yayımlandı.')).toBeInTheDocument();
  await waitFor(() => expect(container.querySelector('[data-hal="alkis"]')).toBeInTheDocument());
  expect(postlar[1]).toEqual(['/api/site/yayinla', { surum: ikinci.surum }]);

  await kullanici.click(await screen.findByText('Sürüm geçmişi · 2'));
  await kullanici.click(screen.getByRole('button', { name: 'Bu sürüme dön' }));
  expect(await screen.findByText('Önceki sürüm yayına alındı.')).toBeInTheDocument();
  expect(postlar[2]).toEqual(['/api/site/geri-al', { surum: ilk.surum }]);
});
