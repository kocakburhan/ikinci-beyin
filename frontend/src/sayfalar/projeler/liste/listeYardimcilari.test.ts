import { describe, expect, it } from 'vitest';
import { sohbetAdresi } from './listeYardimcilari';

describe('sohbetAdresi', () => {
  it('zihin haritası sohbetini harita ekranına bağlar', () => {
    expect(sohbetAdresi('osmanli', { id: 11, harita: 'kurulus' })).toBe(
      '/projeler/osmanli/harita/kurulus',
    );
  });

  it('proje ve harita kimliğini adreste güvenli biçimde kodlar', () => {
    expect(sohbetAdresi('osmanlı dersi', { id: 11, harita: 'konu/özel' })).toBe(
      '/projeler/osmanl%C4%B1%20dersi/harita/konu%2F%C3%B6zel',
    );
  });

  it('haritası olmayan sohbet için sohbet ekranına gider', () => {
    expect(sohbetAdresi('osmanli', { id: 11 })).toBe('/sohbet/11');
    expect(sohbetAdresi('osmanli', { id: 12, harita: null })).toBe('/sohbet/12');
  });
});
