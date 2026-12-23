import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DerslerPaneli, type DersSatiri } from './DerslerPaneli';

const DERSLER: DersSatiri[] = [
  { proje_id: null, baslik: 'Tüm dersler', kalan: 12 },
  {
    proje_id: 'osmanli',
    baslik: 'Osmanlı Tarihi',
    kalan: 4,
  },
  {
    proje_id: 'uzun',
    baslik: 'Çok Uzun Bir Ders Adı Satıra Sığmayacak Kadar Uzun Olan Tarih Dersi',
    kalan: 0,
  },
];

describe('DerslerPaneli', () => {
  it('başlık, kalan sütunu ve satırları gösterir; seçili satırda aria-pressed doğrudur', () => {
    render(<DerslerPaneli dersler={DERSLER} secili={null} onSec={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Dersler' })).toBeInTheDocument();
    expect(screen.getByText('Kalan')).toBeInTheDocument();

    const tumu = screen.getByRole('button', { name: /Tüm dersler/ });
    const osmanli = screen.getByRole('button', { name: /Osmanlı Tarihi/ });
    expect(tumu).toHaveAttribute('aria-pressed', 'true');
    expect(osmanli).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('satıra dokununca onSec doğru proje kimliğiyle çağrılır', () => {
    const onSec = vi.fn();
    render(<DerslerPaneli dersler={DERSLER} secili="osmanli" onSec={onSec} />);

    expect(screen.getByRole('button', { name: /Osmanlı Tarihi/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: /Tüm dersler/ }));
    expect(onSec).toHaveBeenLastCalledWith(null);

    fireEvent.click(screen.getByRole('button', { name: /Çok Uzun Bir Ders/ }));
    expect(onSec).toHaveBeenLastCalledWith('uzun');
  });

  it('uzun ders adında tam ad title olarak verilir', () => {
    render(<DerslerPaneli dersler={DERSLER} secili={null} onSec={vi.fn()} />);

    const uzunAd = DERSLER[2].baslik;
    expect(screen.getByText(uzunAd)).toHaveAttribute('title', uzunAd);
  });
});
