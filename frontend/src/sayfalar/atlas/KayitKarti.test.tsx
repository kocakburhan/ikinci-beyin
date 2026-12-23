import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AtlasKaydi, AtlasKonum, AtlasTarih } from '../../api/atlas';
import { KayitKarti } from './KayitKarti';

function tarihYap(bas: number, bit = bas, ek?: Partial<AtlasTarih>): AtlasTarih {
  return {
    edtf: String(Math.floor(bas)),
    gosterim: bas === bit ? String(Math.floor(bas)) : `${Math.floor(bas)}–${Math.floor(bit)}`,
    baslangic: bas,
    bitis: bit,
    yaklasik: false,
    belirsiz: false,
    ozgun: null,
    ...ek,
  };
}

function konumYap(ad: string, bas: number, bit: number, ek?: Partial<AtlasKonum>): AtlasKonum {
  return {
    sira: 0,
    ad,
    yer: null,
    koordinat: [39.65, 66.96],
    tarih: tarihYap(bas, bit),
    tur: 'savas-alani',
    kesinlik: 'kesin',
    yaricap_km: null,
    dayanak: [],
    ...ek,
  };
}

const BAGLI_KISI: AtlasKaydi = {
  id: 'sultan-sencer',
  tip: 'kisi',
  baslik: 'Sultan Sencer',
  ozet: 'Büyük Selçuklu hükümdarı.',
  yol: 'wiki/kisiler/sultan-sencer.md',
  tarih: tarihYap(1086, 1157),
  koordinat: null,
  konumlar: [],
  guzergah: [],
  baglantilar: ['katvan-savasi'],
  devletler: [],
  projeler: [],
  onem: 0.9,
  nufus: null,
};

const ORNEK_OLAY: AtlasKaydi = {
  id: 'katvan-savasi',
  tip: 'olay',
  baslik: 'Katvan Savaşı',
  ozet: 'Semerkant yakınlarında gerçekleşen büyük muharebe.',
  yol: 'wiki/olaylar/katvan-savasi.md',
  tarih: tarihYap(1141.68, 1141.68, {
    gosterim: '9 Eylül 1141',
    yaklasik: true,
    ozgun: '5 Safer 536',
  }),
  koordinat: null,
  konumlar: [
    konumYap('Semerkant', 1141.68, 1141.68, {
      sira: 0,
      tur: 'savas-alani',
      kesinlik: 'yaklasik',
      yaricap_km: 25,
      dayanak: ['https://islamansiklopedisi.org.tr/karahitaylar'],
    }),
    konumYap('Nişâbur', 1142, 1142, {
      sira: 1,
      tur: 'kusatma',
      kesinlik: 'bolge',
      dayanak: ['Eski yıl kaynağı'],
    }),
  ],
  guzergah: [],
  baglantilar: ['sultan-sencer', 'olmayan-id'],
  devletler: [],
  projeler: [],
  onem: 0.95,
  nufus: null,
};

describe('KayitKarti', () => {
  it('başlık, tip, tarih, yaklaşık işareti, özet, geçerli konum, ansiklopedi bağlantısı ve dayanağı gösterir', () => {
    render(
      <MemoryRouter>
        <KayitKarti
          kayit={ORNEK_OLAY}
          yil={1141}
          tumKayitlar={[ORNEK_OLAY, BAGLI_KISI]}
          onKapat={vi.fn()}
          onKayitSec={vi.fn()}
          onOdaklan={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Katvan Savaşı' })).toBeInTheDocument();
    expect(screen.getByText('Olay')).toBeInTheDocument();
    expect(screen.getByText('9 Eylül 1141')).toBeInTheDocument();
    expect(screen.getByText('Yaklaşık')).toBeInTheDocument();
    expect(screen.getByText('Kaynakta: 5 Safer 536')).toBeInTheDocument();
    expect(screen.getByText(ORNEK_OLAY.ozet)).toBeInTheDocument();

    // 1141'deki konum görünür, 1142'deki konum görünmez
    expect(screen.getByText('Semerkant')).toBeInTheDocument();
    expect(screen.getByText(/Yaklaşık konum \(~25 km\)/)).toBeInTheDocument();
    expect(screen.queryByText('Nişâbur')).not.toBeInTheDocument();

    // Ansiklopedide aç bağlantısı
    const ansiklopediBag = screen.getByRole('link', { name: /Ansiklopedide aç/i });
    expect(ansiklopediBag).toHaveAttribute('href', '/ansiklopedi/olaylar/katvan-savasi');

    // Dayanak listesi
    expect(screen.getByRole('heading', { name: 'Dayanak' })).toBeInTheDocument();
    const dayanakLink = screen.getByRole('link', {
      name: 'islamansiklopedisi.org.tr/karahitaylar',
    });
    expect(dayanakLink).toHaveAttribute('href', 'https://islamansiklopedisi.org.tr/karahitaylar');
    expect(screen.queryByText('Eski yıl kaynağı')).not.toBeInTheDocument();
  });

  it('yıl dışı konumları göstermez ve o yıl için konum yoksa bilgi satırı gösterir', () => {
    render(
      <MemoryRouter>
        <KayitKarti
          kayit={ORNEK_OLAY}
          yil={1145}
          tumKayitlar={[ORNEK_OLAY]}
          onKapat={vi.fn()}
          onKayitSec={vi.fn()}
          onOdaklan={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByText('Semerkant')).not.toBeInTheDocument();
    expect(screen.queryByText('Nişâbur')).not.toBeInTheDocument();
    expect(screen.getByText('1145 yılı için kayıtlı konum yok')).toBeInTheDocument();
  });

  it('bağlantılı kayıt tıklaması, kapatma ve haritada odaklan çağrılarını iletir', async () => {
    const kullanici = userEvent.setup();
    const onKapat = vi.fn();
    const onKayitSec = vi.fn();
    const onOdaklan = vi.fn();

    render(
      <MemoryRouter>
        <KayitKarti
          kayit={ORNEK_OLAY}
          yil={1141}
          tumKayitlar={[ORNEK_OLAY, BAGLI_KISI]}
          onKapat={onKapat}
          onKayitSec={onKayitSec}
          onOdaklan={onOdaklan}
        />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Sultan Sencer' }));
    expect(onKayitSec).toHaveBeenCalledWith('sultan-sencer');

    await kullanici.click(screen.getByRole('button', { name: 'Haritada odaklan' }));
    expect(onOdaklan).toHaveBeenCalledWith('katvan-savasi');

    await kullanici.click(screen.getByRole('button', { name: 'Kartı kapat' }));
    expect(onKapat).toHaveBeenCalledTimes(1);
  });

  it('kayıt bulunamazsa (null) kart kapanır', () => {
    const { container } = render(
      <MemoryRouter>
        <KayitKarti
          kayit={null}
          yil={1141}
          tumKayitlar={[ORNEK_OLAY]}
          onKapat={vi.fn()}
          onKayitSec={vi.fn()}
          onOdaklan={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(container.firstChild).toBeNull();
  });

  it('"Sohbette sor" yeni sohbete kayıt metni taslağı bırakır', async () => {
    window.sessionStorage.clear();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      const jsonYanit = (veri: unknown, durum = 200) =>
        new Response(JSON.stringify(veri), {
          status: durum,
          headers: { 'Content-Type': 'application/json' },
        });
      if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([]));
      if (url === '/api/sohbetler' && init?.method === 'POST') {
        return Promise.resolve(
          jsonYanit({
            id: 5,
            proje_id: null,
            ad: 'Yeni sohbet',
            harness: 'codex',
            harness_thread_id: null,
            son_etkinlik: 1700000000,
            model: null,
            effort: null,
            baglam_yuzde: null,
            harita: null,
            ozel: null,
          }, 201),
        );
      }
      return Promise.resolve(jsonYanit({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const kullanici = userEvent.setup();
      render(
        <MemoryRouter>
          <KayitKarti
            kayit={ORNEK_OLAY}
            yil={1141}
            tumKayitlar={[ORNEK_OLAY]}
            onKapat={vi.fn()}
            onKayitSec={vi.fn()}
            onOdaklan={vi.fn()}
          />
        </MemoryRouter>,
      );

      await kullanici.click(screen.getByRole('button', { name: 'Sohbette sor' }));
      const diyalog = await screen.findByRole('dialog', { name: 'Sohbette sor' });
      expect(diyalog).toBeInTheDocument();
      await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet' }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: 'Sohbette sor' })).not.toBeInTheDocument();
      });
      expect(window.sessionStorage.getItem('sohbet-taslagi:5')).toBe(
        '> Katvan Savaşı\n>\n> Semerkant yakınlarında gerçekleşen büyük muharebe.\n>\n> 9 Eylül 1141\nOlay · 9 Eylül 1141\n',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
