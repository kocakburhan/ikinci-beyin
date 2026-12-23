import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi } from '../../api';
import { YuklemeDeposu, YuklemeSaglayici } from '../../bilesenler/yukleme';
import { ProjeDosyalari } from './ProjeDosyalari';

const kaynakMock = vi.hoisted(() => ({
  kaynakDosyalariYukle: vi.fn(),
  kaynakAliminiGetir: vi.fn(),
}));

vi.mock('../../api/kaynaklar', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api/kaynaklar')>();
  return {
    ...gercek,
    kaynakDosyalariYukle: kaynakMock.kaynakDosyalariYukle,
    kaynakAliminiGetir: kaynakMock.kaynakAliminiGetir,
  };
});

function jsonYanit(veri: unknown) {
  return new Response(JSON.stringify(veri), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('ProjeDosyalari', () => {
  beforeEach(() => {
    kaynakMock.kaynakDosyalariYukle.mockReset();
    kaynakMock.kaynakAliminiGetir.mockReset();
  });

  it('boş durumda Dosya yükle düğmesini gösterir, yükleyince listeyi yeniler ve Hazırlanıyor durumunu gösterir', async () => {
    let cagri = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        cagri += 1;
        if (cagri === 1) {
          return jsonYanit({ dosyalar: [], kaynaklar: [], sinir_asildi: false });
        }
        return jsonYanit({
          dosyalar: [],
          kaynaklar: [
            {
              citekey: 'rumeli-defterleri',
              baslik: 'Rumeli Defterleri',
              tur: 'kitap',
              isleme: null,
              durum: 'indeksle',
              is_durumu: 'calisiyor',
              hedef: '/kutuphane?kaynak=rumeli-defterleri',
            },
          ],
          sinir_asildi: false,
        });
      }),
    );

    kaynakMock.kaynakDosyalariYukle.mockResolvedValue([
      {
        alim_id: 11,
        citekey: 'rumeli-defterleri',
        durum: 'donustur',
        mukerrer: false,
        is_id: 5,
        is: null,
        hata: null,
      },
    ]);

    render(
      <MemoryRouter>
        <ProjeDosyalari id="osmanli-2" />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Bu projede henüz dosya yok.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dosya yükle' })).toBeInTheDocument();

    const girdi = screen.getByLabelText('Proje dosyası seç') as HTMLInputElement;
    const dosya = new File(['%PDF-1.4'], 'rumeli-defterleri.pdf', { type: 'application/pdf' });
    fireEvent.change(girdi, { target: { files: [dosya] } });

    await waitFor(() => {
      expect(kaynakMock.kaynakDosyalariYukle).toHaveBeenCalledWith(
        [dosya],
        expect.objectContaining({ projeId: 'osmanli-2' }),
      );
    });

    expect(await screen.findByText('Rumeli Defterleri')).toBeInTheDocument();
    expect(screen.getByText('Hazırlanıyor')).toBeInTheDocument();
    expect(screen.getByText('İşleniyor: rumeli-defterleri.pdf')).toBeInTheDocument();
  });

  it('dosya varken başlıkta Dosya yükle düğmesi gösterir ve desteklenmeyen dosyada hata verir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonYanit({
          dosyalar: [
            {
              grup: 'notlar',
              yol: 'notlar/giris.md',
              baslik: 'Giriş',
              indir: false,
              hedef: '/projeler/osmanli-2/not?yol=notlar%2Fgiris.md',
            },
          ],
          kaynaklar: [],
          sinir_asildi: false,
        }),
      ),
    );

    render(
      <MemoryRouter>
        <ProjeDosyalari id="osmanli-2" />
      </MemoryRouter>,
    );

    const bolum = await screen.findByRole('region', { name: 'Dosyalar' });
    expect(await within(bolum).findByText('Giriş')).toBeInTheDocument();
    expect(within(bolum).getByRole('button', { name: 'Dosya yükle' })).toBeInTheDocument();

    const girdi = screen.getByLabelText('Proje dosyası seç') as HTMLInputElement;
    const gecersiz = new File(['abc'], 'arsiv.zip', { type: 'application/zip' });
    fireEvent.change(girdi, { target: { files: [gecersiz] } });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '"arsiv.zip" desteklenmeyen bir dosya türü',
    );
    expect(kaynakMock.kaynakDosyalariYukle).not.toHaveBeenCalled();
  });

  it('ağ hatasında Yükleme yarıda kaldı ve Tekrar dene gösterir; tekrar deneyince yeniden gönderir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonYanit({ dosyalar: [], kaynaklar: [], sinir_asildi: false })),
    );

    kaynakMock.kaynakDosyalariYukle
      .mockRejectedValueOnce(new ApiHatasi(0, 'baglanti_hatasi', 'Sunucuya bağlanılamadı.'))
      .mockResolvedValueOnce([
        {
          alim_id: 21,
          citekey: 'defter',
          durum: 'donustur',
          mukerrer: false,
          is_id: 8,
          is: null,
          hata: null,
        },
      ]);

    const depo = new YuklemeDeposu();
    render(
      <MemoryRouter>
        <YuklemeSaglayici depo={depo}>
          <ProjeDosyalari id="osmanli-2" />
        </YuklemeSaglayici>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Bu projede henüz dosya yok.')).toBeInTheDocument();

    const girdi = screen.getByLabelText('Proje dosyası seç') as HTMLInputElement;
    const dosya = new File(['%PDF-1.4'], 'defter.pdf', { type: 'application/pdf' });
    fireEvent.change(girdi, { target: { files: [dosya] } });

    const uyari = await screen.findByRole('alert');
    expect(uyari).toHaveTextContent('Yükleme yarıda kaldı');

    const tekrarDugme = within(uyari).getByRole('button', { name: 'Tekrar dene' });
    await act(async () => {
      fireEvent.click(tekrarDugme);
    });

    await waitFor(() => expect(kaynakMock.kaynakDosyalariYukle).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('İşleniyor: defter.pdf')).toBeInTheDocument();
  });
  it('kısmen işlenen kaynağın nedenini gösterir', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonYanit({
          dosyalar: [],
          kaynaklar: [
            {
              citekey: 'uzun', baslik: 'Uzun kitap', tur: 'kitap', isleme: 'kismi', durum: 'hazir',
              is_durumu: null, islenen_bolumler: ['1-80'], kismi_nedeni: 'Kaynak 240 sayfa; 1-80 işlendi.',
              hedef: '/kutuphane?kaynak=uzun',
            },
            {
              citekey: 'eski', baslik: 'Eski kitap', tur: 'kitap', isleme: 'kismi', durum: 'hazir',
              is_durumu: null, islenen_bolumler: ['3-4'], kismi_nedeni: null,
              hedef: '/kutuphane?kaynak=eski',
            },
          ],
          sinir_asildi: false,
        }),
      ),
    );
    render(
      <MemoryRouter>
        <ProjeDosyalari id="osmanli-2" />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Kaynak 240 sayfa; 1-80 işlendi.')).toBeInTheDocument();
    expect(screen.getByText(/İşlenen kısım: 3-4\./)).toBeInTheDocument();
    expect(screen.getAllByText('Kısmen işlendi')).toHaveLength(2);
  });
});
