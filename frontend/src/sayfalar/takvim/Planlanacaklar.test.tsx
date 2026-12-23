import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimGorevi } from '../../api';
import { Planlanacaklar } from './Planlanacaklar';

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
    baslik: 'Tez girişini yaz',
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: null,
    saat: null,
    sure: 90,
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

describe('Planlanacaklar', () => {
  it('yalnızca tarihsiz açık öneri olmayan görevleri gösterir ve sürükleme özniteliklerini taşır', async () => {
    const user = userEvent.setup();
    const onOgeAc = vi.fn();
    const onSaatSec = vi.fn();
    const onTarihsizEkle = vi.fn();
    const onGecikenleriAc = vi.fn();
    const onPlanOnerisiAc = vi.fn();

    render(
      <Planlanacaklar
        gorevler={[
          gorev({ id: 'g1', baslik: 'Tez girişini yaz' }),
          gorev({ id: 'g2', baslik: 'Planlı görev', gun: '2026-12-15' }),
          gorev({ id: 'g3', baslik: 'Tamamlanan', durum: 'tamam' }),
          gorev({ id: 'g4', baslik: 'Öneri görev', oneri: true }),
        ]}
        projeler={PROJELER}
        gecikenSayisi={2}
        onTarihsizEkle={onTarihsizEkle}
        onOgeAc={onOgeAc}
        onSaatSec={onSaatSec}
        onGecikenleriAc={onGecikenleriAc}
        onPlanOnerisiAc={onPlanOnerisiAc}
      />,
    );

    expect(screen.getByText('Tez girişini yaz')).toBeInTheDocument();
    expect(screen.queryByText('Planlı görev')).not.toBeInTheDocument();
    expect(screen.queryByText('Tamamlanan')).not.toBeInTheDocument();
    expect(screen.queryByText('Öneri görev')).not.toBeInTheDocument();
    expect(screen.getByText('Tez')).toBeInTheDocument();

    const tutamac = screen.getByRole('button', { name: 'Takvime yerleştir' });
    expect(tutamac).toHaveAttribute('data-takvim-surukle', 'gorev');
    expect(tutamac).toHaveAttribute('data-gorev-id', 'g1');

    await user.click(screen.getByRole('button', { name: 'Tez girişini yaz' }));
    expect(onOgeAc).toHaveBeenCalledWith({ tur: 'gorev', id: 'g1' });

    await user.click(screen.getByRole('button', { name: 'Saat seç' }));
    expect(onSaatSec).toHaveBeenCalledWith('g1');

    await user.click(screen.getByRole('button', { name: 'Tarihsiz görev ekle' }));
    expect(onTarihsizEkle).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /2 geciken görev/ }));
    expect(onGecikenleriAc).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Boşluklara yerleştir' }));
    expect(onPlanOnerisiAc).toHaveBeenCalledTimes(1);
  });

  it('boş durumda bilgilendirme mesajı gösterir', () => {
    render(
      <Planlanacaklar
        gorevler={[]}
        projeler={PROJELER}
        gecikenSayisi={0}
        onTarihsizEkle={vi.fn()}
        onOgeAc={vi.fn()}
        onSaatSec={vi.fn()}
        onGecikenleriAc={vi.fn()}
        onPlanOnerisiAc={vi.fn()}
      />,
    );

    expect(screen.getByText('Plan bekleyen görev kalmadı.')).toBeInTheDocument();
  });
});
