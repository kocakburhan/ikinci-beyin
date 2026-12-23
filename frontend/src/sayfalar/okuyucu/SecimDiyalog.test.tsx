import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OkuyucuSayfasi from '../OkuyucuSayfasi';
import type { KaynakVurgusu } from './tipler';

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function okuyucuyuCiz() {
  return render(
    <MemoryRouter initialEntries={['/okuyucu/kaynak/inalcik1973']}>
      <Routes>
        <Route path="/okuyucu/*" element={<OkuyucuSayfasi />} />
        <Route path="/kutuphane" element={<div>Kütüphane sayfası</div>} />
        <Route path="/sohbet/:id" element={<div>Sohbet ekranı</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

type EkIsleyici = (url: string, init?: RequestInit) => Promise<Response> | null;

function temelFetch(extra: EkIsleyici) {
  return vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    const ek = extra(u, init);
    if (ek) return ek;

    if (u === '/api/kaynaklar/inalcik1973') {
      return Promise.resolve(
        jsonYanit({
          citekey: 'inalcik1973',
          durum: 'hazir',
          tur: 'kitap',
          kunye: { baslik: 'Osmanlı İmparatorluğu', yazarlar: ['İnalcık, Halil'], yil: 1973 },
          isleme: 'tamamlandi',
          alanlar: [],
        }),
      );
    }
    if (u === '/api/kaynaklar/inalcik1973/sayfalar') {
      return Promise.resolve(jsonYanit([{ sira: 1, tur: 's', deger: '45', pdf_sayfa: 1 }]));
    }
    if (u.startsWith('/api/kaynaklar/inalcik1973/metin')) {
      return Promise.resolve(
        jsonYanit({
          citekey: 'inalcik1973',
          uretim: 'ocr',
          metin: '<!-- s. 45 -->\n\nTımar düzeni vergi gelirine dayanır.',
        }),
      );
    }
    if (u === '/api/kaynaklar/inalcik1973/vurgular' && (init?.method ?? 'GET') === 'GET') {
      return Promise.resolve(jsonYanit([]));
    }
    if (u.startsWith('/api/kaynaklar/inalcik1973/okuma-konumu')) {
      return Promise.resolve(jsonYanit({ sayfa: null }));
    }
    return Promise.resolve(jsonYanit({}, 404));
  });
}

async function secimYap() {
  await waitFor(() => {
    expect(screen.getByText('Tımar düzeni vergi gelirine dayanır.')).toBeInTheDocument();
  });
  const paragraf = screen.getByText('Tımar düzeni vergi gelirine dayanır.');
  const metinDugumu = paragraf.firstChild!;
  const aralik = document.createRange();
  aralik.setStart(metinDugumu, 0);
  aralik.setEnd(metinDugumu, 12);
  const secim = window.getSelection()!;
  secim.removeAllRanges();
  secim.addRange(aralik);
  fireEvent(document, new Event('mouseup'));
  return screen.findByRole('toolbar', { name: 'Vurgulama araç çubuğu' });
}

const PROJELER = [
  {
    id: 'ders-1',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 100,
    guncellendi: 100,
  },
  {
    id: 'yazim-1',
    ad: 'Tımar tezi',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 100,
    guncellendi: 100,
  },
];

describe('Okuyucu seçiminden kart, kanıt ve sohbet', () => {
  beforeEach(() => {
    localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('Karta çevir diyaloğu soruyu elle alır, cevap alıntıyla doludur ve kartı kaynak atfıyla gönderir', async () => {
    const kullanici = userEvent.setup();
    let kartGovdesi: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      temelFetch((url, init) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(PROJELER));
        if (url === '/api/dersler/ders-1/haftalar') {
          return Promise.resolve(
            jsonYanit({
              surum: 'abc1234',
              sinavlar: [],
              bu_hafta: null,
              haftalar: [
                {
                  hafta: 1,
                  konu: 'Tımar',
                  kaynaklar: [],
                  konular: [
                    { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md', durum: 'bilinmiyor' },
                  ],
                  kart: { toplam: 0, calisilan: 0 },
                  durum: 'bilinmiyor',
                },
              ],
            }),
          );
        }
        if (url === '/api/kartlar/ders-1' && init?.method === 'POST') {
          kartGovdesi = JSON.parse(String(init.body ?? '{}'));
          return Promise.resolve(jsonYanit({ id: 'kart-1' }, 201));
        }
        return null;
      }),
    );

    okuyucuyuCiz();
    const cubuk = await secimYap();
    await kullanici.click(within(cubuk).getByRole('button', { name: 'Karta çevir' }));

    const diyalog = await screen.findByRole('dialog', { name: 'Karta çevir' });
    expect(within(diyalog).getByLabelText('Cevap')).toHaveValue('Tımar düzeni');

    await kullanici.type(within(diyalog).getByLabelText('Soru'), 'Tımar düzeni neye dayanır?');
    await kullanici.selectOptions(within(diyalog).getByLabelText('Ders'), 'ders-1');
    await waitFor(() => {
      expect(within(diyalog).getByRole('option', { name: 'Tımar' })).toBeInTheDocument();
    });
    await kullanici.selectOptions(within(diyalog).getByLabelText('Konu (isteğe bağlı)'), 'timar');
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Kartı ekle' }));

    await waitFor(() => {
      expect(kartGovdesi).toEqual({
        soru: 'Tımar düzeni neye dayanır?',
        cevap: 'Tımar düzeni',
        konu_id: 'timar',
        kaynak: '[@inalcik1973, s. 45]',
      });
    });
    expect(await screen.findByText('Kart eklendi.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Karta çevir' })).not.toBeInTheDocument();
  });

  it('Yazıma kanıt ekle önce vurgu oluşturur, sonra kanıtı o vurguyla gönderir', async () => {
    const kullanici = userEvent.setup();
    let kanitGovdesi: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      temelFetch((url, init) => {
        if (url === '/api/projeler') return Promise.resolve(jsonYanit(PROJELER));
        if (url === '/api/kaynaklar/inalcik1973/vurgular' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body ?? '{}'));
          const yeni: KaynakVurgusu = {
            id: 'v-kanit01',
            sayfa: body.sayfa ?? null,
            renk: body.renk ?? 'sari',
            tarih: '2026-12-22',
            alinti: body.alinti,
            not_metni: body.not_metni ?? null,
            onek: body.onek ?? null,
            sonek: body.sonek ?? null,
          };
          return Promise.resolve(jsonYanit(yeni, 201));
        }
        if (url === '/api/projeler/yazim-1/yazim/kanitlar' && init?.method === 'POST') {
          kanitGovdesi = JSON.parse(String(init.body ?? '{}'));
          return Promise.resolve(jsonYanit({ zaten_var: false }, 201));
        }
        return null;
      }),
    );

    okuyucuyuCiz();
    const cubuk = await secimYap();
    await kullanici.click(within(cubuk).getByRole('button', { name: 'Yazıma kanıt ekle' }));

    const diyalog = await screen.findByRole('dialog', { name: 'Yazıma kanıt ekle' });
    await kullanici.selectOptions(within(diyalog).getByLabelText('Yazım projesi'), 'yazim-1');
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Kanıtı ekle' }));

    await waitFor(() => {
      expect(kanitGovdesi).toEqual({ citekey: 'inalcik1973', vurgu_id: 'v-kanit01' });
    });
    expect(await screen.findByText('Kanıt yazıma eklendi.')).toBeInTheDocument();
  });

  it('Sohbette sor yeni sohbete alıntı taslağı bırakır ve sohbete gider', async () => {
    const kullanici = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      temelFetch((url, init) => {
        if (url === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([]));
        if (url === '/api/sohbetler' && init?.method === 'POST') {
          return Promise.resolve(
            jsonYanit({
              id: 42,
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
        return null;
      }),
    );

    okuyucuyuCiz();
    const cubuk = await secimYap();
    await kullanici.click(within(cubuk).getByRole('button', { name: 'Sohbette sor' }));

    const diyalog = await screen.findByRole('dialog', { name: 'Sohbette sor' });
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Yeni sohbet' }));

    expect(await screen.findByText('Sohbet ekranı')).toBeInTheDocument();
    expect(window.sessionStorage.getItem('sohbet-taslagi:42')).toBe(
      '> Tımar düzeni\nKaynak: Osmanlı İmparatorluğu · s. 45\n',
    );
  });
});
