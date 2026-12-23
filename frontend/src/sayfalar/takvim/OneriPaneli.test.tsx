import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimGorunumu } from '../../api';
import { OneriPaneli } from './OneriPaneli';

const PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1700000000,
    guncellendi: 1700000000,
  },
];

function ornekVeri(ek?: Partial<TakvimGorunumu>): TakvimGorunumu {
  return {
    baslangic: '2026-12-14',
    bitis: '2026-12-20',
    bugun: '2026-12-16',
    etkinlikler: [
      {
        id: 'd4e5f6',
        tekrar_gunu: '2026-12-18',
        baslik: 'Kütüphane günü',
        aciklama: '',
        tarih: '2026-12-18',
        baslangic: null,
        bitis: null,
        tekrar: null,
        son: null,
        istisna: [],
        proje: null,
        yazan: 'ai',
        oneri: true,
      },
    ],
    gorevler: [
      {
        id: '3c4d5e',
        baslik: 'Tımar kartlarını tekrar et',
        aciklama: '',
        adimlar: [],
        durum: 'acik',
        gun: '2026-12-17',
        saat: null,
        sure: 60,
        son_gun: null,
        tamamlandi: null,
        proje: 'osmanli-tarihi-2',
        hedef: null,
        yazan: 'ai',
        oneri: true,
        oneri_gun: null,
        oneri_saat: null,
        calisilan_dk: 0,
      },
      {
        id: '7a7a7a',
        baslik: 'Hocaya e-posta yaz',
        aciklama: '',
        adimlar: [],
        durum: 'acik',
        gun: '2026-12-14',
        saat: null,
        sure: null,
        son_gun: null,
        tamamlandi: null,
        proje: null,
        hedef: null,
        yazan: 'kullanici',
        oneri: false,
        oneri_gun: '2026-12-18',
        oneri_saat: '14:00',
        calisilan_dk: 0,
      },
    ],
    hedefler: [],
    kendiliginden: [],
    gunler: [],
    oneri_sayisi: 3,
    uyarilar: [],
    ...ek,
  };
}

describe('OneriPaneli', () => {
  it('yeni önerileri ve taşıma önerilerini listeler, tek tek onaylama ve reddetmeyi çağırır', async () => {
    const user = userEvent.setup();
    const onTekOnayla = vi.fn().mockResolvedValue(undefined);
    const onTekReddet = vi.fn().mockResolvedValue(undefined);

    render(
      <OneriPaneli
        acik
        veri={ornekVeri()}
        projeler={PROJELER}
        onTekOnayla={onTekOnayla}
        onTekReddet={onTekReddet}
        onHepsiniOnayla={vi.fn().mockResolvedValue(undefined)}
        onHepsiniReddet={vi.fn().mockResolvedValue(undefined)}
        onGuneGit={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    expect(screen.getByText('Kütüphane günü')).toBeInTheDocument();
    expect(screen.getByText('Tımar kartlarını tekrar et')).toBeInTheDocument();
    expect(screen.getByText('Hocaya e-posta yaz')).toBeInTheDocument();
    expect(screen.getByText('Osmanlı Tarihi II')).toBeInTheDocument();

    const ekleDugmeleri = screen.getAllByRole('button', { name: '✓ Ekle' });
    await user.click(ekleDugmeleri[0]);
    expect(onTekOnayla).toHaveBeenCalledWith({ tur: 'etkinlik', id: 'd4e5f6' });

    const tasiDugmesi = screen.getByRole('button', { name: '✓ Taşı' });
    await user.click(tasiDugmesi);
    expect(onTekOnayla).toHaveBeenCalledWith({ tur: 'gorev', id: '7a7a7a' });

    const reddetDugmeleri = screen.getAllByRole('button', { name: '✕ İstemiyorum' });
    await user.click(reddetDugmeleri[1]);
    expect(onTekReddet).toHaveBeenCalledWith({ tur: 'gorev', id: '3c4d5e' });
  });

  it('Hepsini ekle ve Hepsini reddet düğmelerini çalıştırır', async () => {
    const user = userEvent.setup();
    const onHepsiniOnayla = vi.fn().mockResolvedValue(undefined);
    const onHepsiniReddet = vi.fn().mockResolvedValue(undefined);

    render(
      <OneriPaneli
        acik
        veri={ornekVeri()}
        projeler={PROJELER}
        onTekOnayla={vi.fn().mockResolvedValue(undefined)}
        onTekReddet={vi.fn().mockResolvedValue(undefined)}
        onHepsiniOnayla={onHepsiniOnayla}
        onHepsiniReddet={onHepsiniReddet}
        onGuneGit={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Hepsini ekle' }));
    expect(onHepsiniOnayla).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Hepsini reddet' }));
    expect(onHepsiniReddet).toHaveBeenCalledTimes(1);
  });

  it('oneri_sayisi listelenenden büyükse aralık dışı bilgisini ve en yakın öneri gününe git düğmesini gösterir', async () => {
    const user = userEvent.setup();
    const onGuneGit = vi.fn();
    const onKapat = vi.fn();

    render(
      <OneriPaneli
        acik
        veri={ornekVeri({ oneri_sayisi: 5 })}
        projeler={PROJELER}
        onTekOnayla={vi.fn().mockResolvedValue(undefined)}
        onTekReddet={vi.fn().mockResolvedValue(undefined)}
        onHepsiniOnayla={vi.fn().mockResolvedValue(undefined)}
        onHepsiniReddet={vi.fn().mockResolvedValue(undefined)}
        onGuneGit={onGuneGit}
        onKapat={onKapat}
      />,
    );

    expect(screen.getByText(/Diğer öneriler başka günlerde/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'En yakın öneri gününe git' }));
    expect(onGuneGit).toHaveBeenCalledWith('2026-12-21');
    expect(onKapat).toHaveBeenCalledTimes(1);
  });
});
