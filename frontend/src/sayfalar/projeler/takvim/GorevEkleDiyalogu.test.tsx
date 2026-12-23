import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimAyarlari, TakvimGorunumu } from '../../../api';
import { GorevEkleDiyalogu } from './GorevEkleDiyalogu';

function json(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

const PROJELER: Proje[] = [
  {
    id: 'osmanli',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'ipek',
    ad: 'İpek Yolu Araştırması',
    tur: 'arastirma',
    arsivli: false,
    olusturuldu: 2,
    guncellendi: 2,
  },
  {
    id: 'arsiv',
    ad: 'Arşivli Proje',
    tur: 'genel',
    arsivli: true,
    olusturuldu: 3,
    guncellendi: 3,
  },
];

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

function bosGorunum(): TakvimGorunumu {
  const bugun = new Date().toISOString().slice(0, 10);
  return {
    baslangic: bugun,
    bitis: bugun,
    bugun,
    etkinlikler: [],
    gorevler: [],
    hedefler: [],
    kendiliginden: [],
    gunler: [],
    oneri_sayisi: 0,
    uyarilar: [],
  };
}

describe('GorevEkleDiyalogu', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('proje önceden seçili gelir ve kaydedince POST gövdesinde projeyi gönderir', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.startsWith('/api/takvim?') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(json(bosGorunum()));
      }
      if (url === '/api/takvim/ayarlar' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(json(AYARLAR));
      }
      if (url === '/api/takvim/gorevler' && init?.method === 'POST') {
        const govde = JSON.parse(String(init.body));
        return Promise.resolve(
          json(
            {
              id: 'yeni1',
              baslik: govde.baslik,
              aciklama: '',
              adimlar: [],
              durum: 'acik',
              gun: govde.gun ?? null,
              saat: govde.saat ?? null,
              sure: null,
              son_gun: null,
              tamamlandi: null,
              proje: govde.proje ?? null,
              hedef: null,
              yazan: 'kullanici',
              oneri: false,
              oneri_gun: null,
              oneri_saat: null,
              calisilan_dk: 0,
            },
            201,
          ),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const kullanici = userEvent.setup();
    const onKapat = vi.fn();
    render(
      <GorevEkleDiyalogu projeId="osmanli" projeler={PROJELER} onKapat={onKapat} />,
    );

    expect(await screen.findByRole('heading', { name: 'Yeni görev' })).toBeInTheDocument();
    const projeSecimi = screen.getByLabelText('Proje') as HTMLSelectElement;
    expect(projeSecimi.value).toBe('osmanli');
    expect(Array.from(projeSecimi.options).map((secenek) => secenek.value)).toEqual([
      '',
      'osmanli',
      'ipek',
    ]);

    await kullanici.type(screen.getByLabelText('Başlık'), 'Vize notlarını tamamla');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(onKapat).toHaveBeenCalled());
    const postCagrisi = fetchMock.mock.calls.find(
      ([url, init]) => url === '/api/takvim/gorevler' && init?.method === 'POST',
    );
    expect(postCagrisi).toBeDefined();
    const govde = JSON.parse(String(postCagrisi?.[1]?.body));
    expect(govde).toMatchObject({ baslik: 'Vize notlarını tamamla', proje: 'osmanli' });
  });
});
