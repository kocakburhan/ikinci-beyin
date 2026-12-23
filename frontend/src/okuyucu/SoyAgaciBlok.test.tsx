import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SoyAgaciBlok } from './bloklar/SoyAgaciBlok';
import type { SoyAgaciBlokVerisi } from './tipler';

const TEK_KOK_VERI: SoyAgaciBlokVerisi = {
  baslik: "II. Bayezid'in oğulları",
  kisiler: [
    { id: 'bayezid-2', ad: 'II. Bayezid' },
    { id: 'selim-1', ad: 'I. Selim', ebeveyn: 'bayezid-2', vurgu: true },
    { id: 'sehzade-ahmed', ad: 'Şehzade Ahmed', ebeveyn: 'bayezid-2' },
    { id: 'kanuni-sultan-suleyman', ad: 'Kanunî Sultan Süleyman', ebeveyn: 'selim-1' },
  ],
};

const COK_KOK_VERI: SoyAgaciBlokVerisi = {
  baslik: 'Osmanlı ve Habsburg kolları',
  kisiler: [
    { id: 'selim-1', ad: 'I. Selim' },
    { id: 'kanuni', ad: 'Kanunî', ebeveyn: 'selim-1', vurgu: true },
    { id: 'maximilian-1', ad: 'I. Maximilian' },
    { id: 'philipp-1', ad: 'I. Philipp', ebeveyn: 'maximilian-1' },
    { id: 'sarlken', ad: 'V. Karl (Şarlken)', ebeveyn: 'philipp-1' },
  ],
};

describe('SoyAgaciBlok', () => {
  it('geçerli veriyle SVG düğümlerini ve ebeveyn-çocuk bağlantılarını çizer', () => {
    const { container } = render(<SoyAgaciBlok veri={TEK_KOK_VERI} />);

    const svg = container.querySelector('svg[role="img"]');
    expect(svg).toBeInTheDocument();
    expect(container.querySelectorAll('[data-soy-dugum="true"]')).toHaveLength(4);
    expect(container.querySelectorAll('[data-soy-baglanti="true"]')).toHaveLength(3);
    expect(container.querySelector('[data-kisi-id="selim-1"]')).toHaveAttribute(
      'data-vurgu',
      'true',
    );
  });

  it('birden çok kökü destekler ve sanal kökü çizmez', () => {
    const { container } = render(<SoyAgaciBlok veri={COK_KOK_VERI} />);

    expect(container.querySelectorAll('[data-soy-dugum="true"]')).toHaveLength(5);
    expect(container.querySelectorAll('[data-soy-kok="true"]')).toHaveLength(2);
    // 5 kişi - 2 kök = 3 ebeveyn-çocuk bağlantısı
    expect(container.querySelectorAll('[data-soy-baglanti="true"]')).toHaveLength(3);
    expect(screen.getByText('2 kol')).toBeInTheDocument();
  });

  it('sayfaVarMi true dönen düğüme tıklanınca onWikiBaglanti çağrılır, false dönen tıklanmaz', async () => {
    const kullanici = userEvent.setup();
    const onWikiBaglanti = vi.fn();
    const sayfaVarMi = (id: string) => id === 'selim-1' || id === 'kanuni-sultan-suleyman';

    render(
      <SoyAgaciBlok
        veri={TEK_KOK_VERI}
        sayfaVarMi={sayfaVarMi}
        onWikiBaglanti={onWikiBaglanti}
      />,
    );

    const selimDugme = screen.getByRole('button', { name: 'I. Selim sayfasını aç' });
    await kullanici.click(selimDugme);

    expect(onWikiBaglanti).toHaveBeenCalledTimes(1);
    expect(onWikiBaglanti).toHaveBeenCalledWith('selim-1');

    // sayfaVarMi false dönen kişi düğme olarak işaretlenmez
    expect(screen.queryByRole('button', { name: /Şehzade Ahmed/ })).not.toBeInTheDocument();
  });
});
