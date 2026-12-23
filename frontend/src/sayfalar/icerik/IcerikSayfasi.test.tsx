import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import IcerikSayfasi from '../IcerikSayfasi';
import type { TaslakAyrinti } from './api';
import { kopyalanacakMetin, yayinParcalari } from './Onizleme';

const KOK = '/api/projeler/tarih/icerik';
const YOL = '/projeler/tarih/icerik';
const ornek: TaslakAyrinti = {
  id: 'timar.md',
  baslik: 'Tımar düzeni',
  platform: 'instagram',
  bicim: 'karusel',
  dogrulama: 'bekliyor',
  yayin_durumu: 'taslak',
  yayin_tarihi: '2026-12-10',
  govde: 'Tımar [@arsiv, s. 3].\n---\nİkinci slayt.',
  kaynaklar: '- Arşiv defteri',
  dogrulama_notlari: '',
  is: null,
};

function ac(adres: string) {
  return render(
    <MemoryRouter initialEntries={[adres]}>
      <Routes><Route path={YOL.replace('tarih', ':id')} element={<IcerikSayfasi />} /></Routes>
    </MemoryRouter>,
  );
}

function yanit(veri: unknown) {
  return new Response(JSON.stringify(veri), { headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('İçerik serisi', () => {
  it('taslak yokken ve filtre seçili değilken yol gösterici metni gösterir ve Sohbette başla yeni proje sohbeti açar', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === KOK) return yanit({ ad: 'Tarih serisi' });
      if (url === KOK + '/takvim') return yanit([]);
      return yanit({ taslaklar: [], okunamayan: 0 });
    }));
    ac(YOL);
    expect(
      await screen.findByText('Bu seride henüz taslak yok. Proje sohbetinde ilk içeriğini birlikte hazırlayabilirsiniz.'),
    ).toBeInTheDocument();
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementationOnce(async () => yanit({ id: 42, ad: 'İlk içerik' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sohbette başla' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/projeler/tarih/sohbetler', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ ad: 'İlk içerik', harness: 'codex' }),
    })));
  });

  it('doğrulamada eksiği bulunan taslakta şaşırmış maskotu gösterir', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === KOK) return yanit({ ad: 'Tarih serisi' });
      return yanit({ ...ornek, dogrulama: 'eksik' });
    }));
    const { container } = ac(YOL + '?taslak=timar.md');
    expect(await screen.findByText('Eksik var')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="sasirmis"]')).toBeInTheDocument();
  });

  it('filtreyi sunucuya gönderir, takvim listesinden taslağa geçer ve seri belgelerini gösterir', async () => {
    const istekler = vi.fn(async (girdi: string) => {
      if (girdi === KOK) return yanit({ ad: 'Tarih serisi', alan: 'Konu planı', uslup: 'Sade anlatım', kararlar: 'Bir görsel.' });
      if (girdi === KOK + '/takvim') return yanit([ornek]);
      if (girdi === KOK + '/taslaklar/timar.md') return yanit(ornek);
      return yanit({ taslaklar: girdi.includes('platform=x') ? [] : [ornek], okunamayan: 0 });
    });
    vi.stubGlobal('fetch', istekler);
    const { container } = ac(YOL);
    const pano = await screen.findByRole('region', { name: 'Taslaklar' });
    expect(await within(pano).findByRole('link', { name: /Tımar düzeni/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'x' } });
    expect(await screen.findByText('Bu seçimlere uyan taslak yok.')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="uyuyor"]')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Yayın durumu'), { target: { value: 'hazir' } });
    await waitFor(() => expect(istekler).toHaveBeenCalledWith(
      KOK + '/taslaklar?platform=x&durum=hazir', expect.anything(),
    ));
    expect(screen.getByText('Seri planı')).toBeInTheDocument();
    expect(screen.getByText('Üslup profili')).toBeInTheDocument();
    expect(screen.getByText('Karar defteri')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Ay' })).toHaveAttribute('aria-pressed', 'true');
    const oncekiAy = screen.getByRole('button', { name: 'Önceki ay' });
    const ayBasligi = screen.getByRole('heading', { level: 3 }).textContent;
    fireEvent.click(oncekiAy);
    expect(screen.getByRole('heading', { level: 3 }).textContent).not.toBe(ayBasligi);
    fireEvent.click(screen.getByRole('button', { name: 'Liste' }));
    fireEvent.click(screen.getByRole('link', { name: /Tımar düzeni.*10 Aralık 2026/ }));
    expect(await screen.findByRole('heading', { name: 'Tımar düzeni' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kaynak, s. 3/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Slayt 2' })).toBeInTheDocument();
  });

  it('doğrulama tamamlanınca yayın bilgisi kaydedilir ve kaynakçalı metin kopyalanır', async () => {
    let guncel = ornek;
    let istekSayisi = 0;
    const dogrulama = { id: 7, durum: 'calisiyor', ilerleme: 35, ilerleme_metni: 'İddialar kaynaklarla karşılaştırılıyor', hata_mesaji: null } as const;
    const istekler = vi.fn(async (girdi: string, secenekler: RequestInit) => {
      if (girdi === KOK) return yanit({ ad: 'Tarih serisi' });
      if (girdi.endsWith('/dogrula')) return yanit({ is_id: 7 });
      if (girdi === '/api/isler/7') {
        istekSayisi += 1;
        if (istekSayisi === 1) return yanit(dogrulama);
        guncel = {
          ...guncel,
          dogrulama: 'tamam',
          dogrulama_notlari: 'Arşivden doğrulandı.',
          is: { ...dogrulama, durum: 'bitti', ilerleme: 100 },
        };
        return yanit(guncel.is);
      }
      if (secenekler.method === 'PATCH') {
        guncel = { ...guncel, ...JSON.parse(String(secenekler.body)) };
      }
      return yanit(guncel);
    });
    vi.stubGlobal('fetch', istekler);
    const kopyala = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: kopyala } }));
    const { container } = ac(YOL + '?taslak=timar.md');
    const durum = await screen.findByLabelText('Yayın durumu');
    fireEvent.change(durum, { target: { value: 'yayinlandi' } });
    const kaydet = screen.getByRole('button', { name: 'Kaydet' });
    expect(kaydet).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Doğrula' }));
    await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('value', '35'));
    expect(screen.getByText('Doğrulanıyor')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="okuyor"]')).toBeInTheDocument();
    expect(await screen.findByText('Arşivden doğrulandı.', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('Doğrulandı')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('[data-hal="alkis"]')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Yayın tarihi'), { target: { value: '2026-12-12' } });
    fireEvent.click(kaydet);
    expect(await screen.findByText('Yayın bilgisi kaydedildi.')).toBeInTheDocument();
    expect(istekler).toHaveBeenCalledWith(KOK + '/taslaklar/timar.md', expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ yayin_durumu: 'yayinlandi', yayin_tarihi: '2026-12-12' }),
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Metni kopyala' }));
    expect(await screen.findByText('Metin kopyalandı.')).toBeInTheDocument();
    expect(kopyala).toHaveBeenCalledWith('Tımar.\n\n---\n\nİkinci slayt.\n\n## Kaynaklar\n\n- Arşiv defteri');
  });

  it('karusel ayıracını kod içinde korur ve X dizisini gönderilere böler', () => {
    expect(yayinParcalari({ ...ornek, govde: 'İlk\n```md\n---\n```\n---\nSon' }))
      .toEqual(['İlk\n```md\n---\n```', 'Son']);
    const flood = { ...ornek, bicim: 'flood', platform: 'x', govde: '## Gönderi 1\nKanca\n\n2/2 Son [@arsiv]' } as const;
    const parcalar = yayinParcalari(flood);
    expect(parcalar).toEqual(['Kanca', 'Son']);
    expect(kopyalanacakMetin(flood, parcalar)).toContain('## Kaynaklar');
    const liste = { ...flood, govde: '## Taslak\n\n1. Kanca soru? [@arsiv] 1/2\n\n2. Son gönderi. 2/2' } as const;
    expect(yayinParcalari(liste)).toEqual(['Kanca soru? 1/2', 'Son gönderi. 2/2']);
  });
});
