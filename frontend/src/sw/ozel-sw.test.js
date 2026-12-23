// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://beyin.example';
const SW = readFileSync(new URL('./ozel-sw.js', import.meta.url), 'utf8');

function duzenek(istemciler = []) {
  const depolar = new Map();
  const dinleyiciler = new Map();
  const adres = (istek) => new URL(istek.url ?? istek, ORIGIN).href;
  const caches = {
    async open(ad) {
      if (!depolar.has(ad)) depolar.set(ad, new Map());
      const depo = depolar.get(ad);
      return {
        async put(istek, yanit) { depo.set(adres(istek), yanit); },
        async keys() { return [...depo.keys()]; },
        async delete(istek) { return depo.delete(adres(istek)); },
      };
    },
    async match(istek, { cacheName }) { return depolar.get(cacheName)?.get(adres(istek))?.clone(); },
    async delete(ad) { return depolar.delete(ad); },
  };
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const fetch = vi.fn();
  const self = {
    location: { origin: ORIGIN },
    registration: { showNotification, getNotifications: async () => [] },
    clients: { matchAll: async () => istemciler, openWindow },
    addEventListener: (tur, fonksiyon) => dinleyiciler.set(tur, fonksiyon),
  };
  runInNewContext(SW, { self, caches, fetch, URL, Response, Request, Headers, AbortController });

  async function istek(yol, init) {
    let yanit;
    const beklenen = [];
    dinleyiciler.get('fetch')({
      request: new Request(adres(yol), init),
      respondWith: (sonuc) => { yanit = sonuc; },
      waitUntil: (sonuc) => beklenen.push(sonuc),
    });
    const sonuc = await yanit;
    await Promise.all(beklenen);
    return sonuc;
  }

  async function olay(tur, veri) {
    const beklenen = [];
    dinleyiciler.get(tur)({ ...veri, waitUntil: (sonuc) => beklenen.push(sonuc) });
    await Promise.all(beklenen);
  }

  return { depolar, fetch, istek, olay, showNotification, openWindow };
}

describe('Okuma önbelleği ve bildirimler', () => {
  it('ağdan gelen yeni içeriği saklar, çevrimdışı okutur ve çıkışta siler', async () => {
    const { depolar, fetch, istek } = duzenek();
    const wiki = '/api/wiki/sayfa?yol=wiki%2Fkavramlar%2Ftimar.md';
    fetch.mockResolvedValueOnce(Response.json({ id: 1 }));
    await istek('/api/oturum');
    fetch.mockResolvedValueOnce(Response.json({ govde: 'Eski' }));
    await istek(wiki);
    fetch.mockResolvedValueOnce(Response.json({ govde: 'Yeni' }));
    await istek(wiki);
    fetch.mockRejectedValue(new TypeError('Çevrimdışı'));
    expect(await (await istek(wiki)).json()).toEqual({ govde: 'Yeni' });
    expect((await istek('/api/oturum')).status).toBe(200);
    expect((await istek('/api/wiki/sayfa', { method: 'PATCH' })).status).toBe(503);
    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect((await istek('/api/cikis', { method: 'POST' })).status).toBe(204);
    expect(depolar.size).toBe(0);
    expect((await istek('/api/oturum')).status).toBe(401);
    await expect(istek(wiki)).rejects.toThrow('Çevrimdışı');
  });

  it('PDF için ağ yerine kayıtlı kopyadan aralık döndürür ve sınırları uygular', async () => {
    const { depolar, fetch, istek } = duzenek();
    fetch.mockResolvedValueOnce(Response.json({ id: 1 }));
    await istek('/api/oturum');
    const kaynak = (sira) => '/api/kaynaklar/ornek-' + sira + '/dosya';
    for (let i = 0; i < 9; i += 1) {
      fetch.mockResolvedValueOnce(new Response('123456', {
        headers: { 'Content-Type': 'application/pdf', 'Content-Length': '6' },
      }));
      await istek(kaynak(i));
    }
    fetch.mockResolvedValueOnce(new Response('büyük', {
      headers: { 'Content-Type': 'application/pdf', 'Content-Length': String(26 * 1024 * 1024) },
    }));
    await istek(kaynak(9));
    expect(depolar.get('beyin-ozel-pdf-v1').size).toBe(8);
    fetch.mockRejectedValue(new TypeError('Çevrimdışı'));
    const parca = await istek(kaynak(1), { headers: { range: 'bytes=1-3' } });
    expect(parca.status).toBe(206);
    expect(parca.headers.get('content-range')).toBe('bytes 1-3/6');
    expect(await parca.text()).toBe('234');
    await expect(istek(kaynak(0))).rejects.toThrow('Çevrimdışı');
    await expect(istek(kaynak(9))).rejects.toThrow('Çevrimdışı');
  });

  it('bildirimi gösterir, ekrana gider ve dış adresi reddeder', async () => {
    const { olay, showNotification, openWindow } = duzenek();
    const close = vi.fn();
    await olay('push', { data: { json: () => ({ tur: 'tekrar', hedef: '/tekrar', metin: 'Bugünkü tekrarların hazır.' }) } });
    const [baslik, secenekler] = showNotification.mock.calls[0];
    expect(baslik).toBe('İkinci Beyin');
    expect(secenekler.data).toEqual({ hedef: ORIGIN + '/tekrar', anahtar: null });
    await olay('notificationclick', { notification: { close, data: secenekler.data } });
    await olay('notificationclick', { notification: { close, data: 'https://baska.example/' } });
    expect(close).toHaveBeenCalledTimes(2);
    expect(openWindow).toHaveBeenCalledExactlyOnceWith(ORIGIN + '/tekrar');
  });

  it('bilgi bildirimini aynı tür etiketiyle gösterir ve güvenli hedefi korur', async () => {
    const { olay, showNotification } = duzenek();
    const gonder = (hedef) => olay('push', { data: { json: () => ({ tur: 'bilgi', hedef, metin: 'Senden bir bilgi bekleniyor.' }) } });
    await gonder('/?bilgi=ders%3A1%3Asinav');
    await gonder('/?bilgi=profil%3Aokul');
    await gonder('/tekrar?bilgi=ders%3A1%3Asinav');
    await gonder('/?baska=1');
    const cagrilar = showNotification.mock.calls.map(([, secenek]) => secenek);
    expect(cagrilar.map((secenek) => secenek.data.hedef)).toEqual([
      ORIGIN + '/?bilgi=ders%3A1%3Asinav',
      ORIGIN + '/?bilgi=profil%3Aokul',
      '/',
      '/',
    ]);
    // Aynı türden yeni bildirim eskisinin yerine geçer: etiket sürekli 'bilgi'.
    expect(cagrilar.map((secenek) => secenek.tag)).toEqual(['bilgi', 'bilgi', 'bilgi', 'bilgi']);
    expect(cagrilar[0].renotify).toBeUndefined();
  });

  it('takvim bildirimini takvim ekranına açar', async () => {
    const { olay, showNotification } = duzenek();
    await olay('push', { data: { json: () => ({ tur: 'takvim', hedef: '/takvim?gorunum=bugun', metin: 'Bugün 2 görev.' }) } });
    await olay('push', { data: { json: () => ({ tur: 'takvim', hedef: '/tekrar', metin: 'x' }) } });
    expect(showNotification.mock.calls.map(([, secenek]) => secenek.data.hedef)).toEqual([
      ORIGIN + '/takvim?gorunum=bugun', '/',
    ]);
  });

  it('sınav bildirimini proje sınav ekranına açar, başka yolu ana ekrana çevirir', async () => {
    const { olay, showNotification } = duzenek();
    const gonder = (hedef) => olay('push', { data: { json: () => ({ tur: 'sinav', hedef, metin: 'Sınav değerlendirildi.' }) } });
    await gonder('/projeler/tarih/sinav/deneme%201.md');
    await gonder('/projeler/tarih/sinav');
    await gonder('/sinav/tarih');
    await gonder('/projeler/tarih/sohbet');
    expect(showNotification.mock.calls.map(([, secenek]) => secenek.data.hedef)).toEqual([
      ORIGIN + '/projeler/tarih/sinav/deneme%201.md',
      ORIGIN + '/projeler/tarih/sinav',
      '/',
      '/',
    ]);
  });

  it('takvim hatırlatmasında başlık, etiket, eylemler, zaman ve sorguyu korur', async () => {
    const { olay, showNotification } = duzenek();
    await olay('push', {
      data: {
        json: () => ({
          tur: 'takvim',
          baslik: 'Tez girişini yaz',
          metin: "14:00'te başlıyor · 30 dk sonra",
          hedef: '/takvim?gorunum=hafta&tarih=2026-12-16&ac=gorev:0f1e2d',
          etiket: 'takvim:gorev:0f1e2d:2026-12-16T14:00',
          anahtar: 'gorev:0f1e2d:2026-12-16T14:00',
          eylemler: ['ertele', 'ac'],
          zaman: 1797400800,
        }),
      },
    });
    const [baslik, secenekler] = showNotification.mock.calls[0];
    expect(baslik).toBe('Tez girişini yaz');
    expect(secenekler.body).toBe("14:00'te başlıyor · 30 dk sonra");
    expect(secenekler.tag).toBe('takvim:gorev:0f1e2d:2026-12-16T14:00');
    expect(secenekler.renotify).toBe(true);
    expect(secenekler.timestamp).toBe(1797400800000);
    expect(secenekler.silent).toBeUndefined();
    expect(secenekler.actions).toEqual([
      { action: 'ertele', title: '10 dk ertele' },
      { action: 'ac', title: 'Aç' },
    ]);
    expect(secenekler.data).toEqual({
      hedef: ORIGIN + '/takvim?gorunum=hafta&tarih=2026-12-16&ac=gorev:0f1e2d',
      anahtar: 'gorev:0f1e2d:2026-12-16T14:00',
    });
  });

  it('görünür ve odaklı pencere varsa bildirimi sessiz gösterir ve postMessage gönderir', async () => {
    const odaklı = { visibilityState: 'visible', focused: true, postMessage: vi.fn(), url: ORIGIN + '/' };
    const arkaPlan = { visibilityState: 'hidden', focused: false, postMessage: vi.fn(), url: ORIGIN + '/tekrar' };
    const { olay, showNotification } = duzenek([odaklı, arkaPlan]);

    await olay('push', {
      data: {
        json: () => ({
          tur: 'takvim',
          baslik: 'Seminer',
          metin: 'Şimdi başlıyor · 14:00',
          hedef: '/takvim?gorunum=hafta&ac=etkinlik:e1',
          anahtar: 'etkinlik:e1:2026-12-16T14:00',
          eylemler: ['ertele', 'ac'],
        }),
      },
    });

    const [, secenekler] = showNotification.mock.calls[0];
    expect(secenekler.silent).toBe(true);
    expect(odaklı.postMessage).toHaveBeenCalledWith({
      tip: 'beyin-bildirim',
      tur: 'takvim',
      baslik: 'Seminer',
      metin: 'Şimdi başlıyor · 14:00',
      hedef: ORIGIN + '/takvim?gorunum=hafta&ac=etkinlik:e1',
      anahtar: 'etkinlik:e1:2026-12-16T14:00',
      eylemler: ['ertele', 'ac'],
    });
    expect(arkaPlan.postMessage).not.toHaveBeenCalled();
  });

  it('ertele eyleminde API çağrısı yapar, pencere açmaz ve hatayı yutar', async () => {
    const { olay, fetch, openWindow } = duzenek();
    const close = vi.fn();
    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await olay('notificationclick', {
      action: 'ertele',
      notification: {
        close,
        data: { hedef: ORIGIN + '/takvim', anahtar: 'gorev:g1:2026-12-16T14:00' },
      },
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(openWindow).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith('/api/takvim/hatirlatmalar/ertele', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Beyin': '1' },
      body: JSON.stringify({ anahtar: 'gorev:g1:2026-12-16T14:00', dk: 10 }),
    });

    fetch.mockRejectedValueOnce(new Error('Ağ hatası'));
    await expect(
      olay('notificationclick', {
        action: 'ertele',
        notification: {
          close,
          data: { hedef: ORIGIN + '/takvim', anahtar: 'gorev:g1:2026-12-16T14:00' },
        },
      }),
    ).resolves.toBeUndefined();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('ac eyleminde hedef pencereyi açar', async () => {
    const { olay, openWindow } = duzenek();
    const close = vi.fn();
    await olay('notificationclick', {
      action: 'ac',
      notification: {
        close,
        data: { hedef: ORIGIN + '/takvim?gorunum=hafta&ac=gorev:g1', anahtar: 'gorev:g1:2026-12-16T14:00' },
      },
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(openWindow).toHaveBeenCalledWith(ORIGIN + '/takvim?gorunum=hafta&ac=gorev:g1');
  });

  it('POST /paylas isteğini sunucuya göndermeden önbelleğe kaydedip 303 ile yönlendirir', async () => {
    const { depolar, fetch, istek } = duzenek();
    const form = new FormData();
    form.set('title', 'Osmanlı Maliyesi');
    form.set('text', 'İncele: https://ornek.edu.tr/makale');
    form.append('files', new File(['%PDF-1.4 icerik'], 'maliye.pdf', { type: 'application/pdf' }));

    const yanit = await istek('/paylas', { method: 'POST', body: form });
    expect(fetch).not.toHaveBeenCalled();
    expect(yanit.status).toBe(303);

    const konum = yanit.headers.get('location');
    expect(konum).toMatch(/^\/paylas\?gelen=/);
    const kimlik = new URL(konum, ORIGIN).searchParams.get('gelen');
    expect(kimlik).toBeTruthy();

    const paylasDeposu = depolar.get('beyin-paylas-v1');
    expect(paylasDeposu).toBeDefined();
    const metaYanit = paylasDeposu.get(`${ORIGIN}/__paylas/${kimlik}/meta`);
    expect(metaYanit).toBeDefined();
    const meta = await metaYanit.clone().json();
    expect(meta.baslik).toBe('Osmanlı Maliyesi');
    expect(meta.metin).toBe('İncele: https://ornek.edu.tr/makale');
    expect(meta.dosyalar).toHaveLength(1);
    expect(meta.dosyalar[0].ad).toBe('maliye.pdf');
    expect(meta.dosyalar[0].tur).toBe('application/pdf');

    const dosyaYanit = paylasDeposu.get(`${ORIGIN}${meta.dosyalar[0].anahtar}`);
    expect(dosyaYanit).toBeDefined();
    expect(await dosyaYanit.clone().text()).toBe('%PDF-1.4 icerik');
  });

  it('bekleyen paylaşım 401 ve giriş sırasında korunur, çıkışta silinir', async () => {
    const { depolar, fetch, istek } = duzenek();
    const form = new FormData();
    form.set('url', 'https://ornek.edu.tr/kaynak');
    const yanit = await istek('/paylas', { method: 'POST', body: form });
    expect(yanit.status).toBe(303);
    expect(depolar.has('beyin-paylas-v1')).toBe(true);

    fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await istek('/api/oturum');
    expect(depolar.has('beyin-paylas-v1')).toBe(true);

    fetch.mockResolvedValueOnce(Response.json({ id: 1, ad: 'Telefon' }));
    await istek('/api/giris/sifre', { method: 'POST' });
    expect(depolar.has('beyin-paylas-v1')).toBe(true);

    fetch.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await istek('/api/cikis', { method: 'POST' });
    expect(depolar.has('beyin-paylas-v1')).toBe(false);
  });

  it('bozuk POST /paylas isteğinde /paylas?hata=1 adresine yönlendirir', async () => {
    const { fetch, istek } = duzenek();
    const yanit = await istek('/paylas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"bozuk":true}',
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(yanit.status).toBe(303);
    expect(yanit.headers.get('location')).toBe('/paylas?hata=1');
  });
});
