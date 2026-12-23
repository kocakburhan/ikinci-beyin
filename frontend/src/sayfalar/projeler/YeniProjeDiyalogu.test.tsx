import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { YeniProjeDiyalogu } from './YeniProjeDiyalogu';

describe('YeniProjeDiyalogu', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('Türkçe addan kısa ad önerir ve elle düzenlenince korur', async () => {
    const kullanici = userEvent.setup();
    const onOlusturuldu = vi.fn();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/projeler' && init?.method === 'POST') {
        const govde = JSON.parse(String(init.body));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...govde,
              arsivli: false,
              sabit: false,
              olusturuldu: 100,
              guncellendi: 100,
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <YeniProjeDiyalogu acik onKapat={vi.fn()} onOlusturuldu={onOlusturuldu} />,
    );

    const adAlani = screen.getByLabelText('Proje adı');
    await kullanici.type(adAlani, 'Çağdaş Türkiye Tarihi');
    expect(screen.getByText('/projeler/cagdas-turkiye-tarihi')).toBeInTheDocument();

    // "Proje adresi" açılır bölümünü açıp kısa adı elle düzenle
    await kullanici.click(screen.getByText('Proje adresi'));
    const kisaAdAlani = screen.getByLabelText('Kısa ad');
    expect(kisaAdAlani).toHaveValue('cagdas-turkiye-tarihi');

    await kullanici.clear(kisaAdAlani);
    await kullanici.type(kisaAdAlani, 'ozel-adres');

    // Proje adı değişse de elle girilen kısa ad korunmalı
    await kullanici.type(adAlani, ' II');
    expect(kisaAdAlani).toHaveValue('ozel-adres');

    // Tür düğmesinden "Araştırma" seç
    await kullanici.click(screen.getByRole('button', { name: 'Araştırma' }));

    await kullanici.click(screen.getByRole('button', { name: 'Projeyi oluştur' }));

    await waitFor(() => expect(onOlusturuldu).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projeler',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          id: 'ozel-adres',
          ad: 'Çağdaş Türkiye Tarihi II',
          tur: 'arastirma',
        }),
      }),
    );
  });

  it('boş ad ve geçersiz kısa ad için doğrulama hatası gösterir', async () => {
    const kullanici = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<YeniProjeDiyalogu acik onKapat={vi.fn()} onOlusturuldu={vi.fn()} />);

    await kullanici.click(screen.getByRole('button', { name: 'Projeyi oluştur' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Lütfen proje adını yaz.');

    await kullanici.type(screen.getByLabelText('Proje adı'), 'Deneme');
    await kullanici.click(screen.getByText('Proje adresi'));
    const kisaAd = screen.getByLabelText('Kısa ad');
    await kullanici.clear(kisaAd);
    await kullanici.type(kisaAd, 'Gecersiz_Ad!');

    await kullanici.click(screen.getByRole('button', { name: 'Projeyi oluştur' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Proje kısa adı yalnızca küçük İngilizce harf, rakam ve tire içerebilir.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
