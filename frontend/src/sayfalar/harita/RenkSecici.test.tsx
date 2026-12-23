import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HAZIR_RENKLER } from './haritaRenkleri';
import { RenkSecici } from './RenkSecici';

describe('RenkSecici', () => {
  it('12 hazır rengi adlarıyla erişilebilir şekilde listeler ve seçimi bildirir', async () => {
    const user = userEvent.setup();
    const onSec = vi.fn();
    render(<RenkSecici deger={HAZIR_RENKLER[0].hex} dalRengi="#D7EBC4" onSec={onSec} />);

    for (const r of HAZIR_RENKLER) {
      expect(screen.getByRole('button', { name: r.ad })).toBeInTheDocument();
    }

    const ilk = screen.getByRole('button', { name: HAZIR_RENKLER[0].ad });
    expect(ilk).toHaveAttribute('aria-pressed', 'true');
    expect(ilk).toHaveClass('harita-renk-secili');

    const bordo = screen.getByRole('button', { name: 'Bordo' });
    expect(bordo).toHaveAttribute('aria-pressed', 'false');
    await user.click(bordo);
    expect(onSec).toHaveBeenCalledWith('#8E2C48');
  });

  it('Dal rengi (varsayılan) null seçer ve dal rengi örneğini gösterir', async () => {
    const user = userEvent.setup();
    const onSec = vi.fn();
    render(<RenkSecici deger={null} dalRengi="#D7EBC4" onSec={onSec} />);

    const dalDugme = screen.getByRole('button', { name: /Dal rengi \(varsayılan\)/i });
    expect(dalDugme).toHaveAttribute('aria-pressed', 'true');
    const ornek = dalDugme.querySelector('.harita-renk-ornek') as HTMLElement;
    expect(ornek.style.backgroundColor).toBe('rgb(215, 235, 196)');

    await user.click(dalDugme);
    expect(onSec).toHaveBeenCalledWith(null);
  });

  it('Özel renk seçilince değeri büyük harf #RRGGBB olarak bildirir', () => {
    const onSec = vi.fn();
    render(<RenkSecici deger="#12abef" dalRengi="#D7EBC4" onSec={onSec} />);

    const girdi = screen.getByLabelText('Özel renk') as HTMLInputElement;
    expect(girdi.value).toBe('#12abef');
    expect(girdi.closest('.harita-renk-ozel')).toHaveClass('harita-renk-secili');

    fireEvent.change(girdi, { target: { value: '#4a7a2c' } });
    expect(onSec).toHaveBeenCalledWith('#4A7A2C');
  });
});
