import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AtlasMotoru } from '../../atlas-motoru/arayuz';
import { ZamanMercegi } from './ZamanMercegi';

function sahteMotorYap(): AtlasMotoru {
  return {
    kayitlariAyarla: vi.fn(),
    yilAyarla: vi.fn(),
    secimAyarla: vi.fn(),
    kadrajaGit: vi.fn(),
    kaydaOdaklan: vi.fn(),
    katmanlariAyarla: vi.fn(),
    temaAyarla: vi.fn(),
    karsilastir: vi.fn(),
    izSur: vi.fn(),
    mercek: vi.fn(),
    okuyucuVerisi: vi.fn(),
    dinle: vi.fn(() => () => {}),
    yokEt: vi.fn(),
  };
}

function kapYap(genislik = 800, yukseklik = 400): HTMLElement {
  const kap = document.createElement('div');
  Object.defineProperty(kap, 'clientWidth', { value: genislik });
  Object.defineProperty(kap, 'clientHeight', { value: yukseklik });
  return kap;
}

function sonMercek(motor: AtlasMotoru) {
  const cagrilar = vi.mocked(motor.mercek).mock.calls;
  return cagrilar[cagrilar.length - 1][0];
}

// jsdom PointerEvent içermez; fireEvent koordinatları ancak MouseEvent tabanlı olayda taşır.
if (typeof window.PointerEvent === 'undefined') {
  class SahtePointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(tur: string, secenek: PointerEventInit = {}) {
      super(tur, secenek);
      this.pointerId = secenek.pointerId ?? 0;
      this.pointerType = secenek.pointerType ?? 'mouse';
    }
  }
  window.PointerEvent = SahtePointerEvent as unknown as typeof PointerEvent;
}

afterEach(() => {
  window.localStorage.clear();
});

describe('ZamanMercegi', () => {
  it('varsayılan olarak 100 yıl öncesini harita ortasında açar', () => {
    const motor = sahteMotorYap();
    render(<ZamanMercegi motor={motor} kap={kapYap()} yil={1200} onKapat={vi.fn()} />);

    expect(sonMercek(motor)).toEqual({ ekranNoktasi: [400, 180], yilFarki: 100 });
    expect(screen.getByRole('button', { name: '100' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('application', { name: /1100 yılını gösteriyor/ })).toBeInTheDocument();
  });

  it('yıl farkı seçilir ve sonraki açılışta hatırlanır', async () => {
    const kullanici = userEvent.setup();
    const motor = sahteMotorYap();
    const { unmount } = render(
      <ZamanMercegi motor={motor} kap={kapYap()} yil={1200} onKapat={vi.fn()} />,
    );

    await kullanici.click(screen.getByRole('button', { name: '500' }));
    expect(sonMercek(motor)).toMatchObject({ yilFarki: 500 });
    expect(screen.getByRole('application', { name: /700 yılını/ })).toBeInTheDocument();
    unmount();
    expect(motor.mercek).toHaveBeenLastCalledWith(null);

    const motor2 = sahteMotorYap();
    render(<ZamanMercegi motor={motor2} kap={kapYap()} yil={1200} onKapat={vi.fn()} />);
    expect(sonMercek(motor2)).toMatchObject({ yilFarki: 500 });
  });

  it('MÖ yıllarını doğru yazar', () => {
    render(<ZamanMercegi motor={sahteMotorYap()} kap={kapYap()} yil={50} onKapat={vi.fn()} />);
    expect(screen.getByRole('application', { name: /MÖ 51 yılını/ })).toBeInTheDocument();
  });

  it('ok tuşlarıyla taşınır, kenarda durur, Escape ile kapanır', () => {
    const motor = sahteMotorYap();
    const onKapat = vi.fn();
    render(<ZamanMercegi motor={motor} kap={kapYap()} yil={1200} onKapat={onKapat} />);
    const tutamak = screen.getByRole('application');

    fireEvent.keyDown(tutamak, { key: 'ArrowLeft' });
    expect(sonMercek(motor)).toMatchObject({ ekranNoktasi: [376, 180] });
    fireEvent.keyDown(tutamak, { key: 'ArrowUp', shiftKey: true });
    fireEvent.keyDown(tutamak, { key: 'ArrowUp', shiftKey: true });
    expect(sonMercek(motor)).toMatchObject({ ekranNoktasi: [376, 0] });

    fireEvent.keyDown(tutamak, { key: 'Escape' });
    expect(onKapat).toHaveBeenCalled();
  });

  it('sürüklenince mercek parmağı izler', () => {
    const motor = sahteMotorYap();
    render(<ZamanMercegi motor={motor} kap={kapYap()} yil={1200} onKapat={vi.fn()} />);
    const tutamak = screen.getByRole('application');

    fireEvent.pointerDown(tutamak, { pointerId: 1, button: 0, clientX: 410, clientY: 190 });
    fireEvent.pointerMove(tutamak, { pointerId: 1, clientX: 210, clientY: 290 });
    fireEvent.pointerUp(tutamak, { pointerId: 1, clientX: 210, clientY: 290 });
    expect(sonMercek(motor)).toMatchObject({ ekranNoktasi: [200, 280] });

    fireEvent.pointerMove(tutamak, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(sonMercek(motor)).toMatchObject({ ekranNoktasi: [200, 280] });
  });

  it('kapat düğmesi onKapat çağırır', async () => {
    const onKapat = vi.fn();
    render(<ZamanMercegi motor={sahteMotorYap()} kap={kapYap()} yil={1200} onKapat={onKapat} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Zaman merceğini kapat' }));
    expect(onKapat).toHaveBeenCalled();
  });
});
