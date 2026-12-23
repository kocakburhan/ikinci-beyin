import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OturumBasligi, type OturumBasligiProps } from './OturumBasligi';

function kur(ek: Partial<OturumBasligiProps> = {}) {
  const props: OturumBasligiProps = {
    baslik: 'Bugünkü oturum',
    tamamlanan: 4,
    toplam: 16,
    geriAlEtiketi: 'Son değerlendirmeyi geri al: Roma’nın ilk… (Eski Çağ Tarihi)',
    onGeriAl: vi.fn(),
    odakta: false,
    onOdak: vi.fn(),
    ...ek,
  };
  const sonuc = render(<OturumBasligi {...props} />);
  return { ...sonuc, props };
}

describe('OturumBasligi', () => {
  it('başlık, sayaç ve parçalı ilerleme şeridini gösterir', () => {
    kur({ tamamlanan: 4, toplam: 16 });

    expect(screen.getByRole('heading', { name: 'Bugünkü oturum' })).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.textContent === '4 / 16 kart')).toBeInTheDocument();

    const cubuk = screen.getByRole('progressbar', { name: 'Bugünkü oturum ilerlemesi' });
    expect(cubuk).toHaveAttribute('aria-valuenow', '4');
    expect(cubuk).toHaveAttribute('aria-valuemax', '16');

    expect(document.querySelectorAll('.tekrar-ilerleme-parca')).toHaveLength(16);
    expect(document.querySelectorAll('.tekrar-ilerleme-parca--tamam')).toHaveLength(4);
    expect(document.querySelectorAll('.tekrar-ilerleme-parca--simdi')).toHaveLength(1);
  });

  it('toplam 30’dan büyükse parçalı şerit yerine tek sürekli çubuk kullanır', () => {
    kur({ tamamlanan: 25, toplam: 50 });

    expect(document.querySelectorAll('.tekrar-ilerleme-parca')).toHaveLength(0);
    const dolgu = document.querySelector('.tekrar-ilerleme-dolgu') as HTMLElement;
    expect(dolgu).toBeInTheDocument();
    expect(dolgu.style.width).toBe('50%');
  });

  it('geriAlEtiketi null ise Geri al devre dışıdır; doluysa title ve aria-label taşır', () => {
    const { props, rerender } = kur({ geriAlEtiketi: null });

    const pasif = screen.getByRole('button', { name: 'Geri al' });
    expect(pasif).toBeDisabled();
    fireEvent.click(pasif);
    expect(props.onGeriAl).not.toHaveBeenCalled();

    const etiket = 'Son değerlendirmeyi geri al: Roma’nın ilk… (Eski Çağ Tarihi)';
    rerender(<OturumBasligi {...props} geriAlEtiketi={etiket} />);

    const etkin = screen.getByRole('button', { name: etiket });
    expect(etkin).toBeEnabled();
    expect(etkin).toHaveAttribute('title', etiket);
    fireEvent.click(etkin);
    expect(props.onGeriAl).toHaveBeenCalledTimes(1);
  });

  it('odak düğmesi durumuna göre etiket değiştirir ve onOdak çağırır', () => {
    const { props, rerender } = kur({ odakta: false });

    const odak = screen.getByRole('button', { name: 'Odak modu' });
    expect(odak).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(odak);
    expect(props.onOdak).toHaveBeenCalledTimes(1);

    rerender(<OturumBasligi {...props} odakta />);
    const cik = screen.getByRole('button', { name: 'Odaktan çık' });
    expect(cik).toHaveAttribute('aria-pressed', 'true');
  });
});
