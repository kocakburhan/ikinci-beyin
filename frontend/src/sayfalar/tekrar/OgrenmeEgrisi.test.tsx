import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OgrenmeEgrisi } from './OgrenmeEgrisi';
import type { OgrenmeEgrisi as EgriVerisi } from './tipler';

const EGRI: EgriVerisi = {
  noktalar: [
    { tur: 1, pay: 8, payda: 12, tamam: true, ortanca_gun: 2 },
    { tur: 2, pay: 8, payda: 12, tamam: true, ortanca_gun: 6 },
    { tur: 3, pay: 5, payda: 10, tamam: false, ortanca_gun: 12.5 },
  ],
  kart_sayisi: 12,
  gozlem_sayisi: 25,
};

describe('OgrenmeEgrisi', () => {
  it('başlık, kart sayısı, alt yazı ve notları gösterir; noktalarda pay/payda ve tur etiketi vardır', () => {
    const { container } = render(<OgrenmeEgrisi egri={EGRI} kapsamAdi="Osmanlı Tarihi" />);

    expect(screen.getByRole('heading', { name: 'Öğrenme eğrisi' })).toBeInTheDocument();
    expect(screen.getByText('12 kart')).toBeInTheDocument();
    expect(
      screen.getByText('Her turda, cevabı görmeden doğru hatırladığın kartların oranı'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('İlk çalışma ve aynı gün yapılan denemeler sayılmaz.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Kartlar, büyük çoğunluğunu hatırlayacağın zamanlarda sorulur; bu yüzden çizginin yatay seyretmesi iyi bir işarettir.',
      ),
    ).toBeInTheDocument();

    const degerler = Array.from(container.querySelectorAll('.tekrar-egri-deger')).map(
      (el) => el.textContent,
    );
    expect(degerler).toEqual(['8/12', '8/12', '5/10']);
    const turlar = Array.from(container.querySelectorAll('.tekrar-egri-tur')).map(
      (el) => el.textContent,
    );
    expect(turlar).toEqual(['1. tur', '2. tur', '3. tur']);
    expect(container.querySelectorAll('.tekrar-egri-nokta-dugme')).toHaveLength(3);
    expect(screen.getAllByText('%0').length).toBeGreaterThan(0);
    expect(screen.getAllByText('%50').length).toBeGreaterThan(0);
    expect(screen.getAllByText('%100').length).toBeGreaterThan(0);
  });

  it('noktaya dokununca veya odaklanınca açıklamayı yüzde yuvarlanmış olarak gösterir', () => {
    render(<OgrenmeEgrisi egri={EGRI} kapsamAdi="Osmanlı Tarihi" />);

    const ikinci = screen.getByRole('button', { name: /2\. tur · 8\/12 kart hatırlandı \(%67\)/ });
    fireEvent.click(ikinci);
    expect(
      screen.getByText(
        '2. tur · 8/12 kart hatırlandı (%67) · tipik aralık 6 gün · Kapsam: Osmanlı Tarihi',
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Bu tur sürüyor; kartların hepsi henüz bu tura ulaşmadı.'),
    ).not.toBeInTheDocument();

    const ucuncu = screen.getByRole('button', { name: /3\. tur · 5\/10/ });
    expect(ucuncu).toHaveAttribute('data-durum', 'suruor');
    expect(ucuncu.getAttribute('aria-label')).toContain('sürüyor');
    expect(ucuncu.getAttribute('aria-label')).toContain('%50');
    fireEvent.focus(ucuncu);
    expect(
      screen.getByText(
        '3. tur · 5/10 kart hatırlandı (%50) · tipik aralık 12,5 gün · Kapsam: Osmanlı Tarihi',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bu tur sürüyor; kartların hepsi henüz bu tura ulaşmadı.'),
    ).toBeInTheDocument();
  });

  it('tamamlanmamış tura giden parça kesiklidir; nokta sürüyor olarak işaretlenir', () => {
    const { container } = render(<OgrenmeEgrisi egri={EGRI} kapsamAdi="Tüm dersler" />);

    const kesikli = container.querySelector('.tekrar-egri-kesikli');
    expect(kesikli).not.toBeNull();
    expect(kesikli).toHaveAttribute('stroke-dasharray', '5 5');

    const duz = container.querySelector('.tekrar-egri-duz');
    expect(duz).not.toBeNull();
    expect(duz?.getAttribute('points')?.trim().split(/\s+/)).toHaveLength(2);

    const suruyorDaire = container.querySelector('.tekrar-egri-nokta-daire--suruor');
    expect(suruyorDaire).not.toBeNull();
    expect(container.querySelectorAll('.tekrar-egri-nokta-daire--suruor')).toHaveLength(1);
  });

  it('payda düşüyorsa uyarıyı gösterir, düşmüyorsa göstermez', () => {
    const { rerender, container } = render(
      <OgrenmeEgrisi egri={EGRI} kapsamAdi="Tüm dersler" />,
    );
    expect(
      screen.getByText(
        'Sonraki turlarda daha az kart var; turları birbirine kıyaslarken bunu dikkate al.',
      ),
    ).toBeInTheDocument();

    const artan: EgriVerisi = {
      ...EGRI,
      noktalar: [
        { tur: 1, pay: 5, payda: 10, tamam: true, ortanca_gun: 2 },
        { tur: 2, pay: 8, payda: 12, tamam: true, ortanca_gun: 5 },
      ],
    };
    rerender(<OgrenmeEgrisi egri={artan} kapsamAdi="Tüm dersler" />);
    expect(
      screen.queryByText(
        'Sonraki turlarda daha az kart var; turları birbirine kıyaslarken bunu dikkate al.',
      ),
    ).not.toBeInTheDocument();
    expect(container.querySelector('.tekrar-egri-kesikli')).toBeNull();
  });

  it('görsel olarak gizli tablo turları, pay/payda, oranı ve durumu verir', () => {
    render(<OgrenmeEgrisi egri={EGRI} kapsamAdi="Tüm dersler" />);

    const tablo = screen.getByRole('table');
    const satirlar = within(tablo).getAllByRole('row');
    expect(satirlar).toHaveLength(4);
    expect(satirlar[1]).toHaveTextContent('1. tur');
    expect(satirlar[1]).toHaveTextContent('8/12');
    expect(satirlar[1]).toHaveTextContent('%67');
    expect(satirlar[1]).toHaveTextContent('Tamamlandı');
    expect(satirlar[3]).toHaveTextContent('3. tur');
    expect(satirlar[3]).toHaveTextContent('5/10');
    expect(satirlar[3]).toHaveTextContent('%50');
    expect(satirlar[3]).toHaveTextContent('Sürüyor');
  });

  it('gozlem_sayisi 0 ise boş durumu gösterir, grafik ve nokta düğmesi olmaz', () => {
    const bos: EgriVerisi = { noktalar: [], kart_sayisi: 0, gozlem_sayisi: 0 };
    render(<OgrenmeEgrisi egri={bos} kapsamAdi="Tüm dersler" />);

    expect(
      screen.getByText(
        'Henüz eğri için yeterli veri yok. Bir kartı öğrendikten sonraki günlerde yaptığın ilk tekrarlar burada görünecek.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('0 kart')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
