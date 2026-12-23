import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkdownGoster, isle } from './index';
import ornekMetin from './ornek.md?raw';

describe('MarkdownGoster güvenlik, frontmatter ve tema', () => {
  afterEach(() => {
    delete document.documentElement.dataset.tema;
  });

  it('frontmatter bilgisini ekranda gizler, isle() çıktısında döndürür', () => {
    const md = [
      '---',
      'id: mohac',
      'baslik: Mohaç Meydan Muharebesi',
      '---',
      '',
      'Gövde paragrafı.',
    ].join('\n');

    const sonuc = isle(md);
    expect(sonuc.frontmatter).toEqual({
      id: 'mohac',
      baslik: 'Mohaç Meydan Muharebesi',
    });

    const { container } = render(<MarkdownGoster metin={md} />);
    expect(container.textContent).toContain('Gövde paragrafı.');
    expect(container.textContent).not.toContain('id: mohac');
  });

  it('kötü niyetli ham HTML (<script>, onerror) ve javascript: bağlantılarını temizler', () => {
    const kotuGirdi = [
      'Güvenli metin.',
      '',
      '<script>window.__xss = true;</script>',
      '<img src="x" onerror="window.__xss = true" />',
      '',
      '[Zararlı tıkla](javascript:alert(1))',
      '[Güvenli bağ](https://example.com)',
    ].join('\n');

    const { container } = render(<MarkdownGoster metin={kotuGirdi} />);

    expect(container.querySelector('script')).not.toBeInTheDocument();
    expect(container.querySelector('img[onerror]')).not.toBeInTheDocument();

    const zararliBag = screen.getByText('Zararlı tıkla').closest('a');
    expect(zararliBag?.getAttribute('href') ?? '').not.toContain('javascript:');

    const guvenliBag = screen.getByRole('link', { name: 'Güvenli bağ' });
    expect(guvenliBag).toHaveAttribute('href', 'https://example.com');
  });

  it('okumaTemasi propu ve uygulama koyu tema varsayılanını doğru uygular', () => {
    document.documentElement.dataset.tema = 'koyu';
    const { container, rerender } = render(<MarkdownGoster metin="Metin" />);
    expect(container.firstElementChild).toHaveAttribute('data-okuma-tema', 'koyu');

    rerender(<MarkdownGoster metin="Metin" okumaTemasi="sepya" />);
    expect(container.firstElementChild).toHaveAttribute('data-okuma-tema', 'sepya');

    rerender(<MarkdownGoster metin="Metin" okumaTemasi="acik" />);
    expect(container.firstElementChild).toHaveAttribute('data-okuma-tema', 'acik');
  });

  it('ornek.md dosyasındaki Mohaç anlatımı hatasız işlenir ve tüm 9 bloğu içerir', () => {
    const sonuc = isle(ornekMetin);

    expect(sonuc.hatalar).toEqual([]);
    expect(sonuc.frontmatter?.id).toBe('mohac-meydan-muharebesi');
    expect(sonuc.sayfaIsaretleri.length).toBeGreaterThanOrEqual(1);
    expect(sonuc.paragrafIsaretleri.length).toBeGreaterThanOrEqual(2);
    expect(sonuc.kartIsaretleri.length).toBeGreaterThanOrEqual(1);

    const turler = new Set(sonuc.bloklar.map((b) => b.tur));
    expect(turler).toEqual(
      new Set([
        'harita',
        'zaman-cizelgesi',
        'neden-sonuc',
        'karsilastirma',
        'soy-agaci',
        'adim-adim',
        'kendini-test-et',
        'hafiza-ipucu',
        'html',
      ]),
    );
    expect(sonuc.bloklar.every((b) => b.gecerli)).toBe(true);
  });
});
