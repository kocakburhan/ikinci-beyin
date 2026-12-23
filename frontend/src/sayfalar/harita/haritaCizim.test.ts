import { describe, expect, it, vi } from 'vitest';
import type { HaritaDugumu, HaritaOku } from '../../api';
import {
  baglantiEgrisi,
  disaAktarimVerisiSuz,
  haritayiBaglamaCiz,
  kenarNoktasi,
  metniSar,
  okEgrisi,
} from './haritaCizim';

function dugum(
  id: string,
  ust: string | null,
  ek: Partial<HaritaDugumu> = {},
): HaritaDugumu {
  return {
    id,
    ust,
    baslik: id,
    aciklama: '',
    renk: null,
    yazan: 'kullanici',
    oneri: false,
    ansiklopedi: [],
    kaynaklar: [],
    ...ek,
  };
}

function sahteCtx() {
  const cagrilar: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn(() => cagrilar.push('fillRect')),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arcTo: vi.fn(),
    quadraticCurveTo: vi.fn(() => cagrilar.push('curve')),
    stroke: vi.fn(() => cagrilar.push('stroke')),
    fill: vi.fn(() => cagrilar.push('fill')),
    setLineDash: vi.fn(),
    fillText: vi.fn((metin: string) => cagrilar.push(`text:${metin}`)),
    measureText: vi.fn((metin: string) => ({ width: metin.length * 8 })),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, cagrilar };
}

describe('haritaCizim', () => {
  it('kenarNoktasi kutu kenarında kesişimi doğru hesaplar', () => {
    const pSag = kenarNoktasi({ x: 0, y: 0 }, { x: 200, y: 0 }, 100, 60);
    expect(pSag).toEqual({ x: 50, y: 0 });

    const pAlt = kenarNoktasi({ x: 0, y: 0 }, { x: 0, y: 200 }, 100, 60);
    expect(pAlt).toEqual({ x: 0, y: 30 });
  });

  it('öneri kutuları, öneri altındaki kutuları ve öneri okları dışa aktarımdan çıkarır', () => {
    const dugumler = [
      dugum('kok', null),
      dugum('a1', 'kok'),
      dugum('a2', 'kok', { oneri: true }),
      dugum('a2-c1', 'a2'),
    ];
    const oklar: HaritaOku[] = [
      { id: 'o1', kaynak: 'kok', hedef: 'a1', etiket: 'normal', yazan: 'kullanici', oneri: false },
      { id: 'o2', kaynak: 'kok', hedef: 'a1', etiket: 'öneri ok', yazan: 'ai', oneri: true },
      { id: 'o3', kaynak: 'a1', hedef: 'a2', etiket: 'öneriye', yazan: 'kullanici', oneri: false },
    ];

    const suzulen = disaAktarimVerisiSuz({ dugumler, oklar });
    expect(suzulen.dugumler.map((d) => d.id)).toEqual(['kok', 'a1']);
    expect(suzulen.oklar.map((o) => o.id)).toEqual(['o1']);
  });

  it('haritayı bağlama çizer: önerileri atlar, katlananları gizler, ok etiketini ve metinleri yazar', () => {
    const { ctx, cagrilar } = sahteCtx();
    const sonuc = haritayiBaglamaCiz(ctx, {
      veri: {
        dugumler: [
          dugum('kok', null, { baslik: 'II. Meşrutiyet', aciklama: '1908 anayasa dönemi' }),
          dugum('a1', 'kok', { baslik: 'Nedenler' }),
          dugum('a1-c1', 'a1', { baslik: 'Gizli Alt Dal' }),
          dugum('a2', 'kok', { baslik: 'Sonuçlar' }),
          dugum('a3', 'kok', { baslik: 'Öneri Dal', oneri: true }),
        ],
        oklar: [
          {
            id: 'o1',
            kaynak: 'a1',
            hedef: 'a2',
            etiket: 'doğrudan etkiledi',
            yazan: 'kullanici',
            oneri: false,
          },
        ],
      },
      katlananlar: new Set(['a1']),
      koyuTema: false,
    });

    expect(sonuc.dugumSayisi).toBe(3); // kok, a1, a2 (a1-c1 katlı, a3 öneri)
    expect(sonuc.okSayisi).toBe(1);
    expect(cagrilar).toContain('text:II. Meşrutiyet');
    expect(cagrilar).toContain('text:Nedenler');
    expect(cagrilar).toContain('text:doğrudan etkiledi');
    expect(cagrilar).not.toContain('text:Gizli Alt Dal');
    expect(cagrilar).not.toContain('text:Öneri Dal');
  });

  it('metni satır sonlarını koruyarak sarar', () => {
    const { ctx } = sahteCtx();
    const satirlar = metniSar(ctx, 'Birinci satır\nİkinci çok uzun bir satır metni', 80);
    expect(satirlar[0]).toBe('Birinci');
    expect(satirlar.length).toBeGreaterThanOrEqual(4);
  });

  it('bağlantı ve ok eğrileri geçerli başlangıç, orta ve bitiş noktaları döner', () => {
    const a = { id: 'kok', ust: null, x: 0, y: 0, genislik: 200, yukseklik: 80, derinlik: 0, aci: 0 };
    const b = { id: 'a1', ust: 'kok', x: 0, y: -220, genislik: 180, yukseklik: 70, derinlik: 1, aci: -Math.PI / 2 };
    const bag = baglantiEgrisi(a, b);
    expect(bag.bas.y).toBe(-40);
    expect(bag.son.y).toBe(-185);

    const ok = okEgrisi(a, b);
    expect(Number.isFinite(ok.orta.x)).toBe(true);
    expect(Number.isFinite(ok.orta.y)).toBe(true);
  });
});
