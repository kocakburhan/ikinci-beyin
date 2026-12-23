import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Proje,
  TakvimAyarlari,
  TakvimBugun,
  TakvimDaveti,
  TakvimGorunumu,
  TakvimHatirlatmasi,
} from '../../api';
import { TemaSaglayici } from '../../tema/tema';
import type { YanSohbetPaneliOzellikleri } from '../sohbet/YanSohbetPaneli';
import TakvimSayfasi, { TAKVIM_SOHBET_CIPLERI } from './TakvimSayfasi';
import type {
  BugunGorunumuOzellikleri,
  HizliEkleOzellikleri,
  OgeDuzenleyiciOzellikleri,
  TakvimGorunumOzellikleri,
} from './tipler';

const yakalanan = vi.hoisted(() => ({
  haftaProps: null as TakvimGorunumOzellikleri | null,
  ayProps: null as TakvimGorunumOzellikleri | null,
  bugunProps: null as BugunGorunumuOzellikleri | null,
  gorevlerProps: null as TakvimGorunumOzellikleri | null,
  hedeflerProps: null as TakvimGorunumOzellikleri | null,
  duzenleyiciProps: null as OgeDuzenleyiciOzellikleri | null,
  hizliEkleProps: null as HizliEkleOzellikleri | null,
  sohbetProps: null as YanSohbetPaneliOzellikleri | null,
  sonSearch: '' as string,
}));

vi.mock('./HaftaGorunumu', () => ({
  HaftaGorunumu: (props: TakvimGorunumOzellikleri) => {
    yakalanan.haftaProps = props;
    return <div data-testid="gorunum-hafta" data-tarih={props.tarih} />;
  },
}));
vi.mock('./AyGorunumu', () => ({
  AyGorunumu: (props: TakvimGorunumOzellikleri) => {
    yakalanan.ayProps = props;
    return <div data-testid="gorunum-ay" data-tarih={props.tarih} />;
  },
}));
vi.mock('./BugunGorunumu', () => ({
  BugunGorunumu: (props: BugunGorunumuOzellikleri) => {
    yakalanan.bugunProps = props;
    return <div data-testid="gorunum-bugun" />;
  },
}));
vi.mock('./GorevlerGorunumu', () => ({
  GorevlerGorunumu: (props: TakvimGorunumOzellikleri) => {
    yakalanan.gorevlerProps = props;
    return <div data-testid="gorunum-gorevler" />;
  },
}));
vi.mock('./HedeflerGorunumu', () => ({
  HedeflerGorunumu: (props: TakvimGorunumOzellikleri) => {
    yakalanan.hedeflerProps = props;
    return <div data-testid="gorunum-hedefler" />;
  },
}));
vi.mock('./OgeDuzenleyici', () => ({
  OgeDuzenleyici: (props: OgeDuzenleyiciOzellikleri) => {
    yakalanan.duzenleyiciProps = props;
    return <div data-testid="oge-duzenleyici" />;
  },
}));
vi.mock('./HizliEkle', () => ({
  HizliEkle: (props: HizliEkleOzellikleri) => {
    yakalanan.hizliEkleProps = props;
    return props.acik ? <div data-testid="hizli-ekle" /> : null;
  },
}));
vi.mock('../sohbet/YanSohbetPaneli', () => ({
  YanSohbetPaneli: (props: YanSohbetPaneliOzellikleri) => {
    yakalanan.sohbetProps = props;
    return <div data-testid="yan-sohbet-paneli" data-sohbet-id={props.sohbetId} />;
  },
}));
vi.mock('../../bilesenler', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../bilesenler')>();
  return {
    ...gercek,
    Maskot: () => <span data-testid="maskot" />,
  };
});

const apiMock = vi.hoisted(() => ({
  takvimiGetir: vi.fn(),
  takvimBugunuGetir: vi.fn(),
  takvimAyarlariniGetir: vi.fn(),
  projeleriGetir: vi.fn(),
  gorevEkle: vi.fn(),
  gorevGuncelle: vi.fn(),
  gorevSil: vi.fn(),
  gorevleriTopluGuncelle: vi.fn(),
  etkinlikEkle: vi.fn(),
  etkinlikGuncelle: vi.fn(),
  etkinlikSil: vi.fn(),
  hedefEkle: vi.fn(),
  hedefGuncelle: vi.fn(),
  hedefSil: vi.fn(),
  onerileriOnayla: vi.fn(),
  onerileriReddet: vi.fn(),
  calismaBaslat: vi.fn(),
  aktifCalismayiGetir: vi.fn(),
  hatirlatmalariGetir: vi.fn(),
  davetiKapat: vi.fn(),
  takvimSohbetiniAc: vi.fn(),
  mesajGonder: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    takvimiGetir: apiMock.takvimiGetir,
    takvimBugunuGetir: apiMock.takvimBugunuGetir,
    takvimAyarlariniGetir: apiMock.takvimAyarlariniGetir,
    projeleriGetir: apiMock.projeleriGetir,
    gorevEkle: apiMock.gorevEkle,
    gorevGuncelle: apiMock.gorevGuncelle,
    gorevSil: apiMock.gorevSil,
    gorevleriTopluGuncelle: apiMock.gorevleriTopluGuncelle,
    etkinlikEkle: apiMock.etkinlikEkle,
    etkinlikGuncelle: apiMock.etkinlikGuncelle,
    etkinlikSil: apiMock.etkinlikSil,
    hedefEkle: apiMock.hedefEkle,
    hedefGuncelle: apiMock.hedefGuncelle,
    hedefSil: apiMock.hedefSil,
    onerileriOnayla: apiMock.onerileriOnayla,
    onerileriReddet: apiMock.onerileriReddet,
    calismaBaslat: apiMock.calismaBaslat,
    aktifCalismayiGetir: apiMock.aktifCalismayiGetir,
    hatirlatmalariGetir: apiMock.hatirlatmalariGetir,
    davetiKapat: apiMock.davetiKapat,
    takvimSohbetiniAc: apiMock.takvimSohbetiniAc,
    mesajGonder: apiMock.mesajGonder,
  };
});

const ORNEK_DAVET: TakvimDaveti = {
  id: 5,
  tur: 'haftalik',
  baslik: 'Haftalık planlama',
  metin: 'Bu haftayı planlayalım mı?',
  hedef_mesaj: 'Geçen haftayı özetleyip bu haftayı birlikte planlayalım. Önce önceliklerimi sor.',
  olusturuldu: 1700000000,
};

const ORNEK_GORUNUM: TakvimGorunumu = {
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
      id: 'g-havuz',
      baslik: 'Tez girişini yaz',
      aciklama: '',
      adimlar: [],
      durum: 'acik',
      gun: null,
      saat: null,
      sure: 90,
      son_gun: null,
      tamamlandi: null,
      proje: 'osmanli-tarihi-2',
      hedef: null,
      yazan: 'kullanici',
      oneri: false,
      oneri_gun: null,
      oneri_saat: null,
      calisilan_dk: 0,
    },
  ],
  hedefler: [],
  kendiliginden: [],
  gunler: [],
  oneri_sayisi: 2,
  uyarilar: [],
};

const ORNEK_BUGUN: TakvimBugun = {
  bugun: '2026-12-16',
  etkinlikler: [],
  gorevler: [],
  hedefler: [],
  kendiliginden: [],
  gun: { gun: '2026-12-16', tekrar_karti: 10, planlanan_dk: 120, calisilan_dk: 30 },
  aktif_oturum: null,
  davetler: [ORNEK_DAVET],
};

const ORNEK_AYARLAR: TakvimAyarlari = {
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

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1700000000,
    guncellendi: 1700000000,
  },
];

const ORNEK_HATIRLATMA: TakvimHatirlatmasi = {
  anahtar: 'gorev:g1:2026-12-16T14:00',
  tur: 'gorev',
  id: 'g1',
  baslik: 'Okuma',
  proje: null,
  gun: '2026-12-16',
  saat: '14:00',
  dk: 30,
  zaman: 1797400800,
  ertelendi: false,
  sessiz: false,
};

function ekranGenisligiAyarla(genislikPx: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: genislikPx,
  });
}

function KonumIzleyici() {
  const loc = useLocation();
  yakalanan.sonSearch = loc.search;
  return null;
}

function sayfayiCiz(adres = '/takvim') {
  return render(
    <TemaSaglayici>
      <MemoryRouter initialEntries={[adres]}>
        <KonumIzleyici />
        <Routes>
          <Route path="/takvim" element={<TakvimSayfasi />} />
        </Routes>
      </MemoryRouter>
    </TemaSaglayici>,
  );
}

describe('TakvimSayfasi', () => {
  beforeEach(() => {
    window.localStorage.clear();
    ekranGenisligiAyarla(1280);
    yakalanan.haftaProps = null;
    yakalanan.ayProps = null;
    yakalanan.bugunProps = null;
    yakalanan.gorevlerProps = null;
    yakalanan.hedeflerProps = null;
    yakalanan.duzenleyiciProps = null;
    yakalanan.hizliEkleProps = null;
    yakalanan.sohbetProps = null;
    yakalanan.sonSearch = '';

    Object.values(apiMock).forEach((fn) => fn.mockReset());
    apiMock.takvimiGetir.mockResolvedValue(ORNEK_GORUNUM);
    apiMock.takvimBugunuGetir.mockResolvedValue(ORNEK_BUGUN);
    apiMock.takvimAyarlariniGetir.mockResolvedValue(ORNEK_AYARLAR);
    apiMock.projeleriGetir.mockResolvedValue(ORNEK_PROJELER);
    apiMock.gorevEkle.mockResolvedValue({});
    apiMock.gorevGuncelle.mockResolvedValue({});
    apiMock.gorevSil.mockResolvedValue(undefined);
    apiMock.gorevleriTopluGuncelle.mockResolvedValue([]);
    apiMock.etkinlikEkle.mockResolvedValue({});
    apiMock.etkinlikGuncelle.mockResolvedValue({});
    apiMock.etkinlikSil.mockResolvedValue(undefined);
    apiMock.hedefEkle.mockResolvedValue({});
    apiMock.hedefGuncelle.mockResolvedValue({});
    apiMock.hedefSil.mockResolvedValue(undefined);
    apiMock.onerileriOnayla.mockResolvedValue(undefined);
    apiMock.onerileriReddet.mockResolvedValue(undefined);
    apiMock.aktifCalismayiGetir.mockResolvedValue(null);
    apiMock.hatirlatmalariGetir.mockResolvedValue([]);
    apiMock.davetiKapat.mockResolvedValue(undefined);
    apiMock.takvimSohbetiniAc.mockResolvedValue({
      id: 88,
      ad: 'Takvim',
      proje_id: null,
      harness: 'claude',
      model: null,
      olusturuldu: 1700000000,
    });
    apiMock.mesajGonder.mockResolvedValue({ mesaj_id: 1, tur_id: 10 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('geniş ekranda varsayılan hafta, <740px ekranda varsayılan Gün (bugun) görünümünü açar', async () => {
    const { unmount } = sayfayiCiz('/takvim');
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-hafta')).toBeInTheDocument();
    });
    unmount();

    ekranGenisligiAyarla(390);
    sayfayiCiz('/takvim');
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-bugun')).toBeInTheDocument();
    });
  });

  it('URL içindeki geçersiz gorunum ve tarih değerlerini varsayılana döndürür', async () => {
    sayfayiCiz('/takvim?gorunum=gecersiz&tarih=2026-99-99');
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-hafta')).toBeInTheDocument();
    });
    expect(yakalanan.haftaProps?.tarih).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('sekme geçişleri ve tarih gezinmesi (hafta ±7, <580px ±3, ay ±1, gün ±1) doğru çalışır', async () => {
    const user = userEvent.setup();
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '14–20 Aralık' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Sonraki' }));
    await waitFor(() => {
      expect(yakalanan.haftaProps?.tarih).toBe('2026-12-23');
    });

    await user.click(screen.getByRole('tab', { name: 'Ay' }));
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-ay')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Aralık 2026' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Sonraki' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Ocak 2027' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'Gün' }));
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-bugun')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Önceki' }));
    expect(apiMock.takvimBugunuGetir).toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: 'Görevler' }));
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-gorevler')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'Hedefler' }));
    await waitFor(() => {
      expect(screen.getByTestId('gorunum-hedefler')).toBeInTheDocument();
    });
  });

  it('dar telefonda (<580px) Hafta görünümünde ileri düğmesi 3 gün kaydırır', async () => {
    const user = userEvent.setup();
    ekranGenisligiAyarla(390);
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-14');

    await waitFor(() => {
      expect(yakalanan.haftaProps?.tarih).toBe('2026-12-14');
    });

    await user.click(screen.getByRole('button', { name: 'Sonraki' }));
    await waitFor(() => {
      expect(yakalanan.haftaProps?.tarih).toBe('2026-12-17');
    });
  });

  it('düzenleyici kaydet/sil ve hızlı ekleme çağrılarını API ye bağlar', async () => {
    const user = userEvent.setup();
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(yakalanan.haftaProps).not.toBeNull();
    });

    act(() => {
      yakalanan.haftaProps!.eylemler.ogeAc({ tur: 'etkinlik', id: 'e1', tekrarGunu: '2026-12-16' });
    });
    expect(screen.getByTestId('oge-duzenleyici')).toBeInTheDocument();

    await act(async () => {
      await yakalanan.duzenleyiciProps!.onEtkinlikKaydet(
        'e1',
        { baslik: 'Ders' },
        { kapsam: 'bu', gun: '2026-12-16' },
      );
      await yakalanan.duzenleyiciProps!.onSil('etkinlik', 'e1', {
        kapsam: 'bu',
        gun: '2026-12-16',
      });
      await yakalanan.duzenleyiciProps!.onGorevKaydet(null, { baslik: 'Yeni görev' });
      await yakalanan.duzenleyiciProps!.onHedefKaydet('h1', { baslik: 'Güncel hedef' });
    });

    expect(apiMock.etkinlikGuncelle).toHaveBeenCalledWith(
      'e1',
      { baslik: 'Ders' },
      { kapsam: 'bu', gun: '2026-12-16' },
    );
    expect(apiMock.etkinlikSil).toHaveBeenCalledWith('e1', {
      kapsam: 'bu',
      gun: '2026-12-16',
    });
    expect(apiMock.gorevEkle).toHaveBeenCalledWith({ baslik: 'Yeni görev' });
    expect(apiMock.hedefGuncelle).toHaveBeenCalledWith('h1', { baslik: 'Güncel hedef' });

    await user.click(screen.getByRole('button', { name: 'Yeni ekle' }));
    expect(screen.getByTestId('hizli-ekle')).toBeInTheDocument();

    await act(async () => {
      await yakalanan.hizliEkleProps!.onGorevEkle({ baslik: 'Hızlı görev' });
    });
    expect(apiMock.gorevEkle).toHaveBeenCalledWith({ baslik: 'Hızlı görev' });

    act(() => {
      yakalanan.hizliEkleProps!.onAyrintili({ tur: 'gorev', gun: '2026-12-17', baslik: 'Detaylı' });
    });
    expect(screen.queryByTestId('hizli-ekle')).not.toBeInTheDocument();
    expect(yakalanan.duzenleyiciProps?.secim).toEqual({
      yeni: { tur: 'gorev', gun: '2026-12-17', baslik: 'Detaylı' },
    });
  });

  it('davet Planla asistan panelini açıp mesaj gönderir ve daveti kapatır; Kapat yalnızca daveti kapatır', async () => {
    sayfayiCiz('/takvim?gorunum=bugun&tarih=2026-12-16');

    await waitFor(() => {
      expect(yakalanan.bugunProps).not.toBeNull();
    });

    act(() => {
      yakalanan.bugunProps!.onDavetPlanla(ORNEK_DAVET);
    });

    await waitFor(() => {
      expect(apiMock.takvimSohbetiniAc).toHaveBeenCalled();
      expect(apiMock.mesajGonder).toHaveBeenCalledWith(88, ORNEK_DAVET.hedef_mesaj);
      expect(apiMock.davetiKapat).toHaveBeenCalledWith(ORNEK_DAVET.id);
    });

    apiMock.davetiKapat.mockClear();
    act(() => {
      yakalanan.bugunProps!.onDavetKapat(ORNEK_DAVET);
    });
    await waitFor(() => {
      expect(apiMock.davetiKapat).toHaveBeenCalledWith(ORNEK_DAVET.id);
    });
  });

  it('öneri çipi OneriPaneli ni açar ve Hepsini ekle onerileriOnayla([], true) çağırır', async () => {
    const user = userEvent.setup();
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    const cip = await screen.findByRole('button', { name: '2 öneri bekliyor' });
    await user.click(cip);

    expect(screen.getByRole('dialog', { name: 'Bekleyen öneriler' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hepsini ekle' }));

    expect(apiMock.onerileriOnayla).toHaveBeenCalledWith([], true);
  });

  it('Asistan varsayılan kapalıdır; açılınca 4 hazır çipi verir ve tur bitince takvimi yeniler', async () => {
    const user = userEvent.setup();
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(screen.getByTestId('gorunum-hafta')).toBeInTheDocument();
    });

    expect(screen.queryByTestId('yan-sohbet-paneli')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Takvim asistanı' }));
    await waitFor(() => {
      expect(screen.getByTestId('yan-sohbet-paneli')).toBeInTheDocument();
    });

    expect(yakalanan.sohbetProps?.sohbetId).toBe(88);
    expect(yakalanan.sohbetProps?.cipler).toEqual(TAKVIM_SOHBET_CIPLERI);

    const oncekiCagri = apiMock.takvimiGetir.mock.calls.length;
    act(() => {
      yakalanan.sohbetProps!.onTurDurumu(false);
    });

    await waitFor(() => {
      expect(apiMock.takvimiGetir.mock.calls.length).toBeGreaterThan(oncekiCagri);
    });
  });

  it('dar ekranda (<1100px) Asistan alttan açılan sayfa olarak açılır', async () => {
    const user = userEvent.setup();
    ekranGenisligiAyarla(900);
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(screen.getByTestId('gorunum-hafta')).toBeInTheDocument();
    });

    expect(screen.queryByRole('dialog', { name: 'Takvim asistanı' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Takvim asistanı' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Takvim asistanı' })).toBeInTheDocument();
    });
  });

  it('ac parametresi veri yüklendikten sonra düzenleyiciyi açar ve adresten silinir', async () => {
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16&ac=etkinlik:d4e5f6:2026-12-18');

    await waitFor(() => {
      expect(screen.getByTestId('oge-duzenleyici')).toBeInTheDocument();
    });

    expect(yakalanan.duzenleyiciProps?.secim).toEqual({
      tur: 'etkinlik',
      id: 'd4e5f6',
      tekrarGunu: '2026-12-18',
    });
    expect(yakalanan.sonSearch).not.toContain('ac=');
  });

  it('tanınmayan ac parametresi düzenleyiciyi açmadan sessizce silinir', async () => {
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16&ac=gecersiz:123');

    await waitFor(() => {
      expect(screen.getByTestId('gorunum-hafta')).toBeInTheDocument();
      expect(yakalanan.sonSearch).not.toContain('ac=');
    });

    expect(screen.queryByTestId('oge-duzenleyici')).not.toBeInTheDocument();
  });

  it('gorevTasi sonrası Geri al bildirimi gösterir ve Geri al eski değerleri geri yazar', async () => {
    const user = userEvent.setup();
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(yakalanan.haftaProps).not.toBeNull();
    });

    await act(async () => {
      await yakalanan.haftaProps!.eylemler.gorevTasi(
        'g-havuz',
        { gun: '2026-12-16', saat: '14:00' },
        'Bugün 14:00',
      );
    });

    expect(screen.getByText('Bugün 14:00')).toBeInTheDocument();
    const geriAlDugme = screen.getByRole('button', { name: 'Geri al' });
    await user.click(geriAlDugme);

    await waitFor(() => {
      expect(apiMock.gorevGuncelle).toHaveBeenLastCalledWith('g-havuz', {
        gun: null,
        saat: null,
      });
    });
  });

  it('sıkı görünüm düğmesi sikiGorunum prop unu değiştirir ve saat seçme modu uyarı gösterir', async () => {
    const user = userEvent.setup();
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(yakalanan.haftaProps?.sikiGorunum).toBe(false);
    });

    await user.click(screen.getByRole('button', { name: 'Saat aralığını değiştir' }));
    expect(yakalanan.haftaProps?.sikiGorunum).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Saat seç' }));
    expect(screen.getByText('Tez girişini yaz için boş bir saate dokun.')).toBeInTheDocument();
    expect(yakalanan.haftaProps?.yerlestirilecekGorevId).toBe('g-havuz');
  });

  it('yaklaşan sessiz olmayan hatırlatma varsa zil düğmesi uyarı işaretini taşır', async () => {
    apiMock.hatirlatmalariGetir.mockResolvedValue([ORNEK_HATIRLATMA]);
    sayfayiCiz('/takvim?gorunum=hafta&tarih=2026-12-16');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Hatırlatıcılar' })).toHaveClass('tk-zil--uyari');
    });
  });
});
