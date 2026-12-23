import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kayitDepolamaAnahtari, useKayitlar, type KayitTuru } from './useKayitlar';

function KayitTestBileseni({
  tur,
  etiket,
  hedefId = 'kayit-1',
}: {
  tur: KayitTuru;
  etiket: string;
  hedefId?: string;
}) {
  const { kayitlar, degistir } = useKayitlar(tur);
  return (
    <div>
      <span data-testid={`${etiket}-liste`}>{[...kayitlar].join(',')}</span>
      <span data-testid={`${etiket}-var`}>
        {kayitlar.has(hedefId) ? 'evet' : 'hayir'}
      </span>
      <button type="button" onClick={() => degistir(hedefId)}>
        {etiket}-degistir
      </button>
    </div>
  );
}

describe('useKayitlar', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('seçim ekler, çıkarır ve kaynak ile wiki alanlarını ayrı saklar', async () => {
    const kullanici = userEvent.setup();
    render(
      <>
        <KayitTestBileseni tur="kaynak" etiket="kaynak" hedefId="inalcik-1973" />
        <KayitTestBileseni tur="wiki" etiket="wiki" hedefId="tanzimat-fermani" />
      </>,
    );

    expect(screen.getByTestId('kaynak-var')).toHaveTextContent('hayir');
    expect(screen.getByTestId('wiki-var')).toHaveTextContent('hayir');

    await kullanici.click(screen.getByRole('button', { name: 'kaynak-degistir' }));

    expect(screen.getByTestId('kaynak-var')).toHaveTextContent('evet');
    expect(screen.getByTestId('wiki-var')).toHaveTextContent('hayir');
    expect(localStorage.getItem(kayitDepolamaAnahtari('kaynak'))).toBe(
      JSON.stringify(['inalcik-1973']),
    );
    expect(localStorage.getItem(kayitDepolamaAnahtari('wiki'))).toBeNull();

    await kullanici.click(screen.getByRole('button', { name: 'wiki-degistir' }));
    expect(localStorage.getItem(kayitDepolamaAnahtari('wiki'))).toBe(
      JSON.stringify(['tanzimat-fermani']),
    );

    await kullanici.click(screen.getByRole('button', { name: 'kaynak-degistir' }));
    expect(screen.getByTestId('kaynak-var')).toHaveTextContent('hayir');
    expect(localStorage.getItem(kayitDepolamaAnahtari('kaynak'))).toBe('[]');
    expect(screen.getByTestId('wiki-var')).toHaveTextContent('evet');
  });

  it('aynı belge içindeki iki hook örneğini anında eşzamanlı tutar', async () => {
    const kullanici = userEvent.setup();
    render(
      <>
        <KayitTestBileseni tur="kaynak" etiket="birinci" hedefId="ortak-citekey" />
        <KayitTestBileseni tur="kaynak" etiket="ikinci" hedefId="ortak-citekey" />
      </>,
    );

    expect(screen.getByTestId('birinci-var')).toHaveTextContent('hayir');
    expect(screen.getByTestId('ikinci-var')).toHaveTextContent('hayir');

    await kullanici.click(screen.getByRole('button', { name: 'birinci-degistir' }));

    expect(screen.getByTestId('birinci-var')).toHaveTextContent('evet');
    expect(screen.getByTestId('ikinci-var')).toHaveTextContent('evet');

    await kullanici.click(screen.getByRole('button', { name: 'ikinci-degistir' }));

    expect(screen.getByTestId('birinci-var')).toHaveTextContent('hayir');
    expect(screen.getByTestId('ikinci-var')).toHaveTextContent('hayir');
  });

  it('storage olayı ile sekmeler arası değişiklikleri yansıtır', () => {
    render(
      <>
        <KayitTestBileseni tur="kaynak" etiket="kaynak" hedefId="uzak-kaynak" />
        <KayitTestBileseni tur="wiki" etiket="wiki" hedefId="uzak-wiki" />
      </>,
    );

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: kayitDepolamaAnahtari('kaynak'),
          newValue: JSON.stringify(['uzak-kaynak', 'diger-kaynak']),
        }),
      );
    });

    expect(screen.getByTestId('kaynak-liste')).toHaveTextContent(
      'uzak-kaynak,diger-kaynak',
    );
    expect(screen.getByTestId('kaynak-var')).toHaveTextContent('evet');
    expect(screen.getByTestId('wiki-var')).toHaveTextContent('hayir');

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: null,
          newValue: null,
        }),
      );
    });

    expect(screen.getByTestId('kaynak-liste')).toHaveTextContent('');
  });

  it('bozuk localStorage verisini güvenli şekilde yoksayar', () => {
    localStorage.setItem(kayitDepolamaAnahtari('kaynak'), '{bozuk-json');
    localStorage.setItem(
      kayitDepolamaAnahtari('wiki'),
      JSON.stringify(['gecerli-1', 42, null, '', '   ', { id: 'x' }, 'gecerli-1']),
    );

    render(
      <>
        <KayitTestBileseni tur="kaynak" etiket="kaynak" />
        <KayitTestBileseni tur="wiki" etiket="wiki" hedefId="gecerli-1" />
      </>,
    );

    expect(screen.getByTestId('kaynak-liste')).toHaveTextContent('');
    expect(screen.getByTestId('wiki-liste')).toHaveTextContent('gecerli-1');
    expect(screen.getByTestId('wiki-var')).toHaveTextContent('evet');
  });

  it('dizi olmayan JSON verisinde boş küme döner', () => {
    localStorage.setItem(
      kayitDepolamaAnahtari('kaynak'),
      JSON.stringify({ kayitlar: ['a'] }),
    );

    render(<KayitTestBileseni tur="kaynak" etiket="kaynak" />);
    expect(screen.getByTestId('kaynak-liste')).toHaveTextContent('');
  });

  it('boş veya salt boşluk kimlikleri eklemez', async () => {
    const kullanici = userEvent.setup();
    render(<KayitTestBileseni tur="kaynak" etiket="kaynak" hedefId="   " />);

    await kullanici.click(screen.getByRole('button', { name: 'kaynak-degistir' }));
    expect(screen.getByTestId('kaynak-liste')).toHaveTextContent('');
    expect(localStorage.getItem(kayitDepolamaAnahtari('kaynak'))).toBeNull();
  });

  it('localStorage engellendiğinde çökmez ve bellek içi eşzamanlılığı sürdürür', async () => {
    const kullanici = userEvent.setup();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Engellendi', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Engellendi', 'SecurityError');
    });

    render(
      <>
        <KayitTestBileseni tur="kaynak" etiket="birinci" hedefId="bellek-1" />
        <KayitTestBileseni tur="kaynak" etiket="ikinci" hedefId="bellek-1" />
      </>,
    );

    expect(screen.getByTestId('birinci-var')).toHaveTextContent('hayir');
    await kullanici.click(screen.getByRole('button', { name: 'birinci-degistir' }));

    expect(screen.getByTestId('birinci-var')).toHaveTextContent('evet');
    expect(screen.getByTestId('ikinci-var')).toHaveTextContent('evet');
  });
});
