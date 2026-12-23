import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HTML_BLOK_CSP, MarkdownGoster, isle } from './index';

describe('Blok doğrulaması (geçerli ve eksik alan)', () => {
  const gecerliOrnekler: Array<{ tur: string; md: string }> = [
    {
      tur: 'harita',
      md: `:::harita{baslik="Mohaç"}\nmerkez: [44.5, 22.0]\nnoktalar:\n  - ad: İstanbul\n    konum: [41.01, 28.97]\n:::`,
    },
    {
      tur: 'zaman-cizelgesi',
      md: `:::zaman-cizelgesi{baslik="Seferler"}\nolaylar:\n  - tarih: 1526-08-29\n    ad: Mohaç\n:::`,
    },
    {
      tur: 'neden-sonuc',
      md: `:::neden-sonuc{baslik="Dönüşüm"}\nnedenler:\n  - Nakit ihtiyacı [@inalcik1980, s. 283]\nolay: İltizam\nsonuclar:\n  - Sipahi ağırlığı azaldı\n:::`,
    },
    {
      tur: 'karsilastirma',
      md: `:::karsilastirma{baslik="Tımar ve İltizam"}\nsutunlar: [Tımar, İltizam]\nsatirlar:\n  - baslik: Karşılık\n    degerler: [Askerî hizmet, Peşin nakit]\n:::`,
    },
    {
      tur: 'soy-agaci',
      md: `:::soy-agaci{baslik="Hanedan"}\nkisiler:\n  - id: bayezid-2\n    ad: II. Bayezid\n  - id: selim-1\n    ad: I. Selim\n    ebeveyn: bayezid-2\n:::`,
    },
    {
      tur: 'adim-adim',
      md: `:::adim-adim{baslik="Tımar"}\nadimlar:\n  - baslik: Tahrir\n    metin: Deftere yazılır.\n  - baslik: Tevcih\n    metin: Berat ile verilir.\n:::`,
    },
    {
      tur: 'kendini-test-et',
      md: `:::kendini-test-et\nsoru: Hangi rekabet başladı?\nsecenekler: [Safevî, Habsburg]\ndogru: 1\naciklama: Habsburglarla başladı. [@genel]\n:::`,
    },
    {
      tur: 'hafiza-ipucu',
      md: `:::hafiza-ipucu\nmetin: "Tımar < Zeamet < Has"\n:::`,
    },
    {
      tur: 'html',
      md: `:::html{baslik="Şema" yukseklik=280}\n<div>Merhaba</div>\n:::`,
    },
  ];

  const gecersizOrnekler: Array<{ tur: string; md: string }> = [
    { tur: 'harita', md: `:::harita\nyakinlik: 5\n:::` },
    { tur: 'zaman-cizelgesi', md: `:::zaman-cizelgesi\nolaylar:\n  - ad: Tarihsiz olay\n:::` },
    { tur: 'neden-sonuc', md: `:::neden-sonuc\nnedenler: [A]\n:::` },
    { tur: 'karsilastirma', md: `:::karsilastirma\nsutunlar: [A, B]\n:::` },
    { tur: 'soy-agaci', md: `:::soy-agaci\nkisiler:\n  - id: yalniz-id\n:::` },
    { tur: 'adim-adim', md: `:::adim-adim\nadimlar: []\n:::` },
    { tur: 'kendini-test-et', md: `:::kendini-test-et\nsoru: Soru?\nsecenekler: [A, B]\ndogru: 5\n:::` },
    { tur: 'hafiza-ipucu', md: `:::hafiza-ipucu\nkaynak: "[@genel]"\n:::` },
    { tur: 'html', md: `:::html{yukseklik=200}\n\n:::` },
  ];

  it.each(gecerliOrnekler)('$tur bloğu geçerli veriyi doğrular ve çizer', ({ tur, md }) => {
    const sonuc = isle(md);
    expect(sonuc.hatalar).toHaveLength(0);
    expect(sonuc.bloklar).toHaveLength(1);
    expect(sonuc.bloklar[0]).toMatchObject({ tur, gecerli: true });

    const { container } = render(<MarkdownGoster metin={md} />);
    expect(container.querySelector(`[data-blok-tur="${tur}"]`)).toBeInTheDocument();
    expect(container.querySelector('[data-blok-uyari="true"]')).not.toBeInTheDocument();
  });

  it.each(gecersizOrnekler)('$tur bloğu eksik/hatalı alanda uyarı kutusu çizer', ({ md }) => {
    const sonuc = isle(md);
    expect(sonuc.bloklar).toHaveLength(1);
    expect(sonuc.bloklar[0].gecerli).toBe(false);
    expect(sonuc.hatalar).toHaveLength(1);

    render(<MarkdownGoster metin={md} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('yer tutucu bloklar başlık ve öğe sayısını gösterir', () => {
    const md = [
      ':::harita{baslik="Mohaç Seferi"}',
      'merkez: [44.5, 22.0]',
      'noktalar:',
      '  - ad: İstanbul',
      '    konum: [41.01, 28.97]',
      '  - ad: Mohaç',
      '    konum: [45.99, 18.68]',
      ':::',
      '',
      ':::zaman-cizelgesi{baslik="Olaylar"}',
      'olaylar:',
      '  - tarih: 1521',
      '    ad: Belgrad',
      '  - tarih: 1526',
      '    ad: Mohaç',
      ':::',
      '',
      ':::soy-agaci{baslik="Hanedan"}',
      'kisiler:',
      '  - id: a',
      '    ad: A',
      '  - id: b',
      '    ad: B',
      '  - id: c',
      '    ad: C',
      ':::',
    ].join('\n');

    render(<MarkdownGoster metin={md} />);
    expect(screen.getByText('Mohaç Seferi')).toBeInTheDocument();
    expect(screen.getByText('2 nokta')).toBeInTheDocument();
    expect(screen.getByText('2 olay')).toBeInTheDocument();
    expect(screen.getByText('3 kişi')).toBeInTheDocument();
  });
});

describe('Blok etkileşimleri ve satır içi metin desteği', () => {
  it('kendini-test-et bloğunda seçenek seçilince geri bildirim ve açıklama gösterir', async () => {
    const kullanici = userEvent.setup();
    const onAtif = vi.fn();
    const md = [
      ':::kendini-test-et',
      'soru: Mohaç sonrası hangi rekabet başladı?',
      'secenekler: [Osmanlı – Safevî, Osmanlı – Habsburg]',
      'dogru: 1',
      'aciklama: Macar tahtı için [[osmanli-habsburg|Habsburglarla]] rekabet başladı. [@inalcik1973, s. 36]',
      ':::',
    ].join('\n');

    render(<MarkdownGoster metin={md} onAtif={onAtif} />);

    await kullanici.click(screen.getByRole('button', { name: 'Osmanlı – Safevî' }));
    expect(screen.getByText('Yanlış, doğru seçenek işaretlendi.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Habsburglarla' })).toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Kaynak, s. 36' }));
    expect(onAtif).toHaveBeenCalledWith({ citekey: 'inalcik1973', konum: 's. 36' });

    await kullanici.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Osmanlı – Habsburg' }));
    expect(screen.getByText('Doğru!')).toBeInTheDocument();
  });

  it('adim-adim bloğu adım adım açılabilir', async () => {
    const kullanici = userEvent.setup();
    const md = [
      ':::adim-adim{baslik="Süreç"}',
      'adimlar:',
      '  - baslik: Tahrir',
      '    metin: Birinci açıklama.',
      '  - baslik: Tevcih',
      '    metin: İkinci açıklama.',
      ':::',
    ].join('\n');

    render(<MarkdownGoster metin={md} />);

    expect(screen.getByText('Birinci açıklama.')).toBeInTheDocument();
    expect(screen.queryByText('İkinci açıklama.')).not.toBeInTheDocument();

    await kullanici.click(screen.getByRole('button', { name: 'Sonraki adımı göster' }));
    expect(screen.getByText('İkinci açıklama.')).toBeInTheDocument();
  });

  it(':::html bloğu sandbox="allow-scripts", katı CSP ve yukseklik niteliklerini uygular', () => {
    const md = [
      ':::html{baslik="Özel grafik" yukseklik=420}',
      '<div>Grafik içeriği</div>',
      ':::',
    ].join('\n');

    render(<MarkdownGoster metin={md} />);
    const iframe = screen.getByTitle('Özel grafik');

    expect(iframe.tagName).toBe('IFRAME');
    expect(iframe).toHaveAttribute('sandbox', 'allow-scripts');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe).toHaveStyle({ height: '420px' });

    const srcdoc = iframe.getAttribute('srcdoc') ?? '';
    expect(srcdoc).toContain(`content="${HTML_BLOK_CSP}"`);
    expect(srcdoc).toContain('<div>Grafik içeriği</div>');
  });
});
