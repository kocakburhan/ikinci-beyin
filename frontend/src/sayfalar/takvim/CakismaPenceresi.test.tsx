import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlanOnerisi, TakvimGorevi } from '../../api';
import { CakismaPenceresi } from './CakismaPenceresi';
import type { CakismaIstegi } from './surukleme';

const ORNEK_GOREV: TakvimGorevi = {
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
};

const ORNEK_ISTEK: CakismaIstegi = {
  gorev: ORNEK_GOREV,
  gun: '2026-12-15',
  saatDk: 600,
  sureDk: 90,
  sureDegisti: false,
  cakisan: {
    tur: 'etkinlik',
    id: 'e1',
    baslik: 'Dünya Tarihi',
    baslangicDk: 600,
    sureDk: 105,
  },
};

describe('CakismaPenceresi', () => {
  it('çakışma mesajını gösterir ve "Yine de yerleştir" ile yerleşimi uygular', async () => {
    const onYineDeYerlestir = vi.fn().mockResolvedValue(undefined);
    const onKapat = vi.fn();

    render(
      <CakismaPenceresi
        istek={ORNEK_ISTEK}
        bugunGun="2026-12-14"
        eylemler={{
          planOnerisiAl: vi.fn(async () => null),
          planUygula: vi.fn(async () => true),
        }}
        onYineDeYerlestir={onYineDeYerlestir}
        onKapat={onKapat}
      />,
    );

    expect(screen.getByText('Saatler çakışıyor')).toBeInTheDocument();
    expect(
      screen.getByText('Tez girişini yaz ile Dünya Tarihi aynı saate denk geliyor.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yine de yerleştir' }));

    await waitFor(() => {
      expect(onYineDeYerlestir).toHaveBeenCalledWith(ORNEK_ISTEK);
      expect(onKapat).toHaveBeenCalled();
    });
  });

  it('"Başka boşluk bul" ile ilk uygun boşluğu gösterir ve "Yerleştir" planUygula çağırır', async () => {
    const oneri: PlanOnerisi = {
      oneriler: [
        {
          id: 'g1',
          baslik: 'Tez girişini yaz',
          proje: 'tez',
          gun: '2026-12-15',
          saat: '13:30',
          sure: 90,
        },
      ],
      yerlesmeyen: [],
      gunler: [],
    };
    const planOnerisiAl = vi.fn(async () => oneri);
    const planUygula = vi.fn(async () => true);
    const onAlternatifYerlestirildi = vi.fn();
    const onKapat = vi.fn();

    render(
      <CakismaPenceresi
        istek={ORNEK_ISTEK}
        bugunGun="2026-12-14"
        eylemler={{ planOnerisiAl, planUygula }}
        onYineDeYerlestir={vi.fn()}
        onAlternatifYerlestirildi={onAlternatifYerlestirildi}
        onKapat={onKapat}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Başka boşluk bul' }));

    await waitFor(() => {
      expect(planOnerisiAl).toHaveBeenCalledWith({
        gorevler: ['g1'],
        baslangic: '2026-12-15',
        sureler: { g1: 90 },
      });
      expect(screen.getByText('İlk uygun boşluk')).toBeInTheDocument();
    });

    expect(screen.getByText('Tez girişini yaz · Yarın · 13:30 – 15:00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yerleştir' }));

    await waitFor(() => {
      expect(planUygula).toHaveBeenCalledWith([oneri.oneriler[0]]);
      expect(onAlternatifYerlestirildi).toHaveBeenCalledWith('g1');
      expect(onKapat).toHaveBeenCalled();
    });
  });

  it('uygun boşluk bulunamazsa açıklama gösterir', async () => {
    const planOnerisiAl = vi.fn(async () => ({
      oneriler: [],
      yerlesmeyen: [{ id: 'g1', baslik: 'Tez girişini yaz', neden: '14 gün içinde uygun boşluk yok' }],
      gunler: [],
    }));

    render(
      <CakismaPenceresi
        istek={ORNEK_ISTEK}
        bugunGun="2026-12-14"
        eylemler={{ planOnerisiAl, planUygula: vi.fn(async () => true) }}
        onYineDeYerlestir={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Başka boşluk bul' }));

    await waitFor(() => {
      expect(screen.getByText('Boşluk bulunamadı')).toBeInTheDocument();
    });
    expect(
      screen.getByText('Boşluk bulunamadı. Görev süresini kısaltarak tekrar dene.'),
    ).toBeInTheDocument();
  });

  it('Vazgeç ve Escape veri değiştirmeden pencereyi kapatır', () => {
    const onKapat = vi.fn();
    const onYineDeYerlestir = vi.fn();

    render(
      <CakismaPenceresi
        istek={ORNEK_ISTEK}
        bugunGun="2026-12-14"
        eylemler={{
          planOnerisiAl: vi.fn(async () => null),
          planUygula: vi.fn(async () => true),
        }}
        onYineDeYerlestir={onYineDeYerlestir}
        onKapat={onKapat}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Vazgeç' }));
    expect(onKapat).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onKapat).toHaveBeenCalledTimes(2);
    expect(onYineDeYerlestir).not.toHaveBeenCalled();
  });
});
