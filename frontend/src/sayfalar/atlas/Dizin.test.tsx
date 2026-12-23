import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AtlasKaydi, AtlasTipi } from '../../api/atlas';
import { Dizin } from './Dizin';

function kayitYap(
  id: string,
  tip: AtlasTipi,
  baslik: string,
  bas: number,
  bit: number,
  onem: number,
): AtlasKaydi {
  return {
    id,
    tip,
    baslik,
    ozet: '',
    yol: `wiki/${tip}/${id}.md`,
    tarih: {
      edtf: `${bas}/${bit}`,
      gosterim: bas === bit ? String(bas) : `${bas}–${bit}`,
      baslangic: bas,
      bitis: bit,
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

const KAYITLAR: AtlasKaydi[] = [
  kayitYap('olay-eski-onemli', 'olay', 'Malazgirt', 1071, 1071, 0.99),
  kayitYap('olay-aktif-dusuk', 'olay', 'Horasan Seferi', 1141, 1142, 0.4),
  kayitYap('olay-aktif-yuksek', 'olay', 'Katvan Savaşı', 1141, 1141, 0.9),
  kayitYap('kisi-aktif', 'kisi', 'Sultan Sencer', 1086, 1157, 0.85),
  kayitYap('kurum-aktif', 'kurum', 'Büyük Selçuklu Devleti', 1037, 1157, 0.8),
  kayitYap('yer-merv', 'yer', 'Merv', 1000, 1221, 0.7),
  kayitYap('donem-selcuklu', 'donem', 'Selçuklu Çağı', 1040, 1194, 0.6),
];

describe('Dizin', () => {
  it('kayıtları Türkçe tip başlıklarıyla gruplar ve önce o yılda geçerli olanları sonra öneme göre sıralar', () => {
    render(<Dizin kayitlar={KAYITLAR} yil={1141} onKayitSec={vi.fn()} />);

    expect(screen.getByRole('heading', { name: /Olaylar/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Kişiler/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Kurumlar/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Yerler/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Dönemler/ })).toBeInTheDocument();

    const olayGrubu = screen.getByRole('region', { name: /Olaylar/ });
    const olayDugmeleri = within(olayGrubu).getAllByRole('button');
    expect(olayDugmeleri.map((d) => d.textContent)).toEqual([
      expect.stringContaining('Katvan Savaşı'),
      expect.stringContaining('Horasan Seferi'),
      expect.stringContaining('Malazgirt'),
    ]);

    // İlk ikisi 1141'de etkin ve vurgulu, üçüncüsü değil
    expect(olayDugmeleri[0]).toHaveAttribute('data-etkin', 'true');
    expect(olayDugmeleri[1]).toHaveAttribute('data-etkin', 'true');
    expect(olayDugmeleri[2]).toHaveAttribute('data-etkin', 'false');
  });

  it('tip süzgeç düğmeleriyle tek tipe süzme ve geri dönme çalışır', async () => {
    const kullanici = userEvent.setup();
    render(<Dizin kayitlar={KAYITLAR} yil={1141} onKayitSec={vi.fn()} />);

    const suzgecGrubu = screen.getByRole('group', { name: 'Tipe göre süz' });
    const kisilerDugmesi = within(suzgecGrubu).getByRole('button', { name: /Kişiler/ });

    await kullanici.click(kisilerDugmesi);
    expect(kisilerDugmesi).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: /Kişiler/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Olaylar/ })).not.toBeInTheDocument();

    // Tekrar tıklayınca tümü geri gelir
    await kullanici.click(kisilerDugmesi);
    expect(screen.getByRole('heading', { name: /Olaylar/ })).toBeInTheDocument();
  });

  it('kayıt satırına tıklanınca onKayitSec çağrılır', async () => {
    const kullanici = userEvent.setup();
    const onKayitSec = vi.fn();

    render(<Dizin kayitlar={KAYITLAR} yil={1141} onKayitSec={onKayitSec} />);
    await kullanici.click(screen.getByRole('button', { name: /Sultan Sencer/ }));

    expect(onKayitSec).toHaveBeenCalledWith('kisi-aktif');
  });
});
