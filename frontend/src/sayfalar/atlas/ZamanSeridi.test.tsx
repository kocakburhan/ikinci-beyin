import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AtlasKaydi } from '../../api/atlas';
import { VARSAYILAN_KATMANLAR } from './durum';
import { ZamanSeridi } from './ZamanSeridi';

const ORNEK_KAYITLAR: AtlasKaydi[] = [
  {
    id: 'gaugamela',
    tip: 'olay',
    baslik: 'Gaugamela Savaşı',
    ozet: 'MÖ 331 tarihli meydan muharebesi.',
    yol: 'wiki/olaylar/gaugamela.md',
    tarih: {
      edtf: '-0330',
      gosterim: 'MÖ 331',
      baslangic: -330,
      bitis: -330,
      yaklasik: false,
      belirsiz: false,
      ozgun: null,
    },
    koordinat: null,
    konumlar: [],
    guzergah: [],
    baglantilar: [],
    devletler: [],
    projeler: [],
    onem: 0.8,
    nufus: null,
  },
  {
    id: 'mohac',
    tip: 'olay',
    baslik: 'Mohaç Meydan Muharebesi',
    ozet: '1526 tarihli savaş.',
    yol: 'wiki/olaylar/mohac.md',
    tarih: {
      edtf: '1526-08-29',
      gosterim: '29 Ağustos 1526',
      baslangic: 1526,
      bitis: 1526,
      yaklasik: false,
      belirsiz: false,
      ozgun: null,
    },
    koordinat: null,
    konumlar: [],
    guzergah: [],
    baglantilar: [],
    devletler: [],
    projeler: [],
    onem: 0.9,
    nufus: null,
  },
];

describe('ZamanSeridi', () => {
  it('MÖ yıllarını (yil <= 0) "MÖ N" biçiminde gösterir', () => {
    const { rerender } = render(
      <ZamanSeridi
        yil={0}
        olcek="yil"
        kayitlar={ORNEK_KAYITLAR}
        seciliKayitId={null}
        vurgulananDonemId={null}
        katmanlar={VARSAYILAN_KATMANLAR}
        onYilDegisti={vi.fn()}
        onOlcekDegisti={vi.fn()}
        onKayitSec={vi.fn()}
        onTurDegistir={vi.fn()}
      />,
    );

    expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('MÖ 1');
    expect(screen.getByTestId('atlas-cetvel')).toHaveAttribute('aria-valuetext', 'MÖ 1');

    rerender(
      <ZamanSeridi
        yil={-330}
        olcek="yil"
        kayitlar={ORNEK_KAYITLAR}
        seciliKayitId={null}
        vurgulananDonemId={null}
        katmanlar={VARSAYILAN_KATMANLAR}
        onYilDegisti={vi.fn()}
        onOlcekDegisti={vi.fn()}
        onKayitSec={vi.fn()}
        onTurDegistir={vi.fn()}
      />,
    );

    expect(screen.getByTestId('atlas-secili-yil')).toHaveTextContent('MÖ 331');
    expect(screen.getByTestId('atlas-cetvel')).toHaveAttribute('aria-valuetext', 'MÖ 331');
  });

  it('klavye sol/sağ oklarıyla ölçeğe göre yıl seçer', () => {
    const onYilDegisti = vi.fn();
    const { rerender } = render(
      <ZamanSeridi
        yil={1526}
        olcek="yil"
        kayitlar={ORNEK_KAYITLAR}
        seciliKayitId={null}
        vurgulananDonemId={null}
        katmanlar={VARSAYILAN_KATMANLAR}
        onYilDegisti={onYilDegisti}
        onOlcekDegisti={vi.fn()}
        onKayitSec={vi.fn()}
        onTurDegistir={vi.fn()}
      />,
    );

    const cetvel = screen.getByTestId('atlas-cetvel');
    fireEvent.keyDown(cetvel, { key: 'ArrowRight' });
    expect(onYilDegisti).toHaveBeenLastCalledWith(1527, { animasyon: true });

    fireEvent.keyDown(cetvel, { key: 'ArrowLeft' });
    expect(onYilDegisti).toHaveBeenLastCalledWith(1525, { animasyon: true });

    rerender(
      <ZamanSeridi
        yil={1526}
        olcek="onyil"
        kayitlar={ORNEK_KAYITLAR}
        seciliKayitId={null}
        vurgulananDonemId={null}
        katmanlar={VARSAYILAN_KATMANLAR}
        onYilDegisti={onYilDegisti}
        onOlcekDegisti={vi.fn()}
        onKayitSec={vi.fn()}
        onTurDegistir={vi.fn()}
      />,
    );
    fireEvent.keyDown(cetvel, { key: 'ArrowRight' });
    expect(onYilDegisti).toHaveBeenLastCalledWith(1536, { animasyon: true });
  });

  it('cetvelde sürüklemeyle yıl değiştirir ve ölçek düğmelerini çalıştırır', async () => {
    const kullanici = userEvent.setup();
    const onYilDegisti = vi.fn();
    const onOlcekDegisti = vi.fn();

    render(
      <ZamanSeridi
        yil={1526}
        olcek="yil"
        kayitlar={ORNEK_KAYITLAR}
        seciliKayitId={null}
        vurgulananDonemId={null}
        katmanlar={VARSAYILAN_KATMANLAR}
        onYilDegisti={onYilDegisti}
        onOlcekDegisti={onOlcekDegisti}
        onKayitSec={vi.fn()}
        onTurDegistir={vi.fn()}
      />,
    );

    const cetvel = screen.getByTestId('atlas-cetvel');
    fireEvent(cetvel, new MouseEvent('pointerdown', { bubbles: true, clientX: 400, button: 0 }));
    fireEvent(cetvel, new MouseEvent('pointermove', { bubbles: true, clientX: 300 }));
    fireEvent(cetvel, new MouseEvent('pointerup', { bubbles: true, clientX: 300 }));

    expect(onYilDegisti).toHaveBeenCalled();
    const [secilenYil] = onYilDegisti.mock.calls[0];
    expect(secilenYil).toBeGreaterThan(1526);

    await kullanici.click(screen.getByRole('button', { name: 'Yüzyıl' }));
    expect(onOlcekDegisti).toHaveBeenCalledWith('yuzyil');
  });

  it('Yüzyıl ölçeğinde kayıt yoğunluğu çubuğunu gösterir', () => {
    render(
      <ZamanSeridi
        yil={1526}
        olcek="yuzyil"
        kayitlar={ORNEK_KAYITLAR}
        seciliKayitId={null}
        vurgulananDonemId={null}
        katmanlar={VARSAYILAN_KATMANLAR}
        onYilDegisti={vi.fn()}
        onOlcekDegisti={vi.fn()}
        onKayitSec={vi.fn()}
        onTurDegistir={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: '1500–1599 · 1 kayıt' })).toBeInTheDocument();
  });
});
