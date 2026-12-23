import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, type SohbetGorseli } from '../../api';
import { GorselKutuphaneKarti } from './GorselKutuphaneKarti';

const kararMock = vi.hoisted(() => ({
  sohbetGorseliKutuphaneKarari: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    sohbetGorseliKutuphaneKarari: kararMock.sohbetGorseliKutuphaneKarari,
  };
});

const ORNEK_GORSEL: SohbetGorseli = {
  id: 15,
  ad: 'osmanli-harita.jpg',
  kutuphane: null,
  alim_id: null,
  adres: '/api/sohbet-gorselleri/15',
};

describe('GorselKutuphaneKarti', () => {
  beforeEach(() => {
    kararMock.sohbetGorseliKutuphaneKarari.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('"Evet, ekle" tıklanınca isteği gönderir, sürerken düğmeleri devre dışı bırakır ve kütüphane bağlantısını gösterir', async () => {
    const kullanici = userEvent.setup();
    let coz!: (gorsel: SohbetGorseli) => void;
    kararMock.sohbetGorseliKutuphaneKarari.mockImplementation(
      () =>
        new Promise<SohbetGorseli>((resolve) => {
          coz = resolve;
        }),
    );
    const onGuncellendi = vi.fn();

    render(
      <MemoryRouter>
        <GorselKutuphaneKarti gorsel={ORNEK_GORSEL} onGuncellendi={onGuncellendi} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText('Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?'),
    ).toBeInTheDocument();

    const evetDugme = screen.getByRole('button', { name: 'Evet, ekle' });
    const hayirDugme = screen.getByRole('button', { name: 'Hayır' });
    await kullanici.click(evetDugme);

    expect(kararMock.sohbetGorseliKutuphaneKarari).toHaveBeenCalledWith(15, true);
    expect(screen.getByRole('button', { name: 'Ekleniyor…' })).toBeDisabled();
    expect(hayirDugme).toBeDisabled();

    const guncel: SohbetGorseli = {
      ...ORNEK_GORSEL,
      kutuphane: 'eklendi',
      alim_id: 99,
    };
    coz(guncel);

    expect(await screen.findByText('Kütüphaneye eklendi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kütüphaneyi aç' })).toHaveAttribute(
      'href',
      '/kutuphane',
    );
    expect(onGuncellendi).toHaveBeenCalledWith(guncel);
    expect(
      screen.queryByText('Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?'),
    ).not.toBeInTheDocument();
  });

  it('"Hayır" tıklanınca kart kaybolur ve not gösterilmez', async () => {
    const kullanici = userEvent.setup();
    const guncel: SohbetGorseli = { ...ORNEK_GORSEL, kutuphane: 'hayir' };
    kararMock.sohbetGorseliKutuphaneKarari.mockResolvedValue(guncel);
    const onGuncellendi = vi.fn();

    const { container } = render(
      <MemoryRouter>
        <GorselKutuphaneKarti gorsel={ORNEK_GORSEL} onGuncellendi={onGuncellendi} />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Hayır' }));

    expect(kararMock.sohbetGorseliKutuphaneKarari).toHaveBeenCalledWith(15, false);
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
    expect(onGuncellendi).toHaveBeenCalledWith(guncel);
  });

  it('hata olursa kısa hata metni gösterir ve tekrar denenebilir', async () => {
    const kullanici = userEvent.setup();
    kararMock.sohbetGorseliKutuphaneKarari
      .mockRejectedValueOnce(new ApiHatasi(500, 'sunucu_hatasi', 'Kütüphaneye eklenemedi.'))
      .mockResolvedValueOnce({ ...ORNEK_GORSEL, kutuphane: 'eklendi', alim_id: 100 });

    render(
      <MemoryRouter>
        <GorselKutuphaneKarti gorsel={ORNEK_GORSEL} />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Evet, ekle' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kütüphaneye eklenemedi.');

    await kullanici.click(screen.getByRole('button', { name: 'Evet, ekle' }));
    expect(await screen.findByText('Kütüphaneye eklendi')).toBeInTheDocument();
  });

  it('birden çok görselde görsel adını gösterir ve önceden karar verilmiş görselde tekrar sormaz', () => {
    const { rerender, container } = render(
      <MemoryRouter>
        <GorselKutuphaneKarti gorsel={ORNEK_GORSEL} coklu />
      </MemoryRouter>,
    );

    expect(screen.getByText('osmanli-harita.jpg')).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <GorselKutuphaneKarti gorsel={{ ...ORNEK_GORSEL, kutuphane: 'eklendi' }} coklu />
      </MemoryRouter>,
    );
    expect(screen.getByText('Kütüphaneye eklendi')).toBeInTheDocument();
    expect(
      screen.queryByText('Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?'),
    ).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <GorselKutuphaneKarti gorsel={{ ...ORNEK_GORSEL, kutuphane: 'hayir' }} coklu />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
