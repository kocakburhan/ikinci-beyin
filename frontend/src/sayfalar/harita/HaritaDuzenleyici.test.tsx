import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HaritaDugumu } from '../../api';
import type { KaynakGorunumu } from '../../api/kaynaklar';
import { kaynaklariGetir } from '../../api/kaynaklar';
import { wikiListesiGetir } from '../ansiklopedi/api';
import { HaritaDuzenleyici } from './HaritaDuzenleyici';

vi.mock('../ansiklopedi/api', () => ({
  wikiListesiGetir: vi.fn(),
}));

vi.mock('../../api/kaynaklar', async () => {
  const gercek = await vi.importActual<typeof import('../../api/kaynaklar')>('../../api/kaynaklar');
  return {
    ...gercek,
    kaynaklariGetir: vi.fn(),
  };
});

function ornekDugum(ek: Partial<HaritaDugumu> = {}): HaritaDugumu {
  return {
    id: '3fa91c',
    ust: 'kok',
    baslik: 'Nedenler',
    aciklama: 'İlk not',
    renk: null,
    yazan: 'kullanici',
    oneri: false,
    ansiklopedi: ['ittihat-ve-terakki'],
    kaynaklar: ['[@zurcher2004, s. 98]'],
    ...ek,
  };
}

describe('HaritaDuzenleyici', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('başlıkta yeni satırı boşluğa çevirir ve değişiklikleri anında bildirir', async () => {
    const user = userEvent.setup();
    const onDegistir = vi.fn();
    render(
      <HaritaDuzenleyici
        dugum={ornekDugum({ baslik: 'Başlangıç' })}
        projeId="osmanli"
        dalRengi="#FBE3EA"
        ilkKardes={false}
        sonKardes={false}
        onDegistir={onDegistir}
        onSiraDegistir={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    const baslik = screen.getByLabelText('Başlık');
    fireEvent.change(baslik, { target: { value: 'Satır 1\nSatır 2' } });
    expect(onDegistir).toHaveBeenCalledWith({ baslik: 'Satır 1 Satır 2' });

    const aciklama = screen.getByLabelText('Açıklama');
    await user.type(aciklama, ' ek');
    expect(onDegistir).toHaveBeenLastCalledWith({ aciklama: 'İlk not ek' });
  });

  it('ansiklopedi araması yapar, çip ekler ve kaldırır', async () => {
    const user = userEvent.setup();
    const onDegistir = vi.fn();
    vi.mocked(wikiListesiGetir).mockResolvedValue({
      sayfalar: [
        {
          id: 'kanun-i-esasi',
          tip: 'kavram',
          yol: 'kavramlar/kanun-i-esasi.md',
          baslik: 'Kanun-i Esasi',
          ozet: '',
          esanlamlar: [],
          durum: 'onayli',
          guncellendi: null,
          kaynak_sayisi: 1,
        },
      ],
      sonraki_once: null,
    });

    render(
      <HaritaDuzenleyici
        dugum={ornekDugum()}
        projeId="osmanli"
        dalRengi="#FBE3EA"
        ilkKardes={false}
        sonKardes={false}
        onDegistir={onDegistir}
        onSiraDegistir={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'ittihat-ve-terakki bağlantısını kaldır' }));
    expect(onDegistir).toHaveBeenCalledWith({ ansiklopedi: [] });

    const arama = screen.getByLabelText('Ansiklopedi bağlantısı');
    await user.type(arama, 'kanun');

    await waitFor(() => {
      expect(wikiListesiGetir).toHaveBeenCalledWith(
        { q: 'kanun', proje_id: 'osmanli', limit: 8 },
        expect.any(AbortSignal),
      );
    });

    const sonuc = await screen.findByRole('button', { name: 'Kanun-i Esasi' });
    await user.click(sonuc);
    expect(onDegistir).toHaveBeenCalledWith({
      ansiklopedi: ['ittihat-ve-terakki', 'kanun-i-esasi'],
    });
  });

  it('kaynak araması yapar, isteğe bağlı sayfa numarasıyla atıf ekler ve kaldırır', async () => {
    const user = userEvent.setup();
    const onDegistir = vi.fn();
    const sahteKaynak: KaynakGorunumu = {
      citekey: 'ortayli2005',
      durum: 'hazir',
      tur: 'kitap',
      kunye: { baslik: 'İmparatorluğun En Uzun Yüzyılı', tur: 'kitap' },
      isleme: null,
      alanlar: [],
      is: null,
    };
    vi.mocked(kaynaklariGetir).mockResolvedValue([sahteKaynak]);

    render(
      <HaritaDuzenleyici
        dugum={ornekDugum({ kaynaklar: [] })}
        projeId="osmanli"
        dalRengi="#FBE3EA"
        ilkKardes={false}
        sonKardes={false}
        onDegistir={onDegistir}
        onSiraDegistir={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Sayfa numarası'), '45');
    await user.type(screen.getByLabelText('Kaynak'), 'ortaylı');

    await waitFor(() => {
      expect(kaynaklariGetir).toHaveBeenCalledWith(
        { q: 'ortaylı', projeId: 'osmanli' },
        expect.any(AbortSignal),
      );
    });

    const sonuc = await screen.findByRole('button', { name: 'İmparatorluğun En Uzun Yüzyılı' });
    await user.click(sonuc);
    expect(onDegistir).toHaveBeenCalledWith({ kaynaklar: ['[@ortayli2005, s. 45]'] });

    await user.type(screen.getByLabelText('Kaynak'), 'ortaylı');
    const sonuc2 = await screen.findByRole('button', { name: 'İmparatorluğun En Uzun Yüzyılı' });
    await user.click(sonuc2);
    expect(onDegistir).toHaveBeenCalledWith({ kaynaklar: ['[@ortayli2005]'] });
  });

  it('renk seçimi, renkOdakli, sıra düğmeleri ve kapatmayı yönetir', async () => {
    const user = userEvent.setup();
    const onDegistir = vi.fn();
    const onSiraDegistir = vi.fn();
    const onKapat = vi.fn();

    render(
      <HaritaDuzenleyici
        dugum={ornekDugum()}
        projeId="osmanli"
        dalRengi="#FBE3EA"
        renkOdakli
        ilkKardes
        sonKardes={false}
        onDegistir={onDegistir}
        onSiraDegistir={onSiraDegistir}
        onKapat={onKapat}
      />,
    );

    const renkBolumu = screen.getByRole('region', { name: 'Renk' });
    expect(renkBolumu).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Bordo' }));
    expect(onDegistir).toHaveBeenCalledWith({ renk: '#8E2C48' });

    const yukari = screen.getByRole('button', { name: 'Yukarı' });
    const asagi = screen.getByRole('button', { name: 'Aşağı' });
    expect(yukari).toBeDisabled();
    expect(asagi).toBeEnabled();

    await user.click(asagi);
    expect(onSiraDegistir).toHaveBeenCalledWith(1);

    await user.click(screen.getByRole('button', { name: 'Kapat' }));
    expect(onKapat).toHaveBeenCalledTimes(1);
  });
});
