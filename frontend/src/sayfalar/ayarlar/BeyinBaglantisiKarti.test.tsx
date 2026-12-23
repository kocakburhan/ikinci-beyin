import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BeyinAyarlari, BeyinDurumu } from '../../api/tipler';
import { BeyinBaglantisiKarti } from './BeyinBaglantisiKarti';
import { kotaCubukRengi, yenilenmeMetni } from './beyinYardimcilari';

const beyinDurumunuGetir = vi.fn();
const beyinAyarlariniGetir = vi.fn();
const beyinAyarlariniKaydet = vi.fn();

vi.mock('../../api', () => ({
  beyinDurumunuGetir: () => beyinDurumunuGetir(),
  beyinAyarlariniGetir: () => beyinAyarlariniGetir(),
  beyinAyarlariniKaydet: (ayarlar: BeyinAyarlari) => beyinAyarlariniKaydet(ayarlar),
}));

// Pazartesi 2023-11-13 12:00 yerel saat
const SIMDI = new Date(2023, 10, 13, 12, 0, 0);
const yerelSn = (yil: number, ay: number, gun: number, saat: number, dk: number) =>
  Math.floor(new Date(yil, ay - 1, gun, saat, dk, 0).getTime() / 1000);

const BAGLI: BeyinDurumu = {
  harness: 'codex',
  bagli: true,
  kota: {
    bes_saatlik: { kalan_yuzde: 62, sifirlanma_zamani: yerelSn(2023, 11, 13, 14, 30) },
    haftalik: { kalan_yuzde: 85, sifirlanma_zamani: yerelSn(2023, 11, 20, 9, 15) },
  },
};

const OPENCODE_BAGLI: BeyinDurumu = {
  ...BAGLI,
  yedek: {
    harness: 'opencode',
    bagli: true,
    kota: {
      bes_saatlik: { kalan_yuzde: 40, sifirlanma_zamani: yerelSn(2023, 11, 13, 15, 0) },
      haftalik: { kalan_yuzde: 90, sifirlanma_zamani: yerelSn(2023, 11, 20, 10, 0) },
    },
  },
};

describe('BeyinBaglantisiKarti', () => {
  beforeEach(() => {
    beyinAyarlariniGetir.mockResolvedValue({ arka_plan: 'codex' });
    beyinAyarlariniKaydet.mockImplementation(async (ayarlar: BeyinAyarlari) => ayarlar);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('bağlıyken ChatGPT bölümünde iki pencereyi yüzde, renk ve yenilenme metniyle gösterir', async () => {
    beyinDurumunuGetir.mockResolvedValue(BAGLI);
    render(<BeyinBaglantisiKarti simdi={SIMDI} />);
    const bolum = within(await screen.findByRole('region', { name: 'ChatGPT' }));
    expect(bolum.getByText('Bağlı')).toBeInTheDocument();
    expect(bolum.getByText('%62 kaldı')).toBeInTheDocument();
    expect(bolum.getByText('%85 kaldı')).toBeInTheDocument();
    const cubuklar = bolum.getAllByRole('progressbar');
    expect(cubuklar.map((c) => c.getAttribute('aria-valuenow'))).toEqual(['62', '85']);
    expect(cubuklar[0].firstElementChild?.className).toContain('bg-fistik');
    expect(cubuklar[1].firstElementChild?.className).toContain('bg-fistik');
    expect(bolum.getByText('Yenilenme: bugün 14:30')).toBeInTheDocument();
    expect(bolum.getByText('Yenilenme: 20 Kasım Pazartesi 09:15')).toBeInTheDocument();
  });

  it('düşük kota yüzdelerinde şeftali ve bordo renkleri uygular', async () => {
    beyinDurumunuGetir.mockResolvedValue({
      harness: 'codex',
      bagli: true,
      kota: {
        bes_saatlik: { kalan_yuzde: 15, sifirlanma_zamani: yerelSn(2023, 11, 13, 16, 0) },
        haftalik: { kalan_yuzde: 6, sifirlanma_zamani: yerelSn(2023, 11, 17, 14, 30) },
      },
    });
    render(<BeyinBaglantisiKarti simdi={SIMDI} />);
    const cubuklar = await screen.findAllByRole('progressbar');
    expect(cubuklar[0].firstElementChild?.className).toContain('bg-seftali-metin');
    expect(cubuklar[1].firstElementChild?.className).toContain('bg-bordo');
  });

  it('ChatGPT bağlı değilken sade açıklama gösterir', async () => {
    beyinDurumunuGetir.mockResolvedValue({ harness: 'codex', bagli: false, kota: { bes_saatlik: null, haftalik: null } });
    render(<BeyinBaglantisiKarti simdi={SIMDI} />);
    const chatgpt = within(await screen.findByRole('region', { name: 'ChatGPT' }));
    expect(chatgpt.getByText('Bağlı değil')).toBeInTheDocument();
    expect(
      chatgpt.getByText('Bağlantı kurulmamış. Kurulum yöneticin tarafından yapılır.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it.each([BAGLI, { ...BAGLI, yedek: null }])('yedek tanımlı değilken OpenCode bölümü ve anahtar çıkmaz', async (durum) => {
    beyinDurumunuGetir.mockResolvedValue(durum);
    render(<BeyinBaglantisiKarti simdi={SIMDI} />);
    await screen.findByRole('region', { name: 'ChatGPT' });
    expect(screen.queryByRole('region', { name: 'OpenCode' })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText(/yedek bağlantı/i)).toBeNull();
  });

  it('ChatGPT ve OpenCode bölümlerini bağlantı durumları ve kota çubuklarıyla gösterir', async () => {
    beyinDurumunuGetir.mockResolvedValue(OPENCODE_BAGLI);
    render(<BeyinBaglantisiKarti simdi={SIMDI} />);

    const chatgpt = within(await screen.findByRole('region', { name: 'ChatGPT' }));
    expect(chatgpt.getByText('Bağlı')).toBeInTheDocument();
    expect(chatgpt.getAllByRole('progressbar').map((c) => c.getAttribute('aria-valuenow'))).toEqual(['62', '85']);

    const opencode = within(screen.getByRole('region', { name: 'OpenCode' }));
    expect(opencode.getByText('Bağlı')).toBeInTheDocument();
    expect(opencode.getAllByRole('progressbar').map((c) => c.getAttribute('aria-valuenow'))).toEqual(['40', '90']);
    expect(opencode.getByText('Yenilenme: bugün 15:00')).toBeInTheDocument();
    expect(opencode.getByText('Yenilenme: 20 Kasım Pazartesi 10:00')).toBeInTheDocument();
    expect(screen.queryByText(/yedek bağlantı/i)).toBeNull();
  });

  it('anahtarı beyinAyarlariniGetir ile okur, değiştirince kaydeder ve kaydederken pasif olur', async () => {
    const kullanici = userEvent.setup();
    beyinDurumunuGetir.mockResolvedValue(OPENCODE_BAGLI);
    beyinAyarlariniGetir.mockResolvedValue({ arka_plan: 'codex' });

    let cozKayit!: (yanit: BeyinAyarlari) => void;
    beyinAyarlariniKaydet.mockImplementation(
      () => new Promise<BeyinAyarlari>((resolve) => { cozKayit = resolve; }),
    );

    render(<BeyinBaglantisiKarti simdi={SIMDI} />);

    const anahtar = await screen.findByRole('switch', { name: 'Arka plan işlerini OpenCode ile yap' });
    expect(
      screen.getByText(
        "Yüklenen kaynakların işlenmesi, kart üretimi ve ansiklopedi bakımı ChatGPT kotası yerine OpenCode'u kullanır. ChatGPT kotası dolduğunda açıp yenilenince kapatabilirsin. Slayt, el yazısı ve fotoğraf okuma her zaman ChatGPT ile yapılır.",
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(anahtar).not.toBeDisabled());
    expect(anahtar).toHaveAttribute('aria-checked', 'false');

    await kullanici.click(anahtar);

    expect(beyinAyarlariniKaydet).toHaveBeenCalledWith({ arka_plan: 'opencode' });
    expect(anahtar).toBeDisabled();
    expect(anahtar).toHaveAttribute('aria-checked', 'true');

    cozKayit({ arka_plan: 'opencode' });
    await waitFor(() => expect(anahtar).not.toBeDisabled());
    expect(anahtar).toHaveAttribute('aria-checked', 'true');
  });

  it('kaydetme hatasında eski değere döner ve kısa Türkçe hata gösterir', async () => {
    const kullanici = userEvent.setup();
    beyinDurumunuGetir.mockResolvedValue(OPENCODE_BAGLI);
    beyinAyarlariniGetir.mockResolvedValue({ arka_plan: 'opencode' });
    beyinAyarlariniKaydet.mockRejectedValue(new Error('sunucu hatası'));

    render(<BeyinBaglantisiKarti simdi={SIMDI} />);

    const anahtar = await screen.findByRole('switch', { name: 'Arka plan işlerini OpenCode ile yap' });
    await waitFor(() => expect(anahtar).toHaveAttribute('aria-checked', 'true'));
    await waitFor(() => expect(anahtar).not.toBeDisabled());

    await kullanici.click(anahtar);

    expect(await screen.findByRole('alert')).toHaveTextContent('Ayar kaydedilemedi. Tekrar dene.');
    expect(anahtar).toHaveAttribute('aria-checked', 'true');
    expect(anahtar).not.toBeDisabled();
  });

  it('OpenCode bağlı değilken kapalı anahtar pasif kalır, açıksa kapatılabilir', async () => {
    const kullanici = userEvent.setup();
    beyinDurumunuGetir.mockResolvedValue({
      ...BAGLI,
      yedek: { harness: 'opencode', bagli: false, kota: { bes_saatlik: null, haftalik: null } },
    });
    beyinAyarlariniGetir.mockResolvedValue({ arka_plan: 'codex' });

    const { unmount } = render(<BeyinBaglantisiKarti simdi={SIMDI} />);
    const opencode = within(await screen.findByRole('region', { name: 'OpenCode' }));
    expect(opencode.getByText('Bağlı değil')).toBeInTheDocument();
    expect(opencode.queryByRole('progressbar')).not.toBeInTheDocument();

    const kapaliAnahtar = screen.getByRole('switch', { name: 'Arka plan işlerini OpenCode ile yap' });
    await waitFor(() => expect(kapaliAnahtar).toHaveAttribute('aria-checked', 'false'));
    expect(kapaliAnahtar).toBeDisabled();
    unmount();

    beyinAyarlariniGetir.mockResolvedValue({ arka_plan: 'opencode' });
    render(<BeyinBaglantisiKarti simdi={SIMDI} />);
    const acikAnahtar = await screen.findByRole('switch', { name: 'Arka plan işlerini OpenCode ile yap' });
    await waitFor(() => expect(acikAnahtar).toHaveAttribute('aria-checked', 'true'));
    expect(acikAnahtar).not.toBeDisabled();

    await kullanici.click(acikAnahtar);
    expect(beyinAyarlariniKaydet).toHaveBeenCalledWith({ arka_plan: 'codex' });
    await waitFor(() => expect(acikAnahtar).toHaveAttribute('aria-checked', 'false'));
    expect(acikAnahtar).toBeDisabled();
  });

  it('yüklenirken ve hatada uygun durumu gösterir', async () => {
    beyinDurumunuGetir.mockReturnValue(new Promise(() => {}));
    const { unmount } = render(<BeyinBaglantisiKarti />);
    expect(screen.getByRole('status')).toHaveTextContent('yükleniyor');
    unmount();
    beyinDurumunuGetir.mockRejectedValue(new Error('x'));
    render(<BeyinBaglantisiKarti />);
    expect(await screen.findByRole('alert')).toHaveTextContent('alınamadı');
  });
});

describe('yenilenmeMetni ve kotaCubukRengi', () => {
  it('tr-TR biçiminde bugün ve başka gün yenilenme metni üretir', () => {
    expect(yenilenmeMetni(yerelSn(2023, 11, 13, 14, 30), SIMDI)).toBe('Yenilenme: bugün 14:30');
    expect(yenilenmeMetni(yerelSn(2026, 12, 12, 14, 30), new Date(2026, 11, 9, 10, 0, 0))).toBe(
      'Yenilenme: 12 Aralık Cumartesi 14:30',
    );
    expect(yenilenmeMetni(null, SIMDI)).toBeNull();
  });

  it('kota eşiklerine göre doğru çubuk rengini seçer', () => {
    expect(kotaCubukRengi(20)).toBe('bg-fistik');
    expect(kotaCubukRengi(19)).toBe('bg-seftali-metin');
    expect(kotaCubukRengi(10)).toBe('bg-seftali-metin');
    expect(kotaCubukRengi(9)).toBe('bg-bordo');
  });
});
