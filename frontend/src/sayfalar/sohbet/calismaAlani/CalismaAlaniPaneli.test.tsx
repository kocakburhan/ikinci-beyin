import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mesaj, SohbetGorseli } from '../../../api';
import * as kaynaklarApi from '../../../api/kaynaklar';
import type { KaynakGorunumu } from '../../../api/kaynaklar';
import { _atifEtiketleriOnbelleginiSifirla } from '../../../okuyucu/useAtifEtiketleri';
import { CalismaAlaniPaneli } from './CalismaAlaniPaneli';

function kaynakUret(
  citekey: string,
  baslik: string,
  yazar: string,
  yil: number,
): KaynakGorunumu {
  return {
    citekey,
    durum: 'hazir',
    tur: 'kitap',
    kunye: { baslik, tur: 'kitap', yazarlar: [yazar], yil },
    isleme: null,
    alanlar: [],
    is: null,
  };
}

const GORSEL: SohbetGorseli = {
  id: 31,
  ad: 'kroki.webp',
  kutuphane: null,
  alim_id: null,
  adres: '/api/sohbet-gorselleri/31',
};

const DEGISIKLIK = {
  commit: 'a'.repeat(40),
  diff: '',
  durum: 'bekliyor' as const,
  dosyalar: [
    {
      yol: 'wiki/kavramlar/timar.md',
      ekleme: 4,
      silme: 1,
      yeni: false,
      yeni_sayfa: false,
      baslik: 'Tımar',
    },
  ],
};

const MESAJLAR: Mesaj[] = [
  {
    id: 1,
    sohbet_id: 7,
    rol: 'kullanici',
    icerik: [
      'Bu belgeye bak.',
      '',
      'Ek: rumeli-defterleri.pdf (kaynak: rumeli-defterleri)',
      'Ek: taslak.pdf',
    ].join('\n'),
    ek_veriler: {},
    zaman: 1700000000,
    gorseller: [GORSEL],
  },
  {
    id: 2,
    sohbet_id: 7,
    rol: 'asistan',
    icerik: 'İki atıf: [@inalcik1973, s. 45] ve [@barkan1980].',
    ek_veriler: { degisiklik: DEGISIKLIK },
    zaman: 1700000010,
  },
];

function paneliAc(
  ozellikler: Partial<ComponentProps<typeof CalismaAlaniPaneli>> = {},
) {
  const onMesajaGit = ozellikler.onMesajaGit ?? vi.fn();
  const onKapat = ozellikler.onKapat ?? vi.fn();
  const sonuc = render(
    <MemoryRouter>
      <CalismaAlaniPaneli
        mesajlar={ozellikler.mesajlar ?? MESAJLAR}
        dahaEskiVar={ozellikler.dahaEskiVar ?? false}
        onMesajaGit={onMesajaGit}
        onKapat={onKapat}
      />
    </MemoryRouter>,
  );
  return { ...sonuc, onMesajaGit, onKapat };
}

describe('CalismaAlaniPaneli', () => {
  beforeEach(() => {
    _atifEtiketleriOnbelleginiSifirla();
    vi.spyOn(kaynaklarApi, 'kaynaklariGetir').mockResolvedValue([
      kaynakUret('inalcik1973', 'The Ottoman Empire', 'Halil İnalcık', 1973),
      kaynakUret('barkan1980', 'Türkiye’de Toprak Meselesi', 'Ömer Lütfi Barkan', 1980),
      kaynakUret('rumeli-defterleri', 'Rumeli Defterleri', 'Anonim', 1500),
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    _atifEtiketleriOnbelleginiSifirla();
  });

  it('bölüm başlıklarını, sayıları, özetleri ve bağlantıları gösterir', async () => {
    paneliAc();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Çalışma alanı' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Kaynaklar · 3' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Eklenen dosyalar' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Görseller' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Değişiklikler' }),
    ).toBeInTheDocument();

    expect(await screen.findByText('İnalcık 1973')).toBeInTheDocument();
    expect(screen.getByText('Barkan 1980')).toBeInTheDocument();
    expect(screen.getByText('Anonim 1500')).toBeInTheDocument();

    expect(screen.getByText('Değişiklik kartı · 1 sayfa')).toBeInTheDocument();
    expect(screen.getByText('Onayını bekliyor')).toBeInTheDocument();
    expect(screen.getByText('Tımar')).toBeInTheDocument();

    const kutuphaneBaglantisi = screen.getByRole('link', {
      name: 'rumeli-defterleri.pdf',
    });
    expect(kutuphaneBaglantisi).toHaveAttribute(
      'href',
      '/kutuphane?kaynak=rumeli-defterleri',
    );
    expect(screen.getByText('taslak.pdf')).toBeInTheDocument();

    expect(screen.getByRole('img', { name: 'kroki.webp' })).toHaveAttribute(
      'src',
      '/api/sohbet-gorselleri/31',
    );
    expect(screen.queryByRole('button', { name: 'Onayla' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Geri al' })).not.toBeInTheDocument();
  });

  it('Kaynağı aç adresini konuma göre kurar ve Mesaja git ilk geçişe gider', async () => {
    const { onMesajaGit } = paneliAc();
    await screen.findByText('İnalcık 1973');

    const kaynakOgeleri = screen.getAllByRole('listitem');
    const inalciSatiri = kaynakOgeleri.find((oge) =>
      oge.textContent?.includes('İnalcık 1973'),
    );
    expect(inalciSatiri).toBeDefined();
    const inalciKapsam = within(inalciSatiri as HTMLElement);

    expect(
      inalciKapsam.getByRole('link', { name: 'Kaynağı aç' }),
    ).toHaveAttribute('href', '/okuyucu/kaynak/inalcik1973?sayfa=45');

    const rumeliSatiri = kaynakOgeleri.find((oge) =>
      oge.textContent?.includes('Anonim 1500'),
    );
    expect(
      within(rumeliSatiri as HTMLElement).getByRole('link', { name: 'Kaynağı aç' }),
    ).toHaveAttribute('href', '/okuyucu/kaynak/rumeli-defterleri');

    await userEvent.click(inalciKapsam.getByRole('button', { name: 'Mesaja git' }));
    expect(onMesajaGit).toHaveBeenCalledWith(2);

    await userEvent.click(
      screen.getByRole('button', { name: 'kroki.webp görselinin mesajına git' }),
    );
    expect(onMesajaGit).toHaveBeenCalledWith(1);

    const ekSatiri = kaynakOgeleri.find((oge) =>
      oge.textContent?.includes('taslak.pdf'),
    );
    await userEvent.click(
      within(ekSatiri as HTMLElement).getByRole('button', { name: 'Mesaja git' }),
    );
    expect(onMesajaGit).toHaveBeenCalledWith(1);

    const degisiklikSatiri = kaynakOgeleri.find((oge) =>
      oge.textContent?.includes('Değişiklik kartı · 1 sayfa'),
    );
    await userEvent.click(
      within(degisiklikSatiri as HTMLElement).getByRole('button', { name: 'Mesaja git' }),
    );
    expect(onMesajaGit).toHaveBeenCalledWith(2);
  });

  it('hiç içerik yoksa maskotlu kısa boş durum gösterir', () => {
    paneliAc({ mesajlar: [] });

    expect(
      screen.getByText('Bu sohbette henüz kaynak, ek ya da değişiklik yok.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('kapat düğmesine basınca onKapat çağrılır', async () => {
    const { onKapat } = paneliAc({ mesajlar: [] });

    await userEvent.click(
      screen.getByRole('button', { name: 'Çalışma alanını kapat' }),
    );
    expect(onKapat).toHaveBeenCalledTimes(1);
  });

  it('daha eski mesaj varsa altta bilgi notu gösterir', () => {
    const { rerender } = render(
      <MemoryRouter>
        <CalismaAlaniPaneli
          mesajlar={[]}
          dahaEskiVar={false}
          onMesajaGit={vi.fn()}
          onKapat={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(
      screen.queryByText('Yalnız yüklenmiş mesajlar gösteriliyor.'),
    ).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <CalismaAlaniPaneli
          mesajlar={[]}
          dahaEskiVar
          onMesajaGit={vi.fn()}
          onKapat={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(
      screen.getByText('Yalnız yüklenmiş mesajlar gösteriliyor.'),
    ).toBeInTheDocument();
  });
});
