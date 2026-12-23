/* Workbox uygulama dosyalarını yönetir. Bu bölüm yalnızca oturumlu veriyi ve bildirimleri yönetir. */
const OKUMA = 'beyin-ozel-okuma-v1';
const PDF = 'beyin-ozel-pdf-v1';
const OTURUM = 'beyin-ozel-oturum-v1';
const PAYLAS = 'beyin-paylas-v1';
const PDF_SINIRI = 25 * 1024 * 1024;
const PDF_ADET = 8;
const OKUMA_ADET = 100;
const OTURUM_OMRU = 24 * 60 * 60 * 1000;
const PAYLAS_ADET = 10;
const PAYLAS_OMRU = 24 * 60 * 60 * 1000;
const OTURUM_YOLU = '/api/oturum';
const PAYLAS_YOLU = '/paylas';
let nesil = 0;
let cikisSuruyor = 0;
let onbellekIslemi = Promise.resolve();

function siraliIslem(islem) {
  const sonuc = onbellekIslemi.then(islem);
  onbellekIslemi = sonuc.catch(() => {});
  return sonuc;
}

function ozelVeriyiSil() {
  nesil += 1;
  return siraliIslem(async () => {
    await Promise.all([OKUMA, PDF, OTURUM].map((ad) => caches.delete(ad)));
  });
}

async function oku(ad, istek) {
  try {
    return await caches.match(istek, { cacheName: ad });
  } catch {
    return undefined;
  }
}

function kaydet(ad, istek, yanit, sinir, istekNesli) {
  return siraliIslem(async () => {
    if (istekNesli !== nesil || cikisSuruyor) {
      void yanit.body?.cancel().catch(() => {});
      return;
    }
    const depo = await caches.open(ad);
    await depo.put(istek, yanit);
    const anahtarlar = await depo.keys();
    await Promise.all(anahtarlar.slice(0, Math.max(0, anahtarlar.length - sinir))
      .map((anahtar) => depo.delete(anahtar)));
  });
}

function oturumGecerli(yanit) {
  const zaman = Number(yanit?.headers.get('X-Beyin-Kayit-Zamani'));
  return zaman > 0 && Date.now() - zaman <= OTURUM_OMRU;
}

function hataYaniti(status, hata, mesaj) {
  return new Response(JSON.stringify({ hata, mesaj }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function agdan(istek) {
  const yanit = await fetch(istek);
  if (yanit.status === 401) await ozelVeriyiSil().catch(() => {});
  return yanit;
}

async function agOncelikli(olay, ad) {
  const istek = olay.request;
  const istekNesli = nesil;
  let yanit;
  try {
    yanit = await agdan(istek);
  } catch (hata) {
    if (cikisSuruyor || istekNesli !== nesil) throw hata;
    const kayit = await oku(ad, istek);
    if (cikisSuruyor || istekNesli !== nesil) throw hata;
    if (ad === OTURUM) {
      return oturumGecerli(kayit)
        ? kayit
        : hataYaniti(401, 'oturum_gerekli', 'Devam etmek için bağlantı kurup giriş yapın.');
    }
    if (kayit && oturumGecerli(await oku(OTURUM, OTURUM_YOLU)) && istekNesli === nesil) {
      return kayit;
    }
    throw hata;
  }
  if (yanit.status === 200 && yanit.headers.get('content-type')?.startsWith('application/json')) {
    const kopya = yanit.clone();
    const kayit = ad === OTURUM
      ? new Response(kopya.body, {
          headers: { 'Content-Type': 'application/json', 'X-Beyin-Kayit-Zamani': String(Date.now()) },
        })
      : kopya;
    olay.waitUntil(kaydet(ad, istek, kayit, ad === OTURUM ? 1 : OKUMA_ADET, istekNesli).catch(() => {}));
  } else if (yanit.status === 404 && ad === OKUMA) {
    olay.waitUntil(siraliIslem(async () => {
      const depo = await caches.open(ad);
      await depo.delete(istek);
    }).catch(() => {}));
  }
  return yanit;
}

async function pdfAraligi(yanit, aralik) {
  if (!aralik) return yanit;
  const eslesme = /^bytes=(\d*)-(\d*)$/.exec(aralik);
  const boyut = Number(yanit.headers.get('content-length'));
  const bas = eslesme?.[1] ? Number(eslesme[1]) : Math.max(0, boyut - Number(eslesme?.[2]));
  const son = eslesme?.[1] && eslesme[2] ? Math.min(Number(eslesme[2]), boyut - 1) : boyut - 1;
  if (!eslesme || (!eslesme[1] && !eslesme[2]) || !Number.isSafeInteger(bas) || bas > son) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${boyut}` } });
  }
  const belge = await yanit.blob();
  const basliklar = new Headers(yanit.headers);
  basliklar.set('Content-Length', String(son - bas + 1));
  basliklar.set('Content-Range', `bytes ${bas}-${son}/${boyut}`);
  return new Response(belge.slice(bas, son + 1), { status: 206, headers: basliklar });
}

async function pdfOnbellekOncelikli(olay) {
  const istek = olay.request;
  const istekNesli = nesil;
  if (!cikisSuruyor && oturumGecerli(await oku(OTURUM, OTURUM_YOLU))) {
    const kayit = await oku(PDF, istek);
    if (kayit && istekNesli === nesil) return pdfAraligi(kayit, istek.headers.get('range'));
  }

  // PDF okuyucu akışı iptal edip aralıklı okumaya geçse de tam kopya kaydedilebilsin.
  const bagimsizIstek = new Request(istek, { signal: new AbortController().signal });
  const yanit = await agdan(bagimsizIstek);
  const boyut = Number(yanit.headers.get('content-length'));
  const kodlama = yanit.headers.get('content-encoding');
  if (yanit.status === 200 && yanit.headers.get('content-type')?.split(';')[0] === 'application/pdf'
      && boyut > 0 && boyut <= PDF_SINIRI && (!kodlama || kodlama === 'identity')) {
    olay.waitUntil(kaydet(PDF, istek, yanit.clone(), PDF_ADET, istekNesli).catch(() => {}));
  }
  return yanit;
}

async function oturumDegisimi(istek, yol) {
  const cikis = yol === '/api/cikis';
  if (cikis) cikisSuruyor += 1;
  try {
    if (cikis) await ozelVeriyiSil();
    const eskiOturum = yol.startsWith('/api/oturumlar/') ? await oku(OTURUM, OTURUM_YOLU) : null;
    const yanit = await agdan(istek);
    if (yanit.ok) {
      const kendiCihazi = eskiOturum && String((await eskiOturum.json()).id) === yol.split('/').at(-1);
      if (cikis || kendiCihazi) {
        await ozelVeriyiSil();
        await caches.delete(PAYLAS).catch(() => {});
        const abonelik = await self.registration.pushManager?.getSubscription().catch(() => null);
        await abonelik?.unsubscribe().catch(() => {});
        const bildirimler = await self.registration.getNotifications().catch(() => []);
        for (const bildirim of bildirimler) bildirim.close();
      } else if (yol.startsWith('/api/giris/')) {
        await ozelVeriyiSil();
      }
    }
    return yanit;
  } finally {
    if (cikis) cikisSuruyor -= 1;
  }
}

function paylasimKimligi() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function metinAl(deger) {
  return typeof deger === 'string' ? deger.trim() : '';
}

async function paylasimTemizle(depo) {
  const anahtarlar = await depo.keys();
  const simdi = Date.now();
  const kayitlar = [];

  for (const anahtar of anahtarlar) {
    const yol = new URL(typeof anahtar === 'string' ? anahtar : anahtar.url, self.location.origin).pathname;
    if (!/^\/__paylas\/[^/]+\/meta$/.test(yol)) continue;
    const yanit = await oku(PAYLAS, anahtar);
    let veri = null;
    try {
      veri = yanit ? await yanit.json() : null;
    } catch {
      veri = null;
    }
    const olusturuldu = typeof veri?.olusturuldu === 'number' ? veri.olusturuldu : 0;
    const dosyalar = Array.isArray(veri?.dosyalar)
      ? veri.dosyalar.map((d) => d?.anahtar).filter((k) => typeof k === 'string')
      : [];
    kayitlar.push({ metaAnahtar: anahtar, olusturuldu, dosyalar });
  }

  kayitlar.sort((a, b) => b.olusturuldu - a.olusturuldu);
  const silinecekler = kayitlar.filter(
    (kayit, indeks) => indeks >= PAYLAS_ADET || (kayit.olusturuldu > 0 && simdi - kayit.olusturuldu > PAYLAS_OMRU),
  );
  await Promise.all(
    silinecekler.flatMap((kayit) => [
      depo.delete(kayit.metaAnahtar),
      ...kayit.dosyalar.map((dosyaAnahtari) => depo.delete(dosyaAnahtari)),
    ]),
  );
}

async function paylasimYakala(istek) {
  try {
    const form = await istek.formData();
    const baslik = metinAl(form.get('title'));
    const metin = metinAl(form.get('text'));
    const url = metinAl(form.get('url'));
    const gelenDosyalar = form
      .getAll('files')
      .filter((oge) => oge && typeof oge === 'object' && typeof oge.arrayBuffer === 'function');

    const kimlik = paylasimKimligi();
    const depo = await caches.open(PAYLAS);
    const dosyalar = [];

    for (let i = 0; i < gelenDosyalar.length; i += 1) {
      const dosya = gelenDosyalar[i];
      const anahtar = `/__paylas/${kimlik}/dosya/${i}`;
      const tur = typeof dosya.type === 'string' ? dosya.type : '';
      const ad = typeof dosya.name === 'string' && dosya.name.trim() ? dosya.name : `dosya-${i + 1}`;
      const boyut = typeof dosya.size === 'number' ? dosya.size : 0;
      await depo.put(
        anahtar,
        new Response(dosya, {
          headers: { 'Content-Type': tur || 'application/octet-stream' },
        }),
      );
      dosyalar.push({ anahtar, ad, tur, boyut });
    }

    const meta = {
      kimlik,
      olusturuldu: Date.now(),
      baslik,
      metin,
      url,
      dosyalar,
    };
    await depo.put(
      `/__paylas/${kimlik}/meta`,
      new Response(JSON.stringify(meta), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }),
    );
    await paylasimTemizle(depo).catch(() => {});

    return new Response(null, {
      status: 303,
      headers: { Location: `${PAYLAS_YOLU}?gelen=${encodeURIComponent(kimlik)}` },
    });
  } catch {
    return new Response(null, {
      status: 303,
      headers: { Location: `${PAYLAS_YOLU}?hata=1` },
    });
  }
}

self.addEventListener('fetch', (olay) => {
  const { request } = olay;
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin) return;
  if (request.method === 'POST' && pathname === PAYLAS_YOLU) {
    olay.respondWith(paylasimYakala(request));
    return;
  }
  if (!pathname.startsWith('/api/')) return;

  if ((request.method === 'POST' && [
    '/api/cikis', '/api/giris/sifre', '/api/giris/eslestir', '/api/giris/passkey/bitir',
  ].includes(pathname)) || (request.method === 'DELETE' && pathname.startsWith('/api/oturumlar/'))) {
    olay.respondWith(oturumDegisimi(request, pathname));
  } else if (request.method === 'GET' && pathname === OTURUM_YOLU) {
    olay.respondWith(agOncelikli(olay, OTURUM));
  } else if (request.method === 'GET' && (
    ['/api/wiki', '/api/wiki/sayfa'].includes(pathname)
      || /^\/api\/kaynaklar\/(?!ara$)[^/]+(?:\/(?:metin|sayfalar))?$/.test(pathname)
  )) {
    olay.respondWith(agOncelikli(olay, OKUMA));
  } else if (request.method === 'GET' && /^\/api\/kaynaklar\/[^/]+\/dosya$/.test(pathname)) {
    olay.respondWith(pdfOnbellekOncelikli(olay));
  } else if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && pathname !== '/api/wiki/var') {
    olay.respondWith(agdan(request).catch(() =>
      hataYaniti(503, 'baglanti_hatasi', 'Değişiklik yapmak için internet bağlantısı gerekli.'),
    ));
  } else {
    // Diğer cevaplar saklanmaz. Oturum iptali tüm özel kopyaları geçersiz kılar.
    olay.respondWith(agdan(request));
  }
});

const BILDIRIM_YOLLARI = {
  degisiklik: '/degisiklikler',
  kaynak: '/kutuphane',
  tekrar: '/tekrar',
  sinav: '/projeler/',
  takvim: '/takvim',
  atlas: '/atlas',
  bilgi: '/',
};

function bildirimHedefi(tur, hedef) {
  const yol = Object.hasOwn(BILDIRIM_YOLLARI, tur) ? BILDIRIM_YOLLARI[tur] : '/';
  if (typeof hedef !== 'string' || !hedef.startsWith('/') || hedef.startsWith('//')) return '/';
  try {
    const adres = new URL(hedef, self.location.origin);
    const gecerli = tur === 'sinav'
      ? /^\/projeler\/[^/]+\/sinav(?:\/[^/]+)?$/.test(adres.pathname)
      : tur === 'bilgi'
        ? adres.pathname === '/' && Boolean(adres.searchParams.get('bilgi'))
        : adres.pathname === yol;
    if (adres.origin === self.location.origin && gecerli) return adres.href;
  } catch {
    // Geçersiz hedef ana ekrana açılır.
  }
  return '/';
}

self.addEventListener('push', (olay) => {
  let veri;
  try {
    veri = olay.data?.json();
  } catch {
    veri = null;
  }
  const baslik = typeof veri?.baslik === 'string' && veri.baslik ? veri.baslik : 'İkinci Beyin';
  const metin = typeof veri?.metin === 'string' ? veri.metin : 'Yeni bir bildirimin var.';
  const hedef = bildirimHedefi(veri?.tur, veri?.hedef);
  const anahtar = typeof veri?.anahtar === 'string' ? veri.anahtar : null;
  const etiket = typeof veri?.etiket === 'string' && veri.etiket ? veri.etiket : null;
  const eylemler = Array.isArray(veri?.eylemler) ? veri.eylemler : [];
  const actions = [];
  if (eylemler.includes('ertele')) actions.push({ action: 'ertele', title: '10 dk ertele' });
  if (eylemler.includes('ac')) actions.push({ action: 'ac', title: 'Aç' });

  olay.waitUntil((async () => {
    const acik = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }).catch(() => []);
    const odaklilar = acik.filter((istemci) => istemci.visibilityState === 'visible' && istemci.focused);

    const secenekler = {
      body: metin,
      icon: '/simge-192.png',
      badge: '/favicon-64.png',
      data: { hedef, anahtar },
      tag: etiket || (Object.hasOwn(BILDIRIM_YOLLARI, veri?.tur) ? veri.tur : 'beyin'),
      ...(etiket ? { renotify: true } : {}),
      ...(actions.length > 0 ? { actions } : {}),
      ...(typeof veri?.zaman === 'number' && Number.isFinite(veri.zaman)
        ? { timestamp: veri.zaman < 1e12 ? veri.zaman * 1000 : veri.zaman }
        : {}),
      ...(odaklilar.length > 0 ? { silent: true } : {}),
    };

    for (const istemci of odaklilar) {
      istemci.postMessage({
        tip: 'beyin-bildirim',
        tur: veri?.tur ?? null,
        metin,
        baslik,
        hedef,
        anahtar,
        eylemler,
      });
    }

    await self.registration.showNotification(baslik, secenekler);
  })());
});

self.addEventListener('notificationclick', (olay) => {
  olay.notification.close();
  const veri = olay.notification.data;
  const anahtar = veri && typeof veri === 'object' ? veri.anahtar : null;
  if (olay.action === 'ertele') {
    olay.waitUntil(
      anahtar
        ? fetch('/api/takvim/hatirlatmalar/ertele', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-Beyin': '1' },
            body: JSON.stringify({ anahtar, dk: 10 }),
          }).catch(() => {})
        : Promise.resolve(),
    );
    return;
  }

  olay.waitUntil((async () => {
    const hamHedef = typeof veri === 'string' ? veri : (veri?.hedef || '/');
    const hedef = new URL(hamHedef, self.location.origin);
    if (hedef.origin !== self.location.origin) return;
    const acik = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const ayni = acik.find((istemci) => istemci.url === hedef.href);
    if (ayni) {
      await ayni.focus();
      return;
    }
    const uygulama = acik.find((istemci) => new URL(istemci.url).origin === hedef.origin);
    const gezilen = await uygulama?.navigate(hedef.href).catch(() => null);
    if (gezilen) await gezilen.focus();
    else await self.clients.openWindow(hedef.href);
  })());
});
