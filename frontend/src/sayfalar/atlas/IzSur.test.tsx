import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasApi, type Anlati } from '../../api/atlas';
import type { AtlasMotoru } from '../../atlas-motoru/arayuz';
import { IzSur } from './IzSur';

function sahteMotorYap(): AtlasMotoru {
  return {
    kayitlariAyarla: vi.fn(),
    yilAyarla: vi.fn(),
    secimAyarla: vi.fn(),
    kadrajaGit: vi.fn(),
    kaydaOdaklan: vi.fn(),
    katmanlariAyarla: vi.fn(),
    temaAyarla: vi.fn(),
    karsilastir: vi.fn(),
    izSur: vi.fn(),
    mercek: vi.fn(),
    okuyucuVerisi: vi.fn(),
    dinle: vi.fn(() => () => {}),
    yokEt: vi.fn(),
  };
}

const ORNEK_ANLATI: Anlati = {
  id: 'katvan-sonrasi',
  baslik: 'Katvan’dan sonra',
  baslangic: 1138,
  bitis: 1142,
  durak_sayisi: 3,
  projeler: ['selcuklu'],
  uyeler: ['katvan-savasi', 'sultan-sencer'],
  duraklar: [
    {
      metin:
        '[[sultan-sencer|Sultan Sencer]] ordusuyla [[katvan-savasi]] alanına yürüdü [@bosworth1968, s. 147].',
      kayit: 'katvan-savasi',
      yil: 1141,
      odak: { koordinat: [39.65, 66.96], yakinlik: 6 },
    },
    {
      metin: 'Sencer savaş sonrası güneye çekildi.',
      kayit: null,
      yil: 1141,
      odak: { koordinat: [37.22, 67.27], yakinlik: 7 },
    },
    {
      metin: 'Ertesi yıl Horasan hareketlendi.',
      kayit: 'sultan-sencer',
      yil: 1142,
      odak: { koordinat: [36.21, 58.79], yakinlik: 6 },
    },
  ],
};

function matchMediaTaklit(azaltilmis: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((sorgu: string) => ({
      matches: azaltilmis && sorgu.includes('prefers-reduced-motion'),
      media: sorgu,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('IzSur', () => {
  beforeEach(() => {
    matchMediaTaklit(false);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('anlatıyı yükler, ilk durakta kadraj/yıl/izSur/kayıt çağrılarını yapar ve metin bağlantılarını tıklar', async () => {
    const kullanici = userEvent.setup();
    const motor = sahteMotorYap();
    const onKapat = vi.fn();
    const onKayitSec = vi.fn();
    const onYil = vi.fn();

    vi.spyOn(atlasApi, 'anlati').mockResolvedValue(ORNEK_ANLATI);

    render(
      <IzSur
        motor={motor}
        anlatiId="katvan-sonrasi"
        onKapat={onKapat}
        onKayitSec={onKayitSec}
        onYil={onYil}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Katvan’dan sonra')).toBeInTheDocument();
    });

    expect(motor.kadrajaGit).toHaveBeenCalledWith(
      { merkez: [39.65, 66.96], yakinlik: 6 },
      { ucus: true },
    );
    expect(onYil).toHaveBeenCalledWith(1141);
    expect(motor.izSur).toHaveBeenCalledWith({
      kayit: 'katvan-savasi',
      ilerleme: expect.closeTo(1 / 3, 5),
    });
    expect(onKayitSec).toHaveBeenCalledWith('katvan-savasi', 1141);

    // [[id|ad]] ve [[id]] bağlantıları tıklanabilir
    const kisiBag = screen.getByRole('button', { name: 'Sultan Sencer' });
    await kullanici.click(kisiBag);
    expect(onKayitSec).toHaveBeenLastCalledWith('sultan-sencer');

    const olayBag = screen.getByRole('button', { name: 'katvan-savasi' });
    await kullanici.click(olayBag);
    expect(onKayitSec).toHaveBeenLastCalledWith('katvan-savasi');

    // Atıf küçük eleman olarak görünür
    const atif = screen.getByText('bosworth1968, s. 147');
    expect(atif).toHaveClass('atlas-izsur-atif');
  });

  it('durak ilerleyişinde kadraj, yıl ve izSur güncellenir; kapanışta izSur(null) çağrılır', async () => {
    const kullanici = userEvent.setup();
    const motor = sahteMotorYap();
    const onKapat = vi.fn();
    const onKayitSec = vi.fn();
    const onYil = vi.fn();

    vi.spyOn(atlasApi, 'anlati').mockResolvedValue(ORNEK_ANLATI);

    render(
      <IzSur
        motor={motor}
        anlatiId="katvan-sonrasi"
        onKapat={onKapat}
        onKayitSec={onKayitSec}
        onYil={onYil}
      />,
    );

    await screen.findByText('1/3');

    // 2. durak (kayit: null)
    await kullanici.click(screen.getByRole('button', { name: 'Sonraki durak' }));
    expect(screen.getByText('2/3')).toBeInTheDocument();
    expect(motor.kadrajaGit).toHaveBeenLastCalledWith(
      { merkez: [37.22, 67.27], yakinlik: 7 },
      { ucus: true },
    );
    expect(motor.izSur).toHaveBeenLastCalledWith(null);

    // 3. durak (kayit: sultan-sencer, yil: 1142)
    await kullanici.click(screen.getByRole('button', { name: 'Sonraki durak' }));
    expect(screen.getByText('3/3')).toBeInTheDocument();
    expect(onYil).toHaveBeenLastCalledWith(1142);
    expect(motor.izSur).toHaveBeenLastCalledWith({
      kayit: 'sultan-sencer',
      ilerleme: 1,
    });

    // Kapatınca izSur(null) ve onKapat
    await kullanici.click(screen.getByRole('button', { name: 'Anlatıyı kapat' }));
    expect(motor.izSur).toHaveBeenLastCalledWith(null);
    expect(onKapat).toHaveBeenCalledTimes(1);
  });

  it('azaltılmış hareket tercihinde otomatik oynatma kapalı başlar', async () => {
    matchMediaTaklit(true);
    const motor = sahteMotorYap();
    vi.spyOn(atlasApi, 'anlati').mockResolvedValue(ORNEK_ANLATI);

    const { container } = render(
      <IzSur
        motor={motor}
        anlatiId="katvan-sonrasi"
        onKapat={vi.fn()}
        onKayitSec={vi.fn()}
        onYil={vi.fn()}
      />,
    );

    await screen.findByText('1/3');
    expect(container.querySelector('.atlas-izsur')).not.toHaveClass('akiyor');
    expect(screen.getByRole('button', { name: 'Anlatıyı oynat' })).toBeDisabled();
  });

  it('anlatiId null olduğunda hiçbir şey göstermez', () => {
    const motor = sahteMotorYap();
    const { container } = render(
      <IzSur
        motor={motor}
        anlatiId={null}
        onKapat={vi.fn()}
        onKayitSec={vi.fn()}
        onYil={vi.fn()}
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});
