import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProjeNotSayfasi from './ProjeNotSayfasi';

const istekMock = vi.hoisted(() => vi.fn());

vi.mock('../../api/istemci', async (onceki) => ({
  ...(await onceki<typeof import('../../api/istemci')>()),
  istek: istekMock,
}));

function ciz(yolParam = 'ders.md') {
  return render(
    <MemoryRouter initialEntries={[`/projeler/osmanli-2/not?yol=${encodeURIComponent(yolParam)}`]}>
      <Routes>
        <Route path="/projeler/:id/not" element={<ProjeNotSayfasi />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProjeNotSayfasi', () => {
  beforeEach(() => {
    istekMock.mockReset();
  });

  it('ders.md açıldığında sınav tarihlerini Türkçe biçimde başlığın altında gösterir', async () => {
    istekMock.mockResolvedValue({
      ad: 'ders.md',
      metin: [
        '---',
        'id: osmanli-tarihi-2',
        'tip: ders',
        'sinavlar:',
        '  - {tur: vize, tarih: 2026-12-17, saat: "10:30", yer: "A-204"}',
        '  - {tur: final, tarih: 2027-01-28, bicim: karma}',
        '---',
        '',
        '## Değerlendirme',
        '',
        'Klasik ve test karma.',
      ].join('\n'),
    });

    ciz('ders.md');

    const sinavKutusu = await screen.findByRole('region', { name: 'Sınav tarihleri' });
    expect(sinavKutusu).toHaveTextContent('Vize · 17 Aralık 2026 Perşembe · 10:30 · A-204');
    expect(sinavKutusu).toHaveTextContent('Final · 28 Ocak 2027 Perşembe');
    expect(screen.getByText('Klasik ve test karma.')).toBeInTheDocument();
  });

  it('normal notlarda sınav kutusunu göstermez', async () => {
    istekMock.mockResolvedValue({
      ad: 'okuma.md',
      metin: [
        '---',
        'tip: not',
        'alan: alan-osmanli-tarihi-2',
        '---',
        '',
        'Okuma notu içeriği.',
      ].join('\n'),
    });

    ciz('notlar/okuma.md');

    expect(await screen.findByText('Okuma notu içeriği.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sınav tarihleri' })).not.toBeInTheDocument();
  });
});
