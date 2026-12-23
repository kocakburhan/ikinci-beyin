import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../api';
import { ProjeHafizasi } from './ProjeHafizasi';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ORNEK_PROJE: Proje = {
  id: 'osmanli-2',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 1700000000,
  guncellendi: 1700000000,
};

describe('ProjeHafizasi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('boş hafızada yönlendirici metni ve tür · tarih bilgisini gösterir', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonYanit({ metin: '', surum: 's1' })));
    render(<ProjeHafizasi proje={ORNEK_PROJE} />);

    expect(
      await screen.findByText('Tüm sohbetlerde kullanmak istediğin bilgileri buraya ekle.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ders · /)).toBeInTheDocument();
  });

  it('hafızayı düzenler ve PUT isteğiyle kaydeder', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return jsonYanit({ metin: 'Ders kaynaklarına dayan.', surum: 's2' });
      }
      return jsonYanit({ metin: 'Eski bağlam', surum: 's1' });
    });
    vi.stubGlobal('fetch', fetchMock);
    const onBildir = vi.fn();

    render(<ProjeHafizasi proje={ORNEK_PROJE} onBildir={onBildir} />);
    expect(await screen.findByText('Eski bağlam')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hafızayı düzenle' }));
    const girdi = screen.getByLabelText('Ortak bağlam');
    fireEvent.change(girdi, { target: { value: 'Ders kaynaklarına dayan.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true);
    });
    expect(await screen.findByText('Ders kaynaklarına dayan.')).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[0]).toBe('/api/projeler/osmanli-2/hafiza');
    expect(JSON.parse(String(put?.[1]?.body))).toEqual({
      metin: 'Ders kaynaklarına dayan.',
      surum: 's1',
    });
    expect(onBildir).toHaveBeenCalledWith('Proje hafızası güncellendi');
  });

  it('409 çakışmasında uyarı gösterir ve güncel hafızayı yeniden yükler', async () => {
    let getSayisi = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return jsonYanit(
          { hata: 'proje_hafizasi_degismis', mesaj: 'Hafıza başka bir yerde değişti.' },
          409,
        );
      }
      getSayisi += 1;
      if (getSayisi === 1) {
        return jsonYanit({ metin: 'İlk metin', surum: 's1' });
      }
      return jsonYanit({ metin: 'Başka yerden gelen metin', surum: 's2' });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<ProjeHafizasi proje={ORNEK_PROJE} />);
    expect(await screen.findByText('İlk metin')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hafızayı düzenle' }));
    fireEvent.change(screen.getByLabelText('Ortak bağlam'), { target: { value: 'Benim düzenlemem' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kaydet' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Hafıza başka bir yerde değişti');
    await waitFor(() => {
      expect(getSayisi).toBe(2);
    });
    expect(screen.getByLabelText('Ortak bağlam')).toHaveValue('Başka yerden gelen metin');
  });
});

describe('bosBolumleriAt', () => {
  it('şablonun boş başlıklarını atar, dolu bölümleri korur', async () => {
    const { bosBolumleriAt } = await import('./ProjeHafizasi');
    expect(bosBolumleriAt('## Şu anki durum\n\n## Açık sorular\n\n## Bu alanın kuralları\n\n## Son oturum\n')).toBe('');
    expect(bosBolumleriAt('## Şu anki durum\n\n## Bu alanın kuralları\n\nKaynaklara dayan.\n\n## Son oturum\n'))
      .toBe('## Bu alanın kuralları\n\nKaynaklara dayan.');
    expect(bosBolumleriAt('Düz metin')).toBe('Düz metin');
  });
});
