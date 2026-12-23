import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DegisiklikKarti } from './DegisiklikKarti';

const COMMIT = 'a'.repeat(40);
const kart = {
  commit: COMMIT,
  diff: '',
  durum: 'bekliyor' as const,
  dosyalar: [{ yol: 'wiki/kavramlar/yeni.md', ekleme: 2, silme: 0, yeni: true, yeni_sayfa: true }],
};

function json(veri: unknown, status = 200) {
  return new Response(JSON.stringify(veri), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('DegisiklikKarti', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('beyin meşgulken onay sıraya alınır, uygulanınca kart onaylandı olur', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let bekliyor = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (adres: string) => {
        if (adres.endsWith('/onayla')) {
          return json({ commit: COMMIT, durum: 'bekliyor', sirada: true, istenen: 'onaylandi' }, 202);
        }
        if (adres.includes('durum=bekliyor')) {
          return json({ adet: bekliyor ? 1 : 0, degisiklikler: bekliyor ? [{ commit: COMMIT }] : [] });
        }
        return json({ adet: 1, degisiklikler: [{ commit: COMMIT }] });
      }),
    );
    const degisti = vi.fn();
    render(<DegisiklikKarti kart={kart} onDurumDegisti={degisti} />);
    fireEvent.click(screen.getByRole('button', { name: 'Onayla' }));
    expect(await screen.findByText('Sırada, birazdan onaylanacak…')).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(2100);
    expect(degisti).not.toHaveBeenCalled();
    bekliyor = false;
    await vi.advanceTimersByTimeAsync(2100);
    await waitFor(() => expect(degisti).toHaveBeenCalledWith(COMMIT, 'onaylandi'));
  });
});
