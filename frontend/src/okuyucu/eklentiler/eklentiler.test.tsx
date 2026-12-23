import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownGoster, isle } from '../index';

const okuyucuCss = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../okuyucu.css'),
  'utf8',
);

describe('Satır içi remark eklentileri', () => {
  it('wiki bağlantılarını ([[id]] ve [[id|metin]]) işler ve eksik sayfaları işaretler', async () => {
    const kullanici = userEvent.setup();
    const onWiki = vi.fn();

    render(
      <MarkdownGoster
        metin="[[mohac]] ovasında [[kanuni-sultan-suleyman|Kanunî]] ve [[olmayan-sayfa|Eksik]]."
        sayfaVarMi={(id) => id !== 'olmayan-sayfa'}
        onWikiBaglanti={onWiki}
      />,
    );

    const mohacDugme = screen.getByRole('button', { name: 'mohac' });
    const kanuniDugme = screen.getByRole('button', { name: 'Kanunî' });
    const eksikDugme = screen.getByRole('button', { name: 'Eksik' });

    expect(mohacDugme).not.toHaveAttribute('data-eksik');
    expect(kanuniDugme).not.toHaveAttribute('data-eksik');
    expect(eksikDugme).toHaveAttribute('data-eksik', 'true');

    await kullanici.click(kanuniDugme);
    expect(onWiki).toHaveBeenCalledWith('kanuni-sultan-suleyman');
  });

  it('tekli, çoklu, slayt atıflarını ve [@genel] çipini doğru işler', async () => {
    const kullanici = userEvent.setup();
    const onAtif = vi.fn();

    render(
      <MarkdownGoster
        metin="Birinci [@inalcik1973, s. 45]. Çoklu [@a2010, s. 3; @b2015]. Slayt [@ders1, slayt 12]. Genel [@genel]."
        atifEtiketi={(k) => (k === 'inalcik1973' ? 'İnalcık 1973' : k)}
        onAtif={onAtif}
      />,
    );

    const inalcik = screen.getByRole('button', { name: 'İnalcık 1973, s. 45' });
    const a2010 = screen.getByRole('button', { name: 'a2010, s. 3' });
    const b2015 = screen.getByRole('button', { name: 'b2015' });
    const slayt = screen.getByRole('button', { name: 'ders1, slayt 12' });
    const genel = screen.getByText('genel bilgi · doğrulanmadı');

    expect(genel).toHaveAttribute('data-genel', 'true');

    await kullanici.click(inalcik);
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'inalcik1973', konum: 's. 45' });

    await kullanici.click(a2010);
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'a2010', konum: 's. 3' });

    await kullanici.click(b2015);
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'b2015', konum: undefined });

    await kullanici.click(slayt);
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'ders1', konum: 'slayt 12' });
  });

  it('kod blokları ve satır içi kod içinde wiki bağlantısı ve atıf işlemez', () => {
    const metin = [
      'Satır içi: `[[mohac]] [@inalcik1973, s. 45] [@genel]`',
      '',
      '```markdown',
      '[[kanuni]] ve [@a2010, s. 3; @b2015] ile [@genel]',
      '```',
    ].join('\n');

    render(<MarkdownGoster metin={metin} />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('genel bilgi · doğrulanmadı')).not.toBeInTheDocument();
    expect(screen.getByText('[[mohac]] [@inalcik1973, s. 45] [@genel]')).toBeInTheDocument();
  });

  it('atıf ve genel bilgi çipinden sonra gelen noktalama ile çip arasında ekstra boşluk bırakmaz', () => {
    const { container } = render(
      <MarkdownGoster
        metin="Metin [@a, s. 3]. Devam [@b], [@c]; ([@d])! Genel [@genel]?"
        atifEtiketi={(k) => k}
      />,
    );
    const paragraf = container.querySelector('p');
    expect(paragraf).not.toBeNull();
    const dugumler = Array.from(paragraf!.childNodes).map((n) => n.textContent);
    expect(dugumler).toEqual([
      'Metin ',
      'a, s. 3',
      '. Devam ',
      'b',
      ', ',
      'c',
      '; (',
      'd',
      ')! Genel ',
      'genel bilgi · doğrulanmadı',
      '?',
    ]);
    expect(okuyucuCss).toMatch(/\.ib-atif-cipi\s*\{[^}]*margin:\s*0;/);
    expect(okuyucuCss).toMatch(/\.ib-genel-cipi\s*\{[^}]*margin:\s*0;/);
  });
});

describe('Görünmez işaretler eklentisi', () => {
  it('sayfa, slayt, zaman, pdf, kart ve paragraf işaretlerini çıkarır ve gizler', () => {
    const metin = [
      '<!-- s. 45 -->',
      '<!-- p:3fa91c yazan:ai -->',
      'İlk paragraf metni.',
      '',
      '<!-- slayt 12 -->',
      '<!-- 00:12:30 -->',
      '<!-- pdf 48 -->',
      '<!-- kart:7f3a2c -->',
      '<!-- p:9bc102 yazan:kullanici -->',
      'İkinci paragraf metni.',
    ].join('\n');

    const sonuc = isle(metin);

    expect(sonuc.sayfaIsaretleri).toHaveLength(4);
    expect(sonuc.sayfaIsaretleri.map((s) => [s.tur, s.deger])).toEqual([
      ['sayfa', '45'],
      ['slayt', '12'],
      ['zaman', '00:12:30'],
      ['pdf', '48'],
    ]);
    expect(sonuc.sayfaIsaretleri[0].satir).toBe(1);

    expect(sonuc.kartIsaretleri).toHaveLength(1);
    expect(sonuc.kartIsaretleri[0].id).toBe('7f3a2c');

    expect(sonuc.paragrafIsaretleri).toHaveLength(2);
    expect(sonuc.paragrafIsaretleri[0]).toMatchObject({ id: '3fa91c', yazan: 'ai' });
    expect(sonuc.paragrafIsaretleri[1]).toMatchObject({ id: '9bc102', yazan: 'kullanici' });

    const { container } = render(<MarkdownGoster metin={metin} />);
    expect(container.textContent).not.toContain('s. 45');
    expect(container.textContent).not.toContain('kart:7f3a2c');
    expect(container.textContent).not.toContain('3fa91c');

    const paragraflar = container.querySelectorAll('p');
    expect(paragraflar).toHaveLength(2);
    expect(paragraflar[0]).toHaveAttribute('data-p', '3fa91c');
    expect(paragraflar[0]).toHaveAttribute('data-yazan', 'ai');
    expect(paragraflar[1]).toHaveAttribute('data-p', '9bc102');
    expect(paragraflar[1]).toHaveAttribute('data-yazan', 'kullanici');
  });
});
