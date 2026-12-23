import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, type SohbetGorseli } from '../../api';
import { sohbetGorseliMi, useSohbetGorselleri } from './useSohbetGorselleri';

const gorselApiMock = vi.hoisted(() => ({
  sohbetGorseliYukle: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    sohbetGorseliYukle: gorselApiMock.sohbetGorseliYukle,
  };
});

describe('sohbetGorseliMi', () => {
  it('desteklenen görsel MIME türlerini ve uzantılarını tanır, diğerlerini ayırır', () => {
    expect(sohbetGorseliMi(new File(['a'], 'sayfa.png', { type: 'image/png' }))).toBe(true);
    expect(sohbetGorseliMi(new File(['a'], 'sayfa.jpg', { type: 'image/jpeg' }))).toBe(true);
    expect(sohbetGorseliMi(new File(['a'], 'sayfa.webp', { type: 'image/webp' }))).toBe(true);
    expect(sohbetGorseliMi(new File(['a'], 'sayfa.tiff', { type: 'image/tiff' }))).toBe(true);
    // MIME boş olsa bile uzantıdan tanır
    expect(sohbetGorseliMi(new File(['a'], 'BELGE.JPEG', { type: '' }))).toBe(true);
    expect(sohbetGorseliMi(new File(['a'], 'harita.tif', { type: '' }))).toBe(true);
    // Görsel olmayan dosyalar kütüphane akışında kalır
    expect(sohbetGorseliMi(new File(['%PDF'], 'kitap.pdf', { type: 'application/pdf' }))).toBe(false);
    expect(sohbetGorseliMi(new File(['x'], 'not.docx', { type: '' }))).toBe(false);
    expect(sohbetGorseliMi(new File(['<svg/>'], 'ikon.svg', { type: 'image/svg+xml' }))).toBe(false);
  });
});

describe('useSohbetGorselleri', () => {
  const orijinalCreateObjectURL = URL.createObjectURL;
  const orijinalRevokeObjectURL = URL.revokeObjectURL;
  let createObjectUrlMock: ReturnType<typeof vi.fn>;
  let revokeObjectUrlMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    gorselApiMock.sohbetGorseliYukle.mockReset();
    createObjectUrlMock = vi.fn(() => 'blob:test-gorsel');
    revokeObjectUrlMock = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlMock,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlMock,
    });
  });

  afterEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: orijinalCreateObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: orijinalRevokeObjectURL,
    });
    vi.restoreAllMocks();
  });

  it('görseli yükler, yükleme sürerken gorselYukleniyor true olur ve bitince hazirGorseller dolar', async () => {
    let coz!: (deger: SohbetGorseli) => void;
    gorselApiMock.sohbetGorseliYukle.mockImplementation(
      () =>
        new Promise<SohbetGorseli>((resolve) => {
          coz = resolve;
        }),
    );

    const { result } = renderHook(() => useSohbetGorselleri(7));
    const dosya = new File(['png'], 'ferman.png', { type: 'image/png' });

    act(() => {
      void result.current.gorselleriEkle([dosya]);
    });

    expect(result.current.gorselYukleniyor).toBe(true);
    expect(result.current.gorselEkleri).toHaveLength(1);
    expect(result.current.gorselEkleri[0]).toMatchObject({
      ad: 'ferman.png',
      durum: 'yukleniyor',
      onizlemeAdresi: 'blob:test-gorsel',
    });

    await act(async () => {
      coz({
        id: 42,
        ad: 'ferman.png',
        kutuphane: null,
        alim_id: null,
        adres: '/api/sohbet-gorselleri/42',
      });
    });

    await waitFor(() => {
      expect(result.current.gorselYukleniyor).toBe(false);
    });
    expect(result.current.gorselIdleri).toEqual([42]);
    expect(result.current.hazirGorseller).toHaveLength(1);
    expect(result.current.gorselEkleri[0]).toMatchObject({
      gorselId: 42,
      durum: 'hazir',
      durumMetni: 'Hazır',
    });
  });

  it('yükleme hatasında görseli hata durumuna alır ve kaldırınca listeden çıkarır', async () => {
    gorselApiMock.sohbetGorseliYukle.mockRejectedValue(
      new ApiHatasi(415, 'desteklenmeyen_dosya', 'Bu dosya görsel olarak açılamadı.'),
    );

    const { result } = renderHook(() => useSohbetGorselleri(7));
    const dosya = new File(['bozuk'], 'bozuk.png', { type: 'image/png' });

    await act(async () => {
      await result.current.gorselleriEkle([dosya]);
    });

    expect(result.current.gorselEkleri[0]).toMatchObject({
      ad: 'bozuk.png',
      durum: 'hata',
      hataMesaji: 'Bu dosya görsel olarak açılamadı.',
    });
    expect(result.current.gorselIdleri).toEqual([]);

    const kaldirId = result.current.gorselEkleri[0].id;
    act(() => {
      result.current.gorselKaldir(kaldirId);
    });

    expect(result.current.gorselEkleri).toHaveLength(0);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-gorsel');
  });

  it('en fazla 10 görsel sınırını uygular', async () => {
    let sayac = 1;
    gorselApiMock.sohbetGorseliYukle.mockImplementation((_sohbetId: number, dosya: File) =>
      Promise.resolve({
        id: sayac++,
        ad: dosya.name,
        kutuphane: null,
        alim_id: null,
        adres: `/api/sohbet-gorselleri/${sayac}`,
      }),
    );

    const { result } = renderHook(() => useSohbetGorselleri(7));
    const dosyalar = Array.from(
      { length: 12 },
      (_, i) => new File(['img'], `sayfa-${i + 1}.png`, { type: 'image/png' }),
    );

    await act(async () => {
      await result.current.gorselleriEkle(dosyalar);
    });

    expect(result.current.gorselEkleri).toHaveLength(10);
    expect(result.current.gorselHata).toBe('Bir mesaja en fazla 10 görsel eklenebilir.');
  });
});
