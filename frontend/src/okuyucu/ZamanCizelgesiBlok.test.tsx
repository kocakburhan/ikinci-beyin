import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ZamanCizelgesiBlok, edtfTarihCoz } from './bloklar/ZamanCizelgesiBlok';
import type { ZamanCizelgesiBlokVerisi } from './tipler';

const ORNEK_ZAMAN: ZamanCizelgesiBlokVerisi = {
  baslik: "Kanunî'nin ilk dönem seferleri",
  olaylar: [
    {
      tarih: '1521-08-29',
      tarih_ozgun: 'h. 927',
      ad: "Belgrad'ın fethi",
      sayfa: 'belgradin-fethi',
    },
    {
      tarih: '1526-08-29',
      tarih_ozgun: 'h. 932',
      ad: 'Mohaç Meydan Muharebesi',
      vurgu: true,
    },
    {
      tarih: '1529-09-27/1529-10-15',
      ad: 'I. Viyana Kuşatması',
    },
    {
      tarih: '1580~/1600?',
      ad: 'İltizamın yayılması',
    },
  ],
  kaynak: '[@inalcik1973, s. 34-37]',
};

describe('ZamanCizelgesiBlok', () => {
  it('EDTF tek tarih, aralık, yaklaşık (~/?) ve tarih_ozgun biçimini doğru çözer', () => {
    const tek = edtfTarihCoz('1521-08-29', 'h. 927');
    expect(tek.aralikMi).toBe(false);
    expect(tek.yaklasikMi).toBe(false);
    expect(tek.gosterimTarihi).toBe('h. 927 (M. 1521)');

    const aralik = edtfTarihCoz('1593/1606');
    expect(aralik.aralikMi).toBe(true);
    expect(aralik.yaklasikMi).toBe(false);
    expect(aralik.gosterimTarihi).toBe('1593–1606');

    const yaklasik = edtfTarihCoz('1580~');
    expect(yaklasik.yaklasikMi).toBe(true);
    expect(yaklasik.gosterimTarihi).toBe('~1580');

    const belirsizAralik = edtfTarihCoz('1580?/1600?');
    expect(belirsizAralik.aralikMi).toBe(true);
    expect(belirsizAralik.belirsizMi).toBe(true);
    expect(belirsizAralik.gosterimTarihi).toBe('?1580–1600');
  });

  it('geçerli veriyle SVG olaylarını, aralık barlarını, kesik çizgili yaklaşık tarihi ve tarih_ozgun gösterimini çizer', () => {
    const { container } = render(<ZamanCizelgesiBlok veri={ORNEK_ZAMAN} />);

    const svg = container.querySelector('svg[role="img"]');
    expect(svg).toBeInTheDocument();
    expect(container.querySelectorAll('[data-zaman-olay="true"]')).toHaveLength(4);

    // 2 nokta + 2 aralık barı
    expect(container.querySelectorAll('[data-zaman-nokta="true"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-zaman-bar="true"]')).toHaveLength(2);

    // Yaklaşık/belirsiz olay kesik çizgili bar ile çizilir
    const yaklasikOlay = container.querySelector('[data-olay-ad="İltizamın yayılması"]');
    expect(yaklasikOlay).toHaveAttribute('data-olay-yaklasik', 'true');
    expect(yaklasikOlay?.querySelector('rect[stroke-dasharray]')).toBeInTheDocument();

    // tarih_ozgun gösterimi "h. 927 (M. 1521)" biçiminde
    expect(screen.getByText('h. 927 (M. 1521)')).toBeInTheDocument();
    expect(screen.getByText('h. 932 (M. 1526)')).toBeInTheDocument();

    // Vurgulu olay işaretli
    expect(container.querySelector('[data-olay-ad="Mohaç Meydan Muharebesi"]')).toHaveAttribute(
      'data-vurgu',
      'true',
    );
  });

  it('tek olaylı zaman çizelgesini hatasız çizer', () => {
    const { container } = render(
      <ZamanCizelgesiBlok
        veri={{
          olaylar: [{ tarih: '1453-05-29', ad: "İstanbul'un fethi", vurgu: true }],
        }}
      />,
    );

    expect(container.querySelectorAll('[data-zaman-olay="true"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-zaman-nokta="true"]')).toHaveLength(1);
  });

  it('sayfa alanı olan olaya tıklanınca onWikiBaglanti çağrılır', async () => {
    const kullanici = userEvent.setup();
    const onWikiBaglanti = vi.fn();

    render(<ZamanCizelgesiBlok veri={ORNEK_ZAMAN} onWikiBaglanti={onWikiBaglanti} />);

    const belgradDugme = screen.getByRole('button', { name: /Belgrad'ın fethi/ });
    await kullanici.click(belgradDugme);

    expect(onWikiBaglanti).toHaveBeenCalledTimes(1);
    expect(onWikiBaglanti).toHaveBeenCalledWith('belgradin-fethi');
  });
});
