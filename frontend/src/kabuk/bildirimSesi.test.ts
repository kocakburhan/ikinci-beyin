import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BILDIRIM_SESI_YOLU,
  bildirimSesiAcikMi,
  bildirimSesiCal,
  bildirimSesiniAyarla,
} from './bildirimSesi';

describe('bildirimSesi', () => {
  const orijinalAudio = globalThis.Audio;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    globalThis.Audio = orijinalAudio;
    vi.restoreAllMocks();
  });

  it('varsayılan olarak açıktır ve ayarı localStorage üzerinden saklar', () => {
    expect(bildirimSesiAcikMi()).toBe(true);
    bildirimSesiniAyarla(false);
    expect(localStorage.getItem('beyin-bildirim-sesi')).toBe('kapali');
    expect(bildirimSesiAcikMi()).toBe(false);
    bildirimSesiniAyarla(true);
    expect(localStorage.getItem('beyin-bildirim-sesi')).toBe('acik');
    expect(bildirimSesiAcikMi()).toBe(true);
  });

  it('sesi %70 düzeyinde çalar ve oynatma reddedilirse sessizce geçer', async () => {
    const play = vi.fn().mockRejectedValue(new DOMException('Engellendi', 'NotAllowedError'));
    const ornek = { volume: 1, play };
    const AudioCasusu = vi.fn(() => ornek);
    globalThis.Audio = AudioCasusu as unknown as typeof Audio;

    expect(() => bildirimSesiCal()).not.toThrow();
    expect(AudioCasusu).toHaveBeenCalledWith(BILDIRIM_SESI_YOLU);
    expect(ornek.volume).toBe(0.7);
    expect(play).toHaveBeenCalledTimes(1);

    await Promise.resolve();
  });
});
