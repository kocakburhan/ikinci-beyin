import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TekrarUstBar } from './TekrarUstBar';

describe('TekrarUstBar', () => {
  it('başlık ve üç sekmeyi gösterir; tasarım notları ve tema düğmesi yoktur', () => {
    const onSekme = vi.fn();
    render(<TekrarUstBar sekme="calis" onSekme={onSekme} />);

    expect(screen.getByRole('heading', { name: 'Tekrar' })).toBeInTheDocument();
    expect(screen.getByRole('tablist')).toBeInTheDocument();

    const calis = screen.getByRole('tab', { name: 'Çalış' });
    const istatistik = screen.getByRole('tab', { name: 'İstatistikler' });
    const kaydedilenler = screen.getByRole('tab', { name: 'Kaydedilenler' });

    expect(calis).toHaveAttribute('aria-selected', 'true');
    expect(istatistik).toHaveAttribute('aria-selected', 'false');
    expect(kaydedilenler).toHaveAttribute('aria-selected', 'false');

    expect(screen.queryByText(/Tasarım notları/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /tema/i })).not.toBeInTheDocument();

    fireEvent.click(istatistik);
    expect(onSekme).toHaveBeenCalledWith('istatistik');
  });

  it('ok tuşları, Home ve End ile sekmeler arasında gezinir', () => {
    const onSekme = vi.fn();
    render(<TekrarUstBar sekme="calis" onSekme={onSekme} />);

    const calis = screen.getByRole('tab', { name: 'Çalış' });
    calis.focus();

    fireEvent.keyDown(calis, { key: 'ArrowRight' });
    expect(onSekme).toHaveBeenLastCalledWith('istatistik');

    fireEvent.keyDown(calis, { key: 'ArrowLeft' });
    expect(onSekme).toHaveBeenLastCalledWith('kaydedilenler');

    fireEvent.keyDown(calis, { key: 'End' });
    expect(onSekme).toHaveBeenLastCalledWith('kaydedilenler');

    fireEvent.keyDown(calis, { key: 'Home' });
    expect(onSekme).toHaveBeenLastCalledWith('calis');
  });

  it('kayitliSayisi sıfırdan büyükse sekmede gösterir', () => {
    const { rerender } = render(
      <TekrarUstBar sekme="calis" onSekme={vi.fn()} kayitliSayisi={3} />,
    );
    expect(screen.getByRole('tab', { name: /Kaydedilenler\s*3/ })).toBeInTheDocument();

    rerender(<TekrarUstBar sekme="calis" onSekme={vi.fn()} kayitliSayisi={0} />);
    expect(screen.getByRole('tab', { name: 'Kaydedilenler' })).toBeInTheDocument();
  });
});
