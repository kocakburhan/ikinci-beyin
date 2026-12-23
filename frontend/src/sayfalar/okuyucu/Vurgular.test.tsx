import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OkuyucuSayfasi from '../OkuyucuSayfasi';
import type { KaynakSayfasi, KaynakVurgusu } from './tipler';
import {
  metindeKonumBul,
  vurgulariSayfaSirala,
  vurgulariTemizle,
  vurgulariUygula,
} from './vurguKonum';

function jsonYanit(veri: unknown, durum = 200): Response {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

function okuyucuyuCiz(adres: string) {
  return render(
    <MemoryRouter initialEntries={[adres]}>
      <Routes>
        <Route path="/okuyucu/*" element={<OkuyucuSayfasi />} />
        <Route path="/kutuphane" element={<div>Kütüphane sayfası</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('vurguKonum yardımcıları', () => {
  it('önek ve sonek ile tekrar eden alıntılar arasında doğru yeri bulur', () => {
    const metin = 'Birinci bölümde tımar düzeni anlatılır. İkinci bölümde tımar düzeni değişir.';
    const ikinci = metindeKonumBul(metin, 'tımar düzeni', 'İkinci bölümde', 'değişir.');
    expect(ikinci).not.toBeNull();
    expect(metin.slice(ikinci!.bas, ikinci!.son)).toBe('tımar düzeni');
    expect(ikinci!.bas).toBeGreaterThan(30);
  });

  it('satır sonu ve çoklu boşluk farklarında alıntıyı eşleştirir', () => {
    const metin = 'Osmanlı   vergi\n\nsistemi klasik çağda gelişti.';
    const konum = metindeKonumBul(metin, 'Osmanlı vergi sistemi');
    expect(konum).not.toBeNull();
    expect(metin.slice(konum!.bas, konum!.son)).toContain('Osmanlı');
  });

  it('DOM üzerinde vurguları uygular, bulunamayanları ayırır ve temizler', () => {
    const kap = document.createElement('div');
    kap.innerHTML = '<p>Osmanlı <strong>tımar sistemi</strong> 16. yüzyılda dönüşür.</p>';
    document.body.appendChild(kap);

    const vurgular: KaynakVurgusu[] = [
      {
        id: 'v-111111',
        sayfa: 's. 45',
        renk: 'fistik',
        tarih: '2026-12-10',
        alinti: 'Osmanlı tımar sistemi',
        not_metni: 'Sınav notu',
        onek: null,
        sonek: null,
      },
      {
        id: 'v-222222',
        sayfa: 's. 45',
        renk: 'pembe',
        tarih: '2026-12-10',
        alinti: 'Bu cümle sayfada hiç yok',
        not_metni: null,
        onek: null,
        sonek: null,
      },
    ];

    const sonuc = vurgulariUygula(kap, vurgular);
    expect(sonuc.bulunanlar.has('v-111111')).toBe(true);
    expect(sonuc.bulunamayanlar.has('v-222222')).toBe(true);

    const isaretler = kap.querySelectorAll('mark[data-vurgu-id="v-111111"]');
    expect(isaretler.length).toBeGreaterThanOrEqual(2);
    expect(isaretler[0].className).toContain('ib-vurgu--fistik');
    expect(isaretler[0].className).toContain('ib-vurgu--notlu');

    vurgulariTemizle(kap);
    expect(kap.querySelectorAll('mark').length).toBe(0);
    expect(kap.textContent).toBe('Osmanlı tımar sistemi 16. yüzyılda dönüşür.');
    kap.remove();
  });

  it('vurguları sayfa sırasıyla sıralar ve sayfası eşleşmeyenleri sona koyar', () => {
    const sayfalar: KaynakSayfasi[] = [
      { indeks: 0, hamIsaret: 's. 10', tur: 'basili', etiket: 's. 10', kisaEtiket: 's. 10' },
      { indeks: 1, hamIsaret: 's. 45', tur: 'basili', etiket: 's. 45', kisaEtiket: 's. 45' },
    ];
    const vurgular: KaynakVurgusu[] = [
      { id: 'v-3', sayfa: 's. 99', renk: 'sari', tarih: '2026-12-10', alinti: 'Y', not_metni: null, onek: null, sonek: null },
      { id: 'v-2', sayfa: 's. 45', renk: 'pembe', tarih: '2026-12-10', alinti: 'B', not_metni: null, onek: null, sonek: null },
      { id: 'v-1', sayfa: 's. 10', renk: 'fistik', tarih: '2026-12-10', alinti: 'A', not_metni: null, onek: null, sonek: null },
    ];

    const sirali = vurgulariSayfaSirala(vurgular, sayfalar);
    expect(sirali.map((x) => x.vurgu.id)).toEqual(['v-1', 'v-2', 'v-3']);
    expect(sirali.map((x) => x.sayfaIndeks)).toEqual([0, 1, -1]);
  });
});

describe('KaynakOkuyucu vurgulama ve kenar notu akışı', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('seçimle vurgu ekler, kenar notu düzenler, onaylı siler ve Vurgular panelinden sayfaya gider', async () => {
    const kullanici = userEvent.setup();
    let sunucuVurgulari: KaynakVurgusu[] = [
      {
        id: 'v-mevcut',
        sayfa: 's. 46',
        renk: 'seftali',
        tarih: '2026-12-10',
        alinti: 'Kırk altıncı sayfa metni.',
        not_metni: 'İkinci sayfa notu',
        onek: null,
        sonek: null,
      },
      {
        id: 'v-kayip',
        sayfa: 's. 45',
        renk: 'sari',
        tarih: '2026-12-10',
        alinti: 'Metinde artık bulunmayan eski alıntı',
        not_metni: null,
        onek: null,
        sonek: null,
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const u = String(url);
      const method = (init?.method ?? 'GET').toUpperCase();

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
        return Promise.resolve(
          jsonYanit([
            { sira: 1, tur: 's', deger: '45', pdf_sayfa: 1 },
            { sira: 2, tur: 's', deger: '46', pdf_sayfa: 2 },
          ]),
        );
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/metin')) {
        return Promise.resolve(
          jsonYanit({
            citekey: 'inalcik1973',
            uretim: 'ocr',
            metin: '<!-- s. 45 -->\n\nTımar düzeni vergi gelirine dayanır.\n\n<!-- s. 46 -->\n\nKırk altıncı sayfa metni.',
          }),
        );
      }
      if (u === '/api/kaynaklar/inalcik1973/vurgular' && method === 'GET') {
        return Promise.resolve(jsonYanit(sunucuVurgulari));
      }
      if (u === '/api/kaynaklar/inalcik1973/vurgular' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const yeni: KaynakVurgusu = {
          id: 'v-yeni01',
          sayfa: body.sayfa ?? null,
          renk: body.renk ?? 'pembe',
          tarih: '2026-12-10',
          alinti: body.alinti,
          not_metni: body.not_metni ?? null,
          onek: body.onek ?? null,
          sonek: body.sonek ?? null,
        };
        sunucuVurgulari = [...sunucuVurgulari, yeni];
        return Promise.resolve(jsonYanit(yeni, 201));
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/vurgular/') && method === 'PATCH') {
        const id = u.split('/').pop()!;
        const body = JSON.parse(String(init?.body ?? '{}'));
        sunucuVurgulari = sunucuVurgulari.map((v) =>
          v.id === id
            ? {
                ...v,
                renk: body.renk ?? v.renk,
                not_metni: 'not_metni' in body ? body.not_metni : v.not_metni,
              }
            : v,
        );
        const guncel = sunucuVurgulari.find((v) => v.id === id)!;
        return Promise.resolve(jsonYanit(guncel));
      }
      if (u.startsWith('/api/kaynaklar/inalcik1973/vurgular/') && method === 'DELETE') {
        const id = u.split('/').pop()!;
        sunucuVurgulari = sunucuVurgulari.filter((v) => v.id !== id);
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(jsonYanit({}, 404));
    });

    okuyucuyuCiz('/okuyucu/kaynak/inalcik1973');

    await waitFor(() => {
      expect(screen.getByText('Tımar düzeni vergi gelirine dayanır.')).toBeInTheDocument();
    });

    // Vurgular panelini aç ve eşleşmeyen vurguda "Yeri bulunamadı" etiketini doğrula.
    const vurgularPaneli = screen.getByRole('region', { name: 'Vurgular' });
    await kullanici.click(within(vurgularPaneli).getByRole('button', { name: 'Göster' }));
    expect(within(vurgularPaneli).getByText('Yeri bulunamadı')).toBeInTheDocument();
    expect(within(vurgularPaneli).getByText(/İkinci sayfa notu/)).toBeInTheDocument();

    // 1. sayfada metin seçimi simüle et.
    const paragraf = screen.getByText('Tımar düzeni vergi gelirine dayanır.');
    const metinDugumu = paragraf.firstChild!;
    const aralik = document.createRange();
    aralik.setStart(metinDugumu, 0);
    aralik.setEnd(metinDugumu, 12); // "Tımar düzeni"
    const secim = window.getSelection()!;
    secim.removeAllRanges();
    secim.addRange(aralik);
    fireEvent(document, new Event('mouseup'));

    const cubuk = await screen.findByRole('toolbar', { name: 'Vurgulama araç çubuğu' });
    await kullanici.click(within(cubuk).getByRole('button', { name: 'Fıstık vurgula' }));

    await waitFor(() => {
      const mark = document.querySelector('mark[data-vurgu-id="v-yeni01"]');
      expect(mark).not.toBeNull();
      expect(mark?.textContent).toBe('Tımar düzeni');
      expect(mark?.className).toContain('ib-vurgu--fistik');
    });

    // Yeni vurguya tıkla, rengini değiştir ve not ekle.
    const mark = document.querySelector<HTMLElement>('mark[data-vurgu-id="v-yeni01"]')!;
    await kullanici.click(mark);

    const diyalog = await screen.findByRole('dialog', { name: 'Vurgu ve kenar notu' });
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Şeftali' }));
    const notAlani = within(diyalog).getByLabelText('Kenar notu');
    await kullanici.type(notAlani, 'Vize için önemli');
    await kullanici.click(within(diyalog).getByRole('button', { name: 'Notu kaydet' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      const guncelMark = document.querySelector('mark[data-vurgu-id="v-yeni01"]');
      expect(guncelMark?.className).toContain('ib-vurgu--seftali');
      expect(guncelMark?.className).toContain('ib-vurgu--notlu');
    });
    expect(screen.getAllByText('Vize için önemli').length).toBeGreaterThan(0);

    // Tekrar aç ve onaylı silme yap.
    const guncelMark = document.querySelector<HTMLElement>('mark[data-vurgu-id="v-yeni01"]')!;
    await kullanici.click(guncelMark);
    const silDiyalog = await screen.findByRole('dialog', { name: 'Vurgu ve kenar notu' });
    await kullanici.click(within(silDiyalog).getByRole('button', { name: 'Vurguyu sil' }));
    const onay = within(silDiyalog).getByRole('alertdialog', { name: 'Vurgu silme onayı' });
    await kullanici.click(within(onay).getByRole('button', { name: 'Evet, sil' }));

    await waitFor(() => {
      expect(document.querySelector('mark[data-vurgu-id="v-yeni01"]')).toBeNull();
    });
  });
});
