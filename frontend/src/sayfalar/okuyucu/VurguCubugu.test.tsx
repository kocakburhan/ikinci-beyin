import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { VurguCubugu, type SecimTaslagi } from './VurguCubugu';

const SECIM: SecimTaslagi = {
  alinti: 'Tımar düzeni vergi gelirine dayanır.',
  sayfa: 's. 45',
  onek: '',
  sonek: '',
  sol: 200,
  ust: 160,
};

describe('VurguCubugu yeni düğmeleri', () => {
  it('Sohbette sor, Karta çevir ve Yazıma kanıt ekle çağrılarını iletir', async () => {
    const kullanici = userEvent.setup();
    const onSohbetteSor = vi.fn();
    const onKartaCevir = vi.fn();
    const onKanitaEkle = vi.fn();

    render(
      <VurguCubugu
        secim={SECIM}
        onVurgula={vi.fn()}
        onNotEkle={vi.fn()}
        onKapat={vi.fn()}
        onSohbetteSor={onSohbetteSor}
        onKartaCevir={onKartaCevir}
        onKanitaEkle={onKanitaEkle}
      />,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Sohbette sor' }));
    await kullanici.click(screen.getByRole('button', { name: 'Karta çevir' }));
    await kullanici.click(screen.getByRole('button', { name: 'Yazıma kanıt ekle' }));

    expect(onSohbetteSor).toHaveBeenCalledTimes(1);
    expect(onKartaCevir).toHaveBeenCalledTimes(1);
    expect(onKanitaEkle).toHaveBeenCalledTimes(1);
  });

  it('gerekli olmayan düğmeler verilmezse gösterilmez', () => {
    render(<VurguCubugu secim={SECIM} onVurgula={vi.fn()} onNotEkle={vi.fn()} onKapat={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'Sohbette sor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Karta çevir' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yazıma kanıt ekle' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not ekle' })).toBeInTheDocument();
  });
});
