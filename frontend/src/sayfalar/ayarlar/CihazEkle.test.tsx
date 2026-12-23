import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CihazEkle } from './CihazEkle';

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

it('adsız bağlantıyı oluşturur ve bağlantı kodunu adres yerine istek gövdesiyle iptal eder', async () => {
  const kullanici = userEvent.setup();
  const yol = '/api/giris/eslestirme-baglantisi';
  const baglanti = 'https://beyin.example/eslestir#ornek-kod';
  const fetchMock = vi.fn(async (url: string) => {
    if (url === yol) return Response.json({ baglanti, bitis: Math.floor(Date.now() / 1000) + 1800 });
    if (url === yol + '/iptal') return new Response(null, { status: 204 });
    throw new Error('Beklenmeyen istek');
  });
  vi.stubGlobal('fetch', fetchMock);
  const onKapat = vi.fn();

  render(<CihazEkle onKapat={onKapat} />);
  await kullanici.click(screen.getByRole('button', { name: 'Başka cihaz ekle' }));
  const diyalog = within(screen.getByRole('dialog', { name: 'Başka cihaz ekle' }));
  await kullanici.click(diyalog.getByRole('button', { name: 'Bağlantı oluştur' }));
  expect(await diyalog.findByLabelText('Eşleştirme bağlantısı')).toHaveValue(baglanti);
  expect(fetchMock).toHaveBeenCalledWith(yol, expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ cihaz_adi: null }),
  }));

  await kullanici.click(diyalog.getByRole('button', { name: 'Bağlantıyı iptal et' }));
  expect(await diyalog.findByRole('status')).toHaveTextContent('Bağlantı iptal edildi.');
  expect(diyalog.queryByLabelText('Eşleştirme bağlantısı')).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith(yol + '/iptal', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ kod: 'ornek-kod' }),
  }));

  await kullanici.click(diyalog.getByRole('button', { name: 'Kapat' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(onKapat).toHaveBeenCalledOnce();
});
