import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Kaydedilenler, type KaydedilenlerProps } from './Kaydedilenler';
import type { Flashcard, KayitliKart } from './tipler';

function kartYap(projeId: string, kartId: string, soru: string): Flashcard {
  return {
    proje_id: projeId,
    kart_id: kartId,
    soru,
    cevap: `Cevap ${kartId}`,
    konu: null,
    kaynak: null,
    durum: 'yeni',
    araliklar: {},
    son_tekrar: null,
    kayitli: true,
  };
}

const KAYITLI_1: KayitliKart = {
  proje_id: 'osmanli',
  kart_id: 'k1',
  ders: 'Osmanlı Tarihi',
  olusturuldu: 100,
  kart: kartYap('osmanli', 'k1', '**Soru** bir'),
};

const KAYITLI_2: KayitliKart = {
  proje_id: 'avrupa',
  kart_id: 'k2',
  ders: 'Avrupa Tarihi',
  olusturuldu: 90,
  kart: kartYap('avrupa', 'k2', 'Fransız Devrimi hangi yıl başladı?'),
};

const SILINMIS: KayitliKart = {
  proje_id: 'osmanli',
  kart_id: 'k3',
  ders: 'Osmanlı Tarihi',
  olusturuldu: 80,
  kart: null,
};

function kur(kartlar: KayitliKart[] | null, ek: Partial<KaydedilenlerProps> = {}) {
  const props: KaydedilenlerProps = {
    kartlar,
    yukleniyor: false,
    hata: null,
    onYeniden: vi.fn(),
    onCalis: vi.fn(),
    onTekCalis: vi.fn(),
    onIncele: vi.fn(),
    onKaldir: vi.fn(),
    mesgul: new Set<string>(),
    ...ek,
  };
  const sonuc = render(<Kaydedilenler {...props} />);
  return { ...sonuc, props };
}

describe('Kaydedilenler', () => {
  it('kayıtları gösterir; Çalış yalnız kartı olanları iletir, satır inceleme ve kaldırma çalışır', () => {
    const { props } = kur([KAYITLI_1, KAYITLI_2, SILINMIS]);

    expect(screen.getByRole('heading', { name: 'Kaydedilenler · 3' })).toBeInTheDocument();
    expect(screen.getByText('**Soru** bir')).toBeInTheDocument();
    expect(screen.queryByText('Soru')).not.toBeInTheDocument();
    expect(screen.getByText('Bu kart artık derste yok')).toBeInTheDocument();
    expect(
      screen.getByText('Buradaki çalışma tekrar tarihlerini değiştirmez.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Çalış' }));
    expect(props.onCalis).toHaveBeenCalledTimes(1);
    expect(props.onCalis).toHaveBeenCalledWith([KAYITLI_1, KAYITLI_2]);

    fireEvent.click(screen.getByText('**Soru** bir'));
    expect(props.onIncele).toHaveBeenCalledWith(KAYITLI_1);
    fireEvent.click(screen.getByText('Fransız Devrimi hangi yıl başladı?'));
    expect(props.onIncele).toHaveBeenLastCalledWith(KAYITLI_2);

    const kaldirDugmeleri = screen.getAllByRole('button', { name: 'Kaydı kaldır' });
    expect(kaldirDugmeleri).toHaveLength(3);
    fireEvent.click(kaldirDugmeleri[2]);
    expect(props.onKaldir).toHaveBeenCalledWith(SILINMIS);
    fireEvent.click(kaldirDugmeleri[0]);
    expect(props.onKaldir).toHaveBeenLastCalledWith(KAYITLI_1);
  });

  it('mesgul olan kaydın kaldırma düğmesini devre dışı bırakır', () => {
    kur([KAYITLI_1, KAYITLI_2], { mesgul: new Set(['osmanli/k1']) });

    const kaldirDugmeleri = screen.getAllByRole('button', { name: 'Kaydı kaldır' });
    expect(kaldirDugmeleri[0]).toBeDisabled();
    expect(kaldirDugmeleri[0]).toHaveAttribute('aria-busy', 'true');
    expect(kaldirDugmeleri[1]).toBeEnabled();
  });

  it('boş durumda açıklama ve notu gösterir; Çalış düğmesi olmaz', () => {
    kur([]);

    expect(screen.getByRole('heading', { name: 'Kaydedilenler · 0' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Henüz kaydettiğin kart yok. Çalışırken kartın köşesindeki ayraç simgesine dokunarak kaydedebilirsin.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Buradaki çalışma tekrar tarihlerini değiştirmez.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Çalış' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kaydı kaldır' })).not.toBeInTheDocument();
  });

  it('yalnız silinmiş kayıt varsa Çalış düğmesi görünmez, kaldırma çalışır', () => {
    const { props } = kur([SILINMIS]);

    expect(screen.getByRole('heading', { name: 'Kaydedilenler · 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Çalış' })).not.toBeInTheDocument();
    expect(screen.getByText('Bu kart artık derste yok')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kaydı kaldır' }));
    expect(props.onKaldir).toHaveBeenCalledWith(SILINMIS);
  });

  it('yükleniyor ve hata durumlarını gösterir; Yeniden dene çağrılır', () => {
    const { unmount } = kur(null, { yukleniyor: true });
    expect(screen.getByRole('status')).toHaveTextContent('Kaydedilenler yükleniyor…');
    expect(screen.queryByRole('button', { name: 'Çalış' })).not.toBeInTheDocument();
    unmount();

    const onYeniden = vi.fn();
    kur(null, { hata: 'Kaydedilenler yüklenemedi.', onYeniden });
    expect(screen.getByRole('alert')).toHaveTextContent('Kaydedilenler yüklenemedi.');
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden dene' }));
    expect(onYeniden).toHaveBeenCalledTimes(1);
  });
});
