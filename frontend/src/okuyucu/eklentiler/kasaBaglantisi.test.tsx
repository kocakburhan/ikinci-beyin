import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { MarkdownGoster } from '../index';
import { kasaIndirmeAdresi, kasaNotAdresi } from './kasaBaglantisi';

const PDF = 'dersler/selcuklu-tarihi-1/notlar/selcuklu-tarihi-final.pdf';
const ADRES = `/api/projeler/selcuklu-tarihi-1/dosya?yol=${encodeURIComponent(PDF)}`;

describe('kasa belgesi bağlantıları', () => {
  it('ajanın çalışma ortamı yollarını ve kasa yollarını indirme adresine çevirir', () => {
    for (const url of [`sandbox:/vault/${PDF}`, `/vault/${PDF}`, `file:///vault/${PDF}`, PDF]) {
      expect(kasaIndirmeAdresi(url)).toEqual({ adres: ADRES, ad: 'selcuklu-tarihi-final.pdf' });
    }
    expect(kasaIndirmeAdresi('sandbox:/vault/projeler/genel-1/notlar/Ders%20Notu.docx')).toEqual({
      adres: `/api/projeler/genel-1/dosya?yol=${encodeURIComponent('projeler/genel-1/notlar/Ders Notu.docx')}`,
      ad: 'Ders Notu.docx',
    });
  });

  it('başka bağlantılara dokunmaz', () => {
    for (const url of [
      'https://example.com/a.pdf',
      'dersler/selcuklu-tarihi-1/notlar/ozet.md',
      'sandbox:/vault/kaynaklar/x/kaynak.pdf',
      'sandbox:/vault/dersler/../gizli/a.pdf',
      'sandbox:/vault/dersler/a.pdf',
      'baska/kok/a.pdf',
    ]) {
      expect(kasaIndirmeAdresi(url)).toBeNull();
    }
  });

  it('sohbet cevabındaki bağlantı tıklanınca dosyayı indirir', () => {
    render(<MarkdownGoster metin={`[Final notları – PDF](sandbox:/vault/${PDF})`} />);
    const baglanti = screen.getByRole('link', { name: 'Final notları – PDF' });
    expect(baglanti).toHaveAttribute('href', ADRES);
    expect(baglanti).toHaveAttribute('download', 'selcuklu-tarihi-final.pdf');
  });

  it('dış bağlantılar olduğu gibi kalır', () => {
    render(<MarkdownGoster metin="[Kaynak](https://example.com/a.pdf)" />);
    const baglanti = screen.getByRole('link', { name: 'Kaynak' });
    expect(baglanti).toHaveAttribute('href', 'https://example.com/a.pdf');
    expect(baglanti).not.toHaveAttribute('download');
  });
});

describe('kasa notu bağlantıları', () => {
  it('proje notunu ve ansiklopedi sayfasını uygulama içi adrese çevirir', () => {
    const yol = 'dersler/early-modern-european/notlar/hist-333-final.md';
    const beklenen = `/projeler/early-modern-european/not?yol=${encodeURIComponent(yol)}`;
    for (const url of [yol, `./${yol}`, `sandbox:/vault/${yol}`, `/vault/${yol}`]) {
      expect(kasaNotAdresi(url)).toBe(beklenen);
    }
    expect(kasaNotAdresi('sandbox:/vault/wiki/kavramlar/timar.md')).toBe('/ansiklopedi/kavramlar/timar');
    expect(kasaNotAdresi('wiki/kavramlar/timar.md')).toBe('/ansiklopedi/kavramlar/timar');
  });

  it('başka bağlantılara dokunmaz', () => {
    for (const url of [
      'https://example.com/dersler/a/notlar/b.md',
      'dersler/../gizli/notlar/a.md',
      'dersler/a/notlar/b.pdf',
      'kaynaklar/x/kaynak.md',
      'notlar/a.md',
    ]) {
      expect(kasaNotAdresi(url)).toBeNull();
    }
  });

  it('sohbet cevabında not bağlantısı uygulama içinde, dış bağlantı yeni sekmede açılır', () => {
    render(
      <MemoryRouter>
        <MarkdownGoster
          metin={'[Not](sandbox:/vault/dersler/emh/notlar/final.md) ve [Dış](https://example.com)'}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Not' })).toHaveAttribute(
      'href',
      `/projeler/emh/not?yol=${encodeURIComponent('dersler/emh/notlar/final.md')}`,
    );
    const dis = screen.getByRole('link', { name: 'Dış' });
    expect(dis).toHaveAttribute('target', '_blank');
    expect(dis).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
