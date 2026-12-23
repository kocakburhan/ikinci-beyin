import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasApi, type AnlatiOzeti } from '../../api/atlas';
import { AnlatiListesi } from './AnlatiListesi';

const ORNEK_ANLATILAR: AnlatiOzeti[] = [
  {
    id: 'katvan-sonrasi',
    baslik: 'Katvan’dan sonra',
    baslangic: 1138,
    bitis: 1143,
    durak_sayisi: 6,
    projeler: ['selcuklu'],
  },
  {
    id: 'iskender-seferi',
    baslik: 'Doğu seferi',
    baslangic: -333,
    bitis: -322,
    durak_sayisi: 4,
    projeler: [],
  },
];

describe('AnlatiListesi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('anlatıları başlık, yıl aralığı ve durak sayısıyla listeler ve seçimi iletir', async () => {
    const kullanici = userEvent.setup();
    const onSec = vi.fn();
    const spy = vi.spyOn(atlasApi, 'anlatilar').mockResolvedValue(ORNEK_ANLATILAR);

    render(<AnlatiListesi projeId="selcuklu" onSec={onSec} />);

    expect(await screen.findByText('Katvan’dan sonra')).toBeInTheDocument();
    expect(screen.getByText('1138–1143 · 6 durak')).toBeInTheDocument();
    expect(screen.getByText('Doğu seferi')).toBeInTheDocument();
    expect(screen.getByText('MÖ 334–MÖ 323 · 4 durak')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledWith('selcuklu', expect.any(AbortSignal));

    await kullanici.click(screen.getByRole('button', { name: /Katvan’dan sonra/i }));
    expect(onSec).toHaveBeenCalledWith('katvan-sonrasi');
  });

  it('anlatı listesi boşsa hiçbir şey göstermez', async () => {
    const spy = vi.spyOn(atlasApi, 'anlatilar').mockResolvedValue([]);

    const { container } = render(<AnlatiListesi onSec={vi.fn()} />);

    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(1);
    });
    expect(container.firstChild).toBeNull();
  });
});
