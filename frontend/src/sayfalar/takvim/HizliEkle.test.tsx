import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import { HizliEkle } from './HizliEkle';

afterEach(() => {
  cleanup();
});

const BUGUN = '2026-12-10'; // Perşembe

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
    ad: 'Tımar Tezi',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
];

function temelOzellikler(ek = {}) {
  return {
    acik: true,
    projeler: PROJELER,
    bugun: BUGUN,
    onGorevEkle: vi.fn().mockResolvedValue(undefined),
    onEtkinlikEkle: vi.fn().mockResolvedValue(undefined),
    onHedefEkle: vi.fn().mockResolvedValue(undefined),
    onAyrintili: vi.fn(),
    onKapat: vi.fn(),
    ...ek,
  };
}

describe('HizliEkle', () => {
  it('kapalıyken hiçbir şey çizmez', () => {
    const { container } = render(<HizliEkle {...temelOzellikler({ acik: false })} />);
    expect(container.firstChild).toBeNull();
  });

  it('açılınca giriş kutusuna odaklanır ve yazarken çipleri gösterir', async () => {
    const user = userEvent.setup();
    render(<HizliEkle {...temelOzellikler()} />);

    const girdi = screen.getByLabelText('Hızlı ekleme metni');
    expect(girdi).toHaveFocus();

    await user.type(girdi, 'yarın 14:00 hocayla görüşme 1 saat #osmanli');

    expect(screen.getByText('Cuma 11 Aralık')).toBeInTheDocument();
    expect(screen.getByText('14:00')).toBeInTheDocument();
    expect(screen.getByText('1 sa')).toBeInTheDocument();
    expect(screen.getByText('#osmanli')).toBeInTheDocument();
  });

  it('Enter ile görev ekler ve başarıda kapanır', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler();
    render(<HizliEkle {...props} />);

    const girdi = screen.getByLabelText('Hızlı ekleme metni');
    await user.type(girdi, 'yarın 14:00 Mohaç okuması 90 dk #osmanli{Enter}');

    await waitFor(() => {
      expect(props.onGorevEkle).toHaveBeenCalledWith({
        baslik: 'Mohaç okuması',
        gun: '2026-12-11',
        saat: '14:00',
        sure: 90,
        proje: 'osmanli-tarihi-2',
      });
    });
    expect(props.onKapat).toHaveBeenCalledTimes(1);
  });

  it('saat aralığında türü otomatik Etkinlik yapar ve onEtkinlikEkle çağırır', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler();
    render(<HizliEkle {...props} />);

    const girdi = screen.getByLabelText('Hızlı ekleme metni');
    await user.type(girdi, 'salı 10:00-12:00 Osmanlı Tarihi dersi #osmanli');

    expect(screen.getByRole('button', { name: 'Etkinlik' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(props.onEtkinlikEkle).toHaveBeenCalledWith({
        baslik: 'Osmanlı Tarihi dersi',
        tarih: '2026-12-15',
        baslangic: '10:00',
        bitis: '12:00',
        proje: 'osmanli-tarihi-2',
      });
    });
  });

  it('tür elle Etkinlik seçilip saat verilmezse tüm gün etkinlik ekler', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler();
    render(<HizliEkle {...props} />);

    await user.click(screen.getByRole('button', { name: 'Etkinlik' }));
    await user.type(screen.getByLabelText('Hızlı ekleme metni'), 'yarın kütüphane günü{Enter}');

    await waitFor(() => {
      expect(props.onEtkinlikEkle).toHaveBeenCalledWith({
        baslik: 'kütüphane günü',
        tarih: '2026-12-11',
        baslangic: null,
        bitis: null,
      });
    });
  });

  it('hedef eklerken varsayılan dönem bu hafta ve ölçü görev olur', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler();
    render(<HizliEkle {...props} />);

    await user.type(screen.getByLabelText('Hızlı ekleme metni'), 'hedef: Vize konuları bitsin #osmanli{Enter}');

    await waitFor(() => {
      expect(props.onHedefEkle).toHaveBeenCalledWith({
        baslik: 'Vize konuları bitsin',
        donem: 'hafta',
        baslangic: '2026-12-07',
        bitis: '2026-12-13',
        olcu: 'gorev',
        proje: 'osmanli-tarihi-2',
      });
    });
  });

  it('varsayılan değerleri ön değer olarak kullanır, metin bunları geçersiz kılar', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler({
      varsayilan: { gun: '2026-12-15', saat: '09:00', proje: 'tez-timar' },
    });
    render(<HizliEkle {...props} />);

    // Ön değer çipleri görünür
    expect(screen.getByText('Salı 15 Aralık')).toBeInTheDocument();
    expect(screen.getByText('09:00')).toBeInTheDocument();
    expect(screen.getByText('#tez-timar')).toBeInTheDocument();

    // Metin saati geçersiz kılar, gün ve proje varsayılandan kalır
    await user.type(screen.getByLabelText('Hızlı ekleme metni'), '16:30 dipnot düzelt{Enter}');

    await waitFor(() => {
      expect(props.onGorevEkle).toHaveBeenCalledWith({
        baslik: 'dipnot düzelt',
        gun: '2026-12-15',
        saat: '16:30',
        proje: 'tez-timar',
      });
    });
  });

  it('Ayrıntılı düğmesi ayrıştırılmış değerlerle onAyrintili çağırır', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler();
    render(<HizliEkle {...props} />);

    await user.type(screen.getByLabelText('Hızlı ekleme metni'), 'yarın 11:00 makale oku #osmanli');
    await user.click(screen.getByRole('button', { name: 'Ayrıntılı düzenle' }));

    expect(props.onAyrintili).toHaveBeenCalledWith({
      tur: 'gorev',
      gun: '2026-12-11',
      saat: '11:00',
      proje: 'osmanli-tarihi-2',
      baslik: 'makale oku',
    });
  });

  it('hata olduğunda hata mesajını gösterir ve kapanmaz; Esc ile kapanır', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler({
      onGorevEkle: vi.fn().mockRejectedValue(new Error('Sunucu hatası')),
    });
    render(<HizliEkle {...props} />);

    await user.type(screen.getByLabelText('Hızlı ekleme metni'), 'deneme{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucu hatası');
    expect(props.onKapat).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(props.onKapat).toHaveBeenCalledTimes(1);
  });

  it('Tarihsiz bırak tarih ve saati temizler; Hatırlat saat yokken devre dışıdır, seçilince gönderilir', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler({
      varsayilan: { gun: '2026-12-15', saat: '10:00' },
    });
    render(<HizliEkle {...props} />);

    // Saat varken Hatırlat etkin ve "Varsayılan (30 dk önce)" gösterir
    const hatirlat = screen.getByLabelText('Hatırlat') as HTMLSelectElement;
    expect(hatirlat).not.toBeDisabled();
    expect(hatirlat.querySelector('option[value=""]')?.textContent).toBe('Varsayılan (30 dk önce)');

    // Tarihsiz bırak tarih ve saati temizler, Hatırlat devre dışı olur
    await user.click(screen.getByRole('button', { name: 'Tarihsiz bırak' }));
    expect(screen.getByLabelText('Tarih')).toHaveValue('');
    expect(screen.getByLabelText('Başlangıç')).toHaveValue('');
    expect(screen.getByLabelText('Hatırlat')).toBeDisabled();
    expect(screen.getByText('Saat seçilince hatırlatıcı etkinleşir.')).toBeInTheDocument();

    // Başlık + alt adımlar yazıp kaydet -> tarihsiz görev
    await user.type(screen.getByLabelText('Hızlı ekleme metni'), 'Kaynakça tara');
    await user.type(screen.getByLabelText('Alt adımlar'), 'Katalog, PDF');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(props.onGorevEkle).toHaveBeenCalledWith({
        baslik: 'Kaynakça tara',
        adimlar: [
          { metin: 'Katalog', tamam: false },
          { metin: 'PDF', tamam: false },
        ],
      });
    });
  });

  it('hatırlat seçildiğinde hatirlat alanını gönderir', async () => {
    const user = userEvent.setup();
    const props = temelOzellikler();
    render(<HizliEkle {...props} />);

    await user.type(screen.getByLabelText('Hızlı ekleme metni'), 'yarın 14:00 tez yaz');
    await user.selectOptions(screen.getByLabelText('Hatırlat'), '10');
    await user.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(props.onGorevEkle).toHaveBeenCalledWith({
        baslik: 'tez yaz',
        gun: '2026-12-11',
        saat: '14:00',
        hatirlat: 10,
      });
    });
  });
});
