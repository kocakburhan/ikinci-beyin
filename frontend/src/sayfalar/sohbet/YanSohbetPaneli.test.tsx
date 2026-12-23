import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mesaj } from '../../api';
import type { GenisSohbetAkisOlayi } from './useSohbetAkisi';
import { YanSohbetPaneli } from './YanSohbetPaneli';

type Dinleyici = (olay: unknown) => void;

class TaklitWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static ornekler: TaklitWebSocket[] = [];

  readonly url: string;
  readyState = TaklitWebSocket.CONNECTING;
  private dinleyiciler = new Map<string, Set<Dinleyici>>();

  constructor(url: string) {
    this.url = url;
    TaklitWebSocket.ornekler.push(this);
  }

  addEventListener(tur: string, fn: Dinleyici) {
    let kume = this.dinleyiciler.get(tur);
    if (!kume) {
      kume = new Set();
      this.dinleyiciler.set(tur, kume);
    }
    kume.add(fn);
  }

  removeEventListener(tur: string, fn: Dinleyici) {
    this.dinleyiciler.get(tur)?.delete(fn);
  }

  close(code = 1000) {
    if (this.readyState === TaklitWebSocket.CLOSED) return;
    this.readyState = TaklitWebSocket.CLOSED;
    this.tetikle('close', { code });
  }

  ac() {
    this.readyState = TaklitWebSocket.OPEN;
    this.tetikle('open', {});
  }

  olayGonder(olay: GenisSohbetAkisOlayi) {
    this.tetikle('message', { data: JSON.stringify(olay) });
  }

  private tetikle(tur: string, olay: unknown) {
    for (const fn of this.dinleyiciler.get(tur) ?? []) {
      fn(olay);
    }
  }
}

const apiMock = vi.hoisted(() => ({
  mesajlariGetir: vi.fn(),
  mesajGonder: vi.fn(),
  sohbetiDurdur: vi.fn(),
  sohbetiGetir: vi.fn(),
  sohbetiGuncelle: vi.fn(),
  modelleriGetir: vi.fn(),
  kaynakDosyalariYukle: vi.fn(),
  sohbetGorseliYukle: vi.fn(),
  sohbetGorseliKutuphaneKarari: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    mesajlariGetir: apiMock.mesajlariGetir,
    mesajGonder: apiMock.mesajGonder,
    sohbetiDurdur: apiMock.sohbetiDurdur,
    sohbetiGetir: apiMock.sohbetiGetir,
    sohbetiGuncelle: apiMock.sohbetiGuncelle,
    modelleriGetir: apiMock.modelleriGetir,
    sohbetGorseliYukle: apiMock.sohbetGorseliYukle,
    sohbetGorseliKutuphaneKarari: apiMock.sohbetGorseliKutuphaneKarari,
  };
});

vi.mock('../../api/kaynaklar', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api/kaynaklar')>();
  return {
    ...gercek,
    kaynakDosyalariYukle: apiMock.kaynakDosyalariYukle,
  };
});

const ORNEK_MESAJ: Mesaj = {
  id: 1,
  sohbet_id: 77,
  rol: 'asistan',
  icerik: 'Haftanı birlikte planlayalım.',
  ek_veriler: {},
  zaman: 1700000000,
};

describe('YanSohbetPaneli', () => {
  const orijinalWS = globalThis.WebSocket;

  beforeEach(() => {
    TaklitWebSocket.ornekler = [];
    vi.stubGlobal('WebSocket', TaklitWebSocket);
    apiMock.mesajlariGetir.mockReset();
    apiMock.mesajGonder.mockReset();
    apiMock.sohbetiDurdur.mockReset();
    apiMock.sohbetiGetir.mockReset();
    apiMock.kaynakDosyalariYukle.mockReset();
    apiMock.sohbetGorseliYukle.mockReset();
    apiMock.sohbetGorseliKutuphaneKarari.mockReset();
    apiMock.sohbetiGuncelle.mockReset();
    apiMock.modelleriGetir.mockReset();
    apiMock.modelleriGetir.mockRejectedValue(new Error('yok'));
    apiMock.mesajlariGetir.mockResolvedValue({ mesajlar: [], sonraki_once: null });
    apiMock.mesajGonder.mockResolvedValue({ mesaj_id: 2, tur_id: 99 });
    apiMock.sohbetiDurdur.mockResolvedValue(undefined);
    apiMock.sohbetiGetir.mockResolvedValue({
      id: 77,
      proje_id: null,
      ad: 'Yan sohbet',
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: 1700000000,
    });
  });

  afterEach(() => {
    vi.stubGlobal('WebSocket', orijinalWS);
  });

  it('boş sohbette bosBaslik ve bosMetin gösterir, tam ekran bağlantısını kurar', async () => {
    render(
      <MemoryRouter>
        <YanSohbetPaneli
          sohbetId={77}
          cipler={[{ etiket: 'Haftayı planla', metin: 'Plan yapalım' }]}
          onTurDurumu={vi.fn()}
          bosBaslik="Takvimini planla"
          bosMetin="Bir çipe dokun ya da yaz."
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Takvimini planla')).toBeInTheDocument();
    });
    expect(screen.getByText('Bir çipe dokun ya da yaz.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sohbeti tam ekran aç' })).toHaveAttribute(
      'href',
      '/sohbet/77',
    );
  });

  it('verilen başlığı ve üst satır ekini gösterir', async () => {
    render(
      <MemoryRouter>
        <YanSohbetPaneli
          sohbetId={77}
          cipler={[]}
          onTurDurumu={vi.fn()}
          baslik="Takvim sohbeti"
          ustEk={<button type="button">Kapat</button>}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Takvim sohbeti' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sohbet' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kapat' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Sohbet yükleniyor…')).not.toBeInTheDocument());
  });

  it('hazır çipe tıklayınca mesajı gönderir ve tur durumunu bildirir', async () => {
    const user = userEvent.setup();
    const onTurDurumu = vi.fn();

    render(
      <MemoryRouter>
        <YanSohbetPaneli
          sohbetId={77}
          cipler={[{ etiket: 'Bugün ne yapsam?', metin: 'Takvimime bakarak öner.' }]}
          onTurDurumu={onTurDurumu}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Bugün ne yapsam?' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Bugün ne yapsam?' }));

    expect(apiMock.mesajGonder).toHaveBeenCalledWith(77, 'Takvimime bakarak öner.');
    expect(onTurDurumu).toHaveBeenCalledWith(true);
  });

  it('tur bitince onTurDurumu(false) çağırır ve mesajları yeniler', async () => {
    const onTurDurumu = vi.fn();
    apiMock.mesajlariGetir.mockResolvedValue({ mesajlar: [ORNEK_MESAJ], sonraki_once: null });

    render(
      <MemoryRouter>
        <YanSohbetPaneli sohbetId={77} cipler={[]} onTurDurumu={onTurDurumu} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(TaklitWebSocket.ornekler.length).toBe(1);
    });

    const ws = TaklitWebSocket.ornekler[0];
    act(() => {
      ws.ac();
      ws.olayGonder({ tur: 'tur_basladi', tur_id: 12, durum: 'suruyor' });
    });
    expect(onTurDurumu).toHaveBeenCalledWith(true);

    act(() => {
      ws.olayGonder({ tur: 'tur_bitti', tur_id: 12, durum: 'tamamlandi', metin: 'Bitti' });
    });
    expect(onTurDurumu).toHaveBeenCalledWith(false);
    await waitFor(() => {
      expect(apiMock.mesajlariGetir).toHaveBeenCalledTimes(2);
    });
  });

  it('proje sohbetinde dosya yükleyip ek satırıyla mesaj gönderir', async () => {
    const user = userEvent.setup();
    apiMock.sohbetiGetir.mockResolvedValue({
      id: 77,
      proje_id: 'osmanli-2',
      ad: 'Harita sohbeti',
      harness: 'codex',
      harness_thread_id: null,
      son_etkinlik: 1700000000,
    });
    apiMock.kaynakDosyalariYukle.mockResolvedValue([
      {
        alim_id: 5,
        citekey: 'rumeli-defterleri',
        durum: 'hazir',
        mukerrer: false,
        is_id: null,
        is: null,
        hata: null,
      },
    ]);

    render(
      <MemoryRouter>
        <YanSohbetPaneli sohbetId={77} cipler={[]} onTurDurumu={vi.fn()} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(apiMock.sohbetiGetir).toHaveBeenCalledWith(77);
    });

    const girdi = screen.getByLabelText('Sohbete dosya seç') as HTMLInputElement;
    const dosya = new File(['%PDF'], 'rumeli-defterleri.pdf', { type: 'application/pdf' });
    fireEvent.change(girdi, { target: { files: [dosya] } });

    await waitFor(() => {
      expect(apiMock.kaynakDosyalariYukle).toHaveBeenCalledWith(
        [dosya],
        expect.objectContaining({ projeId: 'osmanli-2' }),
      );
    });

    expect(await screen.findByText('rumeli-defterleri.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Kütüphanene eklendi')).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Mesaj' }), 'Haritaya ekle');
    await user.click(screen.getByRole('button', { name: 'Gönder' }));

    expect(apiMock.mesajGonder).toHaveBeenCalledWith(
      77,
      'Haritaya ekle\n\nEk: rumeli-defterleri.pdf (kaynak: rumeli-defterleri)',
    );
  });

  it('yan panelde görseli sohbete yükler, boş metinle gönderir ve kütüphane kararını işler', async () => {
    const user = userEvent.setup();
    apiMock.sohbetGorseliYukle.mockResolvedValue({
      id: 51,
      ad: 'kroki.webp',
      kutuphane: null,
      alim_id: null,
      adres: '/api/sohbet-gorselleri/51',
    });
    apiMock.sohbetGorseliKutuphaneKarari.mockResolvedValue({
      id: 51,
      ad: 'kroki.webp',
      kutuphane: 'hayir',
      alim_id: null,
      adres: '/api/sohbet-gorselleri/51',
    });

    render(
      <MemoryRouter>
        <YanSohbetPaneli sohbetId={77} cipler={[]} onTurDurumu={vi.fn()} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(apiMock.sohbetiGetir).toHaveBeenCalledWith(77);
    });

    const girdi = screen.getByLabelText('Sohbete dosya seç') as HTMLInputElement;
    const gorsel = new File(['webp'], 'kroki.webp', { type: 'image/webp' });
    fireEvent.change(girdi, { target: { files: [gorsel] } });

    await waitFor(() => {
      expect(apiMock.sohbetGorseliYukle).toHaveBeenCalledWith(
        77,
        gorsel,
        expect.any(Object),
      );
    });
    expect(apiMock.kaynakDosyalariYukle).not.toHaveBeenCalled();

    expect(await screen.findByText('kroki.webp')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Gönder' }));

    expect(apiMock.mesajGonder).toHaveBeenCalledWith(77, '', [51]);

    const resim = await screen.findByRole('img', { name: 'kroki.webp' });
    expect(resim).toHaveAttribute('src', '/api/sohbet-gorselleri/51');

    await user.click(screen.getByRole('button', { name: 'Hayır' }));
    expect(apiMock.sohbetGorseliKutuphaneKarari).toHaveBeenCalledWith(51, false);
    await waitFor(() => {
      expect(
        screen.queryByText('Yüklediğin görsel kütüphaneye kaynak olarak da eklensin mi?'),
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Kütüphaneye eklendi')).not.toBeInTheDocument();
  });

  describe('model seçici', () => {
    const MODELLER = {
      opencode: null,
      modeller: [
        { id: 'gpt-6.2-sol', ad: 'GPT-6.2-Sol', aile: 'sol', effortlar: ['low', 'medium', 'high'], aciklama: '' },
        { id: 'gpt-6.3-astra', ad: 'GPT-6.3-Astra', aile: 'astra', effortlar: ['low', 'medium', 'max'], aciklama: '' },
      ],
      varsayilan: { model: 'gpt-6.3-astra', effort: 'medium' },
    };
    const SOHBET = {
      id: 77, proje_id: null, ad: 'Harita: Selçuklu', harness: 'codex', harness_thread_id: null,
      son_etkinlik: 1700000000, model: null, effort: null, baglam_yuzde: null, harita: 'h1', ozel: null,
    };

    function paneliAc() {
      return render(
        <MemoryRouter>
          <YanSohbetPaneli sohbetId={77} cipler={[]} onTurDurumu={vi.fn()} />
        </MemoryRouter>,
      );
    }

    beforeEach(() => {
      apiMock.modelleriGetir.mockResolvedValue(MODELLER);
      apiMock.sohbetiGetir.mockResolvedValue(SOHBET);
    });

    it('çalışan modeli gösterir ve boş sohbette seçimi hemen kaydeder', async () => {
      const kullanici = userEvent.setup();
      apiMock.sohbetiGuncelle.mockResolvedValue({ ...SOHBET, model: 'gpt-6.2-sol', effort: 'medium' });
      paneliAc();
      await kullanici.click(
        await screen.findByRole('button', { name: 'Model ve effort seçimi: GPT-6.3-Astra · medium' }),
      );
      await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6.2-Sol' }));
      expect(apiMock.sohbetiGuncelle).toHaveBeenCalledWith(77, { model: 'gpt-6.2-sol', effort: 'medium' });
      expect(
        await screen.findByRole('button', { name: 'Model ve effort seçimi: GPT-6.2-Sol · medium' }),
      ).toBeInTheDocument();
    });

    it('mesaj varken uyarı sorar; yeni sohbet seçeneği sunmaz, onaylanınca kaydeder', async () => {
      const kullanici = userEvent.setup();
      apiMock.mesajlariGetir.mockResolvedValue({ mesajlar: [ORNEK_MESAJ], sonraki_once: null });
      apiMock.sohbetiGuncelle.mockResolvedValue({ ...SOHBET, model: 'gpt-6.2-sol', effort: 'medium' });
      paneliAc();
      await screen.findByText('Haftanı birlikte planlayalım.');
      await kullanici.click(
        await screen.findByRole('button', { name: 'Model ve effort seçimi: GPT-6.3-Astra · medium' }),
      );
      await kullanici.click(screen.getByRole('menuitemradio', { name: 'GPT-6.2-Sol' }));
      expect(screen.getByRole('dialog', { name: 'Model değiştirilsin mi?' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Yeni sohbet aç' })).not.toBeInTheDocument();
      expect(apiMock.sohbetiGuncelle).not.toHaveBeenCalled();
      await kullanici.click(screen.getByRole('button', { name: 'Yine de değiştir' }));
      expect(apiMock.sohbetiGuncelle).toHaveBeenCalledWith(77, { model: 'gpt-6.2-sol', effort: 'medium' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('model listesi alınamazsa seçici gösterilmez', async () => {
      apiMock.modelleriGetir.mockRejectedValue(new Error('yok'));
      paneliAc();
      await screen.findByText('Sohbete başla');
      expect(screen.queryByRole('button', { name: /Model ve effort seçimi/ })).not.toBeInTheDocument();
    });
  });
});
