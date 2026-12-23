import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CalismaOturumu, TakvimGorevi } from '../../api';
import { oturumSaniyesi, sayacMetni, SiradakiKart, siradakiGoreviSec } from './SiradakiKart';

function gorev(ek: Partial<TakvimGorevi> = {}): TakvimGorevi {
  return {
    id: 'g1',
    baslik: 'Görev',
    aciklama: '',
    adimlar: [],
    durum: 'acik',
    gun: '2026-12-14',
    saat: '11:00',
    sure: 60,
    son_gun: null,
    tamamlandi: null,
    proje: null,
    hedef: null,
    yazan: 'kullanici',
    oneri: false,
    oneri_gun: null,
    oneri_saat: null,
    calisilan_dk: 0,
    ...ek,
  };
}

describe('SiradakiKart', () => {
  it('başlangıcı+süresi şimdiden sonra biten ilk saatli görevi seçer, yoksa ilk saatsiz görevi seçer', () => {
    const liste = [
      gorev({ id: 'gecmis', baslik: 'Biten görev', saat: '08:00', sure: 60 }),
      gorev({ id: 'oneri', baslik: 'Öneri görev', saat: '10:30', sure: 60, oneri: true }),
      gorev({ id: 'tamam', baslik: 'Tamamlanmış', saat: '10:30', sure: 60, durum: 'tamam' }),
      gorev({ id: 'saatli2', baslik: 'İkinci saatli', saat: '14:00', sure: 45 }),
      gorev({ id: 'saatli1', baslik: 'Sıradaki saatli', saat: '10:30', sure: 60 }),
      gorev({ id: 'saatsiz', baslik: 'Saatsiz görev', saat: null, sure: 30 }),
    ];

    // 10:40 = 640 dk → saatli1 (10:30 + 60 = 11:30 > 10:40) seçilmeli
    expect(siradakiGoreviSec(liste, '2026-12-14', 640)?.id).toBe('saatli1');

    // 18:00 = 1080 dk → bütün saatliler bitmiş, saatsiz seçilmeli
    expect(siradakiGoreviSec(liste, '2026-12-14', 1080)?.id).toBe('saatsiz');
  });

  it('uygun görev yoksa Günün tamamlandı ve Görev ekle gösterir', async () => {
    const user = userEvent.setup();
    const onGorevEkle = vi.fn();

    render(
      <SiradakiKart
        gorevler={[gorev({ durum: 'tamam' })]}
        bugun="2026-12-14"
        aktifOturum={null}
        onOdakBaslat={vi.fn()}
        onOdakPenceresiAc={vi.fn()}
        onGorevEkle={onGorevEkle}
        simdikiDakika={640}
      />,
    );

    expect(screen.getByText('Günün tamamlandı')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Görev ekle' }));
    expect(onGorevEkle).toHaveBeenCalledTimes(1);
  });

  it('Odaklan düğmesine basınca sıradaki görevle onOdakBaslat çağırır', async () => {
    const user = userEvent.setup();
    const onOdakBaslat = vi.fn();

    render(
      <SiradakiKart
        gorevler={[gorev({ id: 't1', baslik: 'Tımar sistemini oku', saat: '11:15', sure: 60 })]}
        bugun="2026-12-14"
        aktifOturum={null}
        onOdakBaslat={onOdakBaslat}
        onOdakPenceresiAc={vi.fn()}
        onGorevEkle={vi.fn()}
        simdikiDakika={640}
      />,
    );

    expect(screen.getByText('SIRADAKİ GÖREV')).toBeInTheDocument();
    expect(screen.getByText('Tımar sistemini oku')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Odaklan' }));
    expect(onOdakBaslat).toHaveBeenCalledWith('t1');
  });

  it('aktif oturumda duraklatma düşülmüş sayacı gösterir ve tıklanınca odak penceresini açar', async () => {
    const user = userEvent.setup();
    const onOdakPenceresiAc = vi.fn();
    const oturum: CalismaOturumu = {
      id: 7,
      baslangic: 1000,
      bitis: null,
      gorev_id: 't1',
      proje_id: null,
      gorev_basligi: 'Tez girişini yaz',
      duraklatildi_an: 1620, // 620 sn geçmiş
      duraklama_saniye: 120, // 120 sn duraklatılmış → 500 sn = 08:20
    };

    expect(oturumSaniyesi(oturum, 2000_000)).toBe(500);
    expect(sayacMetni(500)).toBe('08:20');

    render(
      <SiradakiKart
        gorevler={[]}
        bugun="2026-12-14"
        aktifOturum={oturum}
        onOdakBaslat={vi.fn()}
        onOdakPenceresiAc={onOdakPenceresiAc}
        onGorevEkle={vi.fn()}
      />,
    );

    expect(screen.getByText('ODAK OTURUMU')).toBeInTheDocument();
    expect(screen.getByText('Tez girişini yaz')).toBeInTheDocument();
    expect(screen.getByText('08:20')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Odak oturumu 08:20/ }));
    expect(onOdakPenceresiAc).toHaveBeenCalledTimes(1);
  });
});
