import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { kendiniTestGonder } from '../../sayfalar/ansiklopedi/kendiniTest';
import { KendiniTestEtBlok } from './KendiniTestEtBlok';

const VERI = {
  soru: 'Mohaç sonrası hangi rekabet başladı?',
  secenekler: ['Osmanlı – Safevî', 'Osmanlı – Habsburg'],
  dogru: 1,
};

describe('KendiniTestEtBlok onCevap', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('yalnızca ilk seçilen cevap için onCevap çağırır; Tekrar dene sonrası yeniden çağırır', async () => {
    const kullanici = userEvent.setup();
    const onCevap = vi.fn();

    render(<KendiniTestEtBlok veri={VERI} onCevap={onCevap} />);

    await kullanici.click(screen.getByRole('button', { name: 'Osmanlı – Safevî' }));
    expect(onCevap).toHaveBeenCalledTimes(1);
    expect(onCevap).toHaveBeenCalledWith({
      soru: 'Mohaç sonrası hangi rekabet başladı?',
      dogru: false,
    });

    // Seçim değiştirme yeni kayıt değildir.
    await kullanici.click(screen.getByRole('button', { name: 'Osmanlı – Habsburg' }));
    expect(onCevap).toHaveBeenCalledTimes(1);

    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    await kullanici.click(screen.getByRole('button', { name: 'Osmanlı – Habsburg' }));
    expect(onCevap).toHaveBeenCalledTimes(2);
    expect(onCevap).toHaveBeenLastCalledWith({
      soru: 'Mohaç sonrası hangi rekabet başladı?',
      dogru: true,
    });
  });

  it('onCevap yokken de eskisi gibi çalışır', async () => {
    const kullanici = userEvent.setup();

    render(<KendiniTestEtBlok veri={VERI} />);

    await kullanici.click(screen.getByRole('button', { name: 'Osmanlı – Habsburg' }));
    expect(screen.getByText('Doğru!')).toBeInTheDocument();
  });
});

describe('kendiniTestGonder', () => {
  it('istek_id üreterek /kendini-test adresine konu kimliğini gönderir', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-2222-3333-4444-555555555555');

    await kendiniTestGonder('timar', { soru: 'Soru?', dogru: true });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/kendini-test');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      istek_id: '11111111-2222-3333-4444-555555555555',
      konu_id: 'timar',
      soru: 'Soru?',
      dogru: true,
    });
  });

  it('hata olursa sessizce döner', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('baglanti yok'))),
    );

    await expect(
      kendiniTestGonder('timar', { soru: 'Soru?', dogru: false }),
    ).resolves.toBeUndefined();
  });
});
