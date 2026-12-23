import { describe, expect, it } from 'vitest';
import type { ArkaPlanCalistiran } from '../../api';
import {
  beklemeAciklamasi,
  calistiranMetni,
  dusunmeDuzeyiMetni,
  gecenSureMetni,
  goreliZamanMetni,
  ilerlemeSinirla,
  isCalistiranBilgisi,
  siradakiAdGruplari,
  sureBicimle,
  tamamlanmaSuresiMetni,
} from './yardimcilar';

const ORNEK_OPENCODE: ArkaPlanCalistiran = {
  baglanti: 'opencode',
  baglanti_adi: 'OpenCode',
  model: 'opencode-go/muse-ember-1.1-free',
  model_adi: 'Muse Ember 1.1',
  effort: 'max',
};

const ORNEK_CHATGPT: ArkaPlanCalistiran = {
  baglanti: 'codex',
  baglanti_adi: 'ChatGPT',
  model: 'gpt-6-luna',
  model_adi: 'GPT-6 Luna',
  effort: 'high',
};

describe('dusunmeDuzeyiMetni', () => {
  it('tüm bilinen düşünme düzeylerini Türkçeye çevirir', () => {
    expect(dusunmeDuzeyiMetni('minimal')).toBe('en düşük');
    expect(dusunmeDuzeyiMetni('low')).toBe('düşük');
    expect(dusunmeDuzeyiMetni('medium')).toBe('orta');
    expect(dusunmeDuzeyiMetni('high')).toBe('yüksek');
    expect(dusunmeDuzeyiMetni('xhigh')).toBe('çok yüksek');
    expect(dusunmeDuzeyiMetni('max')).toBe('en yüksek');
  });

  it('bilinmeyen veya boş değerlerde null döner', () => {
    expect(dusunmeDuzeyiMetni('ultra')).toBeNull();
    expect(dusunmeDuzeyiMetni('')).toBeNull();
    expect(dusunmeDuzeyiMetni(null)).toBeNull();
    expect(dusunmeDuzeyiMetni(undefined)).toBeNull();
  });
});

describe('calistiranMetni ve isCalistiranBilgisi', () => {
  it('bağlantı, model ve düşünme düzeyini birleştirir', () => {
    expect(calistiranMetni(ORNEK_OPENCODE)).toBe(
      'OpenCode · Muse Ember 1.1 · en yüksek düşünme',
    );
    expect(calistiranMetni(ORNEK_CHATGPT)).toBe(
      'ChatGPT · GPT-6 Luna · yüksek düşünme',
    );
  });

  it('model veya bilinmeyen effort eksikse göstermeden birleştirir', () => {
    expect(
      calistiranMetni({
        baglanti: 'codex',
        baglanti_adi: 'ChatGPT',
        model: null,
        model_adi: null,
        effort: 'bilinmeyen',
      }),
    ).toBe('ChatGPT');
  });

  it('calistiran doluysa kendi bilgisini döndürür', () => {
    expect(
      isCalistiranBilgisi(
        { calistiran: ORNEK_CHATGPT, yapay_zeka: true, durum: 'calisiyor' },
        ORNEK_OPENCODE,
      ),
    ).toEqual({
      metin: 'ChatGPT · GPT-6 Luna · yüksek düşünme',
      ton: 'codex',
      tahmini: false,
    });
  });

  it('calistiran null ve yapay_zeka false ise Uygulama döndürür', () => {
    expect(
      isCalistiranBilgisi(
        { calistiran: null, yapay_zeka: false, durum: 'bekliyor' },
        ORNEK_OPENCODE,
      ),
    ).toEqual({
      metin: 'Uygulama',
      ton: 'uygulama',
      tahmini: false,
    });
  });

  it('calistiran null, yapay_zeka true ve bekliyorsa varsayılan arka planı gösterir', () => {
    expect(
      isCalistiranBilgisi(
        { calistiran: null, yapay_zeka: true, durum: 'bekliyor' },
        ORNEK_OPENCODE,
      ),
    ).toEqual({
      metin: 'OpenCode · Muse Ember 1.1 · en yüksek düşünme tarafından yapılacak',
      ton: 'opencode',
      tahmini: true,
    });
  });

  it('calistiran null, yapay_zeka true ve bitmişse Bilinmiyor döndürür', () => {
    expect(
      isCalistiranBilgisi(
        { calistiran: null, yapay_zeka: true, durum: 'bitti' },
        ORNEK_OPENCODE,
      ),
    ).toEqual({
      metin: 'Bilinmiyor',
      ton: 'bilinmiyor',
      tahmini: false,
    });
  });
});

describe('süre ve zaman biçimlendirme', () => {
  it('süreleri okunaklı Türkçe biçime çevirir', () => {
    expect(sureBicimle(0)).toBe('1 sn');
    expect(sureBicimle(25)).toBe('25 sn');
    expect(sureBicimle(60)).toBe('1 dk');
    expect(sureBicimle(42 * 60 + 18)).toBe('42 dk');
    expect(sureBicimle(3600)).toBe('1 sa');
    expect(sureBicimle(3600 + 15 * 60)).toBe('1 sa 15 dk');
    expect(sureBicimle(86400 * 2)).toBe('2 gün');
    expect(sureBicimle(86400 + 3 * 3600)).toBe('1 gün 3 sa');
  });

  it('geçen süre ve tamamlanma süresini hesaplar', () => {
    expect(gecenSureMetni(1000, 1000 + 42 * 60)).toBe('42 dk');
    expect(gecenSureMetni(null, 2000)).toBeNull();
    expect(tamamlanmaSuresiMetni(1000, 1180)).toBe('3 dk');
    expect(tamamlanmaSuresiMetni(1200, 1000)).toBeNull();
  });

  it('göreli zamanı biçimler', () => {
    const simdi = 1_765_700_000;
    expect(goreliZamanMetni(simdi - 20, simdi)).toBe('az önce');
    expect(goreliZamanMetni(simdi - 12 * 60, simdi)).toBe('12 dk önce');
    expect(goreliZamanMetni(simdi - 3 * 3600, simdi)).toBe('3 sa önce');
    expect(goreliZamanMetni(simdi - 2 * 86400, simdi)).toBe('2 gün önce');
    expect(goreliZamanMetni(null, simdi)).toBeNull();
  });
});

describe('beklemeAciklamasi', () => {
  it('kota bekleyen ve sonraki denemesi olan işte saatli açıklama üretir', () => {
    const simdiTarih = new Date(2026, 11, 14, 17, 0, 0);
    const sonrakiTarih = new Date(2026, 11, 14, 18, 30, 0);
    const sonuc = beklemeAciklamasi(
      {
        kota_bekliyor: true,
        ertelendi: true,
        sonraki_deneme: Math.floor(sonrakiTarih.getTime() / 1000),
      },
      Math.floor(simdiTarih.getTime() / 1000),
    );
    expect(sonuc).toBe("Kullanım sınırı bekleniyor · 18:30'da sürecek");
  });

  it('sadece ertelenmiş işte yeniden deneme açıklaması üretir', () => {
    const simdiTarih = new Date(2026, 11, 14, 17, 0, 0);
    const sonrakiTarih = new Date(2026, 11, 14, 17, 15, 0);
    const sonuc = beklemeAciklamasi(
      {
        kota_bekliyor: false,
        ertelendi: true,
        sonraki_deneme: Math.floor(sonrakiTarih.getTime() / 1000),
      },
      Math.floor(simdiTarih.getTime() / 1000),
    );
    expect(sonuc).toBe("Ertelendi · 17:15'te yeniden denenecek");
  });

  it('normal bekleyen işte null döner', () => {
    expect(
      beklemeAciklamasi(
        { kota_bekliyor: false, ertelendi: false, sonraki_deneme: null },
        1_765_700_000,
      ),
    ).toBeNull();
  });
});

describe('siradakiAdGruplari ve ilerlemeSinirla', () => {
  it('sıradaki işleri ada göre gruplar ve adete göre sıralar', () => {
    const gruplar = siradakiAdGruplari([
      { ad: 'Kart üretimi' },
      { ad: 'Kaynak işleme' },
      { ad: 'Kaynak işleme' },
      { ad: 'Ansiklopedi bakımı' },
      { ad: 'Kaynak işleme' },
    ]);
    expect(gruplar).toEqual([
      { ad: 'Kaynak işleme', adet: 3 },
      { ad: 'Ansiklopedi bakımı', adet: 1 },
      { ad: 'Kart üretimi', adet: 1 },
    ]);
  });

  it('ilerlemeyi 0-100 aralığına sınırlar', () => {
    expect(ilerlemeSinirla(-5)).toBe(0);
    expect(ilerlemeSinirla(42.6)).toBe(43);
    expect(ilerlemeSinirla(140)).toBe(100);
    expect(ilerlemeSinirla(Number.NaN)).toBe(0);
  });
});


describe('çalışan iş', () => {
  it('kim yaptığı henüz yazılmamışsa arka plan seçimini gösterir', () => {
    const arkaPlan = { baglanti: 'opencode', baglanti_adi: 'OpenCode', model: 'm', model_adi: 'Muse Ember 1.1', effort: 'max' };
    expect(isCalistiranBilgisi({ calistiran: null, yapay_zeka: true, durum: 'calisiyor' }, arkaPlan)).toEqual({
      metin: 'OpenCode · Muse Ember 1.1 · en yüksek düşünme', ton: 'opencode', tahmini: true,
    });
  });
});
