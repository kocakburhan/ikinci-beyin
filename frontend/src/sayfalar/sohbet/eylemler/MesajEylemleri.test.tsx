import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mesaj, Proje } from '../../../api';
import { MesajEylemleri } from './MesajEylemleri';

const apiMock = vi.hoisted(() => ({
  projeleriGetir: vi.fn<() => Promise<Proje[]>>(),
}));

vi.mock('../../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../../api')>();
  return {
    ...gercek,
    projeleriGetir: apiMock.projeleriGetir,
  };
});

const ORNEK_MESAJ: Mesaj = {
  id: 42,
  sohbet_id: 7,
  rol: 'asistan',
  icerik: 'Tımar sistemi dirlik düzenidir.\nAskerî hizmet karşılığı verilir.',
  ek_veriler: {},
  zaman: 1700000000,
};

const ORNEK_PROJELER: Proje[] = [
  {
    id: 'osmanli-2',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'selcuklu',
    ad: 'Selçuklu Tarihi',
    tur: 'ders',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'eski-ders',
    ad: 'Arşivli Ders',
    tur: 'ders',
    arsivli: true,
    olusturuldu: 1,
    guncellendi: 1,
  },
  {
    id: 'tez-projesi',
    ad: 'Yüksek Lisans Tezi',
    tur: 'yazim',
    arsivli: false,
    olusturuldu: 1,
    guncellendi: 1,
  },
];

function panoAyarla(writeTextMock: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: writeTextMock },
  });
}

describe('MesajEylemleri', () => {
  beforeEach(() => {
    apiMock.projeleriGetir.mockReset();
    apiMock.projeleriGetir.mockResolvedValue(ORNEK_PROJELER);
    window.getSelection()?.removeAllRanges();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.getSelection()?.removeAllRanges();
  });

  it('yalnızca asistan mesajlarında görünür ve verilmeyen geri çağrılar için düğme çizmez', () => {
    const { container } = render(
      <MemoryRouter>
        <MesajEylemleri mesaj={{ ...ORNEK_MESAJ, rol: 'kullanici' }} projeId={null} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();

    render(
      <MemoryRouter>
        <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'Kopyala' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alıntıla' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dönüştür' })).not.toBeInTheDocument();
  });

  it('kopyalama başarılı olunca panoya yazar ve 2 saniye "Kopyalandı" gösterir', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const writeText = vi.fn().mockResolvedValue(undefined);
    panoAyarla(writeText);

    render(
      <MemoryRouter>
        <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} />
      </MemoryRouter>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Kopyala' }));
    });

    expect(writeText).toHaveBeenCalledWith(ORNEK_MESAJ.icerik);
    expect(screen.getByRole('status')).toHaveTextContent('Kopyalandı');

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('kopyalama başarısız olursa "Kopyalanamadı" gösterir', async () => {
    const kullanici = userEvent.setup();
    const writeText = vi.fn().mockRejectedValue(new Error('İzin yok'));
    panoAyarla(writeText);

    render(
      <MemoryRouter>
        <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Kopyala' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Kopyalanamadı');
  });

  it('seçim yoksa mesajın tamamını alıntılar', async () => {
    const kullanici = userEvent.setup();
    const onAlintila = vi.fn();

    render(
      <MemoryRouter>
        <div data-mesaj-id="42">
          <p>{ORNEK_MESAJ.icerik}</p>
          <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} onAlintila={onAlintila} />
        </div>
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Alıntıla' }));
    expect(onAlintila).toHaveBeenCalledWith(
      '> Tımar sistemi dirlik düzenidir.\n> Askerî hizmet karşılığı verilir.\n\n',
    );
  });

  it('bu mesajın içinde seçim varsa yalnızca seçili metni alıntılar; başka mesajdaki seçimi yok sayar', async () => {
    const kullanici = userEvent.setup();
    const onAlintila = vi.fn();

    render(
      <MemoryRouter>
        <div data-mesaj-id="41">
          <p data-testid="baska-metin">Başka mesajın metni</p>
        </div>
        <div data-mesaj-id="42">
          <p data-testid="bu-metin">Tımar sistemi dirlik düzenidir.</p>
          <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} onAlintila={onAlintila} />
        </div>
      </MemoryRouter>,
    );

    const buMetinDugumu = screen.getByTestId('bu-metin').firstChild!;
    const aralik = document.createRange();
    aralik.setStart(buMetinDugumu, 0);
    aralik.setEnd(buMetinDugumu, 13);
    const secim = window.getSelection()!;
    secim.removeAllRanges();
    secim.addRange(aralik);

    await kullanici.click(screen.getByRole('button', { name: 'Alıntıla' }));
    expect(onAlintila).toHaveBeenLastCalledWith('> Tımar sistemi\n\n');

    // Başka mesajdaki seçim bu mesaja ait değildir; tam mesaj alıntılanmalıdır
    const baskaDugum = screen.getByTestId('baska-metin').firstChild!;
    const baskaAralik = document.createRange();
    baskaAralik.setStart(baskaDugum, 0);
    baskaAralik.setEnd(baskaDugum, 5);
    secim.removeAllRanges();
    secim.addRange(baskaAralik);

    await kullanici.click(screen.getByRole('button', { name: 'Alıntıla' }));
    expect(onAlintila).toHaveBeenLastCalledWith(
      '> Tımar sistemi dirlik düzenidir.\n> Askerî hizmet karşılığı verilir.\n\n',
    );
  });

  it('Dönüştür yalnızca aktif ders projelerini listeler ve proje sohbetinde ön seçim yapar', async () => {
    const kullanici = userEvent.setup();
    const onIstekHazirla = vi.fn();

    render(
      <MemoryRouter>
        <MesajEylemleri
          mesaj={ORNEK_MESAJ}
          projeId="osmanli-2"
          onIstekHazirla={onIstekHazirla}
        />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Dönüştür' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    const secim = await screen.findByLabelText('Hedef ders');
    expect(secim).toHaveValue('osmanli-2');

    const secenekMetinleri = Array.from(secim.querySelectorAll('option')).map(
      (o) => o.textContent,
    );
    expect(secenekMetinleri).toContain('Osmanlı Tarihi II');
    expect(secenekMetinleri).toContain('Selçuklu Tarihi');
    expect(secenekMetinleri).not.toContain('Arşivli Ders');
    expect(secenekMetinleri).not.toContain('Yüksek Lisans Tezi');

    await kullanici.click(screen.getByRole('radio', { name: 'Tekrar kartı' }));
    await kullanici.click(screen.getByRole('button', { name: 'İsteği hazırla' }));

    expect(onIstekHazirla).toHaveBeenCalledTimes(1);
    const hazirlanan = onIstekHazirla.mock.calls[0][0] as string;
    expect(hazirlanan).toContain('Osmanlı Tarihi II');
    expect(hazirlanan).toContain('tekrar kartları');
    expect(hazirlanan).toContain('> Tımar sistemi dirlik düzenidir.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('genel sohbette ön seçim yapmaz, düğme kapalı başlar ve ders seçilince açılır', async () => {
    const kullanici = userEvent.setup();
    const onIstekHazirla = vi.fn();

    render(
      <MemoryRouter>
        <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} onIstekHazirla={onIstekHazirla} />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Dönüştür' }));
    const secim = await screen.findByLabelText('Hedef ders');
    expect(secim).toHaveValue('');

    const hazirlaDugmesi = screen.getByRole('button', { name: 'İsteği hazırla' });
    expect(hazirlaDugmesi).toBeDisabled();

    await kullanici.selectOptions(secim, 'selcuklu');
    expect(hazirlaDugmesi).toBeEnabled();

    await kullanici.click(hazirlaDugmesi);
    expect(onIstekHazirla).toHaveBeenCalledWith(expect.stringContaining('Selçuklu Tarihi'));
  });

  it('hiç aktif ders yoksa uyarı ve Projeler bağlantısı gösterir', async () => {
    const kullanici = userEvent.setup();
    apiMock.projeleriGetir.mockResolvedValue([
      {
        id: 'tez-projesi',
        ad: 'Tez',
        tur: 'yazim',
        arsivli: false,
        olusturuldu: 1,
        guncellendi: 1,
      },
    ]);

    render(
      <MemoryRouter>
        <MesajEylemleri mesaj={ORNEK_MESAJ} projeId={null} onIstekHazirla={vi.fn()} />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Dönüştür' }));

    expect(
      await screen.findByText('Not ve kart için önce bir ders projesi gerekiyor.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: "Projeler'e git" })).toHaveAttribute(
      'href',
      '/projeler',
    );
    expect(screen.getByRole('button', { name: 'İsteği hazırla' })).toBeDisabled();
  });

  it('dersler yüklenirken hata olursa uyarı ve "Tekrar dene" gösterir', async () => {
    const kullanici = userEvent.setup();
    apiMock.projeleriGetir
      .mockRejectedValueOnce(new Error('Bağlantı koptu'))
      .mockResolvedValueOnce(ORNEK_PROJELER);

    render(
      <MemoryRouter>
        <MesajEylemleri
          mesaj={ORNEK_MESAJ}
          projeId="osmanli-2"
          onIstekHazirla={vi.fn()}
        />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Dönüştür' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bağlantı koptu');

    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByLabelText('Hedef ders')).toHaveValue('osmanli-2');
  });

  it('Escape tuşu ve arka plan tıklaması diyaloğu kapatır', async () => {
    const kullanici = userEvent.setup();

    render(
      <MemoryRouter>
        <MesajEylemleri
          mesaj={ORNEK_MESAJ}
          projeId="osmanli-2"
          onIstekHazirla={vi.fn()}
        />
      </MemoryRouter>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Dönüştür' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await kullanici.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await kullanici.click(screen.getByRole('button', { name: 'Dönüştür' }));
    const diyalog = await screen.findByRole('dialog');
    const arkaPlan = diyalog.parentElement!;
    fireEvent.mouseDown(arkaPlan);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
