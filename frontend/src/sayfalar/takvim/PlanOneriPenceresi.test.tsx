import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PlanOnerisi, Proje, TakvimAyarlari } from '../../api';
import { PlanOneriPenceresi } from './PlanOneriPenceresi';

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

const ORNEK_PLAN: PlanOnerisi = {
  oneriler: [
    { id: 'g1', baslik: 'Tez girişini yaz', proje: 'tez', gun: '2026-12-14', saat: '14:00', sure: 90 },
    { id: 'g2', baslik: 'Notları düzenle', proje: null, gun: '2026-12-15', saat: '10:00', sure: 45 },
  ],
  yerlesmeyen: [{ id: 'g3', baslik: 'Uzun rapor', neden: 'Son günden önce boşluk yok' }],
  gunler: [{ gun: '2026-12-14', planlanan_dk: 240, sinir_dk: 360 }],
};

describe('PlanOneriPenceresi', () => {
  it('yalnızca seçili önerileri uygular ve yerleşmeyenleri nedenleriyle gösterir', async () => {
    const user = userEvent.setup();
    const onOneriAl = vi.fn().mockResolvedValue(ORNEK_PLAN);
    const onUygula = vi.fn().mockResolvedValue(true);
    const onKapat = vi.fn();

    render(
      <PlanOneriPenceresi
        acik
        ayarlar={AYARLAR}
        projeler={PROJELER}
        bugun="2026-12-14"
        onOneriAl={onOneriAl}
        onUygula={onUygula}
        onKapat={onKapat}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Tez girişini yaz')).toBeInTheDocument();
    });

    expect(screen.getByText(/09:00–21:00 arasında/)).toBeInTheDocument();
    expect(screen.getByText(/Son günden önce boşluk yok/)).toBeInTheDocument();

    // İkinci önerinin işaretini kaldır
    const kutular = screen.getAllByRole('checkbox');
    expect(kutular).toHaveLength(2);
    await user.click(kutular[1]);

    await user.click(screen.getByRole('button', { name: 'Seçilenleri planla' }));
    await waitFor(() => {
      expect(onUygula).toHaveBeenCalledWith([ORNEK_PLAN.oneriler[0]]);
      expect(onKapat).toHaveBeenCalledTimes(1);
    });
  });

  it('boş ve hata durumlarını gösterir', async () => {
    const onOneriAl = vi.fn().mockResolvedValueOnce({ oneriler: [], yerlesmeyen: [], gunler: [] });

    const { unmount } = render(
      <PlanOneriPenceresi
        acik
        ayarlar={AYARLAR}
        projeler={PROJELER}
        bugun="2026-12-14"
        onOneriAl={onOneriAl}
        onUygula={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Plan bekleyen görev yok.')).toBeInTheDocument();
    });
    unmount();

    const hataliAl = vi.fn().mockResolvedValue(null);
    render(
      <PlanOneriPenceresi
        acik
        ayarlar={AYARLAR}
        projeler={PROJELER}
        bugun="2026-12-14"
        onOneriAl={hataliAl}
        onUygula={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Plan önerisi alınamadı.');
    });
  });
});
