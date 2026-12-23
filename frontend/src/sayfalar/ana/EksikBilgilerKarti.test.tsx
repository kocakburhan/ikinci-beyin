import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EksikBilgilerKarti } from './EksikBilgilerKarti';
import type { EksikBilgiOge } from './eksikBilgilerApi';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function oge(parca: Partial<EksikBilgiOge> & Pick<EksikBilgiOge, 'anahtar' | 'baslik'>): EksikBilgiOge {
  return {
    onem: 2,
    neden: 'Bu bilgi işine yarar.',
    sure: '10 saniye',
    proje_id: null,
    proje_adi: null,
    alanlar: [{ ad: 'tarih', etiket: 'Sınav tarihi', tur: 'tarih', zorunlu: true }],
    adres: null,
    ...parca,
  };
}

const SINAV = oge({
  anahtar: 'ders:1:sinav',
  baslik: 'Sınav tarihini yaz',
  onem: 1,
  neden: 'Sınav tarihini bilmeden kartlarını sınava göre sıralayamıyorum.',
  sure: '10 saniye',
});
const KAPSAM = oge({
  anahtar: 'ders:1:kapsam:vize:2026-11-02',
  baslik: 'Sınav kapsamını yaz',
  onem: 2,
  neden: 'Kapsamı bilmeden hangi kartların çalışılacağını seçemiyorum.',
  alanlar: [{ ad: 'kapsam', etiket: 'Kapsam', tur: 'uzun_metin', zorunlu: true }],
});
const HAFTALAR = oge({
  anahtar: 'ders:1:haftalar',
  baslik: 'Haftaları doldur',
  onem: 1,
  neden: 'Haftaları bilmeden dersin akışını göremiyorum.',
  alanlar: [],
  adres: '/projeler/ders-1/haftalar',
});

function liste(ogeler: EksikBilgiOge[]) {
  return {
    toplam: ogeler.length,
    onemli: ogeler.filter((o) => o.onem === 1).length,
    ogeler,
  };
}

interface Taklit {
  ogeler: EksikBilgiOge[];
  cihazAbone?: boolean;
  fetchMock: ReturnType<typeof vi.fn>;
}

function kurulum({ ogeler: baslangic, cihazAbone = true }: { ogeler: EksikBilgiOge[]; cihazAbone?: boolean }): Taklit {
  let ogeler = [...baslangic];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const yol = String(url);
    if (yol === '/api/eksik-bilgiler') {
      return Promise.resolve(jsonYanit(liste(ogeler)));
    }
    if (yol === '/api/bildirim/tercihler') {
      return Promise.resolve(jsonYanit({
        degisiklik: true, kaynak: true, tekrar: true, sinav: true, bilgi: true,
        israr: 'israrli', tekrar_saati: '19:00',
        cihaz_abone: cihazAbone, vapid_acik_anahtar: 'BA',
      }));
    }
    const eslesme = /^\/api\/eksik-bilgiler\/(.+)$/.exec(yol);
    if (eslesme && init?.method === 'POST') {
      const parca = decodeURIComponent(eslesme[1]);
      if (parca.endsWith('/ertele')) {
        ogeler = ogeler.filter((o) => o.anahtar !== parca.slice(0, -'/ertele'.length));
      } else if (parca.endsWith('/bilmiyorum')) {
        ogeler = ogeler.filter((o) => o.anahtar !== parca.slice(0, -'/bilmiyorum'.length));
      } else {
        ogeler = ogeler.filter((o) => o.anahtar !== parca);
      }
      return Promise.resolve(jsonYanit(liste(ogeler)));
    }
    if (yol === '/api/bildirim/abonelik') {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.reject(new Error(`Beklenmeyen istek: ${yol}`));
  });
  vi.stubGlobal('fetch', fetchMock);
  return { ogeler: baslangic, fetchMock };
}

function kartiAc(yol = '/', ozellikler: { onKaydedildi?: () => void } = {}) {
  return render(
    <MemoryRouter initialEntries={[yol]}>
      <EksikBilgilerKarti onKaydedildi={ozellikler.onKaydedildi} />
    </MemoryRouter>,
  );
}

describe('EksikBilgilerKarti', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('en önemli öğeyi açık gösterir, ötekileri kısa listede sunar ve sayıyı yazar', async () => {
    kurulum({ ogeler: [KAPSAM, SINAV] });
    kartiAc();

    expect(await screen.findByRole('heading', { name: 'Senden beklediklerim' })).toBeInTheDocument();
    expect(screen.getByText('2 bilgi kaldı')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sınav tarihini yaz' })).toBeInTheDocument();
    expect(screen.getByText(SINAV.neden)).toBeInTheDocument();
    expect(screen.getByText('10 saniye')).toBeInTheDocument();
    expect(screen.getByLabelText('Sınav tarihi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sınav kapsamını yaz' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
    // Önem 1 varken bölüm kapatılamaz.
    expect(screen.queryByRole('button', { name: 'Kapat' })).not.toBeInTheDocument();
  });

  it('kaydedince sıradaki öğe gelir ve civciv sevinir', async () => {
    const kullanici = userEvent.setup();
    const { fetchMock } = kurulum({ ogeler: [SINAV, KAPSAM] });
    const onKaydedildi = vi.fn();
    kartiAc('/', { onKaydedildi });

    const girdi = await screen.findByLabelText('Sınav tarihi');
    fireEvent.change(girdi, { target: { value: '2026-11-02' } });
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('heading', { name: 'Sınav kapsamını yaz' })).toBeInTheDocument();
    expect(onKaydedildi).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/eksik-bilgiler/${encodeURIComponent(SINAV.anahtar)}`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ degerler: { tarih: '2026-11-02' } }),
      }),
    );
    expect(screen.queryByRole('heading', { name: 'Sınav tarihini yaz' })).not.toBeInTheDocument();
    expect(screen.getByText('1 bilgi kaldı')).toBeInTheDocument();
    // Önem 1 kalmayınca bölüm kapatılabilir hâle gelir.
    expect(screen.getByRole('button', { name: 'Kapat' })).toBeInTheDocument();
  });

  it('"Sonra" erteler, "Bende yok" kalıcı gizler', async () => {
    const kullanici = userEvent.setup();
    const { fetchMock } = kurulum({ ogeler: [SINAV, KAPSAM] });
    kartiAc();

    await screen.findByRole('heading', { name: 'Sınav tarihini yaz' });
    await kullanici.click(screen.getByRole('button', { name: 'Sonra' }));
    expect(await screen.findByRole('heading', { name: 'Sınav kapsamını yaz' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/eksik-bilgiler/${encodeURIComponent(SINAV.anahtar)}/ertele`,
      expect.objectContaining({ method: 'POST' }),
    );

    await kullanici.click(screen.getByRole('button', { name: 'Bende yok' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Sınav kapsamını yaz' })).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/eksik-bilgiler/${encodeURIComponent(KAPSAM.anahtar)}/bilmiyorum`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(await screen.findByText(/Teşekkürler/)).toBeInTheDocument();
  });

  it('son öğe ertelenince "hepsi tamam" denmez', async () => {
    const kullanici = userEvent.setup();
    kurulum({ ogeler: [SINAV] });
    kartiAc();
    await kullanici.click(await screen.findByRole('button', { name: 'Sonra' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Senden beklediklerim' })).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/Teşekkürler/)).not.toBeInTheDocument();
  });

  it('alanları boş öğe adreste açılır; kısa listedeki öğe de adrese gider', async () => {
    const birinci = kurulum({ ogeler: [SINAV, HAFTALAR] });
    void birinci;
    const { unmount } = kartiAc();

    await screen.findByRole('heading', { name: 'Sınav tarihini yaz' });
    const satir = screen.getByRole('link', { name: 'Haftaları doldur' });
    expect(satir).toHaveAttribute('href', '/projeler/ders-1/haftalar');
    unmount();

    kurulum({ ogeler: [HAFTALAR] });
    kartiAc();
    // Açık öğe alanları boş olduğu için sayfa bağlantısı gösterir, Kaydet düğmesi yoktur.
    expect(await screen.findByRole('link', { name: 'Sayfayı aç' })).toHaveAttribute(
      'href', '/projeler/ders-1/haftalar',
    );
    expect(screen.queryByRole('button', { name: 'Kaydet' })).not.toBeInTheDocument();
  });

  it('/?bilgi=<anahtar> o öğeyi açar ve odaklar', async () => {
    kurulum({ ogeler: [SINAV, KAPSAM] });
    kartiAc(`/?bilgi=${encodeURIComponent(KAPSAM.anahtar)}`);

    const girdi = await screen.findByLabelText('Kapsam');
    expect(screen.getByRole('heading', { name: 'Sınav kapsamını yaz' })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(girdi));
  });

  it('hepsi bitince tek satırlık teşekkür görünür, sonra kaybolur', async () => {
    kurulum({ ogeler: [SINAV] });
    kartiAc();

    const girdi = await screen.findByLabelText('Sınav tarihi');
    fireEvent.change(girdi, { target: { value: '2026-11-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByText('Teşekkürler, hepsi tamam.')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Teşekkürler, hepsi tamam.')).not.toBeInTheDocument();
    }, { timeout: 6000 });
    expect(screen.queryByRole('heading', { name: 'Senden beklediklerim' })).not.toBeInTheDocument();
  }, 10_000);

  it('liste baştan boşsa teşekkür de bölüm de görünmez', async () => {
    kurulum({ ogeler: [] });
    kartiAc();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((tamam) => { setTimeout(tamam, 50); });
    expect(screen.queryByText('Teşekkürler, hepsi tamam.')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Senden beklediklerim' })).not.toBeInTheDocument();
  });

  it('seçim alanı seçenekleriyle görünür ve seçilince Kaydet açılır', async () => {
    const kullanici = userEvent.setup();
    kurulum({
      ogeler: [oge({
        anahtar: 'ders:1:bicim:vize:2026-11-02',
        baslik: 'Sınav biçimini yaz',
        alanlar: [{
          ad: 'bicim', etiket: 'Sınav biçimi', tur: 'secim',
          secenekler: ['klasik', 'test', 'karma'], zorunlu: true,
        }],
      })],
    });
    kartiAc();

    const secim = await screen.findByLabelText('Sınav biçimi');
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeDisabled();
    await kullanici.selectOptions(secim, 'test');
    expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
  });

  it('bildirimler bu cihazda kapalıysa "Bildirimleri aç" gösterir ve izni yalnızca dokununca ister', async () => {
    const kullanici = userEvent.setup();
    const abone = { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test' }), unsubscribe: vi.fn() };
    const subscribe = vi.fn().mockResolvedValue(abone);
    vi.stubGlobal('PushManager', function () {});
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', { requestPermission, permission: 'granted' });
    const onceki = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: { subscribe, getSubscription: vi.fn().mockResolvedValue(null) } }) },
    });
    const { fetchMock } = kurulum({ ogeler: [SINAV], cihazAbone: false });
    try {
      kartiAc();
      const dugme = await screen.findByRole('button', { name: 'Bildirimleri aç' });
      expect(requestPermission).not.toHaveBeenCalled();

      await kullanici.click(dugme);

      expect(await screen.findByText('Bu cihazda bildirimler açıldı.')).toBeInTheDocument();
      expect(requestPermission).toHaveBeenCalledOnce();
      expect(subscribe).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/bildirim/abonelik',
        expect.objectContaining({ method: 'POST' }),
      );
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: 'Bildirimleri aç' })).not.toBeInTheDocument();
      });
    } finally {
      if (onceki) Object.defineProperty(navigator, 'serviceWorker', onceki);
      else Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });

  it('bildirimler bu cihazda açıksa "Bildirimleri aç" öğesini göstermez', async () => {
    kurulum({ ogeler: [SINAV], cihazAbone: true });
    kartiAc();
    await screen.findByRole('heading', { name: 'Sınav tarihini yaz' });
    expect(screen.queryByRole('button', { name: 'Bildirimleri aç' })).not.toBeInTheDocument();
  });
});
