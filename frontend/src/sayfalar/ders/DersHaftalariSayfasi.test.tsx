import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DersHaftalariSayfasi from './DersHaftalariSayfasi';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const DERS_PROJESI = {
  id: 'osmanli-tarihi-2',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 1700000000,
  guncellendi: 1700000000,
};

function haftaVerisi(konu: string) {
  return {
    surum: 'v1',
    sinavlar: [{ tur: 'vize', tarih: '2026-12-20', bicim: 'klasik', kapsam: '1-3. haftalar' }],
    bu_hafta: 1,
    haftalar: [
      {
        hafta: 1,
        konu,
        kaynaklar: [{ citekey: 'inalcik1973', baslik: 'Klasik Çağ' }],
        konular: [
          { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md', durum: 'zayif' },
        ],
        kart: { toplam: 12, calisilan: 5 },
        durum: 'zayif',
      },
    ],
  };
}

function renderSayfa() {
  return render(
    <MemoryRouter initialEntries={['/projeler/osmanli-tarihi-2/haftalar']}>
      <Routes>
        <Route path="/projeler/:id/haftalar" element={<DersHaftalariSayfasi />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DersHaftalariSayfasi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hafta listesini sınav kapsamı, kaynak ve konu bağlantılarıyla gösterir', async () => {
    const veri = haftaVerisi('Kuruluş ve tımar');
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/dersler/osmanli-tarihi-2/haftalar') return Promise.resolve(jsonYanit(veri));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    renderSayfa();

    expect(await screen.findByText('Kapsam: 1-3. haftalar')).toBeInTheDocument();
    expect(screen.getByText('Kuruluş ve tımar')).toBeInTheDocument();
    expect(screen.getByText('Bu hafta')).toBeInTheDocument();
    expect(screen.getAllByText('Zayıf').length).toBeGreaterThanOrEqual(2);

    expect(screen.getByRole('link', { name: 'Klasik Çağ' })).toHaveAttribute(
      'href',
      '/okuyucu/kaynak/inalcik1973',
    );
    expect(screen.getByRole('link', { name: 'Tımar' })).toHaveAttribute(
      'href',
      '/ansiklopedi/kavramlar/timar',
    );
    expect(screen.getByText(/12 kart/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bu haftayı çalış' })).toHaveAttribute(
      'href',
      '/tekrar?proje=osmanli-tarihi-2&hafta=1',
    );
  });

  it('boş durumda hızlı girişle her satırı bir hafta olarak kaydeder', async () => {
    let guncel: Record<string, unknown> = {
      surum: 'v1',
      sinavlar: [],
      bu_hafta: null,
      haftalar: [],
    };
    const putGovdeleri: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/dersler/osmanli-tarihi-2/haftalar' && init?.method === 'PUT') {
          const govde = JSON.parse(String(init.body)) as Record<string, unknown>;
          putGovdeleri.push(govde);
          const haftalar = govde.haftalar as Array<{ hafta: number; konu: string }>;
          guncel = {
            surum: 'v2',
            sinavlar: [],
            bu_hafta: null,
            haftalar: haftalar.map((h) => ({
              ...h,
              kaynaklar: [],
              konular: [],
              kart: { toplam: 0, calisilan: 0 },
              durum: 'bilinmiyor',
            })),
          };
          return Promise.resolve(jsonYanit({}));
        }
        if (url === '/api/dersler/osmanli-tarihi-2/haftalar') return Promise.resolve(jsonYanit(guncel));
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    renderSayfa();

    expect(
      await screen.findByText(/Haftaları eklersen bu dersteki kartları/),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Haftaları hızlıca ekle/), {
      target: { value: 'Kuruluş dönemi\nTımar sistemi' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Haftaları ekle' }));

    await waitFor(() => expect(putGovdeleri).toHaveLength(1));
    expect(putGovdeleri[0]).toEqual({
      surum: 'v1',
      haftalar: [
        { hafta: 1, konu: 'Kuruluş dönemi', kaynaklar: [], konular: [] },
        { hafta: 2, konu: 'Tımar sistemi', kaynaklar: [], konular: [] },
      ],
    });
    expect(await screen.findByText('Kuruluş dönemi')).toBeInTheDocument();
  });

  it('düzenlemede konu yazar, kaynak ve ansiklopedi maddesi seçer, hafta ekler', async () => {
    const duzenlenecek = {
      surum: 'v1',
      sinavlar: [],
      bu_hafta: null,
      haftalar: [
        {
          hafta: 1,
          konu: 'Eski konu',
          kaynaklar: [] as never[],
          konular: [] as never[],
          kart: { toplam: 0, calisilan: 0 },
          durum: 'bilinmiyor',
        },
      ],
    };
    const putGovdeleri: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((urlRaw: string, init?: RequestInit) => {
        const url = new URL(urlRaw, 'http://localhost');
        if (url.pathname === '/api/projeler/osmanli-tarihi-2') {
          return Promise.resolve(jsonYanit(DERS_PROJESI));
        }
        if (url.pathname === '/api/dersler/osmanli-tarihi-2/haftalar' && init?.method === 'PUT') {
          putGovdeleri.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return Promise.resolve(jsonYanit({}));
        }
        if (url.pathname === '/api/dersler/osmanli-tarihi-2/haftalar') {
          return Promise.resolve(jsonYanit(duzenlenecek));
        }
        if (url.pathname === '/api/kaynaklar') {
          return Promise.resolve(
            jsonYanit([
              {
                citekey: 'inalcik1973',
                durum: 'hazir',
                tur: 'kitap',
                kunye: { baslik: 'Klasik Çağ', tur: 'kitap' },
                isleme: null,
                alanlar: [],
                is: null,
              },
            ]),
          );
        }
        if (url.pathname === '/api/wiki') {
          return Promise.resolve(
            jsonYanit({
              sayfalar: [
                {
                  id: 'timar',
                  tip: 'kavram',
                  yol: 'wiki/kavramlar/timar.md',
                  baslik: 'Tımar',
                  ozet: '',
                  esanlamlar: [],
                  durum: null,
                  guncellendi: null,
                  kaynak_sayisi: 0,
                },
              ],
              sonraki_once: null,
            }),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${urlRaw}`));
      }),
    );

    renderSayfa();
    fireEvent.click(await screen.findByRole('button', { name: 'Haftaları düzenle' }));

    fireEvent.change(screen.getByLabelText('Konu'), { target: { value: 'Yeni konu' } });

    fireEvent.change(screen.getByLabelText('1. hafta için kaynak ara'), {
      target: { value: 'inalcık' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Klasik Çağ' }));

    fireEvent.change(screen.getByLabelText('1. hafta için ansiklopedi maddesi ara'), {
      target: { value: 'tımar' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tımar' }));

    fireEvent.click(screen.getByRole('button', { name: 'Hafta ekle' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => expect(putGovdeleri).toHaveLength(1));
    expect(putGovdeleri[0]).toEqual({
      surum: 'v1',
      haftalar: [
        { hafta: 1, konu: 'Yeni konu', kaynaklar: ['inalcik1973'], konular: ['timar'] },
        { hafta: 2, konu: '', kaynaklar: [], konular: [] },
      ],
    });
  });

  it('409 ders_degismis yanıtında güncel dersi alır ve yazılanları korur', async () => {
    let getSayisi = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url === '/api/projeler/osmanli-tarihi-2') return Promise.resolve(jsonYanit(DERS_PROJESI));
        if (url === '/api/dersler/osmanli-tarihi-2/haftalar' && init?.method === 'PUT') {
          return Promise.resolve(
            jsonYanit({ hata: 'ders_degismis', mesaj: 'Ders değişti.' }, 409),
          );
        }
        if (url === '/api/dersler/osmanli-tarihi-2/haftalar') {
          getSayisi += 1;
          return Promise.resolve(
            jsonYanit(haftaVerisi(getSayisi === 1 ? 'İlk konu' : 'Sunucudaki konu')),
          );
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    renderSayfa();
    fireEvent.click(await screen.findByRole('button', { name: 'Haftaları düzenle' }));
    fireEvent.change(screen.getByLabelText('Konu'), { target: { value: 'Benim konum' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByText(/Yazdıkların duruyor/)).toBeInTheDocument();
    expect(screen.getByLabelText('Konu')).toHaveValue('Benim konum');
    expect(getSayisi).toBeGreaterThanOrEqual(2);
  });

  it('ders olmayan projede haftalar ekranını göstermez', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/api/projeler/osmanli-tarihi-2') {
          return Promise.resolve(jsonYanit({ ...DERS_PROJESI, tur: 'yazim' }));
        }
        return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
      }),
    );

    renderSayfa();

    expect(
      await screen.findByText('Haftalar yalnızca ders projelerinde kullanılır'),
    ).toBeInTheDocument();
  });
});
