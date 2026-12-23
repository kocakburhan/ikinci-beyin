import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '../api';
import type { AlimGorunumu, YuklemeIlerlemeBilgisi } from '../api/kaynaklar';
import { YuklemeDeposu, YuklemeSaglayici } from '../bilesenler/yukleme';
import { YuklemeGostergesi } from './YuklemeGostergesi';

const kaynakMock = vi.hoisted(() => ({
  kaynakDosyalariYukle: vi.fn(),
  kaynakAliminiGetir: vi.fn(),
}));

vi.mock('../api/kaynaklar', async (orijinal) => {
  const gercek = await orijinal<typeof import('../api/kaynaklar')>();
  return {
    ...gercek,
    kaynakDosyalariYukle: kaynakMock.kaynakDosyalariYukle,
    kaynakAliminiGetir: kaynakMock.kaynakAliminiGetir,
  };
});

describe('YuklemeGostergesi', () => {
  beforeEach(() => {
    kaynakMock.kaynakDosyalariYukle.mockReset();
    kaynakMock.kaynakAliminiGetir.mockReset();
  });

  it('süren yüklemede dosya sayısını ve yüzdeyi gösterir, dokununca ilgili ekrana götürür', async () => {
    let ilerlemeBildir: ((bilgi: YuklemeIlerlemeBilgisi) => void) | undefined;
    let bitir: ((alimlar: AlimGorunumu[]) => void) | undefined;

    kaynakMock.kaynakDosyalariYukle.mockImplementation(
      (_dosyalar, secenekler) =>
        new Promise<AlimGorunumu[]>((resolve) => {
          ilerlemeBildir = secenekler?.onIlerleme;
          bitir = resolve;
        }),
    );

    const depo = new YuklemeDeposu();
    const dosyalar = [
      new File(['a'], 'bir.pdf', { type: 'application/pdf' }),
      new File(['b'], 'iki.pdf', { type: 'application/pdf' }),
      new File(['c'], 'uc.pdf', { type: 'application/pdf' }),
    ];

    render(
      <MemoryRouter initialEntries={['/kutuphane']}>
        <YuklemeSaglayici depo={depo}>
          <YuklemeGostergesi />
          <Routes>
            <Route path="/kutuphane" element={<div>Kütüphane sayfası</div>} />
            <Route path="/projeler/:id" element={<div>Proje dosyaları sayfası</div>} />
          </Routes>
        </YuklemeSaglayici>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => {
      void depo.yukle(dosyalar, {
        baglam: 'proje:osmanli',
        projeId: 'osmanli',
        hedefYol: '/projeler/osmanli',
      });
    });

    await waitFor(() => expect(kaynakMock.kaynakDosyalariYukle).toHaveBeenCalledTimes(1));

    act(() => {
      ilerlemeBildir?.({ yuklenen: 42, toplam: 100, yuzde: 42 });
    });

    const baglanti = screen.getByRole('link', { name: /3 dosya yükleniyor · %42/ });
    expect(baglanti).toHaveAttribute('href', '/projeler/osmanli');

    fireEvent.click(baglanti);
    expect(await screen.findByText('Proje dosyaları sayfası')).toBeInTheDocument();

    await act(async () => {
      bitir?.(
        dosyalar.map((_, i) => ({
          alim_id: i + 1,
          citekey: null,
          durum: 'hazir',
          mukerrer: false,
          is_id: null,
          is: null,
          hata: null,
        })),
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /dosya yükleniyor/ })).not.toBeInTheDocument();
    });
  });

  it('ağ hatasında Yükleme yarıda kaldı ve Tekrar dene düğmesini gösterir', async () => {
    kaynakMock.kaynakDosyalariYukle
      .mockRejectedValueOnce(new ApiHatasi(0, 'baglanti_hatasi', 'Sunucuya bağlanılamadı.'))
      .mockResolvedValueOnce([
        {
          alim_id: 1,
          citekey: null,
          durum: 'hazir',
          mukerrer: false,
          is_id: null,
          is: null,
          hata: null,
        },
      ]);

    const depo = new YuklemeDeposu();
    const dosya = new File(['a'], 'kaynak.pdf', { type: 'application/pdf' });

    render(
      <MemoryRouter initialEntries={['/']}>
        <YuklemeSaglayici depo={depo}>
          <YuklemeGostergesi />
        </YuklemeSaglayici>
      </MemoryRouter>,
    );

    await act(async () => {
      await depo.yukle([dosya], {
        baglam: 'kutuphane',
        projeId: null,
        hedefYol: '/kutuphane?ekle=1',
      });
    });

    const uyari = await screen.findByRole('alert');
    expect(uyari).toHaveTextContent('Yükleme yarıda kaldı');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    });

    await waitFor(() => {
      expect(kaynakMock.kaynakDosyalariYukle).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
