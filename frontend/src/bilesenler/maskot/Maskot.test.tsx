import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Maskot } from './Maskot';
import { MaskotAdiSaglayici } from './MaskotAdi';
import { halEtiketi } from './gorseller';
import { useGecis, useGeciciMaskot } from './useGeciciMaskot';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Maskot', () => {
  it('hâle göre etiket, sınıf ve sahneyi gösterir', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Maskot hal="uyuyor" boyut={120} />);
    const maskot = screen.getByRole('img', { name: 'Civciv uyuyor' });
    expect(maskot).toHaveClass('maskot--tam', 'maskot--uyuyor');
    expect(container.querySelectorAll('.maskot__z')).toHaveLength(3);

    rerender(<Maskot hal="standart" boyut={120} />);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByRole('img', { name: 'Civciv' })).toBeInTheDocument();
    expect(container.querySelector('.maskot__sus')).toBeNull();
    // Kemikli civciv: göz kapakları ve oynar baş katmanı vardır.
    expect(container.querySelector('.m-gozkapagi')).not.toBeNull();
    expect(container.querySelector('.m-bas')).not.toBeNull();
  });

  it('küçük boyutta yuvarlak yüz ve hâle göre kadraj kullanır', () => {
    const { container, rerender } = render(<Maskot hal="mutlu" boyut={40} />);
    expect(container.firstChild).toHaveClass('maskot--yuz', 'maskot--kucuk');
    const kadraj = container.querySelector('svg')?.getAttribute('viewBox');
    expect(kadraj).not.toBe('0 0 512 512');

    rerender(<Maskot hal="dusunceli" boyut={40} />);
    expect(container.querySelectorAll('.maskot__baloncuk').length).toBeGreaterThan(0);
  });

  it.each([
    ['yaziyor', 'Civciv yazıyor', '.m-dizustu'],
    ['arastiriyor', 'Civciv araştırıyor', '.m-mercek'],
    ['internette', 'Civciv internette arıyor', '.m-kure'],
    ['yardimci', 'Civciv yardımcılarıyla çalışıyor', '.m-minik'],
  ] as const)('çalışma sahnesi %s gösterilir', (hal, etiket, parca) => {
    const { container } = render(<Maskot hal={hal} boyut={160} />);
    expect(screen.getByRole('img', { name: etiket })).toBeInTheDocument();
    expect(container.querySelector(parca)).not.toBeNull();
  });

  it('kendiliğinden göz kırpar, dokununca kıkırdar', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { container } = render(<Maskot hal="standart" boyut={120} />);
    const kok = container.firstChild as HTMLElement;
    act(() => {
      vi.advanceTimersByTime(650);
    });
    expect(kok).toHaveAttribute('data-kirp', '2');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(kok).not.toHaveAttribute('data-kirp');

    act(() => {
      kok.dispatchEvent(new Event('pointerdown'));
    });
    expect(kok).toHaveAttribute('data-durt');
  });

  it('hareketi azalt açıkken kendiliğinden hareket etmez', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (sorgu: string) => ({
      matches: sorgu.includes('reduce'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const { container } = render(<Maskot hal="standart" boyut={120} />);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    const kok = container.firstChild as HTMLElement;
    expect(kok).not.toHaveAttribute('data-kirp');
    expect(kok).not.toHaveAttribute('data-eylem');
  });

  it('hâl değişince eskisi kısa süre solarak kalır, sonra kaldırılır', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<Maskot hal="dusunceli" boyut={120} />);
    rerender(<Maskot hal="mutlu" boyut={120} />);
    expect(container.querySelector('.maskot__katman--cikis')).not.toBeNull();
    expect(container.querySelector('.maskot--mutlu .maskot__katman--giris')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(container.querySelector('.maskot__katman--cikis')).toBeNull();
  });

  it('dekoratifse ekran okuyucudan gizlenir', () => {
    const { container } = render(<Maskot hal="alkis" dekoratif />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('sağlayıcıdan gelen adla erişilebilir adını günceller', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ad: 'Pıtırcık' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    render(
      <MaskotAdiSaglayici>
        <Maskot hal="dusunceli" boyut={120} />
      </MaskotAdiSaglayici>,
    );

    expect(await screen.findByRole('img', { name: 'Pıtırcık düşünüyor' })).toBeInTheDocument();
  });
});

describe('halEtiketi', () => {
  it('ad yokken varsayılan Civciv etiketlerini üretir', () => {
    expect(halEtiketi('standart')).toBe('Civciv');
    expect(halEtiketi('dusunceli', null)).toBe('Civciv düşünüyor');
    expect(halEtiketi('mutlu', '   ')).toBe('Civciv seviniyor');
  });

  it('ad varken maskotun adını kullanır', () => {
    expect(halEtiketi('standart', 'Pıtırcık')).toBe('Pıtırcık');
    expect(halEtiketi('dusunceli', 'Pıtırcık')).toBe('Pıtırcık düşünüyor');
    expect(halEtiketi('alkis', 'Pıtırcık')).toBe('Pıtırcık alkışlıyor');
  });
});

describe('useGeciciMaskot ve useGecis', () => {
  it('geçici hâli süre dolunca temel hâle döndürür', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useGeciciMaskot('standart'));
    expect(result.current[0]).toBe('standart');

    act(() => result.current[1]('alkis', 1000));
    expect(result.current[0]).toBe('alkis');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current[0]).toBe('standart');
  });

  it('yalnızca değer değiştiğinde önceki ve yeni değerle çağırır', () => {
    const cagri = vi.fn();
    const { rerender } = renderHook(({ deger }) => useGecis(deger, cagri), {
      initialProps: { deger: true },
    });
    rerender({ deger: true });
    expect(cagri).not.toHaveBeenCalled();
    rerender({ deger: false });
    expect(cagri).toHaveBeenCalledExactlyOnceWith(true, false);
  });
});
