import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { Istatistikler, type IstatistiklerProps } from './Istatistikler';
import type { InatciKart, Istatistik, ZorKart } from './tipler';

const GUNLER = [
  { gun: '2026-12-09', kart: 8, degerlendirme: 10 },
  { gun: '2026-12-10', kart: 14, degerlendirme: 15 },
  { gun: '2026-12-11', kart: 10, degerlendirme: 10 },
  { gun: '2026-12-12', kart: 4, degerlendirme: 4 },
  { gun: '2026-12-13', kart: 2, degerlendirme: 2 },
  { gun: '2026-12-14', kart: 1, degerlendirme: 1 },
  { gun: '2026-12-15', kart: 3, degerlendirme: 4 },
];

const ZOR_KARTLAR: ZorKart[] = [
  {
    proje_id: 'osmanli',
    kart_id: 'k1',
    ders: 'Osmanlı Tarihi',
    soru: 'Osmanlı Devleti’nin ilk başkentlerinden Bursa hangi yıl alındı?',
    son_derece: 1,
    unutma_gunu: 2,
    tekrarlanan: true,
    konu: { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' },
    kaynak: null,
  },
  {
    proje_id: 'avrupa',
    kart_id: 'k2',
    ders: 'Avrupa Tarihi',
    soru: 'Fransız Devrimi hangi yıl başladı?',
    son_derece: 2,
    unutma_gunu: 0,
    tekrarlanan: false,
    konu: null,
    kaynak: null,
  },
];

function istatistikYap(ek: Partial<Istatistik> = {}): Istatistik {
  return {
    kapsam: { proje_id: null, konu_id: null },
    bugun: '2026-12-15',
    egri: {
      noktalar: [
        { tur: 1, pay: 8, payda: 12, tamam: true, ortanca_gun: 2 },
        { tur: 2, pay: 8, payda: 12, tamam: false, ortanca_gun: 6 },
      ],
      kart_sayisi: 12,
      gozlem_sayisi: 20,
    },
    son7: GUNLER,
    seri: { gun: 4, bugun_calisildi: true },
    bugun_dereceler: { '1': 1, '2': 1, '3': 2, '4': 1 },
    dersler: [
      { proje_id: 'osmanli', baslik: 'Osmanlı Tarihi', bugun: 2, kalan: 3, toplam: 9 },
    ],
    zorlanilan: ZOR_KARTLAR,
    konular: [
      { id: 'timar', baslik: 'Tımar', kart_sayisi: 3 },
      { id: 'fetih', baslik: null, kart_sayisi: 1 },
    ],
    model: { kisisel: false, etkinlesti: null, gozlem_sayisi: null },
    ...ek,
  };
}

const DERS_SECENEKLERI = [
  { proje_id: 'osmanli', baslik: 'Osmanlı Tarihi' },
  { proje_id: 'avrupa', baslik: 'Avrupa Tarihi' },
];

function kur(istatistik: Istatistik | null, ek: Partial<IstatistiklerProps> = {}) {
  const props: IstatistiklerProps = {
    istatistik,
    yukleniyor: false,
    hata: null,
    onYeniden: vi.fn(),
    dersler: DERS_SECENEKLERI,
    projeId: null,
    konuId: null,
    onKapsam: vi.fn(),
    onGun: vi.fn(),
    onZorCalis: vi.fn(),
    onKartIncele: vi.fn(),
    onSohbet: vi.fn(),
    ...ek,
  };
  const sonuc = render(
    <MemoryRouter>
      <Istatistikler {...props} />
    </MemoryRouter>,
  );
  return { ...sonuc, props };
}

describe('Istatistikler', () => {
  it('ders ve konu kapsam seçimi onKapsam çağrılarını doğru yapar', () => {
    const { props, rerender } = kur(istatistikYap(), { projeId: null, konuId: null });

    const dersSelect = screen.getByLabelText('Ders') as HTMLSelectElement;
    expect(dersSelect).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Tüm dersler' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Konu')).not.toBeInTheDocument();

    fireEvent.change(dersSelect, { target: { value: 'osmanli' } });
    expect(props.onKapsam).toHaveBeenLastCalledWith('osmanli', null);

    // Ders seçiliyken konu seçici görünür ve kapsam adı eğri açıklamasına yansır.
    const dersSeciliProps: IstatistiklerProps = { ...props, projeId: 'osmanli', konuId: null };
    rerender(
      <MemoryRouter>
        <Istatistikler {...dersSeciliProps} />
      </MemoryRouter>,
    );

    const konuSelect = screen.getByLabelText('Konu') as HTMLSelectElement;
    expect(konuSelect).toHaveValue('');
    expect(screen.getByRole('option', { name: 'Tüm konular' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Tımar' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'fetih' })).toBeInTheDocument();

    fireEvent.change(konuSelect, { target: { value: 'timar' } });
    expect(props.onKapsam).toHaveBeenLastCalledWith('osmanli', 'timar');

    fireEvent.change(konuSelect, { target: { value: '' } });
    expect(props.onKapsam).toHaveBeenLastCalledWith('osmanli', null);

    fireEvent.change(screen.getByLabelText('Ders'), { target: { value: '' } });
    expect(props.onKapsam).toHaveBeenLastCalledWith(null, null);

    fireEvent.change(screen.getByLabelText('Ders'), { target: { value: 'avrupa' } });
    expect(props.onKapsam).toHaveBeenLastCalledWith('avrupa', null);

    const nokta = screen.getByRole('button', { name: /2\. tur · 8\/12/ });
    fireEvent.click(nokta);
    expect(
      screen.getByText(
        '2. tur · 8/12 kart hatırlandı (%67) · tipik aralık 6 gün · Kapsam: Osmanlı Tarihi',
      ),
    ).toBeInTheDocument();
  });

  it('bölümleri, sayıları, açıklamaları ve kart eylemlerini gösterir', () => {
    const { props } = kur(istatistikYap());

    // Öğrenme eğrisi
    expect(screen.getByRole('heading', { name: 'Öğrenme eğrisi' })).toBeInTheDocument();
    expect(screen.getByText('12 kart')).toBeInTheDocument();

    // Bugünkü değerlendirmeler
    const bugun = screen.getByRole('heading', { name: 'Bugünkü değerlendirmelerin' }).closest('section')!;
    expect(within(bugun).getByText('Unuttum')).toBeInTheDocument();
    expect(within(bugun).getByText('Zor')).toBeInTheDocument();
    expect(within(bugun).getByText('İyi')).toBeInTheDocument();
    expect(within(bugun).getByText('Kolay')).toBeInTheDocument();
    expect(within(bugun).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Unuttum1',
      'Zor1',
      'İyi2',
      'Kolay1',
    ]);

    // Derslere göre ilerleme
    expect(screen.getByRole('heading', { name: 'Derslere göre ilerleme' })).toBeInTheDocument();
    expect(screen.getByText('Bugün çalışılan / bugünkü toplam iş')).toBeInTheDocument();
    expect(screen.getByText('2 / 5')).toBeInTheDocument();

    // Zorlanılan kartlar
    expect(
      screen.getByRole('heading', { name: 'Zorlandığın kartlar · 2' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Bugün “Unuttum” veya “Zor” dediğin kartlar. Burada çalışman tekrar tarihini değiştirmez.',
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Yeniden çalış' }));
    expect(props.onZorCalis).toHaveBeenCalledWith(ZOR_KARTLAR);

    expect(screen.getByText('Birkaç kez unutuldu')).toBeInTheDocument();
    const konuLinki = screen.getByRole('link', { name: 'Konuyu oku' });
    expect(konuLinki).toHaveAttribute('href', '/ansiklopedi/kavramlar/timar');

    fireEvent.click(screen.getByText(ZOR_KARTLAR[0].soru));
    expect(props.onKartIncele).toHaveBeenCalledWith(ZOR_KARTLAR[0]);
    fireEvent.click(screen.getByText(ZOR_KARTLAR[1].soru));
    expect(props.onKartIncele).toHaveBeenLastCalledWith(ZOR_KARTLAR[1]);

    const sohbetler = screen.getAllByRole('button', { name: 'Sohbette başka türlü anlat' });
    expect(sohbetler).toHaveLength(2);
    fireEvent.click(sohbetler[0]);
    expect(props.onSohbet).toHaveBeenCalledWith(ZOR_KARTLAR[0]);
    fireEvent.click(sohbetler[1]);
    expect(props.onSohbet).toHaveBeenLastCalledWith(ZOR_KARTLAR[1]);

    // Son 7 gün ve gün seçimi
    expect(screen.getByRole('heading', { name: 'Son 7 gün' })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: '10 Aralık · 14 kart, 15 değerlendirme' }),
    );
    expect(props.onGun).toHaveBeenCalledWith('2026-12-10');

    // Kişiselleştirilmemiş model notu
    expect(
      screen.getByText(
        'Tekrar zamanları şimdilik genel ayarlarla hesaplanıyor. Yeterli geçmiş biriktiğinde kendiliğinden sana göre ayarlanır.',
      ),
    ).toBeInTheDocument();
  });

  it('kişiselleştirilmiş model notunda etkinleşme tarihini tr-TR yazar', () => {
    const zaman = Date.UTC(2026, 11, 15, 9, 0, 0) / 1000;
    kur(
      istatistikYap({
        model: { kisisel: true, etkinlesti: zaman, gozlem_sayisi: 120 },
      }),
    );

    expect(
      screen.getByText(
        'Tekrar zamanların çalışma geçmişine göre kişiselleştirildi (15 Aralık 2026).',
      ),
    ).toBeInTheDocument();
  });

  it('boş durumları gösterir', () => {
    kur(
      istatistikYap({
        bugun_dereceler: { '1': 0, '2': 0, '3': 0, '4': 0 },
        dersler: [],
        zorlanilan: [],
        egri: { noktalar: [], kart_sayisi: 0, gozlem_sayisi: 0 },
      }),
    );

    expect(screen.getByText('Bugün henüz değerlendirme yok.')).toBeInTheDocument();
    expect(screen.getByText('Bugün zorlandığın kart yok.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Henüz eğri için yeterli veri yok. Bir kartı öğrendikten sonraki günlerde yaptığın ilk tekrarlar burada görünecek.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Henüz ders yok.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Zorlandığın kartlar · 0' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yeniden çalış' })).not.toBeInTheDocument();
  });

  it('haftalardır oturmayan kartları, çalışma ve sohbet eylemleriyle gösterir', () => {
    const inatci: InatciKart = {
      proje_id: 'osmanli',
      kart_id: 'k9',
      soru: 'İnatçı kart sorusu',
      cevap: 'İnatçı cevap',
      konu: { id: 'timar', baslik: 'Tımar', yol: 'wiki/kavramlar/timar.md' },
      kaynak: null,
      durum: 'tekrar',
      araliklar: {},
      son_tekrar: 1700000000,
      kayitli: false,
      unutma_gunu: 4,
      son_derece: 1,
    };
    const onInatciCalis = vi.fn();
    const onInatciIncele = vi.fn();
    const onInatciSohbet = vi.fn();
    kur(istatistikYap(), { inatciKartlar: [inatci], onInatciCalis, onInatciIncele, onInatciSohbet });

    const bolum = screen.getByRole('heading', { name: 'Haftalardır oturmayan kartlar · 1' }).closest('section')!;
    expect(within(bolum).getByText('4 farklı gün unutuldu')).toBeInTheDocument();
    expect(within(bolum).getByText('Son: Unuttum')).toBeInTheDocument();
    expect(within(bolum).getByText('Osmanlı Tarihi')).toBeInTheDocument();

    fireEvent.click(within(bolum).getByRole('button', { name: 'Bu kartları çalış' }));
    expect(onInatciCalis).toHaveBeenCalledWith([inatci]);

    fireEvent.click(within(bolum).getByText('İnatçı kart sorusu'));
    expect(onInatciIncele).toHaveBeenCalledWith(inatci);

    fireEvent.click(within(bolum).getByRole('button', { name: 'Sohbette başka türlü anlat' }));
    expect(onInatciSohbet).toHaveBeenCalledWith(inatci);
  });

  it('yükleniyor, hata ve boş istatistik durumlarını gösterir', () => {
    const { unmount } = render(
      <MemoryRouter>
        <Istatistikler
          istatistik={null}
          yukleniyor
          hata={null}
          onYeniden={vi.fn()}
          dersler={DERS_SECENEKLERI}
          projeId={null}
          konuId={null}
          onKapsam={vi.fn()}
          onGun={vi.fn()}
          onZorCalis={vi.fn()}
          onKartIncele={vi.fn()}
          onSohbet={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('İstatistikler yükleniyor…');
    unmount();

    const onYeniden = vi.fn();
    const hatali = render(
      <MemoryRouter>
        <Istatistikler
          istatistik={null}
          yukleniyor={false}
          hata="İstatistikler yüklenemedi."
          onYeniden={onYeniden}
          dersler={DERS_SECENEKLERI}
          projeId={null}
          konuId={null}
          onKapsam={vi.fn()}
          onGun={vi.fn()}
          onZorCalis={vi.fn()}
          onKartIncele={vi.fn()}
          onSohbet={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('İstatistikler yüklenemedi.');
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(onYeniden).toHaveBeenCalledTimes(1);
    hatali.unmount();

    render(
      <MemoryRouter>
        <Istatistikler
          istatistik={null}
          yukleniyor={false}
          hata={null}
          onYeniden={vi.fn()}
          dersler={DERS_SECENEKLERI}
          projeId={null}
          konuId={null}
          onKapsam={vi.fn()}
          onGun={vi.fn()}
          onZorCalis={vi.fn()}
          onKartIncele={vi.fn()}
          onSohbet={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('Henüz gösterilecek istatistik yok.')).toBeInTheDocument();
  });
});
