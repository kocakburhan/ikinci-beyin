import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimGorevi } from '../../api';
import { gecikenGorevleriBul, GecikenlerPenceresi } from './GecikenlerPenceresi';

const PROJELER: Proje[] = [
  {
    id: 'tez',
    ad: 'Tez',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1700000000,
    guncellendi: 1700000000,
  },
];

function gorev(ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id: 'g1',
    baslik: 'Alıntıları kontrol et',
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: '2026-12-13',
    saat: '10:00',
    sure: 30,
    son_gun: null,
    tamamlandi: null,
    proje: 'tez',
    hedef: null,
    yazan: 'kullanici',
    oneri: false,
    oneri_gun: null,
    oneri_saat: null,
    calisilan_dk: 0,
    ...ek,
  };
}

describe('GecikenlerPenceresi', () => {
  it('geciken görevleri (gun < bugün veya son_gun < bugün) seçer ve taşıma/öneri çağrılarını yapar', async () => {
    const user = userEvent.setup();
    const onTasi = vi.fn().mockResolvedValue(true);
    const onUygunSaatlerOner = vi.fn();
    const liste = [
      gorev({ id: 'g1', baslik: 'Geciken gün', gun: '2026-12-13' }),
      gorev({ id: 'g2', baslik: 'Geciken son gün', gun: null, son_gun: '2026-12-12' }),
      gorev({ id: 'g3', baslik: 'Bugünkü görev', gun: '2026-12-14' }),
      gorev({ id: 'g4', baslik: 'Tamamlanmış', gun: '2026-12-10', durum: 'tamam' }),
    ];

    expect(gecikenGorevleriBul(liste, '2026-12-14').map((g) => g.id)).toEqual(['g1', 'g2']);

    render(
      <GecikenlerPenceresi
        acik
        gorevler={liste}
        projeler={PROJELER}
        bugun="2026-12-14"
        onOgeAc={vi.fn()}
        onTasi={onTasi}
        onUygunSaatlerOner={onUygunSaatlerOner}
        onKapat={vi.fn()}
      />,
    );

    expect(screen.getByText('Geciken gün')).toBeInTheDocument();
    expect(screen.getByText('Geciken son gün')).toBeInTheDocument();
    expect(screen.queryByText('Bugünkü görev')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: 'Bugüne al' })[0]);
    expect(onTasi).toHaveBeenCalledWith('g1', { gun: '2026-12-14', saat: null }, 'Bugüne taşındı');

    await user.click(screen.getAllByRole('button', { name: 'Yarına taşı' })[0]);
    expect(onTasi).toHaveBeenCalledWith('g1', { gun: '2026-12-15', saat: null }, 'Yarına taşındı');

    await user.click(screen.getByRole('button', { name: 'Uygun saatler öner' }));
    expect(onUygunSaatlerOner).toHaveBeenCalledWith(['g1', 'g2']);
  });
});
