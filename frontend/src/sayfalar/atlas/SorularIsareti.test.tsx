import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasApi, type AtlasSorusu } from '../../api/atlas';
import { SorularIsareti } from './SorularIsareti';

const SORU_1: AtlasSorusu = {
  id: 's-1',
  ozet: 'Katvan Savaşı’nın tam konumu doğrulanamadı',
  soru: 'Semerkant yakınlarındaki bu muharebe için kaynaklarda çelişkili yer adları geçiyor.',
  denenen_kaynaklar: [
    'https://islamansiklopedisi.org.tr/karahitaylar',
    'Wikidata arama sonucu',
  ],
  hedef: { sayfa: 'wiki/olaylar/katvan-savasi.md', alan: 'konumlar', koordinat: null, yil: 1141 },
  durum: 'acik',
  cevap: null,
  olusturuldu: '2026-12-10T10:00:00Z',
};

const SORU_2: AtlasSorusu = {
  id: 's-2',
  ozet: '1200 yılında Bağdat hangi devletin yönetimindeydi?',
  soru: '1200 yılında Bağdat hangi devletin yönetimindeydi?',
  denenen_kaynaklar: [],
  hedef: { sayfa: null, alan: null, koordinat: [33.31, 44.36], yil: 1200 },
  durum: 'acik',
  cevap: null,
  olusturuldu: '2026-12-11T10:00:00Z',
};

const CEVAPLANMIS_SORU: AtlasSorusu = {
  ...SORU_2,
  id: 's-3',
  durum: 'cevaplandi',
  cevap: 'Abbasîler',
};

describe('SorularIsareti ve SoruPaneli', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('açık soru yoksa işaret gizli kalır', async () => {
    vi.spyOn(atlasApi, 'sorular').mockResolvedValue([CEVAPLANMIS_SORU]);

    const { container } = render(<SorularIsareti />);
    await waitFor(() => {
      expect(atlasApi.sorular).toHaveBeenCalledTimes(1);
    });
    expect(container.firstChild).toBeNull();
  });

  it('açık soru sayısını gösterir, paneli açar, cevap gönderir ve önemsiz işaretler', async () => {
    const kullanici = userEvent.setup();
    vi.spyOn(atlasApi, 'sorular').mockResolvedValue([SORU_1, SORU_2, CEVAPLANMIS_SORU]);
    const cevaplaSpy = vi.spyOn(atlasApi, 'soruyuCevapla').mockResolvedValue({
      ...SORU_1,
      durum: 'cevaplandi',
      cevap: 'Semerkant kuzeyi',
    });

    const { container } = render(<SorularIsareti />);

    const isaret = await screen.findByRole('button', { name: '2 soru cevap bekliyor' });
    expect(isaret).toHaveTextContent('2');

    await kullanici.click(isaret);
    expect(screen.getByRole('dialog', { name: 'Cevap bekleyen sorular' })).toBeInTheDocument();

    // Denenen kaynaklar katlanır bölümünde
    const kaynakOzeti = screen.getByText('Denenen kaynaklar (2)');
    expect(kaynakOzeti).toBeInTheDocument();
    await kullanici.click(kaynakOzeti);
    expect(
      screen.getByRole('link', { name: 'islamansiklopedisi.org.tr/karahitaylar' }),
    ).toBeInTheDocument();

    // İlk soruyu cevapla
    const girdiler = screen.getAllByPlaceholderText('Doğru bilgiyi yazın…');
    await kullanici.type(girdiler[0], 'Semerkant kuzeyi');
    const gonderDugmeleri = screen.getAllByRole('button', { name: 'Gönder' });
    await kullanici.click(gonderDugmeleri[0]);

    await waitFor(() => {
      expect(cevaplaSpy).toHaveBeenCalledWith('s-1', { cevap: 'Semerkant kuzeyi' });
    });
    expect(screen.queryByText(SORU_1.ozet)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 soru cevap bekliyor' })).toBeInTheDocument();

    // Kalan ikinci soruyu "Önemli değil" olarak işaretle
    await kullanici.click(screen.getByRole('button', { name: 'Önemli değil' }));
    await waitFor(() => {
      expect(cevaplaSpy).toHaveBeenCalledWith('s-2', { onemsiz: true });
    });

    // Açık soru kalmayınca işaret de gizlenir
    expect(container.firstChild).toBeNull();
  });

  it('acikSoru prop’u verildiğinde panel kendiliğinden açılır ve ilgili soru vurgulanır', async () => {
    vi.spyOn(atlasApi, 'sorular').mockResolvedValue([SORU_1, SORU_2]);

    const { container } = render(<SorularIsareti acikSoru="s-2" />);

    expect(
      await screen.findByRole('dialog', { name: 'Cevap bekleyen sorular' }),
    ).toBeInTheDocument();

    const odakliKart = container.querySelector('[data-soru-id="s-2"]');
    expect(odakliKart).toHaveAttribute('data-odakli', 'true');

    // En üste sıralanmış olmalı
    const kartlar = container.querySelectorAll('.atlas-soru-kart');
    expect(kartlar[0]).toHaveAttribute('data-soru-id', 's-2');
  });
});
