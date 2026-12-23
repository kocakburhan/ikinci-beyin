import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, type Sohbet } from '../../../api';
import { BAGLANTI_GEREKLI } from '../../../cevrimdisi/useCevrimdisi';
import { SohbetListesi, type SohbetListesiOzellikleri } from './SohbetListesi';

const apiMock = vi.hoisted(() => ({
  sohbetiGuncelle: vi.fn(),
  sohbetiSil: vi.fn(),
}));

vi.mock('../../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../../api')>();
  return {
    ...gercek,
    sohbetiGuncelle: apiMock.sohbetiGuncelle,
    sohbetiSil: apiMock.sohbetiSil,
  };
});

const SIMDI = new Date(2026, 11, 15, 14, 0, 0); // 15 Aralık 2026 14:00 yerel

function sn(yil: number, ay: number, gun: number, saat = 12, dk = 0): number {
  return Math.floor(new Date(yil, ay - 1, gun, saat, dk, 0).getTime() / 1000);
}

function sohbetYap(parcalar: Partial<Sohbet> & { id: number; ad: string }): Sohbet {
  return {
    proje_id: null,
    harness: 'codex',
    harness_thread_id: null,
    son_etkinlik: sn(2026, 12, 15, 13, 55),
    model: null,
    effort: null,
    baglam_yuzde: null,
    harita: null,
    ozel: null,
    ...parcalar,
  };
}

function varsayilanOzellikler(
  uzerine: Partial<SohbetListesiOzellikleri> = {},
): SohbetListesiOzellikleri {
  return {
    baslik: 'Sohbetler',
    sohbetler: [],
    yukleniyor: false,
    hata: null,
    onTekrarDene: vi.fn(),
    aktifSohbetId: null,
    sorgu: '',
    onSorguDegis: vi.fn(),
    onAdGuncellendi: vi.fn(),
    onSilindi: vi.fn(),
    yeniSohbet: { onAc: vi.fn(), aciliyor: false, hata: null },
    bosMetin: 'Henüz sohbet yok.',
    simdi: SIMDI,
    ...uzerine,
  };
}

function KontrolluListe(
  ozellikler: Omit<SohbetListesiOzellikleri, 'sorgu' | 'onSorguDegis'> & {
    ilkSorgu?: string;
  },
) {
  const { ilkSorgu = '', ...diger } = ozellikler;
  const [sorgu, setSorgu] = useState(ilkSorgu);
  return <SohbetListesi {...diger} sorgu={sorgu} onSorguDegis={setSorgu} />;
}

describe('SohbetListesi', () => {
  beforeEach(() => {
    apiMock.sohbetiGuncelle.mockReset();
    apiMock.sohbetiSil.mockReset();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    vi.restoreAllMocks();
  });

  it('sohbetleri zaman gruplarına ayırır, aktif satırı aria-current ile işaretler ve seçimde onSohbetSecildi çağırır', async () => {
    const kullanici = userEvent.setup();
    const onSohbetSecildi = vi.fn();
    const sohbetler = [
      sohbetYap({ id: 1, ad: 'Bugünkü not', son_etkinlik: sn(2026, 12, 15, 13, 30) }),
      sohbetYap({ id: 2, ad: 'Dünkü araştırma', son_etkinlik: sn(2026, 12, 14, 18, 0) }),
      sohbetYap({ id: 3, ad: 'Haftalık özet', son_etkinlik: sn(2026, 12, 11, 10, 0) }),
      sohbetYap({ id: 4, ad: 'Eski arşiv', son_etkinlik: sn(2026, 11, 20, 9, 0) }),
    ];

    render(
      <MemoryRouter>
        <SohbetListesi
          {...varsayilanOzellikler({
            sohbetler,
            aktifSohbetId: 2,
            onSohbetSecildi,
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Bugün' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Dün' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bu hafta' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Daha eski' })).toBeInTheDocument();

    const aktifBaglanti = screen.getByRole('link', { name: /Dünkü araştırma/ });
    expect(aktifBaglanti).toHaveAttribute('aria-current', 'page');
    expect(aktifBaglanti).toHaveAttribute('href', '/sohbet/2');

    const pasifBaglanti = screen.getByRole('link', { name: /Bugünkü not/ });
    expect(pasifBaglanti).not.toHaveAttribute('aria-current');

    await kullanici.click(pasifBaglanti);
    expect(onSohbetSecildi).toHaveBeenCalledWith(1);
  });

  it('Türkçe arama ile adları süzer, sonuç sayısını ve boş eşleşme mesajını gösterir', async () => {
    const kullanici = userEvent.setup();
    const sohbetler = [
      sohbetYap({ id: 1, ad: 'Tımar Sistemi' }),
      sohbetYap({ id: 2, ad: 'Islahat Fermanı' }),
    ];

    render(
      <MemoryRouter>
        <KontrolluListe {...varsayilanOzellikler({ sohbetler })} />
      </MemoryRouter>,
    );

    const arama = screen.getByRole('searchbox', { name: 'Sohbet adlarında ara' });
    await kullanici.type(arama, 'timar');

    expect(screen.getByRole('status')).toHaveTextContent('1 sonuç');
    expect(screen.getByText('Tımar Sistemi')).toBeInTheDocument();
    expect(screen.queryByText('Islahat Fermanı')).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Aramayı temizle' }));
    expect(arama).toHaveValue('');
    expect(screen.getByText('Islahat Fermanı')).toBeInTheDocument();

    await kullanici.type(arama, 'islahat');
    expect(screen.getByRole('status')).toHaveTextContent('1 sonuç');
    expect(screen.getByText('Islahat Fermanı')).toBeInTheDocument();
    expect(screen.queryByText('Tımar Sistemi')).not.toBeInTheDocument();

    await kullanici.clear(arama);
    await kullanici.type(arama, 'mevcut degil');
    expect(screen.getByRole('status')).toHaveTextContent('0 sonuç');
    expect(screen.getByText('Bu adla bir sohbet bulunamadı.')).toBeInTheDocument();
  });

  it('satırda ad değiştirmede boş ad, API hatası ve başarı akışlarını yönetir', async () => {
    const kullanici = userEvent.setup();
    const onAdGuncellendi = vi.fn();
    const ornek = sohbetYap({ id: 7, ad: 'İlk başlık' });
    const guncel = { ...ornek, ad: 'Yeni başlık' };

    apiMock.sohbetiGuncelle
      .mockRejectedValueOnce(new ApiHatasi(500, 'hata', 'Sunucu şu an yanıt vermiyor.'))
      .mockResolvedValueOnce(guncel);

    render(
      <MemoryRouter>
        <SohbetListesi
          {...varsayilanOzellikler({
            sohbetler: [ornek],
            onAdGuncellendi,
          })}
        />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'İlk başlık adını değiştir' }));
    const giris = screen.getByLabelText('Sohbet adı');

    // Boş ad hatası
    await kullanici.clear(giris);
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sohbet adı boş olamaz.');
    expect(apiMock.sohbetiGuncelle).not.toHaveBeenCalled();

    // API hatası
    await kullanici.type(giris, 'Yeni başlık');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucu şu an yanıt vermiyor.');
    expect(onAdGuncellendi).not.toHaveBeenCalled();

    // Başarı
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(apiMock.sohbetiGuncelle).toHaveBeenLastCalledWith(7, 'Yeni başlık');
    expect(onAdGuncellendi).toHaveBeenCalledWith(guncel);
    expect(screen.queryByLabelText('Sohbet adı')).not.toBeInTheDocument();
  });

  it('Takvim sohbetinde Takvim rozetini gösterir ve sil düğmesini gizler', () => {
    const takvim = sohbetYap({ id: 9, ad: 'Takvim sohbeti', ozel: 'takvim' });

    render(
      <MemoryRouter>
        <SohbetListesi {...varsayilanOzellikler({ sohbetler: [takvim] })} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Takvim')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Takvim sohbeti adını değiştir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Takvim sohbeti sohbetini sil' })).not.toBeInTheDocument();
  });

  it('silme onayında vazgeçince silmez, onaylayınca sohbetiSil ve onSilindi çağırır', async () => {
    const kullanici = userEvent.setup();
    const onSilindi = vi.fn();
    apiMock.sohbetiSil.mockResolvedValue(undefined);
    const sohbet = sohbetYap({ id: 12, ad: 'Osmanlı Maliyesi' });

    render(
      <MemoryRouter>
        <SohbetListesi
          {...varsayilanOzellikler({
            sohbetler: [sohbet],
            onSilindi,
          })}
        />
      </MemoryRouter>,
    );

    const silDugmesi = screen.getByRole('button', { name: 'Osmanlı Maliyesi sohbetini sil' });
    await kullanici.click(silDugmesi);

    let diyalog = within(screen.getByRole('dialog', { name: 'Sohbeti sil' }));
    expect(diyalog.getByText(/Osmanlı Maliyesi.*tüm mesajları/)).toBeInTheDocument();
    await kullanici.click(diyalog.getByRole('button', { name: 'Vazgeç' }));
    expect(apiMock.sohbetiSil).not.toHaveBeenCalled();

    await kullanici.click(silDugmesi);
    diyalog = within(screen.getByRole('dialog', { name: 'Sohbeti sil' }));
    await kullanici.click(diyalog.getByRole('button', { name: 'Sil' }));

    expect(apiMock.sohbetiSil).toHaveBeenCalledWith(12);
    expect(onSilindi).toHaveBeenCalledWith(12);
  });

  it('çevrimdışıyken ad değiştir ve sil düğmelerini kapatır, yeni sohbet açık kalır', () => {
    const sohbet = sohbetYap({ id: 5, ad: 'Genel notlar' });

    render(
      <MemoryRouter>
        <SohbetListesi {...varsayilanOzellikler({ sohbetler: [sohbet] })} />
      </MemoryRouter>,
    );

    const yeniDugme = screen.getByRole('button', { name: 'Yeni sohbet' });
    const adDugme = screen.getByRole('button', { name: 'Genel notlar adını değiştir' });
    const silDugme = screen.getByRole('button', { name: 'Genel notlar sohbetini sil' });

    expect(yeniDugme).toBeEnabled();
    expect(adDugme).toBeEnabled();
    expect(silDugme).toBeEnabled();

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    // Yeni sohbet bugünkü gibi basılabilir kalır (sunucu hatası metni gösterilir).
    expect(yeniDugme).toBeEnabled();
    for (const dugme of [adDugme, silDugme]) {
      expect(dugme).toBeDisabled();
      expect(dugme).toHaveAttribute('title', BAGLANTI_GEREKLI);
    }

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    for (const dugme of [yeniDugme, adDugme, silDugme]) {
      expect(dugme).toBeEnabled();
    }
  });

  it('yükleniyor, hata ve boş liste durumlarını gösterir', async () => {
    const kullanici = userEvent.setup();
    const onTekrarDene = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <SohbetListesi {...varsayilanOzellikler({ yukleniyor: true })} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Sohbetler yükleniyor…');

    rerender(
      <MemoryRouter>
        <SohbetListesi
          {...varsayilanOzellikler({
            hata: 'Bağlantı kesildi.',
            onTekrarDene,
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Bağlantı kesildi.');
    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(onTekrarDene).toHaveBeenCalledTimes(1);

    rerender(
      <MemoryRouter>
        <SohbetListesi
          {...varsayilanOzellikler({
            bosMetin: 'Henüz genel sohbet yok.',
            yeniSohbet: { onAc: vi.fn(), aciliyor: true, hata: 'Sohbet açılamadı.' },
          })}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('Henüz genel sohbet yok.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Açılıyor…' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Sohbet açılamadı.');
  });
});
