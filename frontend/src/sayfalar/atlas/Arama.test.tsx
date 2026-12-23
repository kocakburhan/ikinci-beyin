import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AtlasKaydi, AtlasTipi } from '../../api/atlas';
import { Arama } from './Arama';

function kayitYap(
  id: string,
  tip: AtlasTipi,
  baslik: string,
  gosterim: string,
  onem = 0.5,
): AtlasKaydi {
  return {
    id,
    tip,
    baslik,
    ozet: '',
    yol: `wiki/${tip}/${id}.md`,
    tarih: {
      edtf: gosterim,
      gosterim,
      baslangic: 1141,
      bitis: 1141,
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
    onem,
    nufus: null,
  };
}

const ORNEK_KAYITLAR: AtlasKaydi[] = [
  kayitYap('istanbul-fethi', 'olay', 'İstanbul’un Fethi', '29 Mayıs 1453', 0.95),
  kayitYap('sultan-sencer', 'kisi', 'Sultan Sencer', '1086–1157', 0.9),
  kayitYap('nisabur', 'yer', 'Nişâbur', '1142', 0.6),
  kayitYap('sehnaz', 'kurum', 'Şehnâme Atölyesi', '1530', 0.4),
  ...Array.from({ length: 10 }, (_, i) =>
    kayitYap(`sefer-${i}`, 'olay', `Sefer ${i + 1}`, `${1140 + i}`, (10 - i) / 10),
  ),
];

describe('Arama', () => {
  it('Türkçe büyük/küçük harf ve aksan duyarsız arama yapar ve tip ile tarih gösterir', async () => {
    const kullanici = userEvent.setup();
    render(<Arama kayitlar={ORNEK_KAYITLAR} onSec={vi.fn()} />);

    const girdi = screen.getByRole('combobox', { name: 'Atlasta ara' });

    await kullanici.type(girdi, 'istanbul');
    expect(screen.getByText('İstanbul’un Fethi')).toBeInTheDocument();
    expect(screen.getByText('Olay')).toBeInTheDocument();
    expect(screen.getByText('29 Mayıs 1453')).toBeInTheDocument();

    await kullanici.clear(girdi);
    await kullanici.type(girdi, 'sencer');
    expect(screen.getByText('Sultan Sencer')).toBeInTheDocument();
    expect(screen.getByText('Kişi')).toBeInTheDocument();
    expect(screen.getByText('1086–1157')).toBeInTheDocument();

    await kullanici.clear(girdi);
    await kullanici.type(girdi, 'nisabur');
    expect(screen.getByText('Nişâbur')).toBeInTheDocument();
  });

  it('en çok 8 sonuç listeler', async () => {
    const kullanici = userEvent.setup();
    render(<Arama kayitlar={ORNEK_KAYITLAR} onSec={vi.fn()} />);

    const girdi = screen.getByRole('combobox', { name: 'Atlasta ara' });
    await kullanici.type(girdi, 'sefer');

    const secenekler = screen.getAllByRole('option');
    expect(secenekler).toHaveLength(8);
  });

  it('klavye ok tuşları, Enter ve Escape ile çalışır', async () => {
    const kullanici = userEvent.setup();
    const onSec = vi.fn();
    render(<Arama kayitlar={ORNEK_KAYITLAR} onSec={onSec} />);

    const girdi = screen.getByRole('combobox', { name: 'Atlasta ara' });
    await kullanici.type(girdi, 'sefer');

    // Aşağı, aşağı -> 2. seçenek (indeks 1: Sefer 2)
    await kullanici.keyboard('{ArrowDown}{ArrowDown}');
    const secenekler = screen.getAllByRole('option');
    expect(secenekler[1]).toHaveAttribute('aria-selected', 'true');

    // Yukarı -> 1. seçenek (indeks 0: Sefer 1)
    await kullanici.keyboard('{ArrowUp}');
    expect(secenekler[0]).toHaveAttribute('aria-selected', 'true');

    // Enter -> seçer ve listeyi kapatır
    await kullanici.keyboard('{Enter}');
    expect(onSec).toHaveBeenCalledWith('sefer-0');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Escape -> listeyi kapatır ve sorguyu temizler
    await kullanici.type(girdi, 'sencer');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await kullanici.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(girdi).toHaveValue('');
  });

  it('sonuç tıklaması onSec çağırır ve eşleşme yoksa boş durum gösterir', async () => {
    const kullanici = userEvent.setup();
    const onSec = vi.fn();
    render(<Arama kayitlar={ORNEK_KAYITLAR} onSec={onSec} />);

    const girdi = screen.getByRole('combobox', { name: 'Atlasta ara' });
    await kullanici.type(girdi, 'sencer');
    await kullanici.click(screen.getByRole('option', { name: /Sultan Sencer/ }));
    expect(onSec).toHaveBeenCalledWith('sultan-sencer');

    await kullanici.type(girdi, 'olmayan-kayit-xyz');
    expect(screen.getByText('Eşleşen kayıt bulunamadı.')).toBeInTheDocument();
  });
});
