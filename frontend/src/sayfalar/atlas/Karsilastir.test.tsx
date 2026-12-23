import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AtlasMotoru } from '../../atlas-motoru/arayuz';
import { Karsilastir } from './Karsilastir';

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

describe('Karsilastir', () => {
  it('açıldığında varsayılan sol = yil - 100, sağ = yil ve perde = 0.5 ile motoru çağırır', () => {
    const motor = sahteMotorYap();
    render(<Karsilastir motor={motor} yil={1200} acik={true} onKapat={vi.fn()} />);

    expect(motor.karsilastir).toHaveBeenCalledWith({
      solYil: 1100,
      sagYil: 1200,
      perde: 0.5,
    });
    expect(screen.getByRole('button', { name: /Sol harita yılı: 1100/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sağ harita yılı: 1200/i })).toBeInTheDocument();
  });

  it('MÖ yıllarını doğru biçimde gösterir (yil <= 0 -> MÖ 1 - yil)', () => {
    const motor = sahteMotorYap();
    // yil = 0 -> MÖ 1; sol = -100 -> MÖ 101
    render(<Karsilastir motor={motor} yil={0} acik={true} onKapat={vi.fn()} />);

    expect(screen.getByRole('button', { name: /Sol harita yılı: MÖ 101/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sağ harita yılı: MÖ 1/i })).toBeInTheDocument();
  });

  it('perde klavye ve pointer hareketlerinde motor.karsilastir çağırır', () => {
    const motor = sahteMotorYap();
    render(<Karsilastir motor={motor} yil={1200} acik={true} onKapat={vi.fn()} />);

    const perde = screen.getByRole('slider', { name: 'Karşılaştırma perdesi' });

    fireEvent.keyDown(perde, { key: 'ArrowRight' });
    expect(motor.karsilastir).toHaveBeenLastCalledWith({
      solYil: 1100,
      sagYil: 1200,
      perde: expect.closeTo(0.52, 5),
    });

    fireEvent.keyDown(perde, { key: 'ArrowLeft', shiftKey: true });
    expect(motor.karsilastir).toHaveBeenLastCalledWith({
      solYil: 1100,
      sagYil: 1200,
      perde: expect.closeTo(0.42, 5),
    });

    // Pointer sürükleme
    const kapsayici = perde.parentElement!;
    vi.spyOn(kapsayici, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 600,
      right: 1000,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    // Pointer sürükleme (JSDOM'da PointerEvent clientX taşımadığı için MouseEvent tabanlı olay)
    const pointerOlayi = (tur: string, clientX: number) => {
      const olay = new MouseEvent(tur, { bubbles: true, cancelable: true, clientX });
      Object.defineProperty(olay, 'pointerId', { value: 1 });
      return olay;
    };

    fireEvent(perde, pointerOlayi('pointerdown', 700));
    expect(motor.karsilastir).toHaveBeenLastCalledWith({
      solYil: 1100,
      sagYil: 1200,
      perde: expect.closeTo(0.7, 5),
    });

    fireEvent(perde, pointerOlayi('pointermove', 300));
    expect(motor.karsilastir).toHaveBeenLastCalledWith({
      solYil: 1100,
      sagYil: 1200,
      perde: expect.closeTo(0.3, 5),
    });

    fireEvent(perde, pointerOlayi('pointerup', 300));
  });

  it('sol ve sağ yıl seçici ile yıl değiştirilince motoru günceller', async () => {
    const kullanici = userEvent.setup();
    const motor = sahteMotorYap();
    render(<Karsilastir motor={motor} yil={1200} acik={true} onKapat={vi.fn()} />);

    await kullanici.click(screen.getByRole('button', { name: /Sol harita yılı: 1100/i }));
    await kullanici.click(screen.getByRole('button', { name: 'MÖ' }));
    const girdi = screen.getByLabelText('Yıl');
    await kullanici.clear(girdi);
    await kullanici.type(girdi, '330');
    await kullanici.click(screen.getByRole('button', { name: 'Uygula' }));

    expect(motor.karsilastir).toHaveBeenLastCalledWith({
      solYil: -329,
      sagYil: 1200,
      perde: 0.5,
    });
    expect(screen.getByRole('button', { name: /Sol harita yılı: MÖ 330/i })).toBeInTheDocument();
  });

  it('kapandığında ve bileşen kaldırıldığında motor.karsilastir(null) çağırır', async () => {
    const kullanici = userEvent.setup();
    const motor = sahteMotorYap();
    const onKapat = vi.fn();

    const { rerender, unmount } = render(
      <Karsilastir motor={motor} yil={1200} acik={true} onKapat={onKapat} />,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Karşılaştırmayı kapat' }));
    expect(onKapat).toHaveBeenCalledTimes(1);

    rerender(<Karsilastir motor={motor} yil={1200} acik={false} onKapat={onKapat} />);
    expect(motor.karsilastir).toHaveBeenLastCalledWith(null);

    // Yeniden açıp unmount edelim
    rerender(<Karsilastir motor={motor} yil={1200} acik={true} onKapat={onKapat} />);
    expect(motor.karsilastir).toHaveBeenLastCalledWith({
      solYil: 1100,
      sagYil: 1200,
      perde: 0.5,
    });

    unmount();
    expect(motor.karsilastir).toHaveBeenLastCalledWith(null);
  });
});
