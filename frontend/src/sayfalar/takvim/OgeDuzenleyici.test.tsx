import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje, TakvimAyarlari, TakvimGorunumu } from '../../api';
import { OgeDuzenleyici } from './OgeDuzenleyici';
import type { OgeDuzenleyiciOzellikleri } from './tipler';

afterEach(() => {
  cleanup();
});

const PROJELER: Proje[] = [
  {
    id: 'osmanli-tarihi-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'tez-timar',
    ad: 'Tımar Sistemi Tezi',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
];

const SAHTE_VERI: TakvimGorunumu = {
  baslangic: '2026-12-07',
  bitis: '2026-12-20',
  bugun: '2026-12-10',
  etkinlikler: [
    {
      id: 'a1b2c3',
      tekrar_gunu: '2026-12-15',
      baslik: 'Osmanlı Tarihi II dersi',
      aciklama: 'B-204 sınıfı',
      tarih: '2026-12-08',
      baslangic: '10:00',
      bitis: '12:00',
      tekrar: 'haftalik',
      son: '2027-01-20',
      istisna: [],
      proje: 'osmanli-tarihi-2',
      yazan: 'kullanici',
      oneri: false,
    },
    {
      id: 'd4e5f6',
      tekrar_gunu: '2026-12-18',
      baslik: 'Kütüphane günü',
      aciklama: '',
      tarih: '2026-12-18',
      baslangic: null,
      bitis: null,
      tekrar: null,
      son: null,
      istisna: [],
      proje: null,
      yazan: 'ai',
      oneri: true,
    },
  ],
  gorevler: [
    {
      id: '0f1e2d',
      baslik: 'Mohaç bölümünü oku',
      aciklama: 'İnalcık s. 100-140.',
      adimlar: [
        { metin: 'İlk 20 sayfa', tamam: true },
        { metin: 'Not çıkar', tamam: false },
      ],
      durum: 'acik',
      gun: '2026-12-16',
      saat: '14:00',
      sure: 90,
      son_gun: '2026-12-20',
      tamamlandi: null,
      proje: 'osmanli-tarihi-2',
      hedef: '9a8b7c',
      yazan: 'karma',
      oneri: false,
      oneri_gun: null,
      oneri_saat: null,
      calisilan_dk: 75,
    },
  ],
  hedefler: [
    {
      id: '9a8b7c',
      baslik: 'Vize konuları bitsin',
      aciklama: '',
      donem: 'hafta',
      baslangic: '2026-12-07',
      bitis: '2026-12-13',
      olcu: 'gorev',
      hedef_deger: null,
      ilerleme: 2,
      oran: 0.5,
      proje: 'osmanli-tarihi-2',
      durum: 'acik',
      yazan: 'kullanici',
      oneri: false,
    },
    {
      id: '5d5d5d',
      baslik: '12 makale özeti',
      aciklama: 'Seçilmiş makaleler',
      donem: 'serbest',
      baslangic: '2026-12-10',
      bitis: '2027-01-14',
      olcu: 'elle',
      hedef_deger: 12,
      ilerleme: 3,
      oran: 0.25,
      proje: null,
      durum: 'acik',
      yazan: 'ai',
      oneri: false,
    },
  ],
  kendiliginden: [],
  gunler: [],
  oneri_sayisi: 1,
  uyarilar: [],
};

function temelProps(
  secim: OgeDuzenleyiciOzellikleri['secim'],
  ek: Partial<OgeDuzenleyiciOzellikleri> = {},
): OgeDuzenleyiciOzellikleri {
  return {
    secim,
    veri: SAHTE_VERI,
    projeler: PROJELER,
    onGorevKaydet: vi.fn().mockResolvedValue(undefined),
    onEtkinlikKaydet: vi.fn().mockResolvedValue(undefined),
    onHedefKaydet: vi.fn().mockResolvedValue(undefined),
    onSil: vi.fn().mockResolvedValue(undefined),
    onCalismaBaslat: vi.fn().mockResolvedValue(undefined),
    onKapat: vi.fn(),
    ...ek,
  };
}

describe('OgeDuzenleyici', () => {
  it('var olan görevde yalnızca değişen alanları (ve temizleneni null) gönderir', async () => {
    const user = userEvent.setup();
    const props = temelProps({ tur: 'gorev', id: '0f1e2d' });
    render(<OgeDuzenleyici {...props} />);

    // Köken çipi ve çalışılan süre görünür
    expect(screen.getByText('Karma')).toBeInTheDocument();
    expect(screen.getByText('1 sa 15 dk')).toBeInTheDocument();

    // Başlığı değiştir, saati temizle
    const baslikGirdi = screen.getByLabelText('Başlık');
    await user.clear(baslikGirdi);
    await user.type(baslikGirdi, 'Mohaç bölümünü bitir');

    const saatGirdi = screen.getByLabelText('Saat');
    fireEvent.change(saatGirdi, { target: { value: '' } });

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(props.onGorevKaydet).toHaveBeenCalledWith('0f1e2d', {
        baslik: 'Mohaç bölümünü bitir',
        saat: null,
      });
    });
    expect(props.onKapat).toHaveBeenCalledTimes(1);
  });

  it('görev adımlarını ekler, işaretler, yeniden adlandırır ve siler', async () => {
    const user = userEvent.setup();
    const props = temelProps({ tur: 'gorev', id: '0f1e2d' });
    render(<OgeDuzenleyici {...props} />);

    // İlk adımı sil
    await user.click(screen.getByRole('button', { name: 'Adımı sil: İlk 20 sayfa' }));

    // Kalan "Not çıkar" adımını işaretle ve yeniden adlandır
    await user.click(screen.getByRole('checkbox', { name: 'Adımı tamamla: Not çıkar' }));
    const adim1 = screen.getByLabelText('Adım 1');
    await user.clear(adim1);
    await user.type(adim1, 'Özet çıkar');

    // Yeni adım ekle
    await user.type(screen.getByLabelText('Yeni adım'), 'Kaynakça kontrolü');
    await user.click(screen.getByRole('button', { name: 'Adım ekle' }));

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(props.onGorevKaydet).toHaveBeenCalledWith('0f1e2d', {
        adimlar: [
          { metin: 'Özet çıkar', tamam: true },
          { metin: 'Kaynakça kontrolü', tamam: false },
        ],
      });
    });
  });

  it('görevde Başla ve Tamamla düğmeleri ilgili çağrıları yapar', async () => {
    const user = userEvent.setup();
    const props = temelProps({ tur: 'gorev', id: '0f1e2d' });
    render(<OgeDuzenleyici {...props} />);

    await user.click(screen.getByRole('button', { name: 'Başla' }));
    expect(props.onCalismaBaslat).toHaveBeenCalledWith('0f1e2d');

    await user.click(screen.getByRole('button', { name: 'Tamamla' }));
    await waitFor(() => {
      expect(props.onGorevKaydet).toHaveBeenCalledWith('0f1e2d', { durum: 'tamam' });
    });
  });

  it('tekrarlı etkinlikte kaydetmeden önce kapsam sorar ve "Yalnızca bu gün" ile çağırır', async () => {
    const user = userEvent.setup();
    const props = temelProps({ tur: 'etkinlik', id: 'a1b2c3', tekrarGunu: '2026-12-15' });
    render(<OgeDuzenleyici {...props} />);

    const baslikGirdi = screen.getByLabelText('Başlık');
    await user.clear(baslikGirdi);
    await user.type(baslikGirdi, 'Osmanlı Tarihi II (ek ders)');

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    // Henüz çağrılmadı, kapsam sorusu açıldı
    expect(props.onEtkinlikKaydet).not.toHaveBeenCalled();
    expect(screen.getByText(/Bu tekrarlı bir etkinlik/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Yalnızca bu gün' }));

    await waitFor(() => {
      expect(props.onEtkinlikKaydet).toHaveBeenCalledWith(
        'a1b2c3',
        { baslik: 'Osmanlı Tarihi II (ek ders)' },
        { kapsam: 'bu', gun: '2026-12-15' },
      );
    });
  });

  it('tekrarlı etkinlikte silerken kapsam sorar ve "Tümü" ile onSil çağırır', async () => {
    const user = userEvent.setup();
    const props = temelProps({ tur: 'etkinlik', id: 'a1b2c3', tekrarGunu: '2026-12-15' });
    render(<OgeDuzenleyici {...props} />);

    await user.click(screen.getByRole('button', { name: 'Sil' }));
    expect(screen.getByText(/Nasıl silinsin/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tümü' }));

    await waitFor(() => {
      expect(props.onSil).toHaveBeenCalledWith('etkinlik', 'a1b2c3', { kapsam: 'tumu' });
    });
  });

  it('öneri etkinlikte üstte "Bu bir öneri" bilgi satırı vardır, onay/red düğmeleri yoktur', () => {
    const props = temelProps({ tur: 'etkinlik', id: 'd4e5f6', tekrarGunu: '2026-12-18' });
    render(<OgeDuzenleyici {...props} />);

    expect(screen.getByText(/Bu bir öneri/)).toBeInTheDocument();
    expect(screen.getByText('YZ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ekle/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /İstemiyorum/ })).not.toBeInTheDocument();
  });

  it('hedef döneminde "Bu ay" seçilince başlangıç-bitiş otomatik dolar ve süre ölçüsü saat→dakika çevrilir', async () => {
    const user = userEvent.setup();
    const props = temelProps({ yeni: { tur: 'hedef' } });
    render(<OgeDuzenleyici {...props} />);

    // Varsayılan "Bu hafta": 2026-12-07..2026-12-13
    expect(screen.getByLabelText('Başlangıç')).toHaveValue('2026-12-07');
    expect(screen.getByLabelText('Bitiş')).toHaveValue('2026-12-13');

    // "Bu ay" seç: 2026-12-01..2026-12-31
    await user.selectOptions(screen.getByLabelText('Dönem'), 'ay');
    expect(screen.getByLabelText('Başlangıç')).toHaveValue('2026-12-01');
    expect(screen.getByLabelText('Bitiş')).toHaveValue('2026-12-31');

    await user.type(screen.getByLabelText('Başlık'), 'Aylık çalışma hedefi');
    await user.selectOptions(screen.getByLabelText('Ölçü'), 'sure');
    await user.type(screen.getByLabelText('Hedef (saat)'), '12.5');

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(props.onHedefKaydet).toHaveBeenCalledWith(null, {
        baslik: 'Aylık çalışma hedefi',
        donem: 'ay',
        baslangic: '2026-12-01',
        bitis: '2026-12-31',
        olcu: 'sure',
        hedef_deger: 750,
      });
    });
  });

  it('hedef kelime ölçüsünde yalnızca yazım projelerini listeler ve proje seçilmezse hata verir', async () => {
    const user = userEvent.setup();
    const props = temelProps({ yeni: { tur: 'hedef' } });
    render(<OgeDuzenleyici {...props} />);

    await user.type(screen.getByLabelText('Başlık'), 'Tez 2. bölüm');
    await user.selectOptions(screen.getByLabelText('Ölçü'), 'kelime');
    await user.type(screen.getByLabelText('Hedef (kelime)'), '6000');

    const projeSelect = screen.getByLabelText('Yazım projesi (zorunlu)');
    const secenekler = Array.from(projeSelect.querySelectorAll('option')).map((o) => o.textContent);
    expect(secenekler).toContain('Tımar Sistemi Tezi');
    expect(secenekler).not.toContain('Osmanlı Tarihi II');

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/yazım projesi seçmelisin/i);
    expect(props.onHedefKaydet).not.toHaveBeenCalled();
  });

  it('doğrulama hataları: boş başlık ve bitiş < başlangıç', async () => {
    const user = userEvent.setup();
    const props = temelProps({ yeni: { tur: 'etkinlik', gun: '2026-12-15', saat: '14:00' } });
    render(<OgeDuzenleyici {...props} />);

    // Boş başlık
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Başlık boş olamaz.');
    expect(props.onEtkinlikKaydet).not.toHaveBeenCalled();

    // Bitiş < başlangıç
    await user.type(screen.getByLabelText('Başlık'), 'Seminer');
    fireEvent.change(screen.getByLabelText('Bitiş'), { target: { value: '12:00' } });
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bitiş saati başlangıçtan önce olamaz.');
    expect(props.onEtkinlikKaydet).not.toHaveBeenCalled();
  });

  it('tekrarsız öğede silme onayı ister ve onayda onSil çağırır', async () => {
    const user = userEvent.setup();
    const props = temelProps({ tur: 'hedef', id: '5d5d5d' });
    render(<OgeDuzenleyici {...props} />);

    // Elle ölçüsünde ilerleme alanı görünür
    expect(screen.getByLabelText('İlerleme (adet)')).toHaveValue(3);

    await user.click(screen.getByRole('button', { name: 'Sil' }));
    expect(screen.getByRole('alertdialog', { name: 'Silme onayı' })).toBeInTheDocument();
    expect(props.onSil).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Evet, sil' }));
    await waitFor(() => {
      expect(props.onSil).toHaveBeenCalledWith('hedef', '5d5d5d', undefined);
    });
    expect(props.onKapat).toHaveBeenCalledTimes(1);
  });

  it('hatırlat alanı varsayılan etiketini gösterir, saat yokken devre dışı kalır ve değişikliği gönderir', async () => {
    const user = userEvent.setup();
    const veriHatirlatmali: TakvimGorunumu = {
      ...SAHTE_VERI,
      gorevler: [
        {
          ...SAHTE_VERI.gorevler[0],
          hatirlat: 15,
        },
      ],
    };

    const props = temelProps(
      { tur: 'gorev', id: '0f1e2d' },
      { veri: veriHatirlatmali },
    );
    const { rerender } = render(<OgeDuzenleyici {...props} />);

    const hatirlatSecim = screen.getByLabelText('Hatırlat') as HTMLSelectElement;
    expect(hatirlatSecim).toHaveValue('15');
    expect(hatirlatSecim).not.toBeDisabled();
    expect(hatirlatSecim.querySelector('option[value=""]')?.textContent).toBe(
      'Varsayılan (30 dk önce)',
    );

    // Ayarlar kapalıysa "Varsayılan (kapalı)" gösterilir
    const kapaliAyarlar: TakvimAyarlari = {
      gunluk_sinir_dk: 360,
      sabah_ozeti: true,
      sabah_saati: '08:30',
      aksam_notu: true,
      aksam_saati: '21:00',
      etkinlik_hatirlat_dk: null,
      sessiz_baslangic: '23:00',
      sessiz_bitis: '08:00',
      haftalik_davet: true,
      haftalik_davet_saati: '19:00',
      aylik_davet: true,
      sinav_daveti: true,
      calisma_baslangic: '09:00',
      calisma_bitis: '21:00',
    };
    rerender(<OgeDuzenleyici {...props} ayarlar={kapaliAyarlar} />);
    expect(screen.getByLabelText('Hatırlat').querySelector('option[value=""]')?.textContent).toBe(
      'Varsayılan (kapalı)',
    );

    // "Kapalı" seçip kaydet
    await user.selectOptions(screen.getByLabelText('Hatırlat'), 'kapali');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));
    await waitFor(() => {
      expect(props.onGorevKaydet).toHaveBeenCalledWith('0f1e2d', { hatirlat: 'kapali' });
    });

    // Saat temizlenince devre dışı + açıklama görünür
    fireEvent.change(screen.getByLabelText('Saat'), { target: { value: '' } });
    expect(screen.getByLabelText('Hatırlat')).toBeDisabled();
    expect(screen.getByText('Saat seçilince hatırlatıcı etkinleşir.')).toBeInTheDocument();
  });

  it('aynı gün ve saatte çakışan iş varsa uyarı gösterir', async () => {
    const user = userEvent.setup();
    const props = temelProps({
      yeni: { tur: 'gorev', gun: '2026-12-16', saat: '14:30' },
    });
    render(<OgeDuzenleyici {...props} />);

    expect(
      screen.getByText(
        '“Mohaç bölümünü oku” ile çakışıyor. Saatini değiştirebilir veya ikisini de tutabilirsin.',
      ),
    ).toBeInTheDocument();

    // Saat çakışmayan bir saate alınınca uyarı kalkar
    fireEvent.change(screen.getByLabelText('Saat'), { target: { value: '18:00' } });
    expect(screen.queryByText(/ile çakışıyor/)).not.toBeInTheDocument();

    // Etkinlik sekmesinde de çakışma kontrolü çalışır
    await user.click(screen.getByRole('button', { name: 'Etkinlik' }));
    fireEvent.change(screen.getByLabelText('Başlangıç'), { target: { value: '14:15' } });
    expect(screen.getByText(/“Mohaç bölümünü oku” ile çakışıyor/)).toBeInTheDocument();
  });
});
