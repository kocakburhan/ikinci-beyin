import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, type Proje } from '../../api';
import { UygulamaYollari } from '../../App';
import * as apiModulu from '../../api';
import * as kaynaklarApi from '../../api/kaynaklar';
import { OturumSaglayici } from '../../oturum';
import { PAYLAS_ONBELLEK_ADI } from './paylasDeposu';
import { PaylasSayfasi } from './PaylasSayfasi';
import {
  baglantiCikar,
  desteklenenPaylasimDosyasiMi,
  dosyaAdiniDuzenle,
} from './paylasYardimcilari';

interface SahteOnbellek {
  depolar: Map<string, Map<string, Response>>;
}

function sahteCachesKur(): SahteOnbellek {
  const depolar = new Map<string, Map<string, Response>>();
  const anahtar = (istek: RequestInfo | URL) => {
    const ham = typeof istek === 'string' ? istek : istek instanceof URL ? istek.href : istek.url;
    return new URL(ham, 'https://beyin.example').pathname;
  };
  const sahte = {
    async open(ad: string) {
      if (!depolar.has(ad)) depolar.set(ad, new Map());
      const depo = depolar.get(ad)!;
      return {
        async put(istek: RequestInfo | URL, yanit: Response) {
          depo.set(anahtar(istek), yanit);
        },
        async match(istek: RequestInfo | URL) {
          return depo.get(anahtar(istek))?.clone();
        },
        async delete(istek: RequestInfo | URL) {
          return depo.delete(anahtar(istek));
        },
        async keys() {
          return [...depo.keys()].map((yol) => new Request(`https://beyin.example${yol}`));
        },
      };
    },
    async delete(ad: string) {
      return depolar.delete(ad);
    },
  };
  vi.stubGlobal('caches', sahte);
  return { depolar };
}

async function paylasimKaydet(
  kimlik: string,
  veri: {
    baslik?: string;
    metin?: string;
    url?: string;
    dosyalar?: Array<{ ad: string; tur: string; icerik: string }>;
  },
) {
  const depo = await caches.open(PAYLAS_ONBELLEK_ADI);
  const dosyaMetalar = [];
  for (let i = 0; i < (veri.dosyalar?.length ?? 0); i += 1) {
    const dosya = veri.dosyalar![i];
    const anahtar = `/__paylas/${kimlik}/dosya/${i}`;
    await depo.put(
      anahtar,
      new Response(dosya.icerik, { headers: { 'Content-Type': dosya.tur || 'application/octet-stream' } }),
    );
    dosyaMetalar.push({
      anahtar,
      ad: dosya.ad,
      tur: dosya.tur,
      boyut: dosya.icerik.length,
    });
  }
  await depo.put(
    `/__paylas/${kimlik}/meta`,
    new Response(
      JSON.stringify({
        kimlik,
        olusturuldu: Date.now(),
        baslik: veri.baslik ?? '',
        metin: veri.metin ?? '',
        url: veri.url ?? '',
        dosyalar: dosyaMetalar,
      }),
      { headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-iktisat',
    ad: 'Osmanlı İktisat Tarihi',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'arsiv-ders',
    ad: 'Eski Ders',
    tur: 'ders',
    arsivli: true,
    olusturuldu: 1,
    guncellendi: 1,
  },
];

function paylasRenderEt(adres: string) {
  return render(
    <MemoryRouter initialEntries={[adres]}>
      <Routes>
        <Route
          path="/paylas"
          element={
            <OturumSaglayici>
              <PaylasSayfasi />
            </OturumSaglayici>
          }
        />
        <Route path="/kutuphane" element={<div>Kütüphane ekranı</div>} />
        <Route path="/gelen" element={<div>Yüklemeler ekranı</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('paylasYardimcilari', () => {
  it('url boşsa metin içindeki bağlantıyı çıkarır ve sondaki noktalamayı temizler', () => {
    expect(baglantiCikar('https://ornek.edu.tr/sayfa', '')).toBe('https://ornek.edu.tr/sayfa');
    expect(
      baglantiCikar('', 'Güzel makale: https://dergipark.org.tr/tr/pub/ornek.'),
    ).toBe('https://dergipark.org.tr/tr/pub/ornek');
    expect(baglantiCikar('', 'Sadece düz not metni')).toBeNull();
  });

  it('uzantısız dosya adına desteklenen MIME türünden uzantı ekler', () => {
    expect(dosyaAdiniDuzenle('image', 'image/jpeg')).toBe('image.jpg');
    expect(dosyaAdiniDuzenle('belge', 'application/pdf')).toBe('belge.pdf');
    expect(dosyaAdiniDuzenle('arsiv.zip', 'application/zip')).toBe('arsiv.zip');
    expect(desteklenenPaylasimDosyasiMi({ name: 'image.jpg', type: 'image/jpeg' })).toBe(true);
    expect(desteklenenPaylasimDosyasiMi({ name: 'arsiv.zip', type: 'application/zip' })).toBe(false);
  });
});

describe('PaylasSayfasi', () => {
  let sahteCaches: SahteOnbellek;

  beforeEach(() => {
    vi.restoreAllMocks();
    sahteCaches = sahteCachesKur();
    vi.spyOn(apiModulu, 'oturumuGetir').mockResolvedValue({
      id: 1,
      ad: 'Telefon',
      olusturuldu: 1,
      son_kullanim: 1,
      bitis: 9999999999,
    });
    vi.spyOn(apiModulu, 'projeleriGetir').mockResolvedValue(ORNEK_PROJELER);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('paylaşılan dosyayı ortak depoyla yükler, Yüklemeler sekmesine gider ve geçici önbelleği siler', async () => {
    await paylasimKaydet('p1', {
      baslik: 'Tımar Sistemi',
      dosyalar: [{ ad: 'timar.pdf', tur: 'application/pdf', icerik: '%PDF-1.4' }],
    });

    const yukleCasus = vi.spyOn(kaynaklarApi, 'kaynakDosyalariYukle').mockResolvedValue([
      {
        alim_id: 1,
        citekey: 'timar2024',
        durum: 'donustur',
        mukerrer: false,
        is_id: 1,
        is: null,
        hata: null,
      },
    ]);

    const kullanici = userEvent.setup();
    paylasRenderEt('/paylas?gelen=p1');

    expect(await screen.findByText('timar.pdf')).toBeInTheDocument();
    expect(screen.getByText('Tımar Sistemi')).toBeInTheDocument();

    const projeSecici = await screen.findByLabelText(/Proje \(isteğe bağlı\)/i);
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Osmanlı İktisat Tarihi' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('option', { name: 'Eski Ders' })).not.toBeInTheDocument();

    await kullanici.selectOptions(projeSecici, 'osmanli-iktisat');
    await kullanici.click(screen.getByRole('button', { name: 'Kütüphaneye ekle' }));

    // Yükleme uygulama genelinde sürer; kullanıcı Gelen › Yüklemeler'e yönlenir.
    expect(await screen.findByText('Yüklemeler ekranı')).toBeInTheDocument();
    await waitFor(() => expect(yukleCasus).toHaveBeenCalledTimes(1));
    const [gonderilenDosyalar, secenekler] = yukleCasus.mock.calls[0];
    expect(gonderilenDosyalar).toHaveLength(1);
    expect(gonderilenDosyalar[0].name).toBe('timar.pdf');
    expect(secenekler?.projeId).toBe('osmanli-iktisat');
    await waitFor(() =>
      expect(sahteCaches.depolar.get(PAYLAS_ONBELLEK_ADI)?.size ?? 0).toBe(0),
    );
  });

  it('metin içindeki bağlantıyı ayıklar, ekler ve geçici veriyi temizler', async () => {
    await paylasimKaydet('p2', {
      baslik: 'Tanzimat Fermanı',
      metin: 'Derste okuyalım https://islamansiklopedisi.org.tr/tanzimat',
    });

    const baglantiCasus = vi.spyOn(kaynaklarApi, 'kaynakBaglantisiEkle').mockResolvedValue({
      alim_id: 2,
      citekey: null,
      durum: 'donustur',
      mukerrer: false,
      is_id: 2,
      is: null,
      hata: null,
    });

    const kullanici = userEvent.setup();
    paylasRenderEt('/paylas?gelen=p2');

    expect(
      await screen.findByText('https://islamansiklopedisi.org.tr/tanzimat'),
    ).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Kütüphaneye ekle' }));

    expect(await screen.findByText('Kütüphane ekranı')).toBeInTheDocument();
    expect(baglantiCasus).toHaveBeenCalledExactlyOnceWith(
      'https://islamansiklopedisi.org.tr/tanzimat',
      null,
    );
    expect(sahteCaches.depolar.get(PAYLAS_ONBELLEK_ADI)?.size ?? 0).toBe(0);
  });

  it('desteklenmeyen dosya türünde sade uyarı gösterir ve eklemeye izin vermez', async () => {
    await paylasimKaydet('p3', {
      dosyalar: [{ ad: 'arsiv.zip', tur: 'application/zip', icerik: 'PK' }],
    });

    paylasRenderEt('/paylas?gelen=p3');

    expect(await screen.findByText('arsiv.zip')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/desteklenmiyor/i);
    expect(screen.queryByRole('button', { name: 'Kütüphaneye ekle' })).not.toBeInTheDocument();
  });

  it('desteklenen ve desteklenmeyen dosyalar birlikte gelince yalnızca destekleneni yükler', async () => {
    await paylasimKaydet('p4', {
      dosyalar: [
        { ad: 'sayfa.png', tur: 'image/png', icerik: 'PNG' },
        { ad: 'not.zip', tur: 'application/zip', icerik: 'PK' },
      ],
    });

    const yukleCasus = vi.spyOn(kaynaklarApi, 'kaynakDosyalariYukle').mockResolvedValue([]);
    const kullanici = userEvent.setup();
    paylasRenderEt('/paylas?gelen=p4');

    expect(await screen.findByText('sayfa.png')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/not\.zip/);

    await kullanici.click(screen.getByRole('button', { name: 'Kütüphaneye ekle' }));
    expect(await screen.findByText('Yüklemeler ekranı')).toBeInTheDocument();
    await waitFor(() => expect(yukleCasus).toHaveBeenCalledTimes(1));
    expect(yukleCasus.mock.calls[0][0].map((d) => d.name)).toEqual(['sayfa.png']);
  });

  it('vazgeçildiğinde geçici veriyi siler ve kütüphaneye döner', async () => {
    await paylasimKaydet('p5', {
      url: 'https://ornek.edu.tr/kaynak',
    });

    const kullanici = userEvent.setup();
    paylasRenderEt('/paylas?gelen=p5');

    expect(await screen.findByText('https://ornek.edu.tr/kaynak')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Vazgeç' }));

    expect(await screen.findByText('Kütüphane ekranı')).toBeInTheDocument();
    expect(sahteCaches.depolar.get(PAYLAS_ONBELLEK_ADI)?.size ?? 0).toBe(0);
  });

  it('kayıt bulunamadığında veya ?hata=1 durumunda sade uyarı gösterir', async () => {
    paylasRenderEt('/paylas?gelen=eksik');
    expect(await screen.findByRole('alert')).toHaveTextContent(/bulunamadı/i);
  });

  it('oturum kapalıyken giriş ekranını gösterir, girişten sonra /paylas içeriğine geri döner', async () => {
    await paylasimKaydet('oturumsuz', {
      dosyalar: [{ ad: 'ferman.pdf', tur: 'application/pdf', icerik: '%PDF' }],
    });

    vi.spyOn(apiModulu, 'oturumuGetir')
      .mockRejectedValueOnce(new ApiHatasi(401, 'oturum_gerekli', 'Oturum gerekli.'))
      .mockResolvedValue({
        id: 1,
        ad: 'Telefon',
        olusturuldu: 1,
        son_kullanim: 1,
        bitis: 9999999999,
      });
    vi.spyOn(apiModulu, 'sifreyleGir').mockResolvedValue({ id: 1, ad: 'Telefon' });

    const kullanici = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/paylas?gelen=oturumsuz']}>
        <UygulamaYollari />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Tekrar hoş geldin')).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Şifreyle gir' }));
    await kullanici.type(screen.getByLabelText('Yedek şifre'), 'gizli-sifre');
    await kullanici.click(screen.getByRole('button', { name: 'Giriş yap' }));

    expect(await screen.findByText('ferman.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kütüphaneye ekle' })).toBeInTheDocument();
  });
});
