import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '../../api';
import type { AlimGorunumu, YuklemeIlerlemeBilgisi } from '../../api/kaynaklar';
import { YuklemeDeposu, YuklemeSaglayici } from './index';
import {
  dosyalariDogrula,
  dosyalariPartile,
  useDosyaYukleme,
  yuklemeHataMesaji,
} from './useDosyaYukleme';

const yukleMock = vi.hoisted(() => ({
  kaynakDosyalariYukle: vi.fn(),
  kaynakAliminiGetir: vi.fn(),
}));

vi.mock('../../api/kaynaklar', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api/kaynaklar')>();
  return {
    ...gercek,
    kaynakDosyalariYukle: yukleMock.kaynakDosyalariYukle,
    kaynakAliminiGetir: yukleMock.kaynakAliminiGetir,
  };
});

describe('useDosyaYukleme yardımcıları', () => {
  beforeEach(() => {
    yukleMock.kaynakDosyalariYukle.mockReset();
    yukleMock.kaynakAliminiGetir.mockReset();
  });

  it('desteklenen dosyaları kabul eder, desteklenmeyenleri reddeder', () => {
    const pdf = new File(['%PDF'], 'tahrir.pdf', { type: 'application/pdf' });
    const exe = new File(['mz'], 'program.exe', { type: 'application/octet-stream' });

    expect(dosyalariDogrula([pdf])).toEqual({ gecerli: [pdf], hata: null });
    expect(dosyalariDogrula([]).hata).toBe('Lütfen en az bir dosya seç.');
    expect(dosyalariDogrula([pdf, exe]).hata).toContain('"program.exe" desteklenmeyen bir dosya türü');
  });

  it('API hatalarını sade Türkçeye çevirir', () => {
    expect(yuklemeHataMesaji(new ApiHatasi(413, 'yukleme_siniri', 'too big'))).toContain(
      'Dosya boyutu sınırı aşıldı',
    );
    expect(yuklemeHataMesaji(new ApiHatasi(415, 'desteklenmeyen', 'bad'))).toContain(
      'Bu dosya türü desteklenmiyor',
    );
    expect(yuklemeHataMesaji(new ApiHatasi(500, 'hata', 'OCR hatası'))).toContain(
      'taranmış sayfalar okunuyor',
    );
    expect(yuklemeHataMesaji(new Error('network'))).toBe('Dosyalar yüklenemedi. Lütfen tekrar dene.');
  });

  it('dosyaları proje_id ile yükler, ilerlemeyi ve alım kaydını günceller', async () => {
    const onYuklendi = vi.fn();
    yukleMock.kaynakDosyalariYukle.mockImplementation(async (_dosyalar, secenekler) => {
      secenekler?.onIlerleme?.({ yuklenen: 50, toplam: 100, yuzde: 50 });
      return [
        {
          alim_id: 42,
          citekey: null,
          durum: 'donustur',
          mukerrer: false,
          is_id: 9,
          is: null,
          hata: null,
        },
      ];
    });

    const { result } = renderHook(() =>
      useDosyaYukleme({ projeId: 'osmanli', onYuklendi }),
    );

    const pdf = new File(['%PDF'], 'defter.pdf', { type: 'application/pdf' });
    await act(async () => {
      await result.current.dosyalariYukle([pdf]);
    });

    expect(yukleMock.kaynakDosyalariYukle).toHaveBeenCalledWith(
      [pdf],
      expect.objectContaining({ projeId: 'osmanli' }),
    );
    expect(onYuklendi).toHaveBeenCalledTimes(1);
    expect(result.current.takipler).toHaveLength(1);
    expect(result.current.takipler[0].ad).toBe('defter.pdf');
    expect(result.current.yukleniyor).toBe(false);
    expect(result.current.hata).toBeNull();
  });

  it('sağlayıcı içinde bileşen kaldırılıp tekrar takılınca yükleme sürer ve ilerleme görünür', async () => {
    let ilerlemeBildir: ((bilgi: YuklemeIlerlemeBilgisi) => void) | undefined;
    let yuklemeyiBitir: ((alimlar: AlimGorunumu[]) => void) | undefined;

    yukleMock.kaynakDosyalariYukle.mockImplementation(
      (_dosyalar, secenekler) =>
        new Promise<AlimGorunumu[]>((resolve) => {
          ilerlemeBildir = secenekler?.onIlerleme;
          yuklemeyiBitir = resolve;
        }),
    );

    const depo = new YuklemeDeposu();
    const pdf = new File(['%PDF-1.4'], 'tahrir.pdf', { type: 'application/pdf' });

    function TestEkrani() {
      const { yukleniyor, ilerleme, takipler, dosyalariYukle } = useDosyaYukleme({
        projeId: 'osmanli',
      });
      return (
        <div>
          <button type="button" onClick={() => void dosyalariYukle([pdf])}>
            Başlat
          </button>
          {yukleniyor ? <p>Yükleniyor: %{ilerleme?.yuzde ?? 0}</p> : null}
          {takipler.map((t) => (
            <p key={t.alimId}>Takip: {t.ad}</p>
          ))}
        </div>
      );
    }

    const { rerender } = render(
      <YuklemeSaglayici depo={depo}>
        <TestEkrani />
      </YuklemeSaglayici>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Başlat' }));
    await waitFor(() => expect(yukleMock.kaynakDosyalariYukle).toHaveBeenCalledTimes(1));

    act(() => {
      ilerlemeBildir?.({ yuklenen: 42, toplam: 100, yuzde: 42 });
    });
    expect(screen.getByText('Yükleniyor: %42')).toBeInTheDocument();

    // Kullanıcı başka ekrana geçti (bileşen kaldırıldı)
    rerender(
      <YuklemeSaglayici depo={depo}>
        <div>Başka ekran</div>
      </YuklemeSaglayici>,
    );

    // Arka planda ilerleme devam ediyor
    act(() => {
      ilerlemeBildir?.({ yuklenen: 75, toplam: 100, yuzde: 75 });
    });

    // Kullanıcı geri döndü (bileşen tekrar takıldı)
    rerender(
      <YuklemeSaglayici depo={depo}>
        <TestEkrani />
      </YuklemeSaglayici>,
    );

    expect(screen.getByText('Yükleniyor: %75')).toBeInTheDocument();

    // Yükleme tamamlanınca takip kaydı görünür
    await act(async () => {
      yuklemeyiBitir?.([
        {
          alim_id: 77,
          citekey: 'tahrir',
          durum: 'donustur',
          mukerrer: false,
          is_id: 3,
          is: null,
          hata: null,
        },
      ]);
    });

    expect(await screen.findByText('Takip: tahrir.pdf')).toBeInTheDocument();
  });

  it('20 den fazla dosyayı 20 lik partilere bölüp sırayla gönderir', async () => {
    const gonderilenPartiBoyutlari: number[] = [];
    let sonrakiAlimId = 1;

    yukleMock.kaynakDosyalariYukle.mockImplementation(async (dosyalar: File[]) => {
      gonderilenPartiBoyutlari.push(dosyalar.length);
      return dosyalar.map(() => ({
        alim_id: sonrakiAlimId++,
        citekey: null,
        durum: 'donustur',
        mukerrer: false,
        is_id: null,
        is: null,
        hata: null,
      }));
    });

    const dosyalar = Array.from(
      { length: 45 },
      (_, i) => new File(['%PDF'], `belge-${i + 1}.pdf`, { type: 'application/pdf' }),
    );

    expect(dosyalariDogrula(dosyalar).gecerli).toHaveLength(45);
    expect(dosyalariPartile(dosyalar).map((p) => p.length)).toEqual([20, 20, 5]);

    const { result } = renderHook(() => useDosyaYukleme({ projeId: 'osmanli' }));

    await act(async () => {
      await result.current.dosyalariYukle(dosyalar);
    });

    expect(gonderilenPartiBoyutlari).toEqual([20, 20, 5]);
    expect(result.current.takipler).toHaveLength(45);
    expect(result.current.yukleniyor).toBe(false);
    expect(result.current.hata).toBeNull();
  });

  it('ağ hatasında Yükleme yarıda kaldı gösterir ve Tekrar dene dosyaları yeniden gönderir', async () => {
    const pdf = new File(['%PDF-1.4'], 'vakfiye.pdf', { type: 'application/pdf' });

    yukleMock.kaynakDosyalariYukle
      .mockRejectedValueOnce(new ApiHatasi(0, 'baglanti_hatasi', 'Sunucuya bağlanılamadı.'))
      .mockResolvedValueOnce([
        {
          alim_id: 91,
          citekey: 'vakfiye',
          durum: 'donustur',
          mukerrer: false,
          is_id: 12,
          is: null,
          hata: null,
        },
      ]);

    const { result } = renderHook(() => useDosyaYukleme({ projeId: 'osmanli' }));

    await act(async () => {
      await result.current.dosyalariYukle([pdf]);
    });

    expect(result.current.hata).toContain('Yükleme yarıda kaldı');
    expect(result.current.tekrarDenebilir).toBe(true);
    expect(yukleMock.kaynakDosyalariYukle).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.tekrarDene();
    });

    await waitFor(() => expect(result.current.takipler).toHaveLength(1));
    expect(yukleMock.kaynakDosyalariYukle).toHaveBeenCalledTimes(2);
    expect(yukleMock.kaynakDosyalariYukle.mock.calls[1][0]).toEqual([pdf]);
    expect(result.current.hata).toBeNull();
    expect(result.current.tekrarDenebilir).toBe(false);
  });

  it('aktif yükleme varken beforeunload uyarısı ekler, bitince kaldırır', async () => {
    let bitir: ((alimlar: AlimGorunumu[]) => void) | undefined;
    yukleMock.kaynakDosyalariYukle.mockImplementation(
      () =>
        new Promise<AlimGorunumu[]>((resolve) => {
          bitir = resolve;
        }),
    );

    const depo = new YuklemeDeposu();
    const pdf = new File(['%PDF'], 'kanunname.pdf', { type: 'application/pdf' });

    render(
      <YuklemeSaglayici depo={depo}>
        <div>İçerik</div>
      </YuklemeSaglayici>,
    );

    // Yükleme yokken beforeunload iptal edilmez
    const oncekiOlay = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(oncekiOlay);
    expect(oncekiOlay.defaultPrevented).toBe(false);

    act(() => {
      void depo.yukle([pdf], {
        baglam: 'proje:osmanli',
        projeId: 'osmanli',
        hedefYol: '/projeler/osmanli',
      });
    });

    const aktifOlay = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(aktifOlay);
    expect(aktifOlay.defaultPrevented).toBe(true);

    await act(async () => {
      bitir?.([
        {
          alim_id: 5,
          citekey: null,
          durum: 'hazir',
          mukerrer: false,
          is_id: null,
          is: null,
          hata: null,
        },
      ]);
    });

    const sonrakiOlay = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(sonrakiOlay);
    expect(sonrakiOlay.defaultPrevented).toBe(false);
  });
});
