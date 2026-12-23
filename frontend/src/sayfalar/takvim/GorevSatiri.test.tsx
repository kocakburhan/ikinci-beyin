import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  Proje,
  TakvimAyarlari,
  TakvimGorevi,
  TakvimHedefi,
} from '../../api';
import { GorevSatiri } from './GorevSatiri';
import type { TakvimEylemleri } from './tipler';

const BUGUN = '2026-12-10';

const AYARLAR: TakvimAyarlari = {
  gunluk_sinir_dk: 360,
  sabah_ozeti: true,
  sabah_saati: '08:30',
  aksam_notu: true,
  aksam_saati: '21:00',
  etkinlik_hatirlat_dk: 15,
  sessiz_baslangic: '23:00',
  sessiz_bitis: '08:00',
  haftalik_davet: true,
  haftalik_davet_saati: '19:00',
  aylik_davet: true,
  sinav_daveti: true,
  calisma_baslangic: '09:00',
  calisma_bitis: '21:00',
};

const PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1000,
    guncellendi: 1000,
  },
];

function eylemlerUret(): TakvimEylemleri {
  return {
    ogeAc: vi.fn(),
    yeniOge: vi.fn(),
    gorevGuncelle: vi.fn(async () => {}),
    gorevTamamla: vi.fn(async () => {}),
    hedefGuncelle: vi.fn(async () => {}),
    calismaBaslat: vi.fn(async () => {}),
    oneriOnayla: vi.fn(async () => {}),
    oneriReddet: vi.fn(async () => {}),
    tarihSec: vi.fn(),
    gorevTasi: vi.fn(async () => true),
    planOnerisiAl: vi.fn(async () => null),
    planUygula: vi.fn(async () => true),
    yerlestirmeBaslat: vi.fn(),
  };
}

function ornekGorev(ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id: '0f1e2d',
    baslik: 'Mohaç bölümünü oku',
    aciklama: 'İnalcık s. 100-140.',
    adimlar: [
      { metin: 'İlk 20 sayfa', tamam: true },
      { metin: 'İkinci 20 sayfa', tamam: true },
      { metin: 'Not çıkar', tamam: false },
      { metin: 'Özetle', tamam: false },
      { metin: 'Kart ekle', tamam: false },
    ],
    durum: 'acik',
    gun: '2026-12-10',
    saat: '14:00',
    sure: 90,
    son_gun: null,
    tamamlandi: null,
    proje: 'osmanli-tarihi-2',
    hedef: null,
    yazan: 'kullanici',
    oneri: false,
    oneri_gun: null,
    oneri_saat: null,
    calisilan_dk: 35,
    ...ek,
  };
}

function ornekHedef(ek: Partial<TakvimHedefi> = {}): TakvimHedefi {
  return {
    id: 'h1',
    baslik: 'Vize konuları',
    aciklama: '',
    donem: 'hafta',
    baslangic: '2026-12-07',
    bitis: '2026-12-13',
    olcu: 'gorev',
    hedef_deger: 6,
    ilerleme: 3,
    oran: 0.5,
    proje: null,
    durum: 'acik',
    yazan: 'kullanici',
    oneri: false,
    ...ek,
  };
}

describe('GorevSatiri', () => {
  it('alanları gösterir, işaretleme, odaklan, ayrıntı ve satıra dokunma eylemlerini çağırır', () => {
    const eylemler = eylemlerUret();
    const { container } = render(
      <GorevSatiri
        gorev={ornekGorev()}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
      />,
    );

    expect(container.firstChild).toHaveClass('line', 'row', 'tk-gorev');
    expect(
      (container.firstChild as HTMLElement).style.getPropertyValue('--c'),
    ).toBe('var(--tk-ton-mor)');
    expect(screen.getByText('Mohaç bölümünü oku')).toBeInTheDocument();
    expect(screen.getByText('Bugün')).toBeInTheDocument();
    expect(screen.getByText('14:00')).toBeInTheDocument();
    expect(screen.getByText('1 sa 30 dk')).toBeInTheDocument();
    expect(screen.getByText('2/5')).toBeInTheDocument();
    expect(screen.getByText('Çalışılan 35 dk')).toBeInTheDocument();
    expect(screen.getByText('Osmanlı Tarihi II')).toBeInTheDocument();
    expect(screen.queryByText('Sen')).toBeNull();

    const onayKutusu = screen.getByRole('checkbox');
    expect(onayKutusu).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(onayKutusu);
    expect(eylemler.gorevTamamla).toHaveBeenCalledWith('0f1e2d', true);
    expect(eylemler.ogeAc).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Odaklan' }));
    expect(eylemler.calismaBaslat).toHaveBeenCalledWith('0f1e2d');
    expect(eylemler.ogeAc).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Ayrıntılar' }));
    expect(eylemler.ogeAc).toHaveBeenCalledWith({ tur: 'gorev', id: '0f1e2d' });

    fireEvent.click(screen.getByText('Mohaç bölümünü oku'));
    expect(eylemler.ogeAc).toHaveBeenCalledTimes(2);
  });

  it('gün görünümünde saati ayrı sütunda gösterir, günü meta satırına yazmaz', () => {
    const { container } = render(
      <GorevSatiri
        gorev={ornekGorev({ hatirlat: 'kapali' })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemlerUret()}
        ayarlar={AYARLAR}
        gunluk
      />,
    );

    const saat = container.querySelector('time');
    expect(saat).toHaveTextContent('14:00');
    expect(screen.queryByText('Bugün')).toBeNull();
    expect(screen.getByText('Osmanlı Tarihi II')).toBeInTheDocument();
    expect(screen.getByText('1 sa 30 dk')).toBeInTheDocument();
  });

  it('tamamlanan görevde geri alma ve üstü çizili sınıfı uygular', () => {
    const eylemler = eylemlerUret();
    const { container } = render(
      <GorevSatiri
        gorev={ornekGorev({ durum: 'tamam', yazan: 'karma' })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
      />,
    );

    expect(container.firstChild).toHaveClass('takvim-gorev--tamam');
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('Mohaç bölümünü oku')).toHaveClass('strike');
    expect(screen.getByText('Karma')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Odaklan' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(eylemler.gorevTamamla).toHaveBeenCalledWith('0f1e2d', false);
  });

  it('öneri görevde Ekle ve İstemiyorum düğmelerini çalıştırır', () => {
    const eylemler = eylemlerUret();
    const { container } = render(
      <GorevSatiri
        gorev={ornekGorev({ id: '3c4d5e', oneri: true, yazan: 'ai' })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
      />,
    );

    expect(container.firstChild).toHaveClass('takvim-gorev--oneri');
    expect(screen.getByText('YZ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Odaklan' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '✓ Ekle' }));
    expect(eylemler.oneriOnayla).toHaveBeenCalledWith([{ tur: 'gorev', id: '3c4d5e' }]);

    fireEvent.click(screen.getByRole('button', { name: '✕ İstemiyorum' }));
    expect(eylemler.oneriReddet).toHaveBeenCalledWith([{ tur: 'gorev', id: '3c4d5e' }]);
  });

  it('taşıma önerisini metin ve ✓/✕ düğmeleriyle gösterir', () => {
    const eylemler = eylemlerUret();
    render(
      <GorevSatiri
        gorev={ornekGorev({
          id: '7a7a7a',
          oneri_gun: '2026-12-15', // 2026-12-10 Perşembe -> 2026-12-15 Salı
          oneri_saat: '14:00',
        })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
      />,
    );

    expect(screen.getByText("Salı 14:00'e taşınsın mı?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Taşıma önerisini onayla' }));
    expect(eylemler.oneriOnayla).toHaveBeenCalledWith([{ tur: 'gorev', id: '7a7a7a' }]);

    fireEvent.click(screen.getByRole('button', { name: 'Taşıma önerisini reddet' }));
    expect(eylemler.oneriReddet).toHaveBeenCalledWith([{ tur: 'gorev', id: '7a7a7a' }]);
  });

  it('gecikmiş görevde Bugüne al ve Yarına taşı gorevTasi çağrısı yapar', () => {
    const eylemler = eylemlerUret();
    render(
      <GorevSatiri
        gorev={ornekGorev({ gun: '2026-12-08' })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
        gecikmis
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Bugüne al' }));
    expect(eylemler.gorevTasi).toHaveBeenCalledWith('0f1e2d', {
      gun: '2026-12-10',
      saat: '14:00',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Yarına taşı' }));
    expect(eylemler.gorevTasi).toHaveBeenCalledWith('0f1e2d', {
      gun: '2026-12-11',
      saat: '14:00',
    });
  });

  it('tarihsiz görevde Planla düğmesi yerlestirmeBaslat çağırır, hatırlatma göstermez', () => {
    const eylemler = eylemlerUret();
    render(
      <GorevSatiri
        gorev={ornekGorev({
          gun: null,
          saat: null,
          hatirlat: 30,
        })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
      />,
    );

    expect(screen.getByText('Tarihsiz')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Odaklan' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Hatırlatma açık' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Planla' }));
    expect(eylemler.yerlestirmeBaslat).toHaveBeenCalledWith('0f1e2d');
  });

  it('hatırlatma varsa zil simgesi gösterir; kapalıysa veya varsayılan kapalıysa göstermez', () => {
    const { rerender } = render(
      <GorevSatiri
        gorev={ornekGorev({ hatirlat: 30 })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemlerUret()}
        ayarlar={AYARLAR}
      />,
    );
    expect(screen.getByRole('img', { name: 'Hatırlatma açık' })).toBeInTheDocument();

    rerender(
      <GorevSatiri
        gorev={ornekGorev({ hatirlat: 'kapali' })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemlerUret()}
        ayarlar={AYARLAR}
      />,
    );
    expect(screen.queryByRole('img', { name: 'Hatırlatma açık' })).toBeNull();

    rerender(
      <GorevSatiri
        gorev={ornekGorev({ hatirlat: null })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemlerUret()}
        ayarlar={{ ...AYARLAR, etkinlik_hatirlat_dk: null }}
      />,
    );
    expect(screen.queryByRole('img', { name: 'Hatırlatma açık' })).toBeNull();

    rerender(
      <GorevSatiri
        gorev={ornekGorev({ hatirlat: null })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemlerUret()}
        ayarlar={AYARLAR}
      />,
    );
    expect(screen.getByRole('img', { name: 'Hatırlatma açık' })).toBeInTheDocument();
  });

  it('hedef bağlantısını gösterir ve hedefi açar', () => {
    const eylemler = eylemlerUret();
    const hedef = ornekHedef();
    render(
      <GorevSatiri
        gorev={ornekGorev({ hedef: hedef.id })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
        hedefler={[hedef]}
      />,
    );

    const baglanti = screen.getByRole('button', { name: 'Hedefi aç: Vize konuları' });
    expect(baglanti).toHaveTextContent('Vize konuları');
    fireEvent.click(baglanti);
    expect(eylemler.ogeAc).toHaveBeenCalledWith({ tur: 'hedef', id: 'h1' });
    expect(eylemler.ogeAc).toHaveBeenCalledTimes(1);
  });

  it('bağlı görev listesinde hedef bağlantısını gizleyebilir', () => {
    const eylemler = eylemlerUret();
    render(
      <GorevSatiri
        gorev={ornekGorev({ hedef: 'h1' })}
        bugun={BUGUN}
        projeler={PROJELER}
        eylemler={eylemler}
        ayarlar={AYARLAR}
        hedefler={[ornekHedef()]}
        hedefGoster={false}
      />,
    );

    expect(screen.queryByRole('button', { name: /Hedefi aç/ })).toBeNull();
  });
});
