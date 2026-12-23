import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CalismaKarti, type CalismaKartiProps } from './CalismaKarti';
import type { Flashcard } from './tipler';

function kartYap(ek: Partial<Flashcard> = {}): Flashcard {
  return {
    proje_id: 'eski-cag',
    kart_id: 'k1',
    soru: 'Roma’nın ilk imparatoru olarak kabul edilen kişi kimdir?',
    cevap: 'Augustus (Octavianus)\n\nMÖ 27’de Senato’nun Augustus unvanını verdiği Octavianus ile Principatus dönemi başladı.',
    konu: { id: 'roma', baslik: 'Roma İmparatorluğu', yol: 'wiki/kavramlar/roma.md' },
    kaynak: '[@inalcik1973, s. 109]',
    durum: 'tekrar',
    araliklar: { '1': 600, '2': 86400, '3': 259200, '4': 5184000 },
    son_tekrar: 1700000000,
    kayitli: false,
    ...ek,
  };
}

function kur(ek: Partial<CalismaKartiProps> = {}) {
  const props: CalismaKartiProps = {
    kart: kartYap(),
    dersAdi: 'Eski Çağ Tarihi',
    etiket: 'Tekrar',
    cevapAcik: false,
    onCevabiGoster: vi.fn(),
    onDerece: vi.fn(),
    alistirma: false,
    dereceDevreDisi: false,
    kayitli: false,
    kayitMesgul: false,
    onKaydetDegistir: vi.fn(),
    ...ek,
  };

  const sonuc = render(
    <MemoryRouter>
      <CalismaKarti {...props} />
    </MemoryRouter>,
  );

  return { ...sonuc, props };
}

describe('CalismaKarti', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ön yüzde soru, ders, etiket ve Cevabı göster görünür; cevap, konu ve kaynak gizlidir', () => {
    kur();

    expect(screen.getByText('Eski Çağ Tarihi')).toBeInTheDocument();
    expect(screen.getByText('Tekrar')).toBeInTheDocument();
    expect(screen.getByText('SORU')).toBeInTheDocument();
    expect(
      screen.getByText('Roma’nın ilk imparatoru olarak kabul edilen kişi kimdir?'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cevabı göster' })).toBeInTheDocument();

    expect(screen.queryByText('Augustus (Octavianus)')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Roma İmparatorluğu' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-citekey="inalcik1973"]')).not.toBeInTheDocument();

    const baslik = document.querySelector('[data-kart-baslik]');
    expect(baslik).toHaveAttribute('tabindex', '-1');

    const gravur = document.querySelector('.tekrar-gravur');
    expect(gravur).toBeInTheDocument();
    expect(gravur).toHaveAttribute('aria-hidden', 'true');
  });

  it('kart yüzüne dokunma ve Cevabı göster düğmesi cevabı açar; metin seçiliyse açmaz', () => {
    const { props } = kur();

    fireEvent.click(screen.getByTestId('kart-yuzu'));
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cevabı göster' }));
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(2);

    vi.spyOn(window, 'getSelection').mockReturnValue({
      toString: () => 'imparator',
    } as Selection);
    fireEvent.click(screen.getByTestId('kart-yuzu'));
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(2);
  });

  it('yukarı kaydırma ön yüzü açar; yatay kaydırma, kısa kaydırma ve düğme üzerinden kaydırma açmaz', () => {
    const { props } = kur();
    const yuz = screen.getByTestId('kart-yuzu');

    // Dikey >= 60, yatay < 75 -> açar
    fireEvent.touchStart(yuz, { touches: [{ clientX: 120, clientY: 300 }] });
    fireEvent.touchEnd(yuz, { changedTouches: [{ clientX: 140, clientY: 220 }] });
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(1);

    // Yatay >= 75 -> açmaz
    fireEvent.touchStart(yuz, { touches: [{ clientX: 100, clientY: 300 }] });
    fireEvent.touchEnd(yuz, { changedTouches: [{ clientX: 200, clientY: 220 }] });
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(1);

    // Dikey < 60 -> açmaz
    fireEvent.touchStart(yuz, { touches: [{ clientX: 120, clientY: 300 }] });
    fireEvent.touchEnd(yuz, { changedTouches: [{ clientX: 125, clientY: 260 }] });
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(1);

    // Düğme üzerinden başlatılan kaydırma -> açmaz
    const ayrac = screen.getByRole('button', { name: 'Kaydet' });
    fireEvent.touchStart(ayrac, { touches: [{ clientX: 120, clientY: 300 }] });
    fireEvent.touchEnd(ayrac, { changedTouches: [{ clientX: 120, clientY: 200 }] });
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(1);
  });

  it('içerik kaydırılabilir taşmışsa yukarı kaydırma açmaz ama dokunma açar', () => {
    const { props } = kur();
    const govde = document.querySelector('.tekrar-kart-govde') as HTMLElement;
    Object.defineProperty(govde, 'scrollHeight', { value: 600, configurable: true });
    Object.defineProperty(govde, 'clientHeight', { value: 300, configurable: true });

    const yuz = screen.getByTestId('kart-yuzu');
    fireEvent.touchStart(yuz, { touches: [{ clientX: 120, clientY: 300 }] });
    fireEvent.touchEnd(yuz, { changedTouches: [{ clientX: 120, clientY: 200 }] });
    expect(props.onCevabiGoster).not.toHaveBeenCalled();

    fireEvent.click(yuz);
    expect(props.onCevabiGoster).toHaveBeenCalledTimes(1);
  });

  it('ayraç düğmesi cevap açılmadan çalışır ve onCevabiGoster çağırmaz', () => {
    const { props, rerender } = kur({ kayitli: false });
    const kaydet = screen.getByRole('button', { name: 'Kaydet' });
    expect(kaydet).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(kaydet);
    expect(props.onKaydetDegistir).toHaveBeenCalledTimes(1);
    expect(props.onCevabiGoster).not.toHaveBeenCalled();

    rerender(
      <MemoryRouter>
        <CalismaKarti {...props} kayitli />
      </MemoryRouter>,
    );
    const kaldir = screen.getByRole('button', { name: 'Kaydı kaldır' });
    expect(kaldir).toHaveAttribute('aria-pressed', 'true');
  });

  it('arka yüzde derece düğmeleri ve planlı alt yazıları görünür, hiç süre metni yoktur', () => {
    const { props } = kur({ cevapAcik: true });

    expect(screen.getByText('CEVAP')).toBeInTheDocument();
    expect(screen.getByText('Augustus (Octavianus)')).toBeInTheDocument();

    const unuttum = screen.getByRole('button', { name: /Unuttum\s*Bilemedim/ });
    const zor = screen.getByRole('button', { name: /Zor\s*Zorlandım/ });
    const iyi = screen.getByRole('button', { name: /İyi\s*Hatırladım/ });
    const kolay = screen.getByRole('button', { name: /Kolay\s*Çok rahat/ });

    expect(unuttum).toBeInTheDocument();
    expect(zor).toBeInTheDocument();
    expect(iyi).toBeInTheDocument();
    expect(kolay).toBeInTheDocument();

    // Hiçbir süre etiketi görünmemeli
    const dereceGrubu = screen.getByRole('group', { name: 'Derece' });
    expect(dereceGrubu.textContent).not.toMatch(/\b\d+\s*(dk|sa|gün|ay|yıl)\b/i);

    fireEvent.click(iyi);
    expect(props.onDerece).toHaveBeenCalledWith(3);

    // Arka yüzde yukarı kaydırma derece vermez
    const yuz = screen.getByTestId('kart-yuzu');
    fireEvent.touchStart(yuz, { touches: [{ clientX: 120, clientY: 300 }] });
    fireEvent.touchEnd(yuz, { changedTouches: [{ clientX: 120, clientY: 200 }] });
    expect(props.onDerece).toHaveBeenCalledTimes(1);
  });

  it('alıştırma modunda doğru alt yazıları gösterir', () => {
    kur({ cevapAcik: true, alistirma: true, etiket: 'Alıştırma' });

    expect(screen.getByRole('button', { name: /Unuttum\s*Yine çalış/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zor\s*Yine çalış/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /İyi\s*Tamam/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kolay\s*Tamam/ })).toBeInTheDocument();
  });

  it('dereceDevreDisi iken düğmeler devre dışı ve aria-describedby bağlıdır', () => {
    kur({
      cevapAcik: true,
      dereceDevreDisi: true,
      dereceAciklamaId: 'cevrimdisi-uyari',
    });

    const dugmeler = screen.getAllByRole('button').filter((b) =>
      /Unuttum|Zor|İyi|Kolay/.test(b.textContent ?? ''),
    );
    expect(dugmeler).toHaveLength(4);
    for (const dugme of dugmeler) {
      expect(dugme).toBeDisabled();
      expect(dugme).toHaveAttribute('aria-describedby', 'cevrimdisi-uyari');
    }
  });

  it('gerçek konu ve kaynak bağlantılarını gösterir; yoksa hiç göstermez', () => {
    const { rerender, props } = kur({ cevapAcik: true });

    const konuBaglanti = screen.getByRole('link', { name: 'Roma İmparatorluğu' });
    expect(konuBaglanti).toHaveAttribute('href', '/ansiklopedi/kavramlar/roma');
    expect(document.querySelector('[data-citekey="inalcik1973"]')).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <CalismaKarti
          {...props}
          cevapAcik
          kart={kartYap({ konu: null, kaynak: null })}
        />
      </MemoryRouter>,
    );

    expect(document.querySelector('.tekrar-kart-kaynaklar')).not.toBeInTheDocument();
  });

  it('sebep etiketini ve gösterilen soruyu gösterir; çeşit ise cevap açılınca asıl soruyu küçük yazar', () => {
    const { rerender, props } = kur({
      kart: kartYap({
        soru: 'Asıl soru metni',
        gosterilen_soru: 'Çeşit soru metni',
        cesit: 2,
        sebep: 'zayif',
      }),
    });

    expect(screen.getByText('Çeşit soru metni')).toBeInTheDocument();
    expect(screen.getByText('Zayıf konun')).toBeInTheDocument();
    expect(screen.queryByText('Asıl soru metni')).not.toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <CalismaKarti
          {...props}
          cevapAcik
          kart={kartYap({
            soru: 'Asıl soru metni',
            gosterilen_soru: 'Çeşit soru metni',
            cesit: 2,
            sebep: 'zayif',
          })}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Asıl soru:')).toBeInTheDocument();
    expect(screen.getByText('Asıl soru metni')).toBeInTheDocument();
  });

  it('kart menüsü Düzelt, Sil ve Kart ekle eylemlerini çağırır', () => {
    const duzenle = vi.fn();
    const sil = vi.fn();
    const ekle = vi.fn();
    kur({ onDuzenle: duzenle, onSil: sil, onKartEkle: ekle });

    fireEvent.click(screen.getByRole('button', { name: 'Kart menüsü' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Düzelt' }));
    expect(duzenle).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menuitem', { name: 'Sil' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Kart menüsü' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sil' }));
    expect(sil).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Kart menüsü' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Kart ekle' }));
    expect(ekle).toHaveBeenCalledTimes(1);
  });
});
