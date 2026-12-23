import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FarkGorunumu, farkiAyristir } from './FarkGorunumu';

const FARK = [
  'diff --git a/dersler/osmanli/deneme.md b/dersler/osmanli/deneme.md',
  'new file mode 100644',
  'index 0000000..4a36801',
  '--- /dev/null',
  '+++ b/dersler/osmanli/deneme.md',
  '@@ -0,0 +1,2 @@',
  '+---',
  '+tip: sinav',
  'diff --git a/wiki/kavramlar/timar.md b/wiki/kavramlar/timar.md',
  'index 1111111..2222222 100644',
  '--- a/wiki/kavramlar/timar.md',
  '+++ b/wiki/kavramlar/timar.md',
  '@@ -1,3 +1,3 @@',
  ' Tımar bir dirlik türüdür.',
  '-Eski cümle',
  '+Yeni cümle',
  '@@ -10,1 +10,1 @@',
  '-a',
  '+b',
  '\\ No newline at end of file',
].join('\n');

describe('farkiAyristir', () => {
  it('teknik başlıkları atıp dosya dosya satırları çıkarır', () => {
    const dosyalar = farkiAyristir(FARK);
    expect(dosyalar).toHaveLength(2);
    expect(dosyalar[0]).toMatchObject({ yol: 'dersler/osmanli/deneme.md', durum: 'yeni' });
    expect(dosyalar[0].satirlar).toEqual([
      { tur: 'eklendi', metin: '---' },
      { tur: 'eklendi', metin: 'tip: sinav' },
    ]);
    expect(dosyalar[1].durum).toBe('guncellendi');
    expect(dosyalar[1].satirlar.map((s) => s.tur)).toEqual(['ayni', 'silindi', 'eklendi', 'ara', 'silindi', 'eklendi']);
  });

  it('yalnızca +++ başlığı olan kısa farkı da okur', () => {
    expect(farkiAyristir('+++ b/wiki/olaylar/mohac.md\n+Mohaç notu')).toEqual([
      { yol: 'wiki/olaylar/mohac.md', durum: 'guncellendi', satirlar: [{ tur: 'eklendi', metin: 'Mohaç notu' }] },
    ]);
  });
});

describe('FarkGorunumu', () => {
  it('kullanıcıya teknik fark başlıklarını göstermez', () => {
    render(<FarkGorunumu metin={FARK} />);
    const alan = screen.getByLabelText('Değişikliğin ayrıntısı');
    expect(alan).not.toHaveTextContent(/diff --git|index |@@|\/dev\/null|new file mode/);
    expect(screen.getByText('Yeni cümle')).toBeInTheDocument();
    expect(screen.getByText('Eski cümle').closest('li')).toHaveAttribute('data-tur', 'silindi');
    expect(alan).toHaveTextContent('Yeni');
  });
});
