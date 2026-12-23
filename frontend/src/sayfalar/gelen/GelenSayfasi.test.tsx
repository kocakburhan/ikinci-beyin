import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GelenSayfasi from '../GelenSayfasi';
import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import type { IsKaydi } from '../../api/tipler';
import { GELEN_DEGISTI_OLAYI } from './api';
import * as gelenApi from './api';
import { YuklemeDeposu, YuklemeSaglayici } from '../../bilesenler/yukleme';
import type { Yakalama } from './tipler';
import { girdiyiAyir, goreliZaman, ilerlemeOzeti } from './yardimcilar';

const PROJELER = [
  { id: 'osmanli-ii', ad: 'Osmanlı Tarihi II', tur: 'ders', arsivli: false, olusturuldu: 1, guncellendi: 1 },
];

function yakalama(ek: Partial<Yakalama> = {}): Yakalama {
  return {
    id: 'yakalama-2026-12-07-1000-aaaaaaaaaaaa',
    tip: 'yakalama',
    yakalama_turu: 'link',
    url: 'https://ornek.org/makale',
    yakalandi: '2026-12-07T10:00',
    alan: null,
    guvenilmez: true,
    durum: 'bekliyor',
    dosya_adi: null,
    onizleme: null,
    alim: null,
    is: null,
    ...ek,
  };
}

function is(ek: Partial<IsKaydi> = {}): IsKaydi {
  return {
    id: 5, tur: 'x', yuk: '{}', durum: 'calisiyor', deneme: 0, en_fazla_deneme: 3,
    sonraki_deneme: null, hata_mesaji: null, olusturuldu: 1, guncellendi: 1, basladi: 1,
    bitti: null, kira_bitis: null, ilerleme: 40, ilerleme_metni: null, ...ek,
  };
}

type Cagri = { url: string; yontem: string; govde: unknown };
let cagrilar: Cagri[];
let listeler: Record<string, Yakalama[]>;
let yanitlayici: (c: Cagri) => unknown;

function yanit(veri: unknown, durum = 200) {
  return new Response(JSON.stringify(veri), { status: durum, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  cagrilar = [];
  listeler = { bekliyor: [], islendi: [], reddedildi: [] };
  yanitlayici = () => ({});
  vi.stubGlobal('fetch', vi.fn(async (girdi: string, secenek?: RequestInit) => {
    const yontem = secenek?.method ?? 'GET';
    const govde = typeof secenek?.body === 'string' ? JSON.parse(secenek.body) : secenek?.body;
    const c = { url: String(girdi), yontem, govde };
    cagrilar.push(c);
    if (c.url === '/api/projeler') return yanit(PROJELER);
    if (c.url.startsWith('/api/gelen-kutusu?durum=')) {
      return yanit(listeler[new URL(c.url, 'http://x').searchParams.get('durum')!]);
    }
    return yanit(yanitlayici(c), c.yontem === 'POST' ? 202 : 200);
  }));
});

afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function ciz() {
  return render(
    <YuklemeSaglayici depo={new YuklemeDeposu()}>
      <MemoryRouter><GelenSayfasi /></MemoryRouter>
    </YuklemeSaglayici>,
  );
}

describe('Gelen kutusu', () => {
  it('sekmelere göre listeler', async () => {
    listeler.bekliyor = [yakalama()];
    listeler.islendi = [yakalama({ id: 'yakalama-2026-12-06-0900-bbbbbbbbbbbb', durum: 'islendi', url: null, yakalama_turu: 'pdf', dosya_adi: 'darling.pdf' })];
    const kullanici = userEvent.setup();
    ciz();
    expect(await screen.findByText('https://ornek.org/makale')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('tab', { name: 'İşlenenler' }));
    expect(await screen.findByText('darling.pdf')).toBeInTheDocument();
    expect(cagrilar.some((c) => c.url === '/api/gelen-kutusu?durum=islendi')).toBe(true);
    await kullanici.click(screen.getByRole('tab', { name: 'Reddedilenler' }));
    expect(await screen.findByText('Reddedilen bir şey yok')).toBeInTheDocument();
  });

  it('metin önizlemesini düz metin olarak çizer', async () => {
    const kotu = '<script>window.__x=1</script><b>kalın</b>';
    listeler.bekliyor = [yakalama({ yakalama_turu: 'metin', url: null, onizleme: kotu })];
    const kullanici = userEvent.setup();
    const { container } = ciz();
    await kullanici.click((await screen.findAllByRole('button', { name: /script/ }))[0]);
    const onizleme = screen.getByRole('region', { name: 'İçerik önizlemesi' });
    expect(onizleme.textContent).toContain(kotu);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('reddeder ve geri alır', async () => {
    const kayit = yakalama();
    listeler.bekliyor = [kayit];
    yanitlayici = () => ({});
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: /ornek\.org/ }));
    listeler.bekliyor = [];
    listeler.reddedildi = [{ ...kayit, durum: 'reddedildi' }];
    await kullanici.click(screen.getByRole('button', { name: 'Reddet' }));
    const reddet = cagrilar.find((c) => c.yontem === 'PATCH')!;
    expect(reddet.url).toBe(`/api/gelen-kutusu/${kayit.id}`);
    expect(reddet.govde).toEqual({ durum: 'reddedildi' });
    const geriAl = await screen.findByRole('button', { name: 'Geri al' });
    listeler.bekliyor = [kayit];
    listeler.reddedildi = [];
    await kullanici.click(geriAl);
    await waitFor(() => expect(cagrilar.filter((c) => c.yontem === 'PATCH')).toHaveLength(2));
    expect(cagrilar.filter((c) => c.yontem === 'PATCH')[1].govde).toEqual({ durum: 'bekliyor' });
  });

  it('onayla kalıcı siler ve gelen rozeti için olayı yayınlar', async () => {
    const kayit = yakalama({ yakalama_turu: 'pdf', url: null, dosya_adi: 'ders.pdf' });
    listeler.bekliyor = [kayit];
    yanitlayici = (c) => {
      if (c.yontem === 'DELETE') listeler.bekliyor = [];
      return {};
    };
    const kullanici = userEvent.setup();
    const olay = vi.fn();
    window.addEventListener(GELEN_DEGISTI_OLAYI, olay);
    try {
      ciz();
      await kullanici.click(await screen.findByRole('button', { name: /ders.pdf/ }));
      await kullanici.click(screen.getByRole('button', { name: 'Kalıcı olarak sil' }));
      const onay = within(screen.getByRole('dialog', { name: 'Yakalamayı kalıcı olarak sil' }));
      expect(onay.getByText(/dosya da silinecek/)).toBeInTheDocument();
      expect(olay).not.toHaveBeenCalled();
      await kullanici.click(onay.getByRole('button', { name: 'Kalıcı olarak sil' }));
      expect(await screen.findByText('Gelen kutun boş')).toBeInTheDocument();
      expect(olay).toHaveBeenCalledTimes(1);
      expect(cagrilar.find((c) => c.yontem === 'DELETE')?.url).toBe(`/api/gelen-kutusu/${kayit.id}`);
    } finally {
      window.removeEventListener(GELEN_DEGISTI_OLAYI, olay);
    }
  });

  it('projeye bağlar', async () => {
    const kayit = yakalama();
    listeler.bekliyor = [kayit];
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: /ornek\.org/ }));
    const ayrinti = screen.getByLabelText('Yakalama ayrıntısı');
    await waitFor(() => expect(within(ayrinti).getByRole('option', { name: 'Osmanlı Tarihi II' })).toBeInTheDocument());
    await kullanici.selectOptions(within(ayrinti).getByLabelText('Proje'), 'osmanli-ii');
    await kullanici.click(within(ayrinti).getByRole('button', { name: 'Projeye bağla' }));
    await waitFor(() => expect(cagrilar.some((c) => c.yontem === 'PATCH')).toBe(true));
    expect(cagrilar.find((c) => c.yontem === 'PATCH')!.govde).toEqual({ durum: 'bekliyor', alan: 'osmanli-ii' });
  });

  it('kaynağa dönüştürür', async () => {
    const kayit = yakalama();
    listeler.bekliyor = [kayit];
    yanitlayici = () => ({ alim_id: 1, citekey: null, durum: 'donustur', is_id: 7, is: null, hata: null });
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: /ornek\.org/ }));
    const ayrinti = screen.getByLabelText('Yakalama ayrıntısı');
    await waitFor(() => expect(within(ayrinti).getByRole('option', { name: 'Osmanlı Tarihi II' })).toBeInTheDocument());
    await kullanici.selectOptions(within(ayrinti).getByLabelText('Proje'), 'osmanli-ii');
    await kullanici.click(within(ayrinti).getByRole('button', { name: 'Kaynağa dönüştür' }));
    const c = cagrilar.find((x) => x.url.endsWith('/kaynaga-donustur'))!;
    expect(c.yontem).toBe('POST');
    expect(c.govde).toEqual({ proje_id: 'osmanli-ii' });
    await waitFor(() => expect(cagrilar.some((x) => x.url === '/api/gelen-kutusu?durum=islendi')).toBe(true));
  });

  it('hızlı yakalamada bağlantı ve metni doğru gönderir', async () => {
    yanitlayici = () => ({ id: 'x', durum: 'bekliyor', is_id: 1 });
    const kullanici = userEvent.setup();
    ciz();
    const kutu = await screen.findByLabelText('Hızlı yakala');
    await kullanici.type(kutu, 'https://ornek.org/a');
    await kullanici.click(screen.getByRole('button', { name: 'Gönder' }));
    await waitFor(() => expect(cagrilar.some((c) => c.yontem === 'POST')).toBe(true));
    expect(cagrilar.find((c) => c.yontem === 'POST')!.govde).toEqual({ url: 'https://ornek.org/a' });
    await kullanici.type(kutu, 'Vizede iki soru');
    await kullanici.selectOptions(screen.getByLabelText('Yakalanan için proje'), 'osmanli-ii');
    await kullanici.click(screen.getByRole('button', { name: 'Gönder' }));
    await waitFor(() => expect(cagrilar.filter((c) => c.yontem === 'POST')).toHaveLength(2));
    expect(cagrilar.filter((c) => c.yontem === 'POST')[1].govde).toEqual({ metin: 'Vizede iki soru', proje_id: 'osmanli-ii' });
  });

  it('dosyayı ortak depoyla yükler, Yüklemeler sekmesine geçer ve başarılıyı listeler', async () => {
    let bitir: (() => void) | undefined;
    const casus = vi.spyOn(gelenApi, 'dosyaYakalaIlerlemeli').mockImplementation(
      (_dosya, secenekler) =>
        new Promise((coz) => {
          secenekler?.onIlerleme?.({ yuklenen: 1, toplam: 2, yuzde: 50 });
          bitir = () => coz({ id: 'x', durum: 'bekliyor', is_id: 1 });
        }),
    );
    const kullanici = userEvent.setup();
    ciz();
    const girdi = await screen.findByTestId('dosya-girdisi');
    await kullanici.upload(girdi, new File(['abc'], 'not.pdf', { type: 'application/pdf' }));

    await waitFor(() => expect(casus).toHaveBeenCalledTimes(1));
    expect(casus.mock.calls[0][0].name).toBe('not.pdf');
    expect(screen.getByRole('tab', { name: /Yüklemeler/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('progressbar', { name: /not\.pdf/ })).toHaveAttribute('aria-valuenow', '67');

    // Başka sekmeye geçip dönünce yükleme hâlâ görünür.
    await kullanici.click(screen.getByRole('tab', { name: 'İşlenenler' }));
    await kullanici.click(screen.getByRole('tab', { name: /Yüklemeler/ }));
    expect(screen.getByRole('progressbar', { name: /not\.pdf/ })).toBeInTheDocument();

    await act(async () => bitir?.());
    const liste = await screen.findByRole('list', { name: 'Başarıyla yüklenenler' });
    expect(within(liste).getByText('not.pdf')).toBeInTheDocument();
    expect(within(liste).getByText(/Gelen kutusu/)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('işlemdekileri artan aralıkla yoklar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    listeler.islendi = [yakalama({ durum: 'islendi', alim: { alim_id: 1, citekey: null, durum: 'donustur', is_id: 5, is: is(), hata: null } })];
    ciz();
    await screen.findByText('Gelen kutun boş');
    const kullanici = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await kullanici.click(screen.getByRole('tab', { name: 'İşlenenler' }));
    expect(await screen.findByText('Hazırlanıyor · %40')).toBeInTheDocument();
    const say = () => cagrilar.filter((c) => c.url === '/api/gelen-kutusu?durum=islendi').length;
    const once = say();
    listeler.islendi = [yakalama({ durum: 'islendi', alim: { alim_id: 1, citekey: 'k', durum: 'hazir', is_id: 5, is: is({ durum: 'bitti', ilerleme: 100 }), hata: null } })];
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(say()).toBeGreaterThan(once);
    expect(await screen.findByText('Kaynak hazır')).toBeInTheDocument();
    const sonra = say();
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(say()).toBe(sonra);
  });

  it('boş durumu ve paylaşma ipucunu gösterir', async () => {
    ciz();
    expect(await screen.findByText('Gelen kutun boş')).toBeInTheDocument();
    expect(screen.getByText(/“Paylaş” ile gönderdiğin/)).toBeInTheDocument();
  });

  it('hata durumunda tekrar dene sunar', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockImplementation(async (u: string) =>
      u === '/api/projeler' ? yanit([]) : yanit({ hata: 'x', mesaj: 'Gelen kutusu okunamadı.' }, 500));
    ciz();
    expect(await screen.findByText('Gelen kutusu okunamadı.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekrar dene' })).toBeInTheDocument();
  });

  it('teknik sözcükleri göstermez', async () => {
    listeler.bekliyor = [yakalama({ alim: { alim_id: 1, citekey: 'k', durum: 'hata', is_id: 5, is: is({ durum: 'hata', hata_mesaji: 'json hatası citekey' }), hata: 'sha256' } })];
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: /ornek\.org/ }));
    const metin = document.body.textContent ?? '';
    expect(metin).not.toMatch(/harness|commit|token|json|frontmatter|edtf|citekey|sha256|api/i);
    expect(metin).toContain('İşlem tamamlanamadı');
  });

  it('çevrimdışıyken yazma düğmelerini devre dışı bırakır, çevrimiçi olunca açar', async () => {
    const kullanici = userEvent.setup();
    listeler.bekliyor = [yakalama({ id: 'y-1', url: 'https://ornek.org/bir' })];
    ciz();

    await screen.findByText('https://ornek.org/bir');
    await kullanici.type(screen.getByLabelText('Hızlı yakala'), 'Yeni bir not');
    await kullanici.click(screen.getByRole('button', { name: /https:\/\/ornek\.org\/bir/i }));
    await kullanici.selectOptions(screen.getByLabelText('Proje'), 'osmanli-ii');

    const hizliGonder = screen.getByRole('button', { name: 'Gönder' });
    const dosyaSec = screen.getByRole('button', { name: 'Dosya seç' });
    const projeyeBagla = screen.getByRole('button', { name: 'Projeye bağla' });
    const kaynagaDonustur = screen.getByRole('button', { name: 'Kaynağa dönüştür' });
    const reddet = screen.getByRole('button', { name: 'Reddet' });

    for (const dugme of [hizliGonder, dosyaSec, projeyeBagla, kaynagaDonustur, reddet]) {
      expect(dugme).toBeEnabled();
    }

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    for (const dugme of [hizliGonder, dosyaSec, projeyeBagla, kaynagaDonustur, reddet]) {
      expect(dugme).toBeDisabled();
      expect(dugme).toHaveAttribute('aria-describedby', 'cevrimdisi-aciklama');
      expect(dugme).toHaveAttribute('title', BAGLANTI_GEREKLI);
    }
    expect(screen.getByRole('tab', { name: 'İşlenenler' })).toBeEnabled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    for (const dugme of [hizliGonder, dosyaSec, projeyeBagla, kaynagaDonustur, reddet]) {
      expect(dugme).toBeEnabled();
      expect(dugme).not.toHaveAttribute('aria-describedby');
      expect(dugme).not.toHaveAttribute('title', BAGLANTI_GEREKLI);
    }
  });
});

describe('yardımcılar', () => {
  it('göreli zamanı Türkçe yazar', () => {
    const simdi = new Date('2026-12-07T12:00').getTime();
    expect(goreliZaman('2026-12-07T10:00', simdi)).toBe('2 saat önce');
    expect(goreliZaman('2026-12-07T11:59', simdi)).toBe('1 dakika önce');
    expect(goreliZaman('2026-12-05T12:00', simdi)).toBe('2 gün önce');
  });
  it('girdiyi ayırır', () => {
    expect(girdiyiAyir(' https://a.org/x ')).toEqual({ url: 'https://a.org/x' });
    expect(girdiyiAyir('bkz. https://a.org')).toEqual({ metin: 'bkz. https://a.org' });
  });
  it('ilerleme özeti', () => {
    expect(ilerlemeOzeti(yakalama({ is: is() }))?.metin).toBe('Hazırlanıyor · %40');
    expect(ilerlemeOzeti(yakalama())).toBeNull();
  });
});
