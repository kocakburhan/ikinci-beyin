import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SinirVerisiDizini } from '../api/atlas';
import type { AtlasMotoru, MotorOlayi, MotorSecenekleri } from '../atlas-motoru/arayuz';
import { HaritaBlok } from './bloklar/HaritaBlok';
import { MarkdownGoster } from './MarkdownGoster';
import type { HaritaBlokVerisi } from './tipler';

const ORNEK_DIZIN: SinirVerisiDizini = {
  surum: '1',
  atif: 'Cliopatria (Seshat), CC BY 4.0',
  siyasi: '/atlas-veri/siyasi.pmtiles',
  etiketler: '/atlas-veri/etiketler.pmtiles',
  zemin: {
    kabartma: '/atlas-veri/kabartma.pmtiles',
    kara: '/atlas-veri/kara.pmtiles',
    sehirler: '/atlas-veri/sehirler.pmtiles',
  },
  glifler: '/atlas-veri/glifler/{fontstack}/{range}.pbf',
};

const ORNEK_HARITA: HaritaBlokVerisi = {
  baslik: 'Mohaç seferi, 1526',
  donem: 1520,
  merkez: [44.5, 22.0],
  yakinlik: 5,
  noktalar: [
    { ad: 'İstanbul', konum: [41.01, 28.97], sayfa: 'istanbul' },
    { ad: 'Belgrad', konum: [44.82, 20.46] },
    { ad: 'Mohaç', konum: [45.99, 18.68], vurgu: true },
  ],
  rotalar: [
    {
      ad: 'Sefer yolu',
      noktalar: [
        [41.01, 28.97],
        [44.82, 20.46],
        [45.99, 18.68],
      ],
      tarih: '1526-04-23/1526-08-29',
    },
  ],
  adimlar: [
    { metin: "Ordu 23 Nisan'da İstanbul'dan çıktı. [@genel]", odak: [41.01, 28.97] },
    { metin: 'Temmuzda Belgrad geçildi. [@inalcik1973, s. 35]', odak: [44.82, 20.46] },
    { metin: "29 Ağustos'ta Mohaç ovasında savaş.", odak: [45.99, 18.68] },
  ],
  kaynak: '[@inalcik1973, s. 35]',
};

interface SahteMotor {
  secenekler: MotorSecenekleri;
  motor: AtlasMotoru;
  olayGonder: (olay: MotorOlayi) => void;
  okuyucuVerisi: ReturnType<typeof vi.fn>;
  kadrajaGit: ReturnType<typeof vi.fn>;
  katmanlariAyarla: ReturnType<typeof vi.fn>;
  temaAyarla: ReturnType<typeof vi.fn>;
  yokEt: ReturnType<typeof vi.fn>;
}

const { sinirDiziniMock, atlasMotoruOlusturMock, kurulanMotorlar } = vi.hoisted(() => ({
  sinirDiziniMock: vi.fn<(signal?: AbortSignal) => Promise<SinirVerisiDizini>>(),
  atlasMotoruOlusturMock: vi.fn<(secenekler: MotorSecenekleri) => AtlasMotoru>(),
  kurulanMotorlar: [] as SahteMotor[],
}));

vi.mock('../api/atlas', async (importOriginal) => {
  const gercek = await importOriginal<typeof import('../api/atlas')>();
  return {
    ...gercek,
    atlasApi: {
      ...gercek.atlasApi,
      sinirDizini: (signal?: AbortSignal) => sinirDiziniMock(signal),
    },
  };
});

vi.mock('../atlas-motoru', () => ({
  atlasMotoruOlustur: (secenekler: MotorSecenekleri) => atlasMotoruOlusturMock(secenekler),
}));

function sahteMotorKur(secenekler: MotorSecenekleri): AtlasMotoru {
  const dinleyiciler = new Set<(olay: MotorOlayi) => void>();
  const okuyucuVerisi = vi.fn();
  const kadrajaGit = vi.fn();
  const katmanlariAyarla = vi.fn();
  const temaAyarla = vi.fn();
  const yokEt = vi.fn();

  const motor: AtlasMotoru = {
    kayitlariAyarla: vi.fn(),
    yilAyarla: vi.fn(),
    secimAyarla: vi.fn(),
    kadrajaGit,
    kaydaOdaklan: vi.fn(),
    katmanlariAyarla,
    temaAyarla,
    karsilastir: vi.fn(),
    izSur: vi.fn(),
    mercek: vi.fn(),
    okuyucuVerisi,
    dinle(d) {
      dinleyiciler.add(d);
      return () => dinleyiciler.delete(d);
    },
    yokEt,
  };

  kurulanMotorlar.push({
    secenekler,
    motor,
    olayGonder: (olay) => dinleyiciler.forEach((d) => d(olay)),
    okuyucuVerisi,
    kadrajaGit,
    katmanlariAyarla,
    temaAyarla,
    yokEt,
  });

  return motor;
}

describe('HaritaBlok', () => {
  beforeEach(() => {
    kurulanMotorlar.length = 0;
    sinirDiziniMock.mockReset();
    sinirDiziniMock.mockResolvedValue(ORNEK_DIZIN);
    atlasMotoruOlusturMock.mockReset();
    atlasMotoruOlusturMock.mockImplementation(sahteMotorKur);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('motoru okuyucu kipinde başlatır, okuyucuVerisi ve dönem sınırlarını iletir, yer tutucuyu kaldırır', async () => {
    const { container } = render(<HaritaBlok veri={ORNEK_HARITA} />);

    expect(screen.getByRole('status')).toHaveTextContent('Harita yükleniyor…');
    expect(screen.getByText('Mohaç seferi, 1526')).toBeInTheDocument();
    expect(screen.getByText('3 nokta · 1 rota · 3 adım')).toBeInTheDocument();
    expect(screen.getByText('Sınırlar: 1520')).toBeInTheDocument();
    expect(container.querySelector('[data-harita-tuval="true"]')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Mohaç seferi, 1526'),
    );

    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    const sahte = kurulanMotorlar[0];

    expect(sahte.secenekler.kip).toBe('okuyucu');
    expect(sahte.secenekler.dizin).toEqual(ORNEK_DIZIN);
    expect(sahte.secenekler.baslangic).toEqual({
      yil: 1520,
      kadraj: { merkez: [44.5, 22.0], yakinlik: 5 },
    });
    expect(sahte.katmanlariAyarla).toHaveBeenCalledWith({ siyasi: true });
    expect(sahte.okuyucuVerisi).toHaveBeenCalledWith({
      noktalar: [
        { ad: 'İstanbul', koordinat: [41.01, 28.97], sayfa: 'istanbul', vurgu: undefined },
        { ad: 'Belgrad', koordinat: [44.82, 20.46], sayfa: undefined, vurgu: undefined },
        { ad: 'Mohaç', koordinat: [45.99, 18.68], sayfa: undefined, vurgu: true },
      ],
      rotalar: [
        {
          ad: 'Sefer yolu',
          noktalar: [
            [41.01, 28.97],
            [44.82, 20.46],
            [45.99, 18.68],
          ],
        },
      ],
      donem: 1520,
    });

    act(() => {
      sahte.olayGonder({ tur: 'hazir' });
    });
    expect(screen.queryByText('Harita yükleniyor…')).not.toBeInTheDocument();
  });

  it('dönem verilmediğinde siyasi sınır katmanını kapatır ve sınır etiketi göstermez', async () => {
    const { donem: _donem, ...donemsiz } = ORNEK_HARITA;
    render(<HaritaBlok veri={donemsiz} />);

    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    const sahte = kurulanMotorlar[0];

    expect(sahte.katmanlariAyarla).toHaveBeenCalledWith({ siyasi: false });
    expect(sahte.okuyucuVerisi).toHaveBeenCalledWith(
      expect.objectContaining({
        noktalar: expect.any(Array),
        rotalar: expect.any(Array),
      }),
    );
    expect(sahte.okuyucuVerisi.mock.calls[0][0]).not.toHaveProperty('donem');
    expect(screen.queryByText(/Sınırlar:/)).not.toBeInTheDocument();
  });

  it('sinirDizini hata verirse sınırsız zeminle bloğu yine çizer', async () => {
    sinirDiziniMock.mockRejectedValueOnce(new Error('Ağ hatası'));

    render(<HaritaBlok veri={ORNEK_HARITA} />);

    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    const sahte = kurulanMotorlar[0];

    expect(sahte.secenekler.dizin).toEqual({
      surum: '',
      atif: '',
      siyasi: '',
      etiketler: '',
      zemin: { kabartma: '', kara: '', sehirler: '' },
      glifler: '',
    });
    expect(sahte.okuyucuVerisi).toHaveBeenCalledTimes(1);
  });

  it('motor hata bildirirse sade hata metni gösterir', async () => {
    render(<HaritaBlok veri={ORNEK_HARITA} />);

    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    act(() => {
      kurulanMotorlar[0].olayGonder({
        tur: 'hata',
        mesaj: 'Haritanın bir bölümü yüklenemedi.',
      });
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Haritanın bir bölümü yüklenemedi.');
    expect(screen.queryByText('Harita yükleniyor…')).not.toBeInTheDocument();
  });

  it('koordinat sırasını [enlem, boylam] olarak korur', async () => {
    const kullanici = userEvent.setup();
    render(<HaritaBlok veri={ORNEK_HARITA} />);

    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    const sahte = kurulanMotorlar[0];

    // Başlangıç merkezi [enlem, boylam]
    expect(sahte.secenekler.baslangic.kadraj.merkez).toEqual([44.5, 22.0]);
    // Nokta ve rota koordinatları [enlem, boylam]
    const iletilen = sahte.okuyucuVerisi.mock.calls[0][0];
    expect(iletilen.noktalar[0].koordinat).toEqual([41.01, 28.97]);
    expect(iletilen.rotalar[0].noktalar[2]).toEqual([45.99, 18.68]);

    // Adım odağı [enlem, boylam]
    await kullanici.click(screen.getByRole('button', { name: 'Seferi oynat' }));
    expect(sahte.kadrajaGit).toHaveBeenCalledWith(
      { merkez: [41.01, 28.97], yakinlik: 5 },
      { ucus: true },
    );
  });

  it('sayfa alanı olan noktada hem harita tıklaması hem klavye/düğme ile onWikiBaglanti çağrılır', async () => {
    const kullanici = userEvent.setup();
    const onWikiBaglanti = vi.fn();

    render(<HaritaBlok veri={ORNEK_HARITA} onWikiBaglanti={onWikiBaglanti} />);
    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));

    // Düğmeye tıklama
    const istanbulDugme = screen.getByRole('button', { name: 'İstanbul sayfasını aç' });
    await kullanici.click(istanbulDugme);
    expect(onWikiBaglanti).toHaveBeenCalledTimes(1);
    expect(onWikiBaglanti).toHaveBeenCalledWith('istanbul');

    // Klavye erişimi (Enter)
    istanbulDugme.focus();
    await kullanici.keyboard('{Enter}');
    expect(onWikiBaglanti).toHaveBeenCalledTimes(2);
    expect(onWikiBaglanti).toHaveBeenLastCalledWith('istanbul');

    // Harita tuvalinden gelen kayıt-seçildi olayı
    act(() => {
      kurulanMotorlar[0].olayGonder({ tur: 'kayit-secildi', kayit: 'istanbul' });
    });
    expect(onWikiBaglanti).toHaveBeenCalledTimes(3);

    // sayfa olmayan nokta tıklanabilir düğme değildir
    expect(screen.queryByRole('button', { name: /Belgrad/ })).not.toBeInTheDocument();
  });

  it('Seferi oynat ile adımlarda ileri/geri gezinir, kadrajaGit çağırır ve satır içi atıfları işler', async () => {
    const kullanici = userEvent.setup();
    const onAtif = vi.fn();

    render(<HaritaBlok veri={ORNEK_HARITA} onAtif={onAtif} />);
    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    const sahte = kurulanMotorlar[0];

    expect(screen.queryByText(/Adım 1 \/ 3/)).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Seferi oynat' }));
    expect(screen.getByText('Adım 1 / 3')).toBeInTheDocument();
    expect(screen.getByText(/Ordu 23 Nisan'da İstanbul'dan çıktı/)).toBeInTheDocument();
    expect(screen.getByText('genel bilgi · doğrulanmadı')).toBeInTheDocument();
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [41.01, 28.97], yakinlik: 5 },
      { ucus: true },
    );

    const geriDugme = screen.getByRole('button', { name: 'Geri' });
    const ileriDugme = screen.getByRole('button', { name: 'İleri' });
    expect(geriDugme).toBeDisabled();
    expect(ileriDugme).toBeEnabled();

    await kullanici.click(ileriDugme);
    expect(screen.getByText('Adım 2 / 3')).toBeInTheDocument();
    expect(screen.getByText(/Temmuzda Belgrad geçildi/)).toBeInTheDocument();
    expect(geriDugme).toBeEnabled();
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [44.82, 20.46], yakinlik: 5 },
      { ucus: true },
    );

    // Adım metnindeki atıf tıklanabilir
    await kullanici.click(screen.getAllByRole('button', { name: 'inalcik1973, s. 35' })[0]);
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'inalcik1973', konum: 's. 35' });

    await kullanici.click(ileriDugme);
    expect(screen.getByText('Adım 3 / 3')).toBeInTheDocument();
    expect(ileriDugme).toBeDisabled();
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [45.99, 18.68], yakinlik: 5 },
      { ucus: true },
    );

    await kullanici.click(geriDugme);
    expect(screen.getByText('Adım 2 / 3')).toBeInTheDocument();

    // Anlatımı kapatınca başlangıç merkezine döner
    await kullanici.click(screen.getByRole('button', { name: 'Anlatımı kapat' }));
    expect(screen.queryByText(/Adım/)).not.toBeInTheDocument();
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [44.5, 22.0], yakinlik: 5 },
      { ucus: true },
    );
  });

  it('yakınlaştırma ve görünümü sıfırlama düğmeleri kadrajaGit çağırır', async () => {
    const kullanici = userEvent.setup();
    render(<HaritaBlok veri={ORNEK_HARITA} />);
    await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
    const sahte = kurulanMotorlar[0];

    await kullanici.click(screen.getByRole('button', { name: 'Yakınlaştır' }));
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [44.5, 22.0], yakinlik: 6 },
      { ucus: true },
    );

    await kullanici.click(screen.getByRole('button', { name: 'Uzaklaştır' }));
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [44.5, 22.0], yakinlik: 5 },
      { ucus: true },
    );

    await kullanici.click(screen.getByRole('button', { name: 'Görünümü sıfırla' }));
    expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [44.5, 22.0], yakinlik: 5 },
      { ucus: true },
    );
  });

  it('azaltılmış hareket tercihini motora iletir ve uçuş animasyonunu kapatır', async () => {
    const kullanici = userEvent.setup();
    const matchMediaSpy = vi.fn().mockReturnValue({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('matchMedia', matchMediaSpy);

    try {
      render(<HaritaBlok veri={ORNEK_HARITA} />);
      await waitFor(() => expect(kurulanMotorlar).toHaveLength(1));
      const sahte = kurulanMotorlar[0];

      expect(sahte.secenekler.azaltilmisHareket).toBe(true);

      await kullanici.click(screen.getByRole('button', { name: 'Seferi oynat' }));
      expect(sahte.kadrajaGit).toHaveBeenLastCalledWith(
        { merkez: [41.01, 28.97], yakinlik: 5 },
        { ucus: false },
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('eksik zorunlu alan (merkez yok) durumunda MarkdownGoster uyarı kutusu gösterir', () => {
    const eksikMd = ':::harita{baslik="Eksik Harita"}\nyakinlik: 5\n:::';
    render(<MarkdownGoster metin={eksikMd} />);

    const uyari = screen.getByRole('alert');
    expect(uyari).toHaveTextContent('"merkez"');
    expect(atlasMotoruOlusturMock).not.toHaveBeenCalled();
  });
});
