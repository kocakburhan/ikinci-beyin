import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '../../api/istemci';
import type { TakvimBugun, TakvimEtkinligi, TakvimGorevi } from '../../api/tipler';
import { TakvimKarti } from './TakvimKarti';

const api = vi.hoisted(() => ({ takvimBugunuGetir: vi.fn() }));
vi.mock('../../api/takvim', () => api);

const BUGUN = '2026-12-10';

function etkinlik(ek: Partial<TakvimEtkinligi>): TakvimEtkinligi {
  return {
    id: 'e', tekrar_gunu: BUGUN, baslik: 'Etkinlik', aciklama: '', tarih: BUGUN,
    baslangic: '10:00', bitis: '11:00', tekrar: null, son: null, istisna: [], proje: null,
    yazan: 'kullanici', oneri: false, ...ek,
  };
}
function gorev(ek: Partial<TakvimGorevi>): TakvimGorevi {
  return {
    id: 'g', baslik: 'Görev', aciklama: '', adimlar: [], durum: 'acik', gun: BUGUN, saat: null,
    sure: null, son_gun: null, tamamlandi: null, proje: null, hedef: null, yazan: 'kullanici',
    oneri: false, oneri_gun: null, oneri_saat: null, calisilan_dk: 0, ...ek,
  };
}
function veri(ek: Partial<TakvimBugun> = {}): TakvimBugun {
  return {
    bugun: BUGUN, etkinlikler: [], gorevler: [], hedefler: [], kendiliginden: [],
    gun: {} as TakvimBugun['gun'], aktif_oturum: null, davetler: [], ...ek,
  };
}
function ac() {
  return render(
    <MemoryRouter>
      <TakvimKarti />
    </MemoryRouter>,
  );
}

describe('TakvimKarti', () => {
  beforeEach(() => {
    api.takvimBugunuGetir.mockReset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 10, 12, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('şimdiden sonraki ilk saatli etkinliği gösterir; geçmiş, tüm gün ve öneri atlanır', async () => {
    api.takvimBugunuGetir.mockResolvedValue(veri({
      etkinlikler: [
        etkinlik({ baslik: 'Sabah dersi', baslangic: '09:00' }),
        etkinlik({ baslik: 'Tüm gün', baslangic: null, bitis: null }),
        etkinlik({ baslik: 'Öneri', baslangic: '12:30', oneri: true }),
        etkinlik({ baslik: 'Kütüphane', baslangic: '16:00' }),
        etkinlik({ baslik: 'Seminer', baslangic: '14:00' }),
      ],
    }));
    ac();
    expect(await screen.findByText('14:00 · Seminer')).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/takvim');
  });

  it('etkinlik yoksa "Bugün etkinlik yok" yazar', async () => {
    api.takvimBugunuGetir.mockResolvedValue(veri({
      etkinlikler: [etkinlik({ baslangic: '08:00' })],
    }));
    ac();
    expect(await screen.findByText('Bugün etkinlik yok')).toBeInTheDocument();
  });

  it('bugünkü açık görevleri ve gecikenleri sayar', async () => {
    api.takvimBugunuGetir.mockResolvedValue(veri({
      gorevler: [
        gorev({ id: '1' }), gorev({ id: '2' }), gorev({ id: '3' }), gorev({ id: '4' }),
        gorev({ id: '5', gun: '2026-12-08' }), gorev({ id: '6', gun: '2026-12-01' }),
        gorev({ id: '7', durum: 'tamam' }), gorev({ id: '8', oneri: true }),
      ],
    }));
    ac();
    expect(await screen.findByText('4 görev · 2 geciken')).toBeInTheDocument();
  });

  it('görev yoksa bunu söyler', async () => {
    api.takvimBugunuGetir.mockResolvedValue(veri());
    ac();
    expect(await screen.findByText('Bugün açık görev yok')).toBeInTheDocument();
  });

  it('açık davetin başlığını gösterir', async () => {
    api.takvimBugunuGetir.mockResolvedValue(veri({
      davetler: [{
        id: 1, tur: 'sinav', baslik: 'Osmanlı Tarihi II vizesine 24 gün var',
        metin: '', hedef_mesaj: '', olusturuldu: 1,
      }],
    }));
    ac();
    expect(await screen.findByText('Osmanlı Tarihi II vizesine 24 gün var')).toBeInTheDocument();
  });

  it('yüklenemezse kart gizlenir', async () => {
    api.takvimBugunuGetir.mockRejectedValue(new ApiHatasi(500, 'hata', 'Olmadı'));
    const { container } = ac();
    await waitFor(() => expect(api.takvimBugunuGetir).toHaveBeenCalled());
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText('Takvim')).not.toBeInTheDocument();
  });
});
