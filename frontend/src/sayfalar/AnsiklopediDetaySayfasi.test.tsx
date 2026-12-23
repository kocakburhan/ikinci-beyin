import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AnsiklopediDetaySayfasi from './AnsiklopediDetaySayfasi';

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

const SAYFA = {
  id: 'timar',
  tip: 'kavram',
  yol: 'wiki/kavramlar/timar.md',
  baslik: 'Tımar',
  ozet: 'Tımar düzeni özeti.',
  esanlamlar: [],
  durum: 'onayli',
  guncellendi: null,
  kaynak_sayisi: 1,
  frontmatter: {},
  govde: 'Tımar sistemi vergi gelirine dayanır.',
  baglantilar: [],
  geri_baglantilar: [],
  kaynaklar: [],
  zaman_olaylari: [],
};

function fetchKur() {
  return vi.fn((url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('/api/wiki/sayfa?')) return Promise.resolve(jsonYanit(SAYFA));
    if (u === '/api/wiki/var') return Promise.resolve(jsonYanit({ sayfalar: {} }));
    if (u === '/api/sohbetler?tur=genel') return Promise.resolve(jsonYanit([]));
    if (u === '/api/sohbetler' && init?.method === 'POST') {
      return Promise.resolve(
        jsonYanit({
          id: 11,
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
}

function sayfayiCiz() {
  return render(
    <MemoryRouter initialEntries={['/ansiklopedi/kavramlar/timar']}>
      <Routes>
        <Route path="/ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
        <Route path="/sohbet/:id" element={<div>Sohbet ekranı</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AnsiklopediDetaySayfasi "Sohbette sor"', () => {
  beforeEach(() => {
    localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('üst düğme madde özetiyle sohbet taslağı bırakır', async () => {
    vi.stubGlobal('fetch', fetchKur());
    const kullanici = userEvent.setup();
    sayfayiCiz();

    await screen.findByRole('heading', { name: 'Tımar' });
    await kullanici.click(screen.getByRole('button', { name: 'Sohbette sor' }));

    const diyalog = await screen.findByRole('dialog', { name: 'Sohbette sor' });
    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Sohbette sor' })).not.toBeInTheDocument();
    });
    expect(diyalog).toBeTruthy();
    expect(window.sessionStorage.getItem('sohbet-taslagi:11')).toBe(
      '> Tımar\n>\n> Tımar düzeni özeti.\nAnsiklopedi: Tımar\n',
    );
  });

  it('gövdedeki seçim yüzen düğmeyle alıntı taslağı bırakır', async () => {
    vi.stubGlobal('fetch', fetchKur());
    const kullanici = userEvent.setup();
    sayfayiCiz();

    const paragraf = await screen.findByText('Tımar sistemi vergi gelirine dayanır.');
    const metinDugumu = paragraf.firstChild!;
    const aralik = document.createRange();
    aralik.setStart(metinDugumu, 0);
    aralik.setEnd(metinDugumu, 12);
    const secim = window.getSelection()!;
    secim.removeAllRanges();
    secim.addRange(aralik);
    fireEvent(document, new Event('mouseup'));

    const dugmeler = await screen.findAllByRole('button', { name: 'Sohbette sor' });
    expect(dugmeler.length).toBeGreaterThanOrEqual(2);
    await kullanici.click(dugmeler[dugmeler.length - 1]);

    await screen.findByRole('dialog', { name: 'Sohbette sor' });
    await kullanici.click(screen.getByRole('button', { name: 'Yeni sohbet' }));

    await waitFor(() => {
      expect(window.sessionStorage.getItem('sohbet-taslagi:11')).toBe(
        '> Tımar sistem\nAnsiklopedi: Tımar\n',
      );
    });
  });
});
