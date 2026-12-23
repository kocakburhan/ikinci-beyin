import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import AnaSayfa from '../AnaSayfa';

const proje: Proje = {
  id: 'osmanli', ad: 'Osmanlı Tarihi', tur: 'ders', arsivli: false, olusturuldu: 10, guncellendi: 45,
};
const arastirma: Proje = { ...proje, id: 'dirlik', ad: 'Dirlik Araştırması', guncellendi: 70 };
const arsivliProje: Proje = { ...proje, id: 'arsiv', ad: 'Arşivli Proje', guncellendi: 100, arsivli: true };

const yerelDiyalog = {
  showModal: HTMLDialogElement.prototype.showModal,
  close: HTMLDialogElement.prototype.close,
};

beforeEach(() => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); },
    close(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
});

afterEach(() => {
  Object.assign(HTMLDialogElement.prototype, yerelDiyalog);
  vi.unstubAllGlobals();
});

function SohbetHedefi() {
  return <h1>Sohbet {useParams().id}</h1>;
}

function kur(
  projeler: Proje[],
  mesajYaniti: () => Response | Promise<Response> = () =>
    Response.json({ mesaj_id: 1, tur_id: 2 }, { status: 202 }),
) {
  const postlar: [string, unknown][] = [];
  const fetchMock = vi.fn(async (url: string, istek: RequestInit) => {
    if (istek.method === 'POST') {
      postlar.push([url, JSON.parse(String(istek.body))]);
      if (url.endsWith('/sohbetler')) return Response.json({ id: 41 }, { status: 201 });
      if (url === '/api/sohbetler/41/mesajlar') return mesajYaniti();
    }
    if (url === '/api/projeler') return Response.json(projeler);
    if (url.endsWith('/sohbetler')) return Response.json([]);
    if (url === '/api/degisiklikler?durum=bekliyor') return Response.json({ adet: 0, degisiklikler: [] });
    if (url === '/api/zayif-konular') return Response.json({ konular: [] });
    if (url === '/api/kartlar/ozet') return Response.json({ vade: 0, yeni: 0 });
    if (url === '/api/beyin/durum') return Response.json({ kota: null });
    if (url === '/api/sohbetler/41/mesajlar') {
      return Response.json({ mesajlar: [{ rol: 'kullanici', icerik: 'Tımar nedir?' }], sonraki_once: null });
    }
    throw new Error(`Beklenmeyen istek: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<AnaSayfa />} />
        <Route path="/sohbet/:id" element={<SohbetHedefi />} />
      </Routes>
    </MemoryRouter>,
  );
  return { kullanici: userEvent.setup(), postlar, fetchMock };
}

it('en son güncellenen etkin projeyi önerir, seçilen projede sohbet açar ve ilk mesajı gönderir', async () => {
  const { kullanici, postlar } = kur([arsivliProje, proje, arastirma]);

  await kullanici.click(screen.getByRole('button', { name: 'Hızlı soru' }));
  const diyalog = within(screen.getByRole('dialog', { name: 'Hızlı soru' }));
  const secim = await diyalog.findByRole('combobox', { name: 'Hangi projede soralım?' });
  expect(secim).toHaveValue('dirlik');
  expect(within(secim).queryByRole('option', { name: 'Arşivli Proje' })).not.toBeInTheDocument();

  await kullanici.selectOptions(secim, 'osmanli');
  const soru = diyalog.getByRole('textbox', { name: 'Soru' });
  await kullanici.type(soru, ' Tımar nedir? {Enter}');
  expect(await screen.findByRole('heading', { name: 'Sohbet 41' })).toBeInTheDocument();
  expect(postlar).toEqual([
    ['/api/projeler/osmanli/sohbetler', { ad: 'Tımar nedir?', harness: 'codex' }],
    ['/api/sohbetler/41/mesajlar', { icerik: 'Tımar nedir?' }],
  ]);
});

it('etkin proje yoksa proje oluşturma diyaloğuna yönlendirir', async () => {
  const { kullanici, postlar } = kur([arsivliProje]);

  await kullanici.click(screen.getByRole('button', { name: 'Hızlı soru' }));
  const diyalog = within(screen.getByRole('dialog', { name: 'Hızlı soru' }));
  expect(await diyalog.findByText('Hızlı soru sormak için önce bir proje oluştur.')).toBeInTheDocument();
  expect(diyalog.queryByRole('textbox')).not.toBeInTheDocument();
  await kullanici.click(diyalog.getByRole('button', { name: 'Proje oluştur' }));
  expect(screen.getByRole('dialog', { name: 'Yeni proje' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: 'Hızlı soru' })).not.toBeInTheDocument();
  expect(postlar).toEqual([]);
});

it('gönderim hatasını Türkçe gösterir ve tekrar denerken aynı sohbeti kullanır', async () => {
  const mesajYaniti = vi.fn()
    .mockImplementationOnce(() => Response.json({ hata: 'mesgul' }, { status: 429 }))
    .mockImplementationOnce(() => Response.json({ mesaj_id: 1, tur_id: 2 }, { status: 202 }));
  const { kullanici, postlar } = kur([proje], mesajYaniti);

  await kullanici.click(screen.getByRole('button', { name: 'Hızlı soru' }));
  const diyalog = within(screen.getByRole('dialog', { name: 'Hızlı soru' }));
  const soru = await diyalog.findByRole('textbox', { name: 'Soru' });
  await kullanici.type(soru, 'Tımar nedir?{Enter}');

  expect(await diyalog.findByRole('alert')).toHaveTextContent('Soru gönderilemedi. Tekrar deneyebilirsin.');
  expect(soru).toHaveValue('Tımar nedir?');
  expect(screen.queryByRole('heading', { name: 'Sohbet 41' })).not.toBeInTheDocument();
  await kullanici.click(diyalog.getByRole('button', { name: 'Tekrar dene' }));
  expect(await screen.findByRole('heading', { name: 'Sohbet 41' })).toBeInTheDocument();
  expect(postlar).toEqual([
    ['/api/projeler/osmanli/sohbetler', { ad: 'Tımar nedir?', harness: 'codex' }],
    ['/api/sohbetler/41/mesajlar', { icerik: 'Tımar nedir?' }],
    ['/api/sohbetler/41/mesajlar', { icerik: 'Tımar nedir?' }],
  ]);
});

it('bağlantı kesildiyse tekrar denemede kaydedilmiş soruyu ikinci kez göndermez', async () => {
  const { kullanici, postlar, fetchMock } = kur([proje], () => { throw new TypeError('Bağlantı kesildi'); });

  await kullanici.click(screen.getByRole('button', { name: 'Hızlı soru' }));
  const diyalog = within(screen.getByRole('dialog', { name: 'Hızlı soru' }));
  await kullanici.type(await diyalog.findByRole('textbox', { name: 'Soru' }), 'Tımar nedir?{Enter}');
  await kullanici.click(await diyalog.findByRole('button', { name: 'Tekrar dene' }));

  expect(await screen.findByRole('heading', { name: 'Sohbet 41' })).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith('/api/sohbetler/41/mesajlar', expect.objectContaining({ method: 'GET' }));
  expect(postlar).toHaveLength(2);
});

it('gönderilirken düşünceli, hata durumunda şaşırmış maskot gösterir', async () => {
  let coz!: (yanit: Response) => void;
  const bekleyen = new Promise<Response>((resolve) => { coz = resolve; });
  const { kullanici } = kur([proje], () => bekleyen);

  await kullanici.click(screen.getByRole('button', { name: 'Hızlı soru' }));
  const diyalogEl = screen.getByRole('dialog', { name: 'Hızlı soru' });
  const diyalog = within(diyalogEl);
  await kullanici.type(await diyalog.findByRole('textbox', { name: 'Soru' }), 'Tımar nedir?{Enter}');

  expect(await diyalog.findByRole('button', { name: 'Gönderiliyor…' })).toBeDisabled();
  expect(diyalogEl.querySelector('[data-hal="dusunceli"]')).not.toBeNull();

  coz(Response.json({ hata: 'mesgul' }, { status: 500 }));
  expect(await diyalog.findByRole('alert')).toBeInTheDocument();
  expect(diyalogEl.querySelector('[data-hal="sasirmis"]')).not.toBeNull();
  await kullanici.click(diyalog.getByRole('button', { name: 'Vazgeç' }));
});
