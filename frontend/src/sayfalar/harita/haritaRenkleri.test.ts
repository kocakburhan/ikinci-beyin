import { describe, expect, it } from 'vitest';
import type { HaritaDugumu } from '../../api';
import { HAZIR_RENKLER, acikTon, dalRengiBul, gorunenRenkler, karsitlik, yaziRengi } from './haritaRenkleri';

function d(id: string, ust: string | null, renk: string | null = null): HaritaDugumu {
  return { id, ust, baslik: id, aciklama: '', renk, yazan: 'kullanici', oneri: false, ansiklopedi: [], kaynaklar: [] };
}

describe('haritaRenkleri', () => {
  it('her hazır renkte yazı AA karşıtlığını sağlar', () => {
    for (const r of HAZIR_RENKLER) expect(karsitlik(r.hex, yaziRengi(r.hex))).toBeGreaterThanOrEqual(4.5);
  });

  it('bordo zeminde açık yazı seçer', () => {
    expect(yaziRengi('#8E2C48')).toBe('#FFFFFF');
    expect(yaziRengi('#FBE3EA')).toBe('#3A2A32');
  });

  it('ana dallara sırayla renk verir, alt dallar açılır, seçilen renk yalnız o kutuya uygulanır', () => {
    const dugumler = [d('kok', null), d('aaaaaa', 'kok'), d('bbbbbb', 'kok', '#123456'), d('cccccc', 'aaaaaa'), d('dddddd', 'bbbbbb')];
    const r = gorunenRenkler(dugumler);
    expect(r.get('kok')).toBeNull();
    expect(r.get('aaaaaa')).toBe(HAZIR_RENKLER[0].hex);
    expect(r.get('bbbbbb')).toBe('#123456');
    expect(r.get('cccccc')).toBe(acikTon(HAZIR_RENKLER[0].hex, 0.25));
    expect(r.get('dddddd')).toBe(acikTon(HAZIR_RENKLER[1].hex, 0.25));
    expect(dalRengiBul(dugumler, 'cccccc')).toBe(HAZIR_RENKLER[0].hex);
  });
});
