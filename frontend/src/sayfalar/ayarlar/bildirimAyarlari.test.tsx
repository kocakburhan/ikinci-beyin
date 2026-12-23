import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CevrimdisiSeridi } from '../../cevrimdisi/CevrimdisiSeridi';
import { BildirimAyarlari } from './bildirimAyarlari';

const TERCIHLER = {
  degisiklik: true, kaynak: true, tekrar: false, sinav: true, bilgi: true, israr: 'sakin',
  tekrar_saati: '19:00',
  cihaz_abone: false, vapid_acik_anahtar: 'BA',
};

afterEach(() => vi.unstubAllGlobals());

describe('Bildirim ayarları', () => {
  it('izni kullanıcı dokununca ister ve yalnız bu cihazın aboneliğini değiştirir', async () => {
    const kullanici = userEvent.setup();
    const abone = { toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/test' }), unsubscribe: vi.fn().mockResolvedValue(true) };
    const subscribe = vi.fn().mockResolvedValue(abone);
    const getSubscription = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(abone);
    vi.stubGlobal('PushManager', function () {});
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', { requestPermission });
    const onceki = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }) },
    });
    const fetchMock = vi.fn((_: string, init?: RequestInit) => Promise.resolve(
      init?.method === 'GET' ? Response.json(TERCIHLER) : new Response(null, { status: 204 }),
    ));
    vi.stubGlobal('fetch', fetchMock);

    try {
      render(<BildirimAyarlari />);
      const anahtar = await screen.findByRole('switch', { name: 'Bu cihazda bildirimler' });
      await waitFor(() => expect(anahtar).toBeEnabled());
      expect(requestPermission).not.toHaveBeenCalled();
      await kullanici.click(anahtar);
      expect(await screen.findByText('Bu cihazda bildirimler açıldı.')).toBeInTheDocument();
      expect(requestPermission).toHaveBeenCalledOnce();
      expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([4]) });
      expect(fetchMock).toHaveBeenCalledWith('/api/bildirim/abonelik', expect.objectContaining({ method: 'POST' }));
      await kullanici.click(anahtar);
      expect(await screen.findByText('Bu cihazda bildirimler kapatıldı.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith('/api/bildirim/abonelik', expect.objectContaining({ method: 'DELETE' }));
      expect(abone.unsubscribe).toHaveBeenCalledOnce();
    } finally {
      if (onceki) Object.defineProperty(navigator, 'serviceWorker', onceki);
      else Reflect.deleteProperty(navigator, 'serviceWorker');
    }
  });

  it('ortak tercihleri kaydeder ve çevrimdışıyken açıklamayla birlikte yazmayı kapatır', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn((_: string, init?: RequestInit) => Promise.resolve(Response.json(
      init?.method === 'PUT' ? { ...TERCIHLER, tekrar: true } : TERCIHLER,
    )));
    vi.stubGlobal('fetch', fetchMock);
    const bagli = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    try {
      render(<><CevrimdisiSeridi /><BildirimAyarlari /></>);
      const tekrar = await screen.findByRole('switch', { name: 'Tekrar hatırlatmaları' });
      await kullanici.click(tekrar);
      const bilgi = await screen.findByRole('switch', { name: 'Senden beklenen bilgiler' });
      await kullanici.click(bilgi);
      await kullanici.click(screen.getByRole('radio', { name: 'Israrlı' }));
      const kaydet = screen.getByRole('button', { name: 'Bildirim tercihlerini kaydet' });
      await kullanici.click(kaydet);
      await screen.findByText('Bildirim tercihleri kaydedildi.');
      expect(fetchMock).toHaveBeenCalledWith('/api/bildirim/tercihler', expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          degisiklik: true, kaynak: true, tekrar: true, sinav: true,
          bilgi: false, israr: 'israrli', tekrar_saati: '19:00',
        }),
      }));

      bagli.mockReturnValue(false);
      act(() => window.dispatchEvent(new Event('offline')));
      expect(screen.getByText('Çevrimdışısın · kaydedilmiş sayfalar açılabilir')).toBeInTheDocument();
      expect(tekrar).toBeDisabled();
      expect(kaydet).toBeDisabled();
    } finally {
      bagli.mockRestore();
    }
  });
});
