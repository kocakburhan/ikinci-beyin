import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalismaOturumu } from '../../api';
import { OdakPenceresi } from './OdakPenceresi';

const apiMock = vi.hoisted(() => ({
  calismayiDuraklat: vi.fn(),
  calismayaDevamEt: vi.fn(),
  calismaBitir: vi.fn(),
  calismaDegistiBildir: vi.fn(),
}));

vi.mock('../../api', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../api')>();
  return {
    ...gercek,
    calismayiDuraklat: apiMock.calismayiDuraklat,
    calismayaDevamEt: apiMock.calismayaDevamEt,
    calismaBitir: apiMock.calismaBitir,
    calismaDegistiBildir: apiMock.calismaDegistiBildir,
  };
});

const AKTIF_OTURUM: CalismaOturumu = {
  id: 1,
  baslangic: Math.floor(Date.now() / 1000) - 300,
  bitis: null,
  gorev_id: 'g1',
  proje_id: null,
  gorev_basligi: 'Mohaç bölümünü oku',
  duraklatildi_an: null,
  duraklama_saniye: 0,
};

describe('OdakPenceresi', () => {
  beforeEach(() => {
    Object.values(apiMock).forEach((fn) => fn.mockReset());
  });

  it('Duraklat ve Devam et çağrılarını yapar ve calismaDegistiBildir yayınlar', async () => {
    const user = userEvent.setup();
    const onGuncellendi = vi.fn();
    const durakli: CalismaOturumu = {
      ...AKTIF_OTURUM,
      duraklatildi_an: Math.floor(Date.now() / 1000),
    };
    apiMock.calismayiDuraklat.mockResolvedValue(durakli);
    apiMock.calismayaDevamEt.mockResolvedValue(AKTIF_OTURUM);

    const { rerender } = render(
      <OdakPenceresi
        acik
        oturum={AKTIF_OTURUM}
        onGuncellendi={onGuncellendi}
        onGorevTamamla={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    expect(screen.getByText('Mohaç bölümünü oku')).toBeInTheDocument();
    expect(screen.getByText('Bu pencereyi kapatsan da sayaç çalışır.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Duraklat' }));
    await waitFor(() => {
      expect(apiMock.calismayiDuraklat).toHaveBeenCalledTimes(1);
      expect(onGuncellendi).toHaveBeenCalledWith(durakli);
      expect(apiMock.calismaDegistiBildir).toHaveBeenCalledTimes(1);
    });

    rerender(
      <OdakPenceresi
        acik
        oturum={durakli}
        onGuncellendi={onGuncellendi}
        onGorevTamamla={vi.fn()}
        onKapat={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Devam et' }));
    await waitFor(() => {
      expect(apiMock.calismayaDevamEt).toHaveBeenCalledTimes(1);
      expect(apiMock.calismaDegistiBildir).toHaveBeenCalledTimes(2);
    });
  });

  it('Bitir yalnızca oturumu kapatır; Bitir ve tamamla görevi de tamamlar', async () => {
    const user = userEvent.setup();
    const onGorevTamamla = vi.fn().mockResolvedValue(undefined);
    const onKapat = vi.fn();
    apiMock.calismaBitir.mockResolvedValue({ ...AKTIF_OTURUM, bitis: 9999 });

    const { unmount } = render(
      <OdakPenceresi
        acik
        oturum={AKTIF_OTURUM}
        onGuncellendi={vi.fn()}
        onGorevTamamla={onGorevTamamla}
        onKapat={onKapat}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Bitir' }));
    await waitFor(() => {
      expect(apiMock.calismaBitir).toHaveBeenCalledTimes(1);
      expect(onGorevTamamla).not.toHaveBeenCalled();
      expect(apiMock.calismaDegistiBildir).toHaveBeenCalledTimes(1);
      expect(onKapat).toHaveBeenCalledTimes(1);
    });

    unmount();
    onKapat.mockClear();

    render(
      <OdakPenceresi
        acik
        oturum={AKTIF_OTURUM}
        onGuncellendi={vi.fn()}
        onGorevTamamla={onGorevTamamla}
        onKapat={onKapat}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Bitir ve tamamla' }));
    await waitFor(() => {
      expect(apiMock.calismaBitir).toHaveBeenCalledTimes(2);
      expect(onGorevTamamla).toHaveBeenCalledWith('g1');
      expect(onKapat).toHaveBeenCalledTimes(1);
    });
  });
});
