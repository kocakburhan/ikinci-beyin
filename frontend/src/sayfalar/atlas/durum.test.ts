import { describe, expect, it } from 'vitest';
import {
  atlasReducer,
  baslangicDurumuOlustur,
  derinBaglantiVarMi,
  durumdanUrlParametreleri,
  urlParametreleriniOku,
} from './durum';
import {
  MAX_ATLAS_YILI,
  MIN_ATLAS_YILI,
  yilAraligiEtiketi,
  yilEtiketi,
  zamanYonlendirmeHedefi,
} from './yardimcilar';

describe('atlas durum reducer', () => {
  it('yılı Cliopatria aralığına (-3399..2024) sınırlar', () => {
    const baslangic = baslangicDurumuOlustur();

    const cokEski = atlasReducer(baslangic, { tur: 'YIL_AYARLA', yil: -5000 });
    expect(cokEski.yil).toBe(MIN_ATLAS_YILI);

    const gelecek = atlasReducer(baslangic, { tur: 'YIL_AYARLA', yil: 2500 });
    expect(gelecek.yil).toBe(MAX_ATLAS_YILI);

    const mo = atlasReducer(baslangic, { tur: 'YIL_AYARLA', yil: -329 });
    expect(mo.yil).toBe(-329);
  });

  it('ölçek, seçim, dönem vurgusu ve katman görünürlüğünü günceller', () => {
    let durum = baslangicDurumuOlustur();

    durum = atlasReducer(durum, { tur: 'OLCEK_AYARLA', olcek: 'yuzyil' });
    expect(durum.olcek).toBe('yuzyil');

    durum = atlasReducer(durum, { tur: 'KAYIT_SEC', id: 'katvan', yil: 1141 });
    expect(durum.seciliKayitId).toBe('katvan');
    expect(durum.yil).toBe(1141);

    durum = atlasReducer(durum, { tur: 'DONEM_VURGULA', id: 'selcuklu' });
    expect(durum.vurgulananDonemId).toBe('selcuklu');

    durum = atlasReducer(durum, { tur: 'KATMAN_DEGISTIR', katman: 'siyasi' });
    expect(durum.katmanlar.siyasi).toBe(false);

    durum = atlasReducer(durum, { tur: 'KATMAN_DEGISTIR', katman: 'siyasi', gorunur: true });
    expect(durum.katmanlar.siyasi).toBe(true);
  });

  it('panelleri açıp kapatır ve karşılaştır açılınca kaydı temizler', () => {
    let durum = baslangicDurumuOlustur();
    durum = atlasReducer(durum, { tur: 'KAYIT_SEC', id: 'katvan' });
    durum = atlasReducer(durum, { tur: 'PANEL_DEGISTIR', panel: 'karsilastir' });
    expect(durum.acikPanel).toBe('karsilastir');
    expect(durum.seciliKayitId).toBeNull();

    durum = atlasReducer(durum, { tur: 'PANEL_DEGISTIR', panel: 'karsilastir' });
    expect(durum.acikPanel).toBeNull();
  });

  it('URL parametrelerini okur ve duruma yazar (?yil=, ?odak=, ?anlati=)', () => {
    const okunan = urlParametreleriniOku(
      new URLSearchParams('?yil=-329&odak=gaugamela&anlati=iskender'),
    );
    expect(okunan).toEqual({ yil: -329, odak: 'gaugamela', anlati: 'iskender' });
    expect(derinBaglantiVarMi(okunan)).toBe(true);

    const durum = baslangicDurumuOlustur(okunan);
    expect(durum.yil).toBe(-329);
    expect(durum.seciliKayitId).toBe('gaugamela');
    expect(durum.aktifAnlatiId).toBe('iskender');
    expect(durum.acikPanel).toBe('iz-sur');

    const yazilan = durumdanUrlParametreleri(durum);
    expect(yazilan.get('yil')).toBe('-329');
    expect(yazilan.get('odak')).toBe('gaugamela');
    expect(yazilan.get('anlati')).toBe('iskender');
  });
});

describe('yardimcilar', () => {
  it('MÖ yıllarını doğru biçimler (yil <= 0 -> MÖ 1 - yil)', () => {
    expect(yilEtiketi(0)).toBe('MÖ 1');
    expect(yilEtiketi(-1)).toBe('MÖ 2');
    expect(yilEtiketi(-329)).toBe('MÖ 330');
    expect(yilEtiketi(-3399)).toBe('MÖ 3400');
    expect(yilEtiketi(1141)).toBe('1141');
    expect(yilAraligiEtiketi(-329, 1141)).toBe('MÖ 330–1141');
  });

  it('/zaman yönlendirme hedefini parametreleri koruyarak oluşturur', () => {
    expect(zamanYonlendirmeHedefi('?odak=mohac')).toBe('/atlas?odak=mohac');
    expect(zamanYonlendirmeHedefi('?proje_id=osmanli&odak=mohac&baslangic=1526')).toBe(
      '/projeler/osmanli/atlas?odak=mohac&yil=1526',
    );
    expect(zamanYonlendirmeHedefi('?baslangic=1520&bitis=1530')).toBe('/atlas?yil=1525');
    expect(zamanYonlendirmeHedefi('?tarih=-43-03-15')).toBe('/atlas?yil=-43');
    expect(zamanYonlendirmeHedefi('')).toBe('/atlas');
  });
});
