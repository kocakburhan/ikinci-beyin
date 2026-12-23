import { expect, it, vi } from 'vitest';
import type { MotorSecenekleri } from './arayuz';
import { atlasMotoruOlustur } from './index';

const { haritalar, SahteHarita } = vi.hoisted(() => {
  class SahteHarita {
    constructor(public ayar: { interactive: boolean; pixelRatio: number }) {
      haritalar.push(this);
    }
    on = vi.fn();
    once = vi.fn();
    getCanvas = () => document.createElement('canvas');
    getCenter = () => ({ lat: 2, wrap: () => ({ toArray: () => [1, 2] }) });
    getZoom = () => 3;
    getPitch = () => 0;
    getBearing = () => 0;
    isStyleLoaded = () => true;
    getProjection = vi.fn(() => ({ type: 'mercator' }));
    setProjection = vi.fn();
    jumpTo = vi.fn();
    flyTo = vi.fn();
    remove = vi.fn();
    setMissingStyleImageResolver = vi.fn();
    triggerRepaint = vi.fn();
  }
  const haritalar: SahteHarita[] = [];
  return { haritalar, SahteHarita };
});
vi.mock('maplibre-gl', () => ({ Map: SahteHarita, setWorkerUrl: vi.fn(), addProtocol: vi.fn() }));

function ayarlar(): MotorSecenekleri {
  return {
    kap: document.createElement('div'),
    dizin: {
      atif: '',
      surum: '',
      siyasi: '',
      etiketler: '',
      glifler: '',
      zemin: { kara: '', sehirler: '', kabartma: '' },
    },
    tema: 'acik',
    kip: 'onizleme',
    azaltilmisHareket: true,
    baslangic: { yil: 0, kadraj: { merkez: [30, 20], yakinlik: 4 } },
  };
}
it('yüklenmeden kapatılan motor yüzey bırakmaz', async () => {
  const o = ayarlar();
  atlasMotoruOlustur(o).yokEt();
  await vi.dynamicImportSettled();
  expect(o.kap.childElementCount).toBe(0);
});
it('ilk çağrıları saklar, önizleme etkileşimsiz ve azaltılmış harekette uçuşsuzdur', async () => {
  const o = ayarlar();
  const m = atlasMotoruOlustur(o);
  m.kadrajaGit({ merkez: [10, 12], yakinlik: 6 }, { ucus: true });
  await vi.dynamicImportSettled();
  const h = haritalar.at(-1)!;
  expect(h.ayar.interactive).toBe(false);
  expect(h.ayar.pixelRatio).toBeLessThanOrEqual(2);
  expect(h.jumpTo).toHaveBeenCalledWith(expect.objectContaining({ center: [12, 10], zoom: 6 }));
  expect(h.flyTo).not.toHaveBeenCalled();
  m.yokEt();
  expect(h.remove).toHaveBeenCalledOnce();
});
it('azaltılmış harekette de projeksiyon geçişini etkiler üzerinden animasyonsuz yapar', async () => {
  const o = ayarlar();
  const m = atlasMotoruOlustur({ ...o, kip: 'tam', azaltilmisHareket: true });
  m.kadrajaGit({ merkez: [36, 58], yakinlik: 2 }, { ucus: true });
  await vi.dynamicImportSettled();
  const h = haritalar.at(-1)!;
  expect(h.setProjection).toHaveBeenCalledWith({ type: 'globe' });
  expect(h.jumpTo).toHaveBeenCalledOnce();
  expect(h.flyTo).not.toHaveBeenCalled();
  m.yokEt();
});
it('perdeyi oynatmak yeni harita kurmaz veya çizim istemez', async () => {
  const o = ayarlar();
  const m = atlasMotoruOlustur({ ...o, kip: 'tam' });
  m.karsilastir({ solYil: 0, sagYil: 1, perde: 0.5 });
  await vi.dynamicImportSettled();
  const sag = haritalar.at(-1)!;
  expect(o.kap.childElementCount).toBe(2);
  m.karsilastir({ solYil: 0, sagYil: 1, perde: 0.7 });
  expect(sag.triggerRepaint).not.toHaveBeenCalled();
  expect(haritalar.at(-1)).toBe(sag);
  m.karsilastir(null);
  expect(sag.remove).toHaveBeenCalledOnce();
  m.yokEt();
  expect(o.kap.childElementCount).toBe(0);
});
