import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, istek, yetkisizDinleyicisiAyarla } from './istemci';

describe('API istemcisi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    yetkisizDinleyicisiAyarla(null);
  });

  it('durum değiştiren isteklerde X-Beyin: 1 başlığı ve credentials: include gönderir', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await istek('/api/projeler', { yontem: 'POST', govde: { ad: 'Test' } });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projeler',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        headers: expect.objectContaining({
          'X-Beyin': '1',
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('GET isteklerinde X-Beyin başlığı eklemez', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await istek('/api/projeler');

    const secenekler = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(secenekler.headers).toEqual({});
  });

  it('hata gövdesini ApiHatasi olarak çevirir ve 401de dinleyiciyi çağırır', async () => {
    const yetkisiz = vi.fn();
    yetkisizDinleyicisiAyarla(yetkisiz);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ hata: 'oturum_gerekli', mesaj: 'Devam etmek için giriş yapın.' }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(istek('/api/projeler')).rejects.toEqual(
      expect.objectContaining({
        name: 'ApiHatasi',
        durum: 401,
        kod: 'oturum_gerekli',
        mesaj: 'Devam etmek için giriş yapın.',
      }),
    );
    expect(yetkisiz).toHaveBeenCalledTimes(1);
  });

  it('429 yanıtında Retry-After süresini ApiHatasi içine taşır', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ hata: 'giris_kilitli', mesaj: 'Çok fazla deneme yapıldı.' }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '900',
          },
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      await istek('/api/giris/sifre', { yontem: 'POST', govde: {}, yetkisizBildir: false });
      expect.fail('Hata fırlatılmalıydı');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiHatasi);
      expect((err as ApiHatasi).beklemeSaniyesi).toBe(900);
    }
  });
});
