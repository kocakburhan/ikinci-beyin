import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SonYediGun } from './SonYediGun';
import type { GunOzeti } from './tipler';

const GUNLER: GunOzeti[] = [
  { gun: '2026-12-09', kart: 8, degerlendirme: 10 },
  { gun: '2026-12-10', kart: 14, degerlendirme: 15 },
  { gun: '2026-12-11', kart: 10, degerlendirme: 10 },
  { gun: '2026-12-12', kart: 4, degerlendirme: 5 },
  { gun: '2026-12-13', kart: 2, degerlendirme: 2 },
  { gun: '2026-12-14', kart: 1, degerlendirme: 1 },
  { gun: '2026-12-15', kart: 3, degerlendirme: 4 },
];

describe('SonYediGun', () => {
  it('özeti kart ve değerlendirme farklıysa ayrı gösterir; seri rozetini yazar', () => {
    render(
      <SonYediGun
        gunler={GUNLER}
        seri={{ gun: 5, bugun_calisildi: true }}
        bugun="2026-12-15"
        onGun={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Son 7 gün' })).toBeInTheDocument();
    expect(document.querySelector('.tekrar-hafta-ozet')).toHaveTextContent('42 kart · 47 değerlendirme');
    expect(screen.getByText('5 gün')).toBeInTheDocument();
  });

  it('toplam kart ve değerlendirme aynıysa "kart çalışıldı" yazar; seri 0 ise "Seri yok" gösterir', () => {
    const ayni = GUNLER.map((g) => ({ ...g, degerlendirme: g.kart }));
    render(
      <SonYediGun
        gunler={ayni}
        seri={{ gun: 0, bugun_calisildi: false }}
        bugun="2026-12-15"
        onGun={vi.fn()}
      />,
    );

    expect(document.querySelector('.tekrar-hafta-ozet')).toHaveTextContent('42 kart çalışıldı');
    expect(screen.getByText('Seri yok')).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ gün$/)).not.toBeInTheDocument();
  });

  it('7 çubuk düğmesi erişilebilir adıyla gün ve sayıları verir; dokununca onGun çağrılır', () => {
    const onGun = vi.fn();
    render(
      <SonYediGun
        gunler={GUNLER}
        seri={{ gun: 3, bugun_calisildi: true }}
        bugun="2026-12-15"
        onGun={onGun}
      />,
    );

    const ilk = screen.getByRole('button', {
      name: '9 Aralık · 8 kart, 10 değerlendirme',
    });
    expect(ilk).toHaveTextContent('Çar');
    expect(ilk).toHaveTextContent('8');
    fireEvent.click(ilk);
    expect(onGun).toHaveBeenCalledWith('2026-12-09');

    const bugun = screen.getByRole('button', {
      name: '15 Aralık · 3 kart, 4 değerlendirme',
    });
    expect(bugun).toHaveAttribute('aria-current', 'date');
    expect(bugun).toHaveTextContent('Sal');
    expect(bugun.className).toContain('tekrar-hafta-gun--bugun');
    fireEvent.click(bugun);
    expect(onGun).toHaveBeenLastCalledWith('2026-12-15');

    // Yedi günün kısa adları sırayla: Çar, Per, Cum, Cmt, Paz, Pzt, Sal
    const dugmeler = screen.getAllByRole('button', { name: /kart, \d+ değerlendirme/ });
    expect(dugmeler.map((d) => d.textContent)).toEqual([
      '8Çar',
      '14Per',
      '10Cum',
      '4Cmt',
      '2Paz',
      '1Pzt',
      '3Sal',
    ]);
  });

  it('hepsi 0 ise çubuklar ince taban olur; metinsel karşılık tablosu günleri ve sayıları içerir', () => {
    const sifir = GUNLER.map((g, i) => ({
      gun: g.gun,
      kart: 0,
      degerlendirme: i === 6 ? 2 : 0,
    }));
    const { container } = render(
      <SonYediGun
        gunler={sifir}
        seri={{ gun: 0, bugun_calisildi: false }}
        bugun="2026-12-15"
        onGun={vi.fn()}
      />,
    );

    const cubuklar = Array.from(container.querySelectorAll<HTMLElement>('.tekrar-hafta-cubuk'));
    expect(cubuklar).toHaveLength(7);
    for (const cubuk of cubuklar) {
      expect(cubuk.style.height).toBe('3px');
    }

    const tablo = screen.getByRole('table');
    const satirlar = within(tablo).getAllByRole('row');
    expect(satirlar).toHaveLength(8);
    expect(within(tablo).getByText('9 Aralık')).toBeInTheDocument();
    expect(satirlar[7]).toHaveTextContent('15 Aralık');
    expect(satirlar[7]).toHaveTextContent('2');
  });
});
