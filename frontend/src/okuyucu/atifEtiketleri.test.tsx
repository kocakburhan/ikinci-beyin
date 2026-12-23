import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as kaynaklarApi from '../api/kaynaklar';
import type { KaynakGorunumu } from '../api/kaynaklar';
import { MarkdownGoster } from './MarkdownGoster';
import {
  _atifEtiketleriOnbelleginiSifirla,
  kaynaktanAtifEtiketi,
} from './useAtifEtiketleri';

function kaynakUret(
  citekey: string,
  kunye: Partial<KaynakGorunumu['kunye']> = {},
): KaynakGorunumu {
  return {
    citekey,
    durum: 'hazir',
    tur: 'kitap',
    kunye: {
      baslik: '',
      tur: 'kitap',
      ...kunye,
    },
    isleme: null,
    alanlar: [],
    is: null,
  };
}

function KonumGoster() {
  const konum = useLocation();
  return <div data-testid="aktif-konum">{`${konum.pathname}${konum.search}`}</div>;
}

describe('kaynaktanAtifEtiketi', () => {
  it('ilk yazar soyadı + yıl, yalnız soyadı, kısa başlık (+ yıl) ve varsayılan "Kaynak" kuralını uygular', () => {
    expect(
      kaynaktanAtifEtiketi(
        kaynakUret('inalcik1973', {
          yazarlar: ['Halil İnalcık', 'Donald Quataert'],
          yil: 1973,
          baslik: 'The Ottoman Empire',
        }),
      ),
    ).toBe('İnalcık 1973');

    expect(
      kaynaktanAtifEtiketi(
        kaynakUret('barkan1980', {
          yazarlar: ['Barkan, Ömer Lütfi'],
          yil: 1980,
          baslik: 'Türkiye’de Toprak Meselesi',
        }),
      ),
    ).toBe('Barkan 1980');

    expect(
      kaynaktanAtifEtiketi(
        kaynakUret('yilYok', {
          yazarlar: ['Mehmet Fuad Köprülü'],
          yil: null,
          baslik: 'Osmanlı Devleti’nin Kuruluşu',
        }),
      ),
    ).toBe('Köprülü');

    expect(
      kaynaktanAtifEtiketi(
        kaynakUret('dersNotu2024', {
          yazarlar: [],
          yil: 2024,
          baslik: 'Mohaç Ders Notları',
        }),
      ),
    ).toBe('Mohaç Ders Notları (2024)');

    expect(
      kaynaktanAtifEtiketi(
        kaynakUret('uzunBaslik', {
          yazarlar: [],
          yil: null,
          baslik: 'Osmanlı İmparatorluğu Klasik Çağ İktisat ve Tımar Düzeni Ders Notları',
        }),
      ),
    ).toBe('Osmanlı İmparatorluğu Klasik Çağ…');

    expect(
      kaynaktanAtifEtiketi(
        kaynakUret('anonimtarihsiz', {
          yazarlar: [],
          yil: null,
          baslik: '   ',
        }),
      ),
    ).toBe('Kaynak');
  });
});

describe('MarkdownGoster varsayılan atıf etiketleri ve gezinme', () => {
  beforeEach(() => {
    _atifEtiketleriOnbelleginiSifirla();
  });

  afterEach(() => {
    _atifEtiketleriOnbelleginiSifirla();
    vi.restoreAllMocks();
  });

  it('kaynakları bir kez yükler, önbelleğe alır ve bilinmeyen kimlikte asla ham citekey göstermez', async () => {
    const kaynakSpy = vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([
      kaynakUret('inalcik1973', {
        yazarlar: ['Halil İnalcık'],
        yil: 1973,
        baslik: 'The Ottoman Empire',
      }),
      kaynakUret('dersNotu', {
        yazarlar: [],
        yil: 2024,
        baslik: 'Hafta 4 Slayt',
      }),
    ]);

    const { unmount } = render(
      <MarkdownGoster metin="Bkz. [@inalcik1973, s. 45] ve [@dersNotu] ve [@anonimtarihsiz]." />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'İnalcık 1973, s. 45' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Hafta 4 Slayt (2024)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kaynak' })).toBeInTheDocument();
    expect(screen.queryByText(/anonimtarihsiz/)).not.toBeInTheDocument();
    expect(kaynakSpy).toHaveBeenCalledTimes(1);

    unmount();

    // İkinci render önbelleği kullanmalı, yeniden ağ isteği atmamalı
    render(<MarkdownGoster metin="Tekrar [@inalcik1973]." />);
    expect(screen.getByRole('button', { name: 'İnalcık 1973' })).toBeInTheDocument();
    expect(kaynakSpy).toHaveBeenCalledTimes(1);
  });

  it('kaynak yükleme başarısız olduğunda çökmeden "Kaynak" gösterir', async () => {
    const kaynakSpy = vi
      .spyOn(kaynaklarApi, 'kaynaklariGetir')
      .mockRejectedValue(new Error('Ağ hatası'));

    render(<MarkdownGoster metin="Deneme [@anonimtarihsiz, s. 12]." />);

    await waitFor(() => {
      expect(kaynakSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('button', { name: 'Kaynak, s. 12' })).toBeInTheDocument();
    expect(screen.queryByText(/anonimtarihsiz/)).not.toBeInTheDocument();
  });

  it('atıfsız metinde, yalnız [@genel] varken veya kod içindeki atıflarda istek atmaz', () => {
    const kaynakSpy = vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([]);

    render(
      <MarkdownGoster
        metin={[
          'Düz paragraf metni.',
          'Genel bilgi [@genel].',
          'Kod içinde: `[@inalcik1973, s. 45]`',
          '',
          '```markdown',
          '[@barkan1980]',
          '```',
        ].join('\n')}
      />,
    );

    expect(kaynakSpy).not.toHaveBeenCalled();
  });

  it('dışarıdan atifEtiketi verildiğinde onu kullanır ve kütüphane isteği atmaz', () => {
    const kaynakSpy = vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([]);

    render(
      <MarkdownGoster
        metin="Özel etiket [@inalcik1973, s. 10]."
        atifEtiketi={() => 'Özel İnalcık'}
      />,
    );

    expect(screen.getByRole('button', { name: 'Özel İnalcık, s. 10' })).toBeInTheDocument();
    expect(kaynakSpy).not.toHaveBeenCalled();
  });

  it('özel blok içindeki atıfları da algılayıp okunaklı etiketle gösterir', async () => {
    vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([
      kaynakUret('inalcik1980', {
        yazarlar: ['Halil İnalcık'],
        yil: 1980,
        baslik: 'Military and Fiscal Transformation',
      }),
    ]);

    const md = [
      ':::neden-sonuc{baslik="Dönüşüm"}',
      'nedenler:',
      '  - Nakit ihtiyacı [@inalcik1980, s. 283]',
      'olay: İltizam',
      ':::',
    ].join('\n');

    render(<MarkdownGoster metin={md} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'İnalcık 1980, s. 283' })).toBeInTheDocument();
    });
  });

  it('Router içinde onAtif verilmediğinde çipe dokununca /okuyucu/kaynak/:citekey açılır', async () => {
    const kullanici = userEvent.setup();
    vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([
      kaynakUret('inalcik1973', {
        yazarlar: ['Halil İnalcık'],
        yil: 1973,
        baslik: 'The Ottoman Empire',
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/sohbet/1']}>
        <Routes>
          <Route
            path="/sohbet/:id"
            element={
              <>
                <MarkdownGoster metin="Bkz. [@inalcik1973] ve [@inalcik1973, s. 45]." />
                <KonumGoster />
              </>
            }
          />
          <Route path="/okuyucu/kaynak/:citekey" element={<KonumGoster />} />
        </Routes>
      </MemoryRouter>,
    );

    const sadeCip = await screen.findByRole('button', { name: 'İnalcık 1973' });
    await kullanici.click(sadeCip);
    expect(screen.getByTestId('aktif-konum')).toHaveTextContent('/okuyucu/kaynak/inalcik1973');
  });

  it('Router içinde konum içeren çipe dokununca sayfa parametresiyle okuyucuyu açar', async () => {
    const kullanici = userEvent.setup();
    vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([
      kaynakUret('inalcik1973', {
        yazarlar: ['Halil İnalcık'],
        yil: 1973,
        baslik: 'The Ottoman Empire',
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/sohbet/1']}>
        <Routes>
          <Route
            path="/sohbet/:id"
            element={<MarkdownGoster metin="Bkz. [@inalcik1973, s. 45]." />}
          />
          <Route path="/okuyucu/kaynak/:citekey" element={<KonumGoster />} />
        </Routes>
      </MemoryRouter>,
    );

    const sayfaliCip = await screen.findByRole('button', { name: 'İnalcık 1973, s. 45' });
    await kullanici.click(sayfaliCip);
    expect(screen.getByTestId('aktif-konum')).toHaveTextContent(
      '/okuyucu/kaynak/inalcik1973?sayfa=45',
    );
  });

  it('Router içinde onAtif verildiğinde özel geri çağrı çalışır ve yönlendirme yapılmaz', async () => {
    const kullanici = userEvent.setup();
    const onAtif = vi.fn();
    vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/sohbet/1']}>
        <MarkdownGoster metin="Bkz. [@inalcik1973]." onAtif={onAtif} />
        <KonumGoster />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Kaynak' }));
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'inalcik1973', konum: undefined });
    expect(screen.getByTestId('aktif-konum')).toHaveTextContent('/sohbet/1');
  });

  it('Router dışında render edildiğinde ve çipe dokunulduğunda çökmez', async () => {
    const kullanici = userEvent.setup();
    vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([]);

    render(<MarkdownGoster metin="Bkz. [@inalcik1973]." />);
    const cip = screen.getByRole('button', { name: 'Kaynak' });
    await kullanici.click(cip);
    expect(cip).toBeInTheDocument();
  });
});
