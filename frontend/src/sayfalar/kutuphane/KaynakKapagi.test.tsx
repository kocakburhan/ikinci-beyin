import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import { KAYNAK_TURLERI, type KaynakGorunumu, type KaynakTuru } from '../../api/kaynaklar';
import { KaynakAyrintiPaneli } from './KaynakAyrintiPaneli';
import { KaynakKapagi } from './KaynakKapagi';

const sahteDegistir = vi.fn();
let sahteKayitlar = new Set<string>();

vi.mock('../useKayitlar', () => ({
  useKayitlar: vi.fn((kapsam: 'kaynak' | 'wiki') => {
    void kapsam;
    return {
      kayitlar: sahteKayitlar as ReadonlySet<string>,
      degistir: sahteDegistir,
    };
  }),
}));

function ornekKaynak(ekler: Partial<KaynakGorunumu> = {}): KaynakGorunumu {
  const tur: KaynakTuru = ekler.tur ?? 'kitap';
  return {
    citekey: 'inalcik-2003',
    durum: 'hazir',
    tur,
    kunye: {
      baslik: 'Osmanlı İmparatorluğu: Klasik Çağ (1300–1600)',
      tur,
      yazarlar: ['Halil İnalcık'],
      yil: 2003,
      dil: 'tr',
      birincil: false,
      alanlar: ['osmanli-tarihi'],
      dosya: 'orijinal.pdf',
      isleme: 'tamamlandi',
      kunye_eksik: false,
      csl: {
        publisher: 'Yapı Kredi Yayınları',
        'publisher-place': 'İstanbul',
      },
    },
    isleme: 'tamamlandi',
    alanlar: ['osmanli-tarihi'],
    icindekiler: [
      { baslik: 'Birinci Bölüm: Kuruluş', sayfa: '15' },
      { baslik: 'İkinci Bölüm: Tımar Sistemi', sayfa: '109' },
    ],
    is: null,
    ...ekler,
  };
}

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi',
    ad: 'Osmanlı Tarihi',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 100,
    guncellendi: 100,
  },
];

describe('KaynakKapagi', () => {
  beforeEach(() => {
    sahteKayitlar = new Set<string>();
    sahteDegistir.mockReset();
  });

  it('küçük kapakta sahne ve favori düğmesi olmadan gerçek kitap tipografisini gösterir', () => {
    const kaynak = ornekKaynak();
    const { container } = render(<KaynakKapagi kaynak={kaynak} />);

    expect(container.querySelector('[data-kaynak-sahne="true"]')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Favori/i })).not.toBeInTheDocument();

    const kapak = container.querySelector('.kaynak-kapak');
    expect(kapak).toBeInTheDocument();
    expect(kapak).toHaveAttribute('data-kaynak-turu', 'kitap');
    expect(kapak?.textContent).toContain('HALİL İNALCIK');
    expect(kapak?.textContent).toContain('Osmanlı');
    expect(kapak?.textContent).toContain('2003');
  });

  it.each(KAYNAK_TURLERI)('%s türü için geçerli React SVG kapak üretir', (tur) => {
    const kaynak = ornekKaynak({
      citekey: `ornek-${tur}`,
      tur,
      kunye: {
        ...ornekKaynak().kunye,
        tur,
        baslik: `Örnek ${tur} kaynağı`,
      },
    });
    const { container } = render(<KaynakKapagi kaynak={kaynak} />);
    const kapak = container.querySelector('.kaynak-kapak');
    expect(kapak).toHaveAttribute('data-kaynak-turu', tur);
    const svg = kapak?.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('viewBox', '0 0 150 210');
  });

  it('büyük sahnede İstanbul manzarasını, favori düğmesini ve geri düğmesini çalıştırır', async () => {
    const kullanici = userEvent.setup();
    const onGeri = vi.fn();
    const kaynak = ornekKaynak();

    const { container, rerender } = render(
      <KaynakKapagi kaynak={kaynak} buyuk onGeri={onGeri} />,
    );

    expect(container.querySelector('[data-kaynak-sahne="true"]')).toBeInTheDocument();
    expect(container.querySelector('.kaynak-sahne-gokyuzu')).toBeInTheDocument();

    const favoriDugmesi = screen.getByRole('button', { name: 'Favorilere ekle' });
    expect(favoriDugmesi).toHaveAttribute('aria-pressed', 'false');
    await kullanici.click(favoriDugmesi);
    expect(sahteDegistir).toHaveBeenCalledWith('inalcik-2003');

    sahteKayitlar = new Set(['inalcik-2003']);
    rerender(<KaynakKapagi kaynak={kaynak} buyuk onGeri={onGeri} />);
    const cikarDugmesi = screen.getByRole('button', { name: 'Favorilerden çıkar' });
    expect(cikarDugmesi).toHaveAttribute('aria-pressed', 'true');

    await kullanici.click(screen.getByRole('button', { name: 'Kütüphaneye dön' }));
    expect(onGeri).toHaveBeenCalledTimes(1);
  });

  it('özel karakter içeren başlıkları güvenli biçimde metin olarak işler', () => {
    const kaynak = ornekKaynak({
      kunye: {
        ...ornekKaynak().kunye,
        baslik: '<script>alert(1)</script> & Arşiv',
        yazarlar: ['A. <B>'],
      },
    });
    const { container } = render(<KaynakKapagi kaynak={kaynak} />);
    expect(container.querySelector('script')).not.toBeInTheDocument();
    expect(container.textContent).toContain('<script>');
  });
});

describe('KaynakAyrintiPaneli', () => {
  beforeEach(() => {
    sahteKayitlar = new Set<string>();
    sahteDegistir.mockReset();
  });

  it('büyük sahne, künye hiyerarşisi, içindekiler ve atıf kopyalamayı sunar', async () => {
    const kullanici = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const kaynak = ornekKaynak();
    const { container } = render(
      <MemoryRouter>
        <KaynakAyrintiPaneli
          kaynak={kaynak}
          projeler={ORNEK_PROJELER}
          onGuncellendi={vi.fn()}
          onSilindi={vi.fn()}
        />
      </MemoryRouter>,
    );

    const ayrinti = screen.getByRole('complementary', {
      name: 'Osmanlı İmparatorluğu: Klasik Çağ (1300–1600)',
    });
    expect(ayrinti.querySelector('[data-kaynak-sahne="true"]')).toBeInTheDocument();
    expect(screen.getByText('Ansiklopediye işlendi')).toBeInTheDocument();
    expect(screen.getByText('Halil İnalcık · 2003')).toBeInTheDocument();
    expect(screen.getByText('Birinci Bölüm: Kuruluş')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Oku' })).toHaveAttribute(
      'href',
      '/okuyucu/kaynak/inalcik-2003',
    );
    expect(screen.getByRole('link', { name: 'Özgün dosyayı aç' })).toHaveAttribute(
      'href',
      '/api/kaynaklar/inalcik-2003/dosya',
    );

    await kullanici.click(screen.getByRole('button', { name: 'Atıf' }));
    expect(writeText).toHaveBeenCalledWith(
      'Halil İnalcık. Osmanlı İmparatorluğu: Klasik Çağ (1300–1600). İstanbul: Yapı Kredi Yayınları, 2003.',
    );
    expect(screen.getByRole('button', { name: 'Kopyalandı' })).toBeInTheDocument();

    const gorunurMetin = container.textContent ?? '';
    for (const yasak of [/\bcitekey\b/i, /\bsha256\b/i, /\bOCR\b/i, /\bJSON\b/i]) {
      expect(gorunurMetin).not.toMatch(yasak);
    }
  });
});
