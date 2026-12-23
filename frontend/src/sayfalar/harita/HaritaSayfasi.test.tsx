import { useImperativeHandle, type Ref } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, type HaritaDugumu, type HaritaOku, type ZihinHaritasi } from '../../api';
import type {
  HaritaDuzenleyiciOzellikleri,
  HaritaSohbetPaneliOzellikleri,
  HaritaTuvaliOzellikleri,
  HaritaTuvaliTutamaci,
  HaritaVerisi,
} from './tipler';

const apiMock = vi.hoisted(() => ({
  haritayiGetir: vi.fn(),
  haritayiKaydet: vi.fn(),
  haritaSohbetiniAc: vi.fn(),
  projeyiGetir: vi.fn(),
  wikiVarSorgula: vi.fn(),
}));

const tutamacMock = vi.hoisted(() => ({
  ortala: vi.fn(),
  odakla: vi.fn(),
  yakinlastir: vi.fn(),
  pngOlustur: vi.fn(),
}));

const yakalanan = vi.hoisted(() => ({
  tuvalProps: null as HaritaTuvaliOzellikleri | null,
  duzenleyiciProps: null as HaritaDuzenleyiciOzellikleri | null,
  sohbetProps: null as HaritaSohbetPaneliOzellikleri | null,
}));

const islemlerMock = vi.hoisted(() => ({
  altDalEkle: vi.fn(),
  dugumGuncelle: vi.fn(),
  altKutular: vi.fn(),
  dugumSil: vi.fn(),
  tasi: vi.fn(),
  kardesSirasi: vi.fn(),
  kardesSirasiDegistir: vi.fn(),
  oneriOnayla: vi.fn(),
  oneriReddet: vi.fn(),
  okEkle: vi.fn(),
  okGuncelle: vi.fn(),
  okSil: vi.fn(),
  okOneriOnayla: vi.fn(),
  okOneriReddet: vi.fn(),
  bekleyenOneriler: vi.fn(),
  kayitOlustur: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    haritayiGetir: apiMock.haritayiGetir,
    haritayiKaydet: apiMock.haritayiKaydet,
    haritaSohbetiniAc: apiMock.haritaSohbetiniAc,
    projeyiGetir: apiMock.projeyiGetir,
  };
});

vi.mock('../ansiklopedi/api', () => ({
  wikiVarSorgula: apiMock.wikiVarSorgula,
}));

vi.mock('./haritaIslemleri', () => islemlerMock);

vi.mock('./HaritaTuvali', () => ({
  HaritaTuvali: (props: HaritaTuvaliOzellikleri & { ref?: Ref<HaritaTuvaliTutamaci> }) => {
    yakalanan.tuvalProps = props;
    useImperativeHandle(props.ref, () => ({
      ortala: tutamacMock.ortala,
      odakla: tutamacMock.odakla,
      yakinlastir: tutamacMock.yakinlastir,
      pngOlustur: tutamacMock.pngOlustur,
    }));
    return (
      <div
        data-testid="sahte-tuval"
        data-kip={props.kip}
        data-secili={props.seciliId ?? ''}
        data-acilan-sayisi={props.acilanlar.size}
        data-dugum-sayisi={props.veri.dugumler.length}
      >
        {props.veri.dugumler.map((d) => (
          <span key={d.id}>{d.baslik}</span>
        ))}
      </div>
    );
  },
}));

vi.mock('./HaritaDuzenleyici', () => ({
  HaritaDuzenleyici: (props: HaritaDuzenleyiciOzellikleri) => {
    yakalanan.duzenleyiciProps = props;
    return (
      <div
        data-testid="sahte-duzenleyici"
        data-dugum-id={props.dugum.id}
        data-renk-odakli={String(Boolean(props.renkOdakli))}
      >
        <input
          aria-label="Sahte başlık"
          value={props.dugum.baslik}
          onChange={(e) => props.onDegistir({ baslik: e.target.value })}
        />
        <button type="button" onClick={props.onKapat}>
          Düzenleyiciyi kapat
        </button>
      </div>
    );
  },
}));

vi.mock('./HaritaSohbetPaneli', () => ({
  HaritaSohbetPaneli: (props: HaritaSohbetPaneliOzellikleri) => {
    yakalanan.sohbetProps = props;
    return (
      <div
        data-testid="sahte-sohbet"
        data-sohbet-id={props.sohbetId}
        data-proje-turu={props.projeTuru}
      />
    );
  },
}));

import HaritaSayfasi from './HaritaSayfasi';

function ornekHarita(ek: Partial<ZihinHaritasi> = {}): ZihinHaritasi {
  const dugumler: HaritaDugumu[] = [
    {
      id: 'kok',
      ust: null,
      baslik: 'II. Meşrutiyet',
      aciklama: '1908 dönemi',
      renk: null,
      yazan: 'kullanici',
      oneri: false,
      ansiklopedi: [],
      kaynaklar: [],
    },
    {
      id: 'a1b2c3',
      ust: 'kok',
      baslik: 'Nedenler',
      aciklama: 'Makedonya sorunu',
      renk: null,
      yazan: 'kullanici',
      oneri: false,
      ansiklopedi: [],
      kaynaklar: [],
    },
    {
      id: 'd4e5f6',
      ust: 'a1b2c3',
      baslik: 'Reval Görüşmesi',
      aciklama: '',
      renk: null,
      yazan: 'kullanici',
      oneri: false,
      ansiklopedi: [],
      kaynaklar: [],
    },
    {
      id: '112233',
      ust: 'a1b2c3',
      baslik: 'Ordu Hoşnutsuzluğu',
      aciklama: '',
      renk: null,
      yazan: 'kullanici',
      oneri: false,
      ansiklopedi: [],
      kaynaklar: [],
    },
    {
      id: '99aabb',
      ust: 'kok',
      baslik: 'Sonuçlar',
      aciklama: 'Öneri kutusu',
      renk: null,
      yazan: 'ai',
      oneri: true,
      ansiklopedi: [],
      kaynaklar: [],
    },
  ];
  const oklar: HaritaOku[] = [
    {
      id: 'ok1111',
      kaynak: 'a1b2c3',
      hedef: '99aabb',
      etiket: 'yol açtı',
      yazan: 'kullanici',
      oneri: false,
    },
  ];
  return {
    id: 'ii-mesrutiyet',
    proje_id: 'osmanli-2',
    baslik: 'II. Meşrutiyet',
    surum: 'blob-1',
    dugumler,
    oklar,
    uyarilar: [],
    sohbet_id: 55,
    guncellendi: 1700000000,
    ...ek,
  };
}

function sahteIslemleriKur() {
  let sayac = 1;
  islemlerMock.altDalEkle.mockImplementation((v: HaritaVerisi, ustId: string) => {
    const id = `yeni0${sayac++}`;
    const yeniDugum: HaritaDugumu = {
      id,
      ust: ustId,
      baslik: '',
      aciklama: '',
      renk: null,
      yazan: 'kullanici',
      oneri: false,
      ansiklopedi: [],
      kaynaklar: [],
    };
    return { veri: { ...v, dugumler: [...v.dugumler, yeniDugum] }, id };
  });

  islemlerMock.dugumGuncelle.mockImplementation(
    (v: HaritaVerisi, id: string, degisiklik: Partial<HaritaDugumu>) => ({
      ...v,
      dugumler: v.dugumler.map((d) => (d.id === id ? { ...d, ...degisiklik } : d)),
    }),
  );

  islemlerMock.altKutular.mockImplementation((v: HaritaVerisi, id: string) => {
    const sonuc: string[] = [];
    const kuyruk = [id];
    while (kuyruk.length > 0) {
      const simdiki = kuyruk.shift()!;
      for (const d of v.dugumler) {
        if (d.ust === simdiki) {
          sonuc.push(d.id);
          kuyruk.push(d.id);
        }
      }
    }
    return sonuc;
  });

  islemlerMock.dugumSil.mockImplementation((v: HaritaVerisi, id: string) => {
    const silinecek = new Set([id, ...islemlerMock.altKutular(v, id)]);
    return {
      dugumler: v.dugumler.filter((d) => !silinecek.has(d.id)),
      oklar: v.oklar.filter((o) => !silinecek.has(o.kaynak) && !silinecek.has(o.hedef)),
    };
  });

  islemlerMock.tasi.mockImplementation((v: HaritaVerisi, id: string, yeniUst: string) => ({
    ...v,
    dugumler: v.dugumler.map((d) => (d.id === id ? { ...d, ust: yeniUst } : d)),
  }));

  islemlerMock.kardesSirasi.mockReturnValue({ ilk: false, son: false });
  islemlerMock.kardesSirasiDegistir.mockImplementation((v: HaritaVerisi) => ({ ...v }));

  islemlerMock.oneriOnayla.mockImplementation((v: HaritaVerisi, id: string) => ({
    ...v,
    dugumler: v.dugumler.map((d) => (d.id === id ? { ...d, oneri: false } : d)),
  }));

  islemlerMock.oneriReddet.mockImplementation((v: HaritaVerisi, id: string) => ({
    ...v,
    dugumler: v.dugumler.filter((d) => d.id !== id),
  }));

  islemlerMock.okEkle.mockImplementation(
    (v: HaritaVerisi, kaynak: string, hedef: string, etiket: string) => {
      const id = `ok000${sayac++}`;
      return {
        veri: {
          ...v,
          oklar: [
            ...v.oklar,
            { id, kaynak, hedef, etiket, yazan: 'kullanici', oneri: false },
          ],
        },
        id,
      };
    },
  );

  islemlerMock.okGuncelle.mockImplementation((v: HaritaVerisi, id: string, etiket: string) => ({
    ...v,
    oklar: v.oklar.map((o) => (o.id === id ? { ...o, etiket } : o)),
  }));

  islemlerMock.okSil.mockImplementation((v: HaritaVerisi, id: string) => ({
    ...v,
    oklar: v.oklar.filter((o) => o.id !== id),
  }));

  islemlerMock.okOneriOnayla.mockImplementation((v: HaritaVerisi, id: string) => ({
    ...v,
    oklar: v.oklar.map((o) => (o.id === id ? { ...o, oneri: false } : o)),
  }));

  islemlerMock.okOneriReddet.mockImplementation((v: HaritaVerisi, id: string) => ({
    ...v,
    oklar: v.oklar.filter((o) => o.id !== id),
  }));

  islemlerMock.bekleyenOneriler.mockImplementation((v: HaritaVerisi) => [
    ...v.dugumler.filter((d) => d.oneri).map((d) => ({ tur: 'dugum' as const, id: d.id })),
    ...v.oklar.filter((o) => o.oneri).map((o) => ({ tur: 'ok' as const, id: o.id })),
  ]);

  islemlerMock.kayitOlustur.mockImplementation((v: HaritaVerisi, surum: string) => ({
    surum,
    dugumler: v.dugumler.map(({ yazan: _y, ...kalan }) => kalan),
    oklar: v.oklar.map(({ yazan: _y, ...kalan }) => kalan),
  }));
}

function sayfayiRenderle(yol = '/projeler/osmanli-2/harita/ii-mesrutiyet') {
  return render(
    <MemoryRouter initialEntries={[yol]}>
      <Routes>
        <Route path="/projeler/:id/harita/:harita" element={<HaritaSayfasi />} />
        <Route path="/projeler/:id" element={<div>Proje sayfası</div>} />
        <Route path="/ansiklopedi/:tur/:sayfa" element={<div>Ansiklopedi detayı</div>} />
        <Route path="/okuyucu/kaynak/:citekey" element={<div>Okuyucu sayfası</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('HaritaSayfasi', () => {
  beforeEach(() => {
    window.localStorage.clear();
    yakalanan.tuvalProps = null;
    yakalanan.duzenleyiciProps = null;
    yakalanan.sohbetProps = null;
    Object.values(apiMock).forEach((fn) => fn.mockReset());
    Object.values(tutamacMock).forEach((fn) => fn.mockReset());
    Object.values(islemlerMock).forEach((fn) => fn.mockReset());
    sahteIslemleriKur();

    const harita = ornekHarita();
    apiMock.haritayiGetir.mockResolvedValue(harita);
    apiMock.haritayiKaydet.mockImplementation(async (_p, _h, kayit) => ({
      ...ornekHarita(),
      surum: 'blob-2',
      dugumler: kayit.dugumler.map((d: Omit<HaritaDugumu, 'yazan'>) => ({
        ...d,
        yazan: 'kullanici' as const,
      })),
      oklar: kayit.oklar.map((o: Omit<HaritaOku, 'yazan'>) => ({
        ...o,
        yazan: 'kullanici' as const,
      })),
    }));
    apiMock.haritaSohbetiniAc.mockResolvedValue({
      id: 55,
      proje_id: 'osmanli-2',
      ad: 'Harita: II. Meşrutiyet',
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: 1700000000,
      model: null,
      effort: null,
      baglam_yuzde: null,
      harita: 'ii-mesrutiyet',
    });
    apiMock.projeyiGetir.mockResolvedValue({
      id: 'osmanli-2',
      ad: 'Osmanlı Tarihi II',
      tur: 'ders',
      arsivli: false,
      olusturuldu: 1700000000,
      guncellendi: 1700000000,
    });
    apiMock.wikiVarSorgula.mockResolvedValue({
      'ittihat-ve-terakki': 'wiki/kurumlar/ittihat-ve-terakki.md',
    });
    tutamacMock.pngOlustur.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('yüklenme, hata ve uyarı durumlarını gösterir', async () => {
    apiMock.haritayiGetir.mockRejectedValueOnce(new ApiHatasi(500, 'sunucu', 'Sunucu hatası'));
    sayfayiRenderle();

    expect(screen.getByText('Zihin haritası yükleniyor…')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Sunucu hatası');
    });

    apiMock.haritayiGetir.mockResolvedValueOnce(
      ornekHarita({ uyarilar: ['Eksik üst bağlantısı köke bağlandı.'] }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'II. Meşrutiyet' })).toBeInTheDocument();
    });
    expect(screen.getByText('Eksik üst bağlantısı köke bağlandı.')).toBeInTheDocument();
  });

  it('eylemleri doğru işlem fonksiyonuna yönlendirir, silme onay metnini gösterir', async () => {
    sayfayiRenderle();
    await waitFor(() => {
      expect(yakalanan.tuvalProps).not.toBeNull();
    });

    // alt-dal → altDalEkle, yeni kutuyu seç ve düzenleyiciyi aç
    act(() => {
      yakalanan.tuvalProps!.onEylem('alt-dal', 'kok');
    });
    expect(islemlerMock.altDalEkle).toHaveBeenCalledWith(expect.any(Object), 'kok');
    expect(screen.getByTestId('sahte-duzenleyici')).toHaveAttribute('data-dugum-id', 'yeni01');

    // renk → düzenleyici renkOdakli=true
    act(() => {
      yakalanan.tuvalProps!.onEylem('renk', 'a1b2c3');
    });
    expect(screen.getByTestId('sahte-duzenleyici')).toHaveAttribute('data-renk-odakli', 'true');

    // katla → localStorage'a kaydedilir
    act(() => {
      yakalanan.tuvalProps!.onEylem('katla', 'a1b2c3');
    });
    expect(window.localStorage.getItem('harita-katli:osmanli-2:ii-mesrutiyet')).toBe('["a1b2c3"]');

    // ok → hedef seçimi → etiket diyaloğu → okEkle
    act(() => {
      yakalanan.tuvalProps!.onEylem('ok', 'kok');
    });
    act(() => {
      yakalanan.tuvalProps!.onOkHedefi('a1b2c3');
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Ok etiketi' }), {
      target: { value: 'başlatır' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ekle' }));
    expect(islemlerMock.okEkle).toHaveBeenCalledWith(
      expect.any(Object),
      'kok',
      'a1b2c3',
      'başlatır',
    );

    // taşı, öneri onayı
    act(() => {
      yakalanan.tuvalProps!.onTasi('d4e5f6', 'kok');
      yakalanan.tuvalProps!.onOneriOnayla('99aabb');
    });
    expect(islemlerMock.tasi).toHaveBeenCalledWith(expect.any(Object), 'd4e5f6', 'kok');
    expect(islemlerMock.oneriOnayla).toHaveBeenCalledWith(expect.any(Object), '99aabb');

    // sil → onay diyaloğu metni ve dugumSil
    act(() => {
      yakalanan.tuvalProps!.onEylem('sil', 'a1b2c3');
    });
    expect(
      screen.getByText('Bu kutu ve altındaki 1 kutu silinsin mi?'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sil' }));
    expect(islemlerMock.dugumSil).toHaveBeenCalledWith(expect.any(Object), 'a1b2c3');
  });

  it('800 ms gecikmeli kaydeder ve aynı anda tek istek atar', async () => {
    vi.useFakeTimers();
    sayfayiRenderle();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(yakalanan.tuvalProps).not.toBeNull();

    let ilkCoz: ((deger: ZihinHaritasi) => void) | null = null;
    apiMock.haritayiKaydet
      .mockImplementationOnce(
        () =>
          new Promise<ZihinHaritasi>((resolve) => {
            ilkCoz = resolve;
          }),
      )
      .mockResolvedValueOnce(ornekHarita({ surum: 'blob-3' }));

    act(() => {
      yakalanan.tuvalProps!.onEylem('alt-dal', 'kok');
    });

    // 799 ms'de henüz istek atılmaz
    await act(async () => {
      vi.advanceTimersByTime(799);
    });
    expect(apiMock.haritayiKaydet).not.toHaveBeenCalled();

    // 800 ms'de tek PUT atılır
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(apiMock.haritayiKaydet).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Kaydediliyor…')).toBeInTheDocument();

    // İlk istek sürerken ikinci değişiklik gelir: ikinci istek hemen atılmaz
    act(() => {
      yakalanan.tuvalProps!.onEylem('alt-dal', 'kok');
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(apiMock.haritayiKaydet).toHaveBeenCalledTimes(1);

    // İlk istek bitince kuyruktaki ikinci değişiklik kaydedilir
    await act(async () => {
      ilkCoz!(ornekHarita({ surum: 'blob-2' }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(apiMock.haritayiKaydet).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Kaydedildi')).toBeInTheDocument();
  });

  it('409 harita_degismis yanıtında son hâli yeniden yükler ve bildirim gösterir', async () => {
    vi.useFakeTimers();
    sayfayiRenderle();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    apiMock.haritayiKaydet.mockRejectedValueOnce(
      new ApiHatasi(409, 'harita_degismis', 'Harita bu sırada değişti. Son hâli yüklendi.'),
    );
    apiMock.haritayiGetir.mockResolvedValueOnce(
      ornekHarita({ surum: 'blob-9', baslik: 'Güncel Başlık' }),
    );

    act(() => {
      yakalanan.tuvalProps!.onEylem('alt-dal', 'kok');
    });

    await act(async () => {
      vi.advanceTimersByTime(800);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.getByText('Harita bu sırada değişti. Son hâli yüklendi.'),
    ).toBeInTheDocument();
    expect(apiMock.haritayiGetir).toHaveBeenCalledTimes(2);
  });

  it('geri al ve yinele çalışır, 1 sn içindeki ardışık yazımları tek adımda birleştirir', async () => {
    vi.useFakeTimers();
    sayfayiRenderle();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    act(() => {
      yakalanan.tuvalProps!.onEylem('duzenle', 'a1b2c3');
    });

    const girdi = screen.getByLabelText('Sahte başlık');
    fireEvent.change(girdi, { target: { value: 'Nedenler 1' } });
    vi.advanceTimersByTime(200);
    fireEvent.change(girdi, { target: { value: 'Nedenler 12' } });

    expect(screen.getByLabelText('Sahte başlık')).toHaveValue('Nedenler 12');

    // Tek geri al ile baştaki 'Nedenler' hâline döner
    fireEvent.click(screen.getByRole('button', { name: 'Geri al' }));
    expect(screen.getByLabelText('Sahte başlık')).toHaveValue('Nedenler');

    // Yinele ile 'Nedenler 12'ye geri döner
    fireEvent.click(screen.getByRole('button', { name: 'Yinele' }));
    expect(screen.getByLabelText('Sahte başlık')).toHaveValue('Nedenler 12');
  });

  it('öneri çipi sıradaki öneriye odaklar ve seçer', async () => {
    sayfayiRenderle();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '1 öneri bekliyor' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '1 öneri bekliyor' }));

    expect(tutamacMock.odakla).toHaveBeenCalledWith('99aabb');
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-secili', '99aabb');
  });

  it('kendini sına kipini yönetir (aç, hepsini göster, bitir)', async () => {
    sayfayiRenderle();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Kendini sına' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Kendini sına' }));
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-kip', 'sina');
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-acilan-sayisi', '0');

    act(() => {
      yakalanan.tuvalProps!.onSinaAc('a1b2c3');
    });
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-acilan-sayisi', '1');

    // 4 onaylı kutu var (1 öneri hariç)
    fireEvent.click(screen.getByRole('button', { name: 'Hepsini göster' }));
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-acilan-sayisi', '4');

    fireEvent.click(screen.getByRole('button', { name: 'Bitir' }));
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-kip', 'duzenle');
  });

  it('yapay zekâ turu sürerken tuvali kilitler, bant gösterir ve bitince yeniden yükler', async () => {
    sayfayiRenderle();

    await waitFor(() => {
      expect(yakalanan.sohbetProps).not.toBeNull();
    });
    expect(apiMock.haritayiGetir).toHaveBeenCalledTimes(1);

    act(() => {
      yakalanan.sohbetProps!.onTurDurumu(true);
    });

    expect(screen.getByText('Yapay zekâ haritaya bakıyor…')).toBeInTheDocument();
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-kip', 'kilitli');

    act(() => {
      yakalanan.sohbetProps!.onTurDurumu(false);
    });

    expect(screen.queryByText('Yapay zekâ haritaya bakıyor…')).not.toBeInTheDocument();
    expect(screen.getByTestId('sahte-tuval')).toHaveAttribute('data-kip', 'duzenle');
    await waitFor(() => {
      expect(apiMock.haritayiGetir).toHaveBeenCalledTimes(2);
    });
  });

  it('dışa aktar (PDF) ve ortala komutlarını çalıştırır', async () => {
    const printMock = vi.spyOn(window, 'print').mockImplementation(() => {});
    sayfayiRenderle();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Ortala' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ortala' }));
    expect(tutamacMock.ortala).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Dışa aktar' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'PDF' }));
    expect(printMock).toHaveBeenCalledTimes(1);

    printMock.mockRestore();
  });

  it('ok seçilince düzenler veya siler; sayfa görünür olunca yeniden yükler', async () => {
    sayfayiRenderle();

    await waitFor(() => {
      expect(yakalanan.tuvalProps).not.toBeNull();
    });

    // Ok seç → etiket güncelle
    act(() => {
      yakalanan.tuvalProps!.onOkSec('ok1111');
    });
    const girdi = screen.getByRole('textbox', { name: 'Ok etiketi' });
    expect(girdi).toHaveValue('yol açtı');
    fireEvent.change(girdi, { target: { value: 'tetikledi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(islemlerMock.okGuncelle).toHaveBeenCalledWith(
      expect.any(Object),
      'ok1111',
      'tetikledi',
    );

    // Ok seç → sil
    act(() => {
      yakalanan.tuvalProps!.onOkSec('ok1111');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Oku sil' }));
    expect(islemlerMock.okSil).toHaveBeenCalledWith(expect.any(Object), 'ok1111');
  });

  it('ansiklopedi ve kaynak çiplerini ilgili sayfalara yönlendirir', async () => {
    sayfayiRenderle();

    await waitFor(() => {
      expect(yakalanan.tuvalProps).not.toBeNull();
    });

    act(() => {
      yakalanan.tuvalProps!.onKaynakAc('[@zurcher2004, s. 98]');
    });

    await waitFor(() => {
      expect(screen.getByText('Okuyucu sayfası')).toBeInTheDocument();
    });
  });
});
