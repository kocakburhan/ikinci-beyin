import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import YazimSayfasi from '../YazimSayfasi';
import type { Bolum, YazimProjesi } from './api';

const temel = '/api/projeler/timar/yazim';
const bolum: Bolum = {
  id: '02-timar.md', surum: 'abcdef1', baslik: 'Tımarın dönüşümü', sira: 2,
  hedef_kelime: 1100, durum: 'taslak', metin: 'Önceki paragraf.', harita: '- Tımar sistemi',
  kelime: 2, koken: { toplam: 1, oranlar: { ai: 100, kullanici: 0, karma: 0, belirsiz: 0 } },
  paragraflar: [{ id: 'a1', ozet: 'Önceki paragraf.', koken: 'ai' }],
};
const proje: YazimProjesi = {
  id: 'timar', ad: 'Tımar projesi', atif_stili: 'isnad', sablon_durumu: 'varsayilan', asama: 5,
  kelime: 2, hedef_kelime: 3000, arastirma_sorusu: null, tez_cumlesi: null, plan: '',
  bolumler: [bolum], kararlar: { metin: '', kayitlar: [] }, acik_sorular: 'Önce hangi kaynak incelenecek?',
  wiki: [{ id: 'timar', tip: 'kavram', baslik: 'Tımar sistemi' }], notlar: [],
  matris: { sutunlar: ['Kaynak', 'Konumu'], satirlar: [['İnalcık', 'Destekler']] },
  kaynaklar: [{ citekey: 'inalcik1973', baslik: 'Osmanlı İmparatorluğu' }],
};

function ac(handler?: (url: string, init?: RequestInit) => unknown, veri = proje) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    let cevap: unknown;
    if (url === temel) cevap = veri;
    else if (url === '/api/projeler/timar/sohbetler') cevap = [{ id: 8, ad: 'Yazım görüşmesi' }];
    else if (url === '/api/sohbetler/8/mesajlar?limit=1') {
      cevap = {
        mesajlar: [{ rol: 'asistan', icerik: '- **Ana fikir:** Tımar değişti.\n- **Kanıt:** [@inalcik1973]\n- **Bağlantı:** Önceki paragrafa bağlanır.' }],
      };
    } else {
      cevap = handler?.(url, init);
      if (cevap === undefined && url === temel + '/kanitlar') cevap = { kanitlar: [] };
      else if (cevap === undefined && url.startsWith(temel + '/bolumler/') && url.endsWith('/denetim')) {
        cevap = { sorunlar: [], denetlenen: 2, denetlenemedi: 0 };
      }
    }
    if (cevap === undefined) throw new Error(`Beklenmeyen istek: ${url}`);
    return cevap instanceof Response ? cevap : Response.json(cevap);
  });
  vi.stubGlobal('fetch', fetchMock);
  const { container } = render(
    <MemoryRouter initialEntries={['/projeler/timar/yazim']}>
      <Routes><Route path="/projeler/:id/yazim" element={<YazimSayfasi />} /></Routes>
    </MemoryRouter>,
  );
  return Object.assign(fetchMock, { container });
}

afterEach(() => vi.unstubAllGlobals());

describe('Yazım masası', () => {
  it('çıktı işi başarısız olduğunda şaşırmış maskotu gösterir', async () => {
    const { container } = ac((url) => {
      if (url === temel + '/ciktilar') return { is_id: 15 };
      if (url === '/api/isler/15') return { id: 15, durum: 'hata', hata_mesaji: 'Belge hazırlanamadı.' };
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Çıktı al' }));
    fireEvent.click(screen.getByRole('button', { name: 'Belgeyi hazırla' }));
    expect(await screen.findByText('Belge hazırlanamadı.')).toBeInTheDocument();
    expect(container.querySelector('[data-hal="sasirmis"]')).toBeInTheDocument();
  });

  it('kaynak ve sayfayı metne ekler, bölüm sürümüyle kaydeder', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = ac((url, init) => {
      if (url === temel + '/bolumler/02-timar.md' && init?.method === 'PUT') {
        const veri = JSON.parse(String(init.body));
        return { ...bolum, metin: veri.metin, surum: '1111111', kelime: 4 };
      }
    });
    const editor = await screen.findByRole('textbox', { name: 'Bölüm metni' }) as HTMLTextAreaElement;
    expect(screen.getByRole('link', { name: 'Proje sohbetini aç' })).toHaveAttribute('href', '/sohbet/8');
    expect(await screen.findByRole('link', { name: 'Planı sohbette onayla' })).toHaveAttribute('href', '/sohbet/8');
    expect(screen.getByText('5 · Yazım')).toHaveAttribute('aria-current', 'step');
    await kullanici.click(screen.getByText('Atıf ekle'));
    await kullanici.selectOptions(screen.getByLabelText('Kaynak', { exact: true }), 'inalcik1973');
    await kullanici.type(screen.getByLabelText('Sayfa'), '112');
    editor.setSelectionRange(editor.value.length, editor.value.length);
    await kullanici.click(screen.getByRole('button', { name: 'Metne ekle' }));
    expect(editor).toHaveValue('Önceki paragraf.[@inalcik1973, s. 112]');
    await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Bölüm kaydedildi');
    expect(fetchMock.container.querySelector('[data-hal="mutlu"]')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(temel + '/bolumler/02-timar.md', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ metin: editor.value, surum: 'abcdef1' }),
    }));
  });

  it('matrisi gösterir, seçilen biçim ve stille sıraya alınan belgeyi indirir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = ac((url, init) => {
      if (url === temel + '/atif-stili') return { atif_stili: 'apa' };
      if (url === temel + '/ciktilar' && init?.method === 'POST') return { is_id: 15 };
      if (url === '/api/isler/15') return { id: 15, durum: 'bitti' };
      if (url === temel + '/beyan') return { metin: 'Bir paragraf yapay zekâ tarafından yazıldı.' };
    });
    await kullanici.click(await screen.findByRole('button', { name: 'Kaynakça' }));
    expect(screen.getByRole('table')).toHaveTextContent('Destekler');
    await kullanici.click(screen.getByRole('button', { name: 'Çıktı al' }));
    fireEvent.change(screen.getByLabelText('Belge biçimi'), { target: { value: 'pdf' } });
    await kullanici.click(screen.getByRole('button', { name: 'Atıf stilini değiştir' }));
    await kullanici.click(screen.getByRole('radio', { name: 'APA 7' }));
    await kullanici.click(screen.getByRole('button', { name: 'Atıf stilini kaydet' }));
    expect(await screen.findByText('· APA 7')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Belgeyi hazırla' }));
    expect(fetchMock.container.querySelector('[data-hal="okuyor"]')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Belgeyi indir' })).toHaveAttribute('href', temel + '/ciktilar/15');
    await waitFor(() => expect(fetchMock.container.querySelector('[data-hal="alkis"]')).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(temel + '/ciktilar', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ bicim: 'pdf' }),
    }));
    expect(screen.getByText(/Birçok dergi ve üniversite/)).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Beyan taslağını getir' }));
    expect(await screen.findByRole('textbox', { name: /kullanım beyanı taslağı/ })).toHaveValue('Bir paragraf yapay zekâ tarafından yazıldı.');
  });
});

it('stili olmayan projede açılışta ve çıktı istendiğinde örnekli seçim sorar', async () => {
  const kullanici = userEvent.setup();
  const fetchMock = ac((url) => {
    if (url === temel + '/atif-stili') return { atif_stili: 'chicago' };
  }, { ...proje, atif_stili: null });
  const dialog = await screen.findByRole('dialog', { name: 'Atıf stilini seç' });
  expect(dialog.querySelector('[data-hal="dusunceli"]')).toBeInTheDocument();
  expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
  expect(within(dialog).getByRole('radio', { name: 'Chicago' })).toHaveAccessibleDescription(/Uluslararası tarih/);
  expect(within(dialog).getByText(/İnalcık, 1973, s. 12/)).toBeVisible();
  await kullanici.click(within(dialog).getByRole('button', { name: 'Daha sonra' }));
  await kullanici.click(screen.getByRole('button', { name: 'Çıktı al' }));
  await kullanici.click(screen.getByRole('button', { name: 'Belgeyi hazırla' }));
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(fetchMock.mock.calls.some(([url]) => url === temel + '/ciktilar')).toBe(false);
  await kullanici.click(screen.getByRole('radio', { name: 'Chicago' }));
  await kullanici.click(screen.getByRole('button', { name: 'Atıf stilini kaydet' }));
  expect(await screen.findByText('· Chicago')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(temel + '/atif-stili', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ stil: 'chicago' }),
  }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('Word şablonunu yükleyip proje şablonu olarak gösterir', async () => {
  const kullanici = userEvent.setup();
  const fetchMock = ac((url) => {
    if (url === temel + '/sablon') return { sablon_durumu: 'proje' };
  });
  await kullanici.click(await screen.findByRole('button', { name: 'Çıktı al' }));
  expect(screen.getByText(/yaygın tez biçimi/)).toBeVisible();
  const sablon = new File(['örnek'], 'tez.docx');
  await kullanici.upload(screen.getByLabelText('Üniversitenin Word şablonunu yükle'), sablon);
  expect(await screen.findByText(/Projeye ait Word şablonu kullanılıyor/)).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(temel + '/sablon', expect.objectContaining({ method: 'PUT', body: sablon }));
});

it('düğmeler ve harici klavye metni biçimlendirir, geri alır ve yineler', async () => {
  const kullanici = userEvent.setup();
  ac();
  const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Bölüm metni' });
  const araclar = screen.getByRole('group', { name: 'Yazım araçları' });
  expect(within(araclar).queryByRole('button', { name: 'Sesle yaz' })).not.toBeInTheDocument();
  editor.setSelectionRange(0, 6);
  fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
  expect(editor).toHaveValue('**Önceki** paragraf.');
  fireEvent.keyDown(editor, { key: 'z', metaKey: true });
  expect(editor).toHaveValue('Önceki paragraf.');
  fireEvent.keyDown(editor, { key: 'Z', metaKey: true, shiftKey: true });
  expect(editor).toHaveValue('**Önceki** paragraf.');
  await kullanici.click(within(araclar).getByRole('button', { name: 'Geri al' }));
  fireEvent.keyDown(editor, { key: 'i', metaKey: true });
  expect(editor).toHaveValue('*Önceki* paragraf.');
  await kullanici.click(within(araclar).getByRole('button', { name: 'Başlık' }));
  expect(editor).toHaveValue('## *Önceki* paragraf.');
  await kullanici.click(within(araclar).getByRole('button', { name: 'Alıntı' }));
  expect(editor).toHaveValue('> ## *Önceki* paragraf.');
  fireEvent.keyDown(editor, { key: 'K', ctrlKey: true, shiftKey: true });
  expect(screen.getByLabelText('Kaynak ara')).toBeVisible();
});

it('ekran klavyesi açılınca araçları görünür alanın altına taşır', async () => {
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  const addEventListener = vi.spyOn(viewport, 'addEventListener');
  vi.stubGlobal('visualViewport', viewport);
  const clientHeight = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800);
  try {
    ac();
    const editor = await screen.findByRole('textbox', { name: 'Bölüm metni' });
    const alan = screen.getByRole('group', { name: 'Yazım araçları' }).parentElement;
    await waitFor(() => {
      expect(addEventListener).toHaveBeenCalledWith('resize', expect.any(Function));
    });
    act(() => editor.focus());
    expect(alan).not.toHaveAttribute('data-klavye');
    act(() => {
      viewport.height = 500;
      viewport.offsetTop = 30;
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(alan).toHaveAttribute('data-klavye', 'acik');
    expect(alan).toHaveStyle({ bottom: '270px' });
    act(() => {
      viewport.height = 800;
      viewport.offsetTop = 0;
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(alan).not.toHaveAttribute('data-klavye');
  } finally {
    clientHeight.mockRestore();
  }
});

it('mikrofonu yalnızca düğmeyle açar ve Türkçe sonucu imlece ekler', async () => {
  const kullanici = userEvent.setup();
  const start = vi.fn();
  const tanima = { lang: '', start, abort: vi.fn(), stop: vi.fn(), onresult: (_event: unknown) => {} };
  vi.stubGlobal('webkitSpeechRecognition', class { constructor() { return tanima; } });
  ac();
  const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Bölüm metni' });
  editor.setSelectionRange(7, 7);
  expect(start).not.toHaveBeenCalled();
  await kullanici.click(screen.getByRole('button', { name: 'Sesle yaz' }));
  expect(start).toHaveBeenCalledTimes(1);
  expect(tanima.lang).toBe('tr-TR');
  act(() => tanima.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'yeni ' }], { isFinal: true })] }));
  expect(editor).toHaveValue('Önceki yeni paragraf.');
  await kullanici.click(screen.getByRole('button', { name: 'Dinlemeyi bitir' }));
  expect(tanima.stop).toHaveBeenCalledTimes(1);
});

describe('sürüm etiketleri', () => {
  it('iç işaretleri kullanıcıya göstermez', async () => {
    const { surumMesaji } = await import('./SurumPaneli');
    expect(surumMesaji('Sohbet değişiklikleri [Tur #6]')).toBe('Sohbette yapılan değişiklikler');
    expect(surumMesaji('Sınav değişiklikleri [osmanli-kurumlari, iş #10]')).toBe('Sınav değişiklikleri');
    expect(surumMesaji('Projenin atıf stili güncellendi')).toBe('Projenin atıf stili güncellendi');
  });
});

it('kaynakça sekmesi yalnızca projeye bağlı kaynakları listeler', async () => {
  const kullanici = userEvent.setup();
  ac(undefined, {
    ...proje,
    kaynaklar: [
      { citekey: 'inalcik1973', baslik: 'Osmanlı İmparatorluğu', projede: true },
      { citekey: 'baska2001', baslik: 'Başka bir kitap', projede: false },
    ],
  });
  await kullanici.click(await screen.findByRole('button', { name: 'Kaynakça' }));
  const liste = screen.getByRole('list', { name: 'Bu projenin kaynakları' });
  expect(liste).toHaveTextContent('Osmanlı İmparatorluğu');
  expect(liste).not.toHaveTextContent('Başka bir kitap');
  expect(screen.getByRole('link', { name: 'Osmanlı İmparatorluğu' })).toHaveAttribute('href', '/okuyucu/kaynak/inalcik1973');
});

it('bölüm haritasında madde başındaki ¶N işaretini yinelemez', async () => {
  ac(undefined, {
    ...proje,
    bolumler: [{
      ...bolum,
      harita: '- ¶1 Araştırma özeti\n- ¶2 İkinci özet',
      paragraflar: [
        { id: 'a1', ozet: 'İlk.', koken: 'kullanici' },
        { id: 'a2', ozet: 'İkinci.', koken: 'ai' },
      ],
    }],
  });
  const harita = (await screen.findByRole('heading', { name: 'Bölüm haritası' })).closest('section')!;
  const ogeler = within(harita).getAllByRole('listitem');
  expect(ogeler[0]).toHaveTextContent('¶1Araştırma özeti');
  expect(ogeler[0].textContent).not.toContain('¶1 ¶1');
  expect(ogeler[1]).toHaveTextContent('¶2İkinci özet');
  expect(ogeler[1].textContent).not.toContain('¶2 ¶2');
});

it('harita madde sayısı paragraf sayısıyla uyuşmayınca paragraf özetlerini gösterir', async () => {
  ac(undefined, {
    ...proje,
    bolumler: [{
      ...bolum,
      harita: '- Tek harita maddesi',
      paragraflar: [
        { id: 'a1', ozet: 'Birinci paragraf özeti.', koken: 'kullanici' },
        { id: 'a2', ozet: 'İkinci paragraf özeti.', koken: 'ai' },
      ],
    }],
  });
  const harita = (await screen.findByRole('heading', { name: 'Bölüm haritası' })).closest('section')!;
  expect(within(harita).getByText('Birinci paragraf özeti.')).toBeVisible();
  expect(within(harita).getByText('İkinci paragraf özeti.')).toBeVisible();
});

it('sürümler sekmesinde önceki sürüme dönünce durum mesajını gösterir', async () => {
  const kullanici = userEvent.setup();
  const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    const surumler = [
      { commit: 'surum2', zaman: '2026-12-10T08:00:00Z', yazar: 'kullanici', mesaj: 'Son düzenleme' },
      { commit: 'surum1', zaman: '2026-12-10T07:00:00Z', yazar: 'ajan', mesaj: 'İlk taslak' },
    ];
    ac((url, init) => {
      if (url === temel + '/bolumler/02-timar.md/gecmis') return surumler;
      if (url === temel + '/bolumler/02-timar.md/geri-don' && init?.method === 'POST') {
        return { ...bolum, surum: 'surum3', metin: 'İlk metin.' };
      }
    });
    await kullanici.click(await screen.findByRole('button', { name: 'Sürümler' }));
    const donDugmesi = await screen.findByRole('button', { name: 'Önceki sürüme dön' });
    await waitFor(() => expect(donDugmesi).toBeEnabled());
    await kullanici.click(donDugmesi);
    expect(await screen.findByRole('status')).toHaveTextContent('Önceki sürüme dönüldü.');
  } finally {
    confirmSpy.mockRestore();
  }
});

it('bölüm kaydedilince denetimi ister, özeti açar ve öğeyi metindeki satırına götürür', async () => {
  const kullanici = userEvent.setup();
  const cokSatirliBolum: Bolum = {
    ...bolum,
    metin: 'Birinci satır.\nİkinci satır [@baska2020, s. 5].\nÜçüncü satır.',
  };
  const fetchMock = ac((url, init) => {
    if (url === temel + '/bolumler/02-timar.md' && init?.method === 'PUT') {
      const veri = JSON.parse(String(init.body));
      return { ...cokSatirliBolum, metin: veri.metin, surum: '1111111', kelime: 6 };
    }
    if (url === temel + '/bolumler/02-timar.md/denetim') {
      return {
        denetlenen: 3,
        denetlenemedi: 1,
        sorunlar: [
          {
            tur: 'kaynak_yok', atif: 'baska2020', alinti: null, satir: 2,
            mesaj: 'Kaynak bulunamadı: baska2020.',
          },
          {
            tur: 'sayfa_yok', atif: 'inalcik1973', alinti: 'Tımar değişti', satir: 3,
            mesaj: 'Sayfa kaynakta bulunamadı.',
          },
        ],
      };
    }
  }, { ...proje, bolumler: [cokSatirliBolum] });

  const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Bölüm metni' });
  fireEvent.change(editor, { target: { value: `${cokSatirliBolum.metin} Düzeltme.` } });
  await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));

  const ozetDugmesi = await screen.findByRole('button', { name: /3 atıf denetlendi, 2 yerde sorun var/ });
  expect(fetchMock).toHaveBeenCalledWith(
    temel + '/bolumler/02-timar.md/denetim',
    expect.objectContaining({ method: 'GET' }),
  );
  expect(screen.getByRole('link', { name: 'Sohbette incelet' })).toHaveAttribute('href', '/sohbet/8');

  await kullanici.click(ozetDugmesi);
  expect(await screen.findByText('Kaynak bulunamadı: baska2020.')).toBeVisible();
  expect(screen.getByText('Sayfa kaynakta bulunamadı.')).toBeVisible();
  expect(screen.getByText(/kaynak denetlenemedi/)).toBeVisible();

  await kullanici.click(screen.getByRole('button', { name: /Kaynak bulunamadı/ }));
  const satir2 = editor.value.split('\n')[1];
  const bas = editor.value.indexOf(satir2);
  expect(editor.selectionStart).toBe(bas);
  expect(editor.selectionEnd).toBe(bas + satir2.length);
  expect(document.activeElement).toBe(editor);
});

it('denetimde sorun yoksa tek satırlık sessiz özeti gösterir', async () => {
  const kullanici = userEvent.setup();
  ac((url, init) => {
    if (url === temel + '/bolumler/02-timar.md' && init?.method === 'PUT') {
      const veri = JSON.parse(String(init.body));
      return { ...bolum, metin: veri.metin, surum: '1111111', kelime: 3 };
    }
    if (url === temel + '/bolumler/02-timar.md/denetim') {
      return { denetlenen: 2, denetlenemedi: 0, sorunlar: [] };
    }
  });
  const editor = await screen.findByRole('textbox', { name: 'Bölüm metni' });
  fireEvent.change(editor, { target: { value: 'Önceki paragraf. Yeni cümle.' } });
  await kullanici.click(screen.getByRole('button', { name: 'Kaydet' }));
  expect(await screen.findByText('2 atıf denetlendi, sorun yok')).toBeVisible();
  expect(screen.queryByRole('button', { name: /atıf denetlendi/ })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Sohbette incelet' })).toHaveAttribute('href', '/sohbet/8');
});

it('kanıtlar panelindeki alıntıyı ve atfı imlecin olduğu yere ekler', async () => {
  const kullanici = userEvent.setup();
  const fetchMock = ac((url) => {
    if (url === temel + '/kanitlar') {
      return {
        kanitlar: [{
          citekey: 'inalcik1973',
          vurgu_id: 'vurgu-1',
          alinti: 'Tımar sistemi XVI. yüzyılda değişti.',
          sayfa: 's. 112',
          aciklama: 'Tez için güçlü kanıt.',
        }],
      };
    }
  });
  const editor = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Bölüm metni' });
  expect(await screen.findByRole('heading', { name: 'Kanıtlar' })).toBeVisible();
  expect(screen.getByText(/Tımar sistemi XVI\. yüzyılda değişti/)).toBeVisible();
  expect(screen.getByText('Tez için güçlü kanıt.')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(temel + '/kanitlar', expect.objectContaining({ method: 'GET' }));

  editor.setSelectionRange(editor.value.length, editor.value.length);
  await kullanici.click(screen.getByRole('button', { name: 'Metne ekle' }));
  expect(editor).toHaveValue('Önceki paragraf.“Tımar sistemi XVI. yüzyılda değişti.” [@inalcik1973, s. 112]');
});
