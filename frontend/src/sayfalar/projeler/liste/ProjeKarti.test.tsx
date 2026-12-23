import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../../api';
import { ProjeKarti } from './ProjeKarti';

const SIMDI = Math.floor(Date.parse('2026-12-15T12:00:00Z') / 1000);

function projeYap(sohbetler: Proje['sohbetler']): Proje {
  return {
    id: 'osmanli',
    ad: 'Osmanlı Tarihi II',
    tur: 'ders',
    arsivli: false,
    olusturuldu: SIMDI - 100000,
    guncellendi: SIMDI - 600,
    sohbet_sayisi: sohbetler?.length ?? 0,
    son_sohbet: SIMDI - 600,
    sohbetler,
  };
}

function kartiCiz(proje: Proje) {
  return render(
    <MemoryRouter>
      <ProjeKarti
        proje={proje}
        sira={0}
        arama=""
        cevrimdisi={false}
        sabitleniyor={false}
        onAc={vi.fn()}
        onGezinme={vi.fn()}
        onSabitle={vi.fn()}
        onGuncellendi={vi.fn()}
        onSilindi={vi.fn()}
        onYeniSohbet={vi.fn()}
        onGorevEkle={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe('ProjeKarti sohbet satırları', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('her sohbet satırında son mesaj zamanını ok simgesinden önce gösterir', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));

    kartiCiz(
      projeYap([
        { id: 11, ad: 'Final hazırlığı', son_etkinlik: SIMDI - 14 * 3600 },
        { id: 12, ad: 'Tımar sisteminin dönüşümü ve uzun sohbet adı', son_etkinlik: SIMDI - 600 },
      ]),
    );

    const ilkBaglanti = screen.getByRole('link', { name: 'Final hazırlığı' });
    expect(ilkBaglanti).toHaveAttribute('href', '/sohbet/11');
    // Zaman bağlantının içinde değil; erişilebilir ad sohbet adı olarak kalır.
    expect(ilkBaglanti.textContent).toBe('Final hazırlığı');

    const ilkSatir = ilkBaglanti.closest('li')!;
    const zaman = within(ilkSatir).getByText('14 saat önce');
    const ok = ilkSatir.querySelector('.pj-proje__son-ok')!;
    expect(zaman).toHaveClass('pj-proje__sohbet-zaman');
    expect(ok).not.toBeNull();
    expect(zaman.compareDocumentPosition(ok) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const uzunBaglanti = screen.getByRole('link', {
      name: 'Tımar sisteminin dönüşümü ve uzun sohbet adı',
    });
    expect(uzunBaglanti.querySelector('.pj-kisalt')).toHaveTextContent(
      'Tımar sisteminin dönüşümü ve uzun sohbet adı',
    );
    expect(within(uzunBaglanti.closest('li')!).getByText('10 dk önce')).toBeInTheDocument();
  });

  it('zihin haritası sohbetini harita ekranına bağlar', () => {
    kartiCiz(
      projeYap([
        { id: 31, ad: 'Harita: Kuruluş', son_etkinlik: SIMDI - 60, harita: 'kurulus' },
        { id: 32, ad: 'Harita: Konu', son_etkinlik: SIMDI - 120, harita: 'konu/özel' },
      ]),
    );

    expect(screen.getByRole('link', { name: 'Harita: Kuruluş' })).toHaveAttribute(
      'href',
      '/projeler/osmanli/harita/kurulus',
    );
    expect(screen.getByRole('link', { name: 'Harita: Konu' })).toHaveAttribute(
      'href',
      '/projeler/osmanli/harita/konu%2F%C3%B6zel',
    );
  });

  it('zaman değeri yoksa veya sıfırsa zaman metni göstermez', () => {
    kartiCiz(
      projeYap([
        { id: 21, ad: 'Sıfır zamanlı sohbet', son_etkinlik: 0 },
        { id: 22, ad: 'Zamanı olmayan sohbet', son_etkinlik: undefined as unknown as number },
      ]),
    );

    expect(screen.getByRole('link', { name: 'Sıfır zamanlı sohbet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zamanı olmayan sohbet' })).toBeInTheDocument();
    expect(document.querySelectorAll('.pj-proje__sohbet-zaman')).toHaveLength(0);
  });
});
