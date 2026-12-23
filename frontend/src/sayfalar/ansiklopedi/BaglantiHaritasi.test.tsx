import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BaglantiHaritasi } from './BaglantiHaritasi';
import type { HaritaSayfaOzeti } from './haritaFizigi';
import type { WikiHaritaDonemi } from './tipler';

function ornekSayfalar(): HaritaSayfaOzeti[] {
  return [
    {
      id: 'fatih-sultan-mehmed',
      tip: 'kisi',
      yol: 'wiki/kisiler/fatih-sultan-mehmed.md',
      baslik: 'Fatih Sultan Mehmed',
      ozet: 'İstanbulun fethini gerçekleştiren Osmanlı padişahı.',
      esanlamlar: ['II. Mehmed'],
      durum: 'onayli',
      guncellendi: '2026-12-10',
      kaynak_sayisi: 3,
      baglantilar: ['istanbulun-fethi', 'olmayan-madde'],
    },
    {
      id: 'istanbulun-fethi',
      tip: 'olay',
      yol: 'wiki/olaylar/istanbulun-fethi.md',
      baslik: 'İstanbulun Fethi',
      ozet: '1453 yılında Bizans başkentinin Osmanlı egemenliğine geçmesi.',
      esanlamlar: [],
      durum: 'onayli',
      guncellendi: '2026-12-11',
      kaynak_sayisi: 2,
      baglantilar: ['fatih-sultan-mehmed', 'konstantiniyye'],
    },
    {
      id: 'konstantiniyye',
      tip: 'yer',
      yol: 'wiki/yerler/konstantiniyye.md',
      baslik: 'Konstantiniyye',
      ozet: 'Boğaziçi kıyısındaki tarihî başkent.',
      esanlamlar: [],
      durum: 'taslak',
      guncellendi: '2026-12-12',
      kaynak_sayisi: 0,
      baglantilar: ['kurulus-donemi'],
    },
    {
      id: 'kurulus-donemi',
      tip: 'donem',
      yol: 'wiki/donemler/kurulus-donemi.md',
      baslik: 'Kuruluş Dönemi',
      ozet: 'Osmanlı Beyliğinin devlete dönüştüğü dönem.',
      esanlamlar: [],
      durum: 'onayli',
      guncellendi: '2026-12-09',
      kaynak_sayisi: 1,
      baglantilar: [],
    },
    {
      id: 'timar-sistemi',
      tip: 'kurum',
      yol: 'wiki/kurumlar/timar-sistemi.md',
      baslik: 'Tımar Sistemi',
      ozet: 'Toprak gelirlerinin hizmet karşılığı tahsisi.',
      esanlamlar: [],
      durum: 'taslak',
      guncellendi: '2026-12-08',
      kaynak_sayisi: 0,
      baglantilar: [],
    },
  ];
}

function sahteKanvasBaglamiOlustur(): CanvasRenderingContext2D {
  return {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((metin: string) => ({ width: metin.length * 7 })),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'top',
  } as unknown as CanvasRenderingContext2D;
}

describe('BaglantiHaritasi', () => {
  let ctxMock: CanvasRenderingContext2D;

  beforeEach(() => {
    ctxMock = sahteKanvasBaglamiOlustur();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctxMock);
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('boş veri ile boş durum mesajını gösterir', () => {
    const onOdak = vi.fn();
    render(
      <MemoryRouter>
        <BaglantiHaritasi sayfalar={[]} onOdak={onOdak} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Haritada gösterilecek madde yok')).toBeInTheDocument();
  });

  it('tek düğüm ve çoklu düğüm ilk yükte gruplu açılır, Tümü ile tam ağ ve tür lejantı gösterilir', async () => {
    const user = userEvent.setup();
    const onOdak = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <BaglantiHaritasi sayfalar={[ornekSayfalar()[0]]} onOdak={onOdak} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('img', { name: /Ansiklopedi bağlantı haritası/i })).toBeInTheDocument();
    expect(screen.getByText('1 dönem')).toBeInTheDocument();
    expect(screen.getByText('1 madde')).toBeInTheDocument();
    expect(screen.getByLabelText('Harita lejantı')).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <BaglantiHaritasi sayfalar={ornekSayfalar()} onOdak={onOdak} />
      </MemoryRouter>,
    );

    expect(screen.getByText('1 dönem')).toBeInTheDocument();
    expect(screen.getByText('5 madde')).toBeInTheDocument();

    // Tümü görünümüne geçince madde düzeyi ve tür lejantı açılır
    const gorunumGrubu = screen.getByRole('group', { name: 'Harita görünümü' });
    await user.click(within(gorunumGrubu).getByRole('button', { name: 'Tümü' }));

    expect(screen.getByText('5 madde')).toBeInTheDocument();
    expect(screen.getByText('3 bağlantı')).toBeInTheDocument();
    expect(screen.getByLabelText('Madde türleri lejantı')).toBeInTheDocument();
  });

  it('odak seçiliyse kompakt önizleme kartını gösterir, olmayan hedefleri saymaz ve komşu tıklamasında onOdak çağırır', async () => {
    const user = userEvent.setup();
    const onOdak = vi.fn();

    render(
      <MemoryRouter>
        <BaglantiHaritasi
          sayfalar={ornekSayfalar()}
          odak="fatih-sultan-mehmed"
          onOdak={onOdak}
        />
      </MemoryRouter>,
    );

    const onizleme = screen.getByLabelText('Fatih Sultan Mehmed önizlemesi');
    expect(within(onizleme).getByText('Fatih Sultan Mehmed')).toBeInTheDocument();
    expect(
      within(onizleme).getByText('İstanbulun fethini gerçekleştiren Osmanlı padişahı.'),
    ).toBeInTheDocument();
    expect(within(onizleme).getByText('Kişi')).toBeInTheDocument();
    expect(within(onizleme).getByText('Bağlantılar: 1 giden · 1 gelen')).toBeInTheDocument();

    const gitBaglantisi = within(onizleme).getByRole('link', { name: 'Maddeye git' });
    expect(gitBaglantisi).toHaveAttribute('href', '/ansiklopedi/kisiler/fatih-sultan-mehmed');

    await user.click(within(onizleme).getByRole('button', { name: /→ İstanbulun Fethi/i }));
    expect(onOdak).toHaveBeenCalledWith('istanbulun-fethi');

    await user.click(within(onizleme).getByRole('button', { name: 'Önizlemeyi kapat' }));
    expect(onOdak).toHaveBeenCalledWith(undefined);
  });

  it('genel ve yerel ağ geçişi ile 1–3 derinlik seçimlerini uygular', async () => {
    const user = userEvent.setup();
    const onOdak = vi.fn();

    render(
      <MemoryRouter>
        <BaglantiHaritasi
          sayfalar={ornekSayfalar()}
          odak="fatih-sultan-mehmed"
          onOdak={onOdak}
        />
      </MemoryRouter>,
    );

    // Tümü görünümünde 5 madde
    const gorunumGrubu = screen.getByRole('group', { name: 'Harita görünümü' });
    await user.click(within(gorunumGrubu).getByRole('button', { name: 'Tümü' }));
    expect(screen.getByText('5 madde')).toBeInTheDocument();

    // Yerel ağ (derinlik 1): fatih + istanbulun-fethi = 2 madde
    const kapsamGrubu = screen.getByRole('group', { name: 'Ağ kapsamı' });
    await user.click(within(kapsamGrubu).getByRole('button', { name: 'Yerel ağ' }));
    expect(screen.getByText('2 madde')).toBeInTheDocument();

    // Derinlik 2: + konstantiniyye = 3 madde
    await user.click(screen.getByRole('button', { name: '2 adım derinlik' }));
    expect(screen.getByText('3 madde')).toBeInTheDocument();

    // Derinlik 3: + kurulus-donemi = 4 madde (timar-sistemi izole olduğu için hariç)
    await user.click(screen.getByRole('button', { name: '3 adım derinlik' }));
    expect(screen.getByText('4 madde')).toBeInTheDocument();
  });

  it('kaynaksız ve bağlantısız süzme ve vurgulama kontrollerini çalıştırır', async () => {
    const user = userEvent.setup();
    const onOdak = vi.fn();

    render(
      <MemoryRouter>
        <BaglantiHaritasi sayfalar={ornekSayfalar()} onOdak={onOdak} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Süz ve vurgula/i }));

    // Kaynaksızlar: konstantiniyye + timar-sistemi = 2 madde
    await user.click(screen.getByRole('button', { name: 'Kaynaksızlar (2)' }));
    expect(screen.getByText('2 madde')).toBeInTheDocument();

    // Bağlantısızlar: timar-sistemi = 1 madde
    await user.click(screen.getByRole('button', { name: 'Bağlantısızlar (1)' }));
    expect(screen.getByText('1 madde')).toBeInTheDocument();

    // Vurgulama düğmesi aç/kapa
    const vurguGrubu = screen.getByRole('group', { name: 'Özel vurgular' });
    const kaynaksizVurguDugmesi = within(vurguGrubu).getByRole('button', { name: 'Kaynaksızlar' });
    await user.click(kaynaksizVurguDugmesi);
    expect(kaynaksizVurguDugmesi).toHaveAttribute('aria-pressed', 'true');
  });

  it('erişilebilir liste alternatifi ve klavye kısayolları ile çalışır', async () => {
    const user = userEvent.setup();
    const onOdak = vi.fn();

    render(
      <MemoryRouter>
        <BaglantiHaritasi
          sayfalar={ornekSayfalar()}
          odak="fatih-sultan-mehmed"
          onOdak={onOdak}
        />
      </MemoryRouter>,
    );

    // Kanvas klavye Escape ile seçimi temizler
    const kanvas = screen.getByRole('img', { name: /Ansiklopedi bağlantı haritası/i });
    fireEvent.keyDown(kanvas, { key: '+' });
    fireEvent.keyDown(kanvas, { key: '0' });
    fireEvent.keyDown(kanvas, { key: 'Escape' });
    expect(onOdak).toHaveBeenCalledWith(undefined);

    // Erişilebilir liste görünümü
    await user.click(screen.getByRole('button', { name: 'Madde seç' }));
    const listePaneli = screen.getByRole('region', { name: 'Harita maddeleri erişilebilir listesi' });
    await user.click(within(listePaneli).getByRole('button', { name: /Konstantiniyye/i }));
    expect(onOdak).toHaveBeenCalledWith('konstantiniyye');
  });

  it('dar mobil ekranda başlangıçta lejant kapalı açılır ve harita çizilir', () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 844 });

    const onOdak = vi.fn();
    render(
      <MemoryRouter>
        <BaglantiHaritasi sayfalar={ornekSayfalar()} onOdak={onOdak} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('img', { name: /Ansiklopedi bağlantı haritası/i })).toBeInTheDocument();
    expect(screen.queryByLabelText('Madde türleri lejantı')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lejant' })).toHaveAttribute('aria-pressed', 'false');
    expect(ctxMock.fillRect).toHaveBeenCalled();
  });

  it('hareket azaltma tercihinde hatasız çalışır', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    const onOdak = vi.fn();
    render(
      <MemoryRouter>
        <BaglantiHaritasi sayfalar={ornekSayfalar()} onOdak={onOdak} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('img', { name: /Ansiklopedi bağlantı haritası/i })).toBeInTheDocument();
    expect(ctxMock.fillRect).toHaveBeenCalled();
  });

  it('dönem → konu → madde geçişleri, kırıntı ile geri dönüş ve Gruplu/Tümü anahtarı çalışır', async () => {
    const user = userEvent.setup();
    const onOdak = vi.fn();

    const donemListesi: WikiHaritaDonemi[] = [
      {
        id: 'buyuk-selcuklu',
        baslik: 'Büyük Selçuklu Devleti',
        baslangic: 1037,
        bitis: 1157,
        ust_donem: null,
      },
      {
        id: 'sencer-donemi',
        baslik: 'Sultan Sencer Dönemi',
        baslangic: 1118,
        bitis: 1157,
        ust_donem: 'buyuk-selcuklu',
      },
    ];

    const donemliSayfalar: HaritaSayfaOzeti[] = [
      {
        ...ornekSayfalar()[0],
        id: 'sencer',
        baslik: 'Sultan Sencer',
        baglantilar: ['harezm', 'katvan'],
        donemler: ['sencer-donemi'],
      },
      {
        ...ornekSayfalar()[1],
        id: 'harezm',
        baslik: 'Harezmşahlar',
        baglantilar: ['sencer', 'katvan'],
        donemler: ['buyuk-selcuklu'],
      },
      {
        ...ornekSayfalar()[2],
        id: 'katvan',
        baslik: 'Katvan',
        baglantilar: ['sencer', 'harezm'],
        donemler: ['buyuk-selcuklu'],
      },
    ];

    render(
      <MemoryRouter>
        <BaglantiHaritasi
          sayfalar={donemliSayfalar}
          donemListesi={donemListesi}
          onOdak={onOdak}
        />
      </MemoryRouter>,
    );

    // Düzey 0: 1 kök dönem (alt dönem köke toplandı), kırıntıda "Tüm dönemler"
    const kirinti = screen.getByRole('navigation', { name: 'Harita konumu' });
    expect(within(kirinti).getByText('Tüm dönemler')).toBeInTheDocument();
    expect(screen.getByText('1 dönem')).toBeInTheDocument();
    expect(screen.getByText('3 madde')).toBeInTheDocument();

    // Tek balon sahne merkezinde çizilir; merkeze tıklayınca Düzey 1 (Konular)'a iner
    const kanvas = screen.getByRole('img', { name: /Ansiklopedi bağlantı haritası/i });
    vi.spyOn(kanvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 800,
      bottom: 520,
      width: 800,
      height: 520,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const pointerTikla = (hedef: HTMLElement, x: number, y: number, pointerId: number) => {
      const asagi = new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y });
      Object.defineProperty(asagi, 'pointerId', { value: pointerId });
      Object.defineProperty(asagi, 'pointerType', { value: 'mouse' });
      fireEvent(hedef, asagi);

      const yukari = new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y });
      Object.defineProperty(yukari, 'pointerId', { value: pointerId });
      Object.defineProperty(yukari, 'pointerType', { value: 'mouse' });
      fireEvent(hedef, yukari);
    };

    pointerTikla(kanvas, 384, 251, 1);

    // Düzey 1: Konular
    expect(within(kirinti).getByRole('button', { name: 'Tüm dönemler' })).toBeInTheDocument();
    expect(within(kirinti).getByText('Büyük Selçuklu Devleti')).toBeInTheDocument();
    expect(screen.getByText('1 konu')).toBeInTheDocument();

    // Tek konu balonunun merkezine tıklayınca Düzey 2 (Maddeler)'ye iner
    pointerTikla(kanvas, 384, 251, 2);

    expect(within(kirinti).getByRole('button', { name: 'Büyük Selçuklu Devleti' })).toBeInTheDocument();
    expect(screen.getByLabelText('Madde türleri lejantı')).toBeInTheDocument();
    expect(screen.getByText('3 bağlantı')).toBeInTheDocument();

    // Kırıntıda dönem adına tıklayınca Düzey 1'e döner
    await user.click(within(kirinti).getByRole('button', { name: 'Büyük Selçuklu Devleti' }));
    expect(screen.getByText('1 konu')).toBeInTheDocument();

    // Kırıntıda "Tüm dönemler"e tıklayınca Düzey 0'a döner
    await user.click(within(kirinti).getByRole('button', { name: 'Tüm dönemler' }));
    expect(screen.getByText('1 dönem')).toBeInTheDocument();

    // Arayüzde teknik terim bulunmaz
    expect(document.body.textContent ?? '').not.toMatch(/\b(küme|topluluk|düğüm|JSON|token)\b/i);
  });
});
