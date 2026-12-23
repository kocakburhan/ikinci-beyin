import { createRef } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { HaritaDugumu, HaritaOku } from '../../api';
import { HaritaTuvali, type OlcumFonksiyonu } from './HaritaTuvali';
import type { HaritaTuvaliOzellikleri, HaritaTuvaliTutamaci } from './tipler';

function dugum(
  id: string,
  ust: string | null,
  ek: Partial<HaritaDugumu> = {},
): HaritaDugumu {
  return {
    id,
    ust,
    baslik: id,
    aciklama: '',
    renk: null,
    yazan: 'kullanici',
    oneri: false,
    ansiklopedi: [],
    kaynaklar: [],
    ...ek,
  };
}

const ornekVeri: { dugumler: HaritaDugumu[]; oklar: HaritaOku[] } = {
  dugumler: [
    dugum('kok', null, { baslik: 'II. Meşrutiyet', aciklama: '1908 anayasa dönemi' }),
    dugum('a1', 'kok', {
      baslik: 'Nedenler',
      aciklama: 'Ordu içi hoşnutsuzluk',
      yazan: 'ai',
      ansiklopedi: ['ittihat-ve-terakki'],
      kaynaklar: ['[@zurcher2004, s. 98]'],
    }),
    dugum('a1-c1', 'a1', { baslik: 'Makedonya sorunu', yazan: 'karma' }),
    dugum('a2', 'kok', { baslik: 'Sonuçlar', oneri: true, yazan: 'ai' }),
    dugum('a2-c1', 'a2', { baslik: 'Seçimler', oneri: true, yazan: 'ai' }),
  ],
  oklar: [
    {
      id: 'o1',
      kaynak: 'a1',
      hedef: 'a1-c1',
      etiket: 'tetikledi',
      yazan: 'kullanici',
      oneri: false,
    },
    {
      id: 'o2',
      kaynak: 'a1',
      hedef: 'a2',
      etiket: 'öneri ok',
      yazan: 'ai',
      oneri: true,
    },
  ],
};

const sabitOlcum: OlcumFonksiyonu = (_d, _el, sinaGizli) =>
  sinaGizli ? { genislik: 160, yukseklik: 64 } : { genislik: 200, yukseklik: 90 };

function temelOzellikler(
  ek: Partial<HaritaTuvaliOzellikleri> = {},
): HaritaTuvaliOzellikleri {
  return {
    veri: ornekVeri,
    kip: 'duzenle',
    seciliId: null,
    katlananlar: new Set<string>(),
    acilanlar: new Set<string>(),
    okKaynagi: null,
    onSec: vi.fn(),
    onEylem: vi.fn(),
    onOneriOnayla: vi.fn(),
    onOneriReddet: vi.fn(),
    onTasi: vi.fn(),
    onOkHedefi: vi.fn(),
    onOkSec: vi.fn(),
    onOkOneriOnayla: vi.fn(),
    onOkOneriReddet: vi.fn(),
    onSinaAc: vi.fn(),
    onAnsiklopediAc: vi.fn(),
    onKaynakAc: vi.fn(),
    ...ek,
  };
}

describe('HaritaTuvali', () => {
  it('kutuları, bağlantı çizgilerini, okları ve köken/ansiklopedi/kaynak çiplerini çizer', () => {
    const props = temelOzellikler();
    const { container } = render(
      <HaritaTuvali {...props} olcumFonksiyonu={sabitOlcum} />,
    );

    expect(screen.getByText('II. Meşrutiyet')).toBeInTheDocument();
    expect(screen.getByText('Nedenler')).toBeInTheDocument();
    expect(screen.getByText('Makedonya sorunu')).toBeInTheDocument();
    expect(screen.getByText('Sen')).toBeInTheDocument();
    expect(screen.getByText('Karma')).toBeInTheDocument();

    // Bağlantı çizgileri (kök hariç 4 kutu = 4 bağlantı)
    expect(container.querySelectorAll('[data-baglanti]')).toHaveLength(4);
    // Oklar
    expect(container.querySelectorAll('[data-ok-id]')).toHaveLength(2);
    expect(screen.getByText('tetikledi')).toBeInTheDocument();

    // Ansiklopedi ve kaynak çipleri
    fireEvent.click(screen.getByText('ittihat-ve-terakki'));
    expect(props.onAnsiklopediAc).toHaveBeenCalledWith('ittihat-ve-terakki');

    fireEvent.click(screen.getByText('@zurcher2004, s. 98'));
    expect(props.onKaynakAc).toHaveBeenCalledWith('[@zurcher2004, s. 98]');
  });

  it('seçili kutunun yanında araç çubuğu gösterir ve eylemleri iletir; boşluğa dokununca seçimi temizler', () => {
    const props = temelOzellikler({ seciliId: 'a1' });
    const { container } = render(
      <HaritaTuvali {...props} olcumFonksiyonu={sabitOlcum} />,
    );

    const cubuk = screen.getByRole('toolbar', { name: 'Kutu eylemleri' });
    expect(cubuk).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Alt dal' }));
    expect(props.onEylem).toHaveBeenCalledWith('alt-dal', 'a1');

    fireEvent.click(screen.getByRole('button', { name: 'Düzenle' }));
    expect(props.onEylem).toHaveBeenCalledWith('duzenle', 'a1');

    fireEvent.click(screen.getByRole('button', { name: 'Renk' }));
    expect(props.onEylem).toHaveBeenCalledWith('renk', 'a1');

    fireEvent.click(screen.getByRole('button', { name: 'Ok çiz' }));
    expect(props.onEylem).toHaveBeenCalledWith('ok', 'a1');

    fireEvent.click(screen.getByRole('button', { name: 'Katla' }));
    expect(props.onEylem).toHaveBeenCalledWith('katla', 'a1');

    fireEvent.click(screen.getByRole('button', { name: 'Sil' }));
    expect(props.onEylem).toHaveBeenCalledWith('sil', 'a1');

    // Boşluğa dokununca onSec(null)
    fireEvent.click(container.querySelector('.harita-tuvali')!);
    expect(props.onSec).toHaveBeenCalledWith(null);
  });

  it('kökte Sil düğmesini göstermez, alt dalı olmayan kutuda Katla düğmesini gizler', () => {
    const { rerender } = render(
      <HaritaTuvali {...temelOzellikler({ seciliId: 'kok' })} olcumFonksiyonu={sabitOlcum} />,
    );
    expect(screen.queryByRole('button', { name: 'Sil' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Katla' })).toBeInTheDocument();

    rerender(
      <HaritaTuvali {...temelOzellikler({ seciliId: 'a1-c1' })} olcumFonksiyonu={sabitOlcum} />,
    );
    expect(screen.queryByRole('button', { name: 'Katla' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sil' })).toBeInTheDocument();
  });

  it('öneri düğmelerini ve üstü öneri olan kutuda "Önce üst dalı ekle" metnini gösterir', () => {
    const props = temelOzellikler();
    render(<HaritaTuvali {...props} olcumFonksiyonu={sabitOlcum} />);

    // a2'nin üstü kök (onaylı) → Ekle / İstemiyorum düğmeleri var
    const ekleDugmeleri = screen.getAllByRole('button', { name: '✓ Ekle' });
    expect(ekleDugmeleri).toHaveLength(1);
    fireEvent.click(ekleDugmeleri[0]);
    expect(props.onOneriOnayla).toHaveBeenCalledWith('a2');

    fireEvent.click(screen.getByRole('button', { name: '✕ İstemiyorum' }));
    expect(props.onOneriReddet).toHaveBeenCalledWith('a2');

    // a2-c1'in üstü a2 (öneri) → "Önce üst dalı ekle"
    expect(screen.getByText('Önce üst dalı ekle')).toBeInTheDocument();

    // Öneri ok düğmeleri
    fireEvent.click(screen.getByRole('button', { name: 'Öneri oku ekle' }));
    expect(props.onOkOneriOnayla).toHaveBeenCalledWith('o2');
    fireEvent.click(screen.getByRole('button', { name: 'Öneri oku reddet' }));
    expect(props.onOkOneriReddet).toHaveBeenCalledWith('o2');
  });

  it('okKaynagi doluyken bilgi şeridi gösterir ve kutuya dokununca onOkHedefi çağırır', () => {
    const props = temelOzellikler({ okKaynagi: 'a1' });
    render(<HaritaTuvali {...props} olcumFonksiyonu={sabitOlcum} />);

    expect(screen.getByText('Okun gideceği kutuya dokun')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Makedonya sorunu'));
    expect(props.onOkHedefi).toHaveBeenCalledWith('a1-c1');

    fireEvent.click(screen.getByRole('button', { name: 'İptal' }));
    expect(props.onSec).toHaveBeenCalledWith(null);
  });

  it('sina kipinde önerileri çizmez, açılmamış çocukları "?" kutusu olarak gösterir ve dokununca onSinaAc çağırır', () => {
    const props = temelOzellikler({
      kip: 'sina',
      acilanlar: new Set<string>(),
    });
    const { container, rerender } = render(
      <HaritaTuvali {...props} olcumFonksiyonu={sabitOlcum} />,
    );

    // Kök açık, a1 gizli "?", a2 öneri olduğu için hiç yok, a1-c1 henüz görünmez
    expect(screen.getByText('II. Meşrutiyet')).toBeInTheDocument();
    expect(screen.queryByText('Nedenler')).not.toBeInTheDocument();
    expect(screen.queryByText('Sonuçlar')).not.toBeInTheDocument();
    expect(screen.queryByText('Makedonya sorunu')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-ok-id]')).toHaveLength(0);

    const gizliKutular = screen.getAllByRole('button', { name: 'Gizli kutuyu aç' });
    expect(gizliKutular).toHaveLength(1);
    fireEvent.click(gizliKutular[0]);
    expect(props.onSinaAc).toHaveBeenCalledWith('a1');

    // a1 açılınca içeriği görünür, çocuğu a1-c1 "?" olarak belirir
    rerender(
      <HaritaTuvali
        {...temelOzellikler({ kip: 'sina', acilanlar: new Set(['a1']) })}
        olcumFonksiyonu={sabitOlcum}
      />,
    );
    expect(screen.getByText('Nedenler')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Gizli kutuyu aç' })).toHaveLength(1);
    expect(screen.queryByText('Sonuçlar')).not.toBeInTheDocument();
  });

  it('kilitli kipte araç çubuğunu ve öneri düğmelerini gizler', () => {
    const props = temelOzellikler({ kip: 'kilitli', seciliId: 'a1' });
    render(<HaritaTuvali {...props} olcumFonksiyonu={sabitOlcum} />);

    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '✓ Ekle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '✕ İstemiyorum' })).not.toBeInTheDocument();
  });

  it('tutamaç (ref) fonksiyonlarını dışa açar', () => {
    const ref = createRef<HaritaTuvaliTutamaci>();
    render(
      <HaritaTuvali
        ref={ref}
        {...temelOzellikler()}
        olcumFonksiyonu={sabitOlcum}
      />,
    );

    expect(ref.current).not.toBeNull();
    expect(typeof ref.current?.ortala).toBe('function');
    expect(typeof ref.current?.odakla).toBe('function');
    expect(typeof ref.current?.yakinlastir).toBe('function');
    expect(typeof ref.current?.pngOlustur).toBe('function');

    // Çağrıldığında hata fırlatmaz
    expect(() => ref.current?.ortala()).not.toThrow();
    expect(() => ref.current?.odakla('a1')).not.toThrow();
    expect(() => ref.current?.yakinlastir(1.5)).not.toThrow();
  });
});
