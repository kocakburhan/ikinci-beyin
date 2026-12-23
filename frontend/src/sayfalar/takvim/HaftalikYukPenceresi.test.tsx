import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { TakvimAyarlari } from '../../api';
import { HaftalikYukPenceresi } from './HaftalikYukPenceresi';

const AYARLAR: TakvimAyarlari = {
  gunluk_sinir_dk: 360,
  sabah_ozeti: true,
  sabah_saati: '08:30',
  aksam_notu: true,
  aksam_saati: '21:00',
  etkinlik_hatirlat_dk: 30,
  sessiz_baslangic: '23:00',
  sessiz_bitis: '08:00',
  haftalik_davet: true,
  haftalik_davet_saati: '19:00',
  aylik_davet: true,
  sinav_daveti: true,
  calisma_baslangic: '09:00',
  calisma_bitis: '21:00',
};

describe('HaftalikYukPenceresi', () => {
  it('haftanın günlerini gösterir, güne dokununca Gün görünümüne geçer ve Boşluklara yerleştir çalışır', async () => {
    const user = userEvent.setup();
    const onGunSec = vi.fn();
    const onPlanOnerisiAc = vi.fn();

    render(
      <HaftalikYukPenceresi
        acik
        tarih="2026-12-16"
        gunler={[
          { gun: '2026-12-14', tekrar_karti: null, planlanan_dk: 180, calisilan_dk: 60 },
          { gun: '2026-12-15', tekrar_karti: null, planlanan_dk: 420, calisilan_dk: 0 },
        ]}
        ayarlar={AYARLAR}
        onGunSec={onGunSec}
        onPlanOnerisiAc={onPlanOnerisiAc}
        onKapat={vi.fn()}
      />,
    );

    expect(screen.getByText('3 sa')).toBeInTheDocument();
    expect(screen.getByText('7 sa')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Pzt/ }));
    expect(onGunSec).toHaveBeenCalledWith('2026-12-14');

    await user.click(screen.getByRole('button', { name: 'Boşluklara yerleştir' }));
    expect(onPlanOnerisiAc).toHaveBeenCalledTimes(1);
  });
});
