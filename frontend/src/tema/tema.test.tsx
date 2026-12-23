import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TEMA_DEPOLAMA_ANAHTARI,
  TemaSaglayici,
  useTema,
} from './tema';

type Dinleyici = (olay: MediaQueryListEvent) => void;

function matchMediaTaklidi(baslangicKoyu: boolean) {
  let koyuMu = baslangicKoyu;
  const dinleyiciler = new Set<Dinleyici>();

  const mql = {
    get matches() {
      return koyuMu;
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: vi.fn((_tip: string, fn: Dinleyici) => {
      dinleyiciler.add(fn);
    }),
    removeEventListener: vi.fn((_tip: string, fn: Dinleyici) => {
      dinleyiciler.delete(fn);
    }),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  };

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn(() => mql),
  });

  return {
    sistemTemasiniDegistir(yeniKoyuMu: boolean) {
      koyuMu = yeniKoyuMu;
      const olay = { matches: yeniKoyuMu, media: mql.media } as MediaQueryListEvent;
      for (const fn of dinleyiciler) {
        fn(olay);
      }
    },
  };
}

function TemaTestBileseni() {
  const { secim, cozulenTema, secimiAyarla } = useTema();
  return (
    <div>
      <span data-testid="secim">{secim}</span>
      <span data-testid="cozulen">{cozulenTema}</span>
      <button type="button" onClick={() => secimiAyarla('acik')}>
        Açık
      </button>
      <button type="button" onClick={() => secimiAyarla('koyu')}>
        Koyu
      </button>
      <button type="button" onClick={() => secimiAyarla('cihaza-uy')}>
        Cihaza uy
      </button>
    </div>
  );
}

describe('TemaSaglayici', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.tema;
    delete document.documentElement.dataset.temaSecimi;
  });

  it('varsayılan olarak cihaza uyar ve sistem tercihi değişince anında güncellenir', () => {
    const sistem = matchMediaTaklidi(false);

    render(
      <TemaSaglayici>
        <TemaTestBileseni />
      </TemaSaglayici>,
    );

    expect(screen.getByTestId('secim')).toHaveTextContent('cihaza-uy');
    expect(screen.getByTestId('cozulen')).toHaveTextContent('acik');
    expect(document.documentElement.dataset.tema).toBe('acik');

    act(() => {
      sistem.sistemTemasiniDegistir(true);
    });

    expect(screen.getByTestId('cozulen')).toHaveTextContent('koyu');
    expect(document.documentElement.dataset.tema).toBe('koyu');
  });

  it('seçilen temayı localStorage içinde saklar ve yeniden yüklemede korur', async () => {
    matchMediaTaklidi(false);
    const kullanici = userEvent.setup();

    const { unmount } = render(
      <TemaSaglayici>
        <TemaTestBileseni />
      </TemaSaglayici>,
    );

    await kullanici.click(screen.getByRole('button', { name: 'Koyu' }));

    expect(localStorage.getItem(TEMA_DEPOLAMA_ANAHTARI)).toBe('koyu');
    expect(document.documentElement.dataset.tema).toBe('koyu');

    unmount();

    render(
      <TemaSaglayici>
        <TemaTestBileseni />
      </TemaSaglayici>,
    );

    expect(screen.getByTestId('secim')).toHaveTextContent('koyu');
    expect(screen.getByTestId('cozulen')).toHaveTextContent('koyu');
    expect(document.documentElement.dataset.tema).toBe('koyu');
  });
});
