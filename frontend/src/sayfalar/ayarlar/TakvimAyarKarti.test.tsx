import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '../../api/istemci';
import type { TakvimAyarlari } from '../../api/tipler';
import { TakvimAyarKarti } from './TakvimAyarKarti';

const api = vi.hoisted(() => ({
  takvimAyarlariniGetir: vi.fn(),
  takvimAyarlariniKaydet: vi.fn(),
}));
vi.mock('../../api/takvim', () => api);

const ses = vi.hoisted(() => ({
  BILDIRIM_SESI_YOLU: '/sesler/hatirlatma.ogg',
  bildirimSesiAcikMi: vi.fn(() => true),
  bildirimSesiniAyarla: vi.fn(),
  bildirimSesiCal: vi.fn(),
}));
vi.mock('../../kabuk/bildirimSesi', () => ses);

const AYAR: TakvimAyarlari = {
  gunluk_sinir_dk: 390,
  sabah_ozeti: true,
  sabah_saati: '08:00',
  aksam_notu: false,
  aksam_saati: '20:00',
  etkinlik_hatirlat_dk: 15,
  sessiz_baslangic: '23:00',
  sessiz_bitis: '07:00',
  haftalik_davet: true,
  haftalik_davet_saati: '18:00',
  aylik_davet: true,
  sinav_daveti: false,
  calisma_baslangic: '09:00',
  calisma_bitis: '21:00',
};

// Ağır yükte (tam takım) kayıt beklemeleri 5 sn'yi aşabildiği için test süresi geniş tutulur.
describe('TakvimAyarKarti', { timeout: 20_000 }, () => {
  beforeEach(() => {
    api.takvimAyarlariniGetir.mockReset().mockResolvedValue(AYAR);
    api.takvimAyarlariniKaydet.mockReset().mockImplementation((a: TakvimAyarlari) => Promise.resolve(a));
    ses.bildirimSesiAcikMi.mockReset().mockReturnValue(true);
    ses.bildirimSesiniAyarla.mockReset();
    ses.bildirimSesiCal.mockReset();
  });

  it('ayarları yükleyip alanlara yazar ve bildirim izni açıklamasını gösterir', async () => {
    render(<TakvimAyarKarti />);
    expect(await screen.findByLabelText('Günlük sınır, saat')).toHaveValue(6);
    expect(screen.getByLabelText('Günlük sınır, dakika')).toHaveValue(30);
    expect(screen.getByRole('switch', { name: 'Sabah özeti' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Akşam notu' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Sabah özeti saati')).toHaveValue('08:00');
    expect(screen.getByLabelText('Saatli işler için hatırlatma')).toHaveValue('15');
    expect(screen.getByText('Görev ve etkinliklerde ayrıca değiştirilebilir.')).toBeInTheDocument();
    expect(screen.getByLabelText('Çalışma saatleri başlangıcı')).toHaveValue('09:00');
    expect(screen.getByLabelText('Çalışma saatleri bitişi')).toHaveValue('21:00');
    expect(screen.getByText('Boşluklara yerleştirme bu saatleri kullanır.')).toBeInTheDocument();
    expect(screen.getByLabelText('Sessiz saatler başlangıcı')).toHaveValue('23:00');
    expect(screen.getByLabelText('Sessiz saatler bitişi')).toHaveValue('07:00');
    expect(screen.getByText(/Bildirimler kartından/)).toBeInTheDocument();
  });

  it('yüklenemezse hata gösterir ve tekrar denenebilir', async () => {
    const kullanici = userEvent.setup();
    api.takvimAyarlariniGetir.mockRejectedValueOnce(new ApiHatasi(500, 'x', 'Olmadı'));
    render(<TakvimAyarKarti />);
    expect(await screen.findByText('Takvim ayarları yüklenemedi.')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByRole('switch', { name: 'Sabah özeti' })).toBeInTheDocument();
  });

  it('anahtarı anında kaydeder ve "Kaydedildi" der', async () => {
    const kullanici = userEvent.setup();
    render(<TakvimAyarKarti />);
    await kullanici.click(await screen.findByRole('switch', { name: 'Akşam notu' }));
    expect(api.takvimAyarlariniKaydet).toHaveBeenCalledWith({ ...AYAR, aksam_notu: true });
    expect(await screen.findByText('Kaydedildi')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Akşam notu' })).toHaveAttribute('aria-checked', 'true');
  });

  it('saat alanını yalnızca alandan çıkınca kaydeder', async () => {
    render(<TakvimAyarKarti />);
    const alan = await screen.findByLabelText('Sabah özeti saati');
    fireEvent.change(alan, { target: { value: '07:30' } });
    expect(api.takvimAyarlariniKaydet).not.toHaveBeenCalled();
    fireEvent.blur(alan);
    await waitFor(
      () => expect(api.takvimAyarlariniKaydet).toHaveBeenCalledWith({ ...AYAR, sabah_saati: '07:30' }),
      { timeout: 5000 },
    );
    expect(await screen.findByText('Kaydedildi', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('değişmeyen saat için kayıt göndermez', async () => {
    render(<TakvimAyarKarti />);
    const alan = await screen.findByLabelText('Sabah özeti saati');
    fireEvent.blur(alan);
    expect(api.takvimAyarlariniKaydet).not.toHaveBeenCalled();
  });

  it('boş ya da geçersiz saati reddeder ve eski değere döner', async () => {
    render(<TakvimAyarKarti />);
    const alan = await screen.findByLabelText('Akşam notu saati');
    fireEvent.change(alan, { target: { value: '' } });
    fireEvent.blur(alan);
    expect(await screen.findByText(/Saat SS:DD biçiminde olmalı/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(api.takvimAyarlariniKaydet).not.toHaveBeenCalled();
    expect(alan).toHaveValue('20:00');
  });

  it('günlük sınırı saat+dakikadan dakikaya çevirip kaydeder', async () => {
    render(<TakvimAyarKarti />);
    const saat = await screen.findByLabelText('Günlük sınır, saat');
    fireEvent.change(saat, { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Günlük sınır, dakika'), { target: { value: '15' } });
    fireEvent.blur(saat);
    await waitFor(() =>
      expect(api.takvimAyarlariniKaydet).toHaveBeenCalledWith({ ...AYAR, gunluk_sinir_dk: 255 }),
    );
  });

  it('günlük sınır 1–16 saat dışındaysa kaydetmez', async () => {
    render(<TakvimAyarKarti />);
    const saat = await screen.findByLabelText('Günlük sınır, saat');
    fireEvent.change(saat, { target: { value: '17' } });
    fireEvent.blur(saat);
    expect(await screen.findByText(/1 ile 16 saat/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(api.takvimAyarlariniKaydet).not.toHaveBeenCalled();
    expect(saat).toHaveValue(6);
  });

  it('saatli işler hatırlatmasını Kapalı yapınca null gönderir', async () => {
    const kullanici = userEvent.setup();
    render(<TakvimAyarKarti />);
    await kullanici.selectOptions(await screen.findByLabelText('Saatli işler için hatırlatma'), 'Kapalı');
    expect(api.takvimAyarlariniKaydet).toHaveBeenCalledWith({ ...AYAR, etkinlik_hatirlat_dk: null });
  });

  it('çalışma saatlerinde başlangıç bitişten önce değilse uyarır ve kaydetmez', async () => {
    render(<TakvimAyarKarti />);
    const baslangic = await screen.findByLabelText('Çalışma saatleri başlangıcı');
    fireEvent.change(baslangic, { target: { value: '22:00' } });
    fireEvent.blur(baslangic);
    expect(await screen.findByText(/başlangıç bitişten önce olmalı/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(api.takvimAyarlariniKaydet).not.toHaveBeenCalled();
    expect(baslangic).toHaveValue('09:00');
  });

  it('geçerli çalışma saatini kaydeder', async () => {
    render(<TakvimAyarKarti />);
    const baslangic = await screen.findByLabelText('Çalışma saatleri başlangıcı');
    fireEvent.change(baslangic, { target: { value: '08:30' } });
    fireEvent.blur(baslangic);
    await waitFor(() =>
      expect(api.takvimAyarlariniKaydet).toHaveBeenCalledWith({ ...AYAR, calisma_baslangic: '08:30' }),
    );
  });

  it('bildirim sesi anahtarını, Dinle ve Sesi indir bağlantılarını sunar', async () => {
    const kullanici = userEvent.setup();
    render(<TakvimAyarKarti />);
    const anahtar = await screen.findByRole('switch', { name: 'Bildirim sesi' });
    expect(anahtar).toHaveAttribute('aria-checked', 'true');

    await kullanici.click(anahtar);
    expect(ses.bildirimSesiniAyarla).toHaveBeenCalledWith(false);
    expect(anahtar).toHaveAttribute('aria-checked', 'false');

    await kullanici.click(screen.getByRole('button', { name: 'Dinle' }));
    expect(ses.bildirimSesiCal).toHaveBeenCalledTimes(1);

    const indir = screen.getByRole('link', { name: 'Sesi indir' });
    expect(indir).toHaveAttribute('href', '/sesler/hatirlatma.ogg');
    expect(indir).toHaveAttribute('download', 'ikinci-beyin-hatirlatma.ogg');
    expect(screen.getByText(/Android Ayarlar/)).toBeInTheDocument();
  });

  it('kayıt hatasında sunucu mesajını gösterir ve anahtar eski hâlinde kalır', async () => {
    const kullanici = userEvent.setup();
    api.takvimAyarlariniKaydet.mockRejectedValue(new ApiHatasi(422, 'gecersiz_ayar', 'Ayar geçersiz.'));
    render(<TakvimAyarKarti />);
    await kullanici.click(await screen.findByRole('switch', { name: 'Sınav daveti' }));
    expect(await screen.findByText('Ayar geçersiz.', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Sınav daveti' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('Kaydedildi')).not.toBeInTheDocument();
  });
});
