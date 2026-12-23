import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SohbetIciArama } from './SohbetIciArama';

interface DenemeMesaji {
  id: number;
  metin: string;
}

interface DenemeOzellikleri {
  mesajlar: DenemeMesaji[];
  dahaEskiVar?: boolean;
  eskiYukleniyor?: boolean;
  onEskiYukle?: () => void;
  onKapat?: () => void;
}

const bosIslev = () => {};

function Deneme({
  mesajlar,
  dahaEskiVar = false,
  eskiYukleniyor = false,
  onEskiYukle = bosIslev,
  onKapat = bosIslev,
}: DenemeOzellikleri) {
  const kapsayiciRef = useRef<HTMLDivElement | null>(null);
  return (
    <div>
      <SohbetIciArama
        kapsayici={kapsayiciRef}
        icerikImzasi={mesajlar}
        dahaEskiVar={dahaEskiVar}
        eskiYukleniyor={eskiYukleniyor}
        onEskiYukle={onEskiYukle}
        onKapat={onKapat}
      />
      <div ref={kapsayiciRef} data-testid="mesajlar">
        {mesajlar.map((mesaj) => (
          <div key={mesaj.id} data-mesaj-id={mesaj.id}>
            {mesaj.metin}
          </div>
        ))}
      </div>
    </div>
  );
}

const ILK_MESAJLAR: DenemeMesaji[] = [
  { id: 1, metin: 'Osmanlı’da Tımar düzeni' },
  { id: 2, metin: 'İkinci Tımar kaydı' },
  { id: 3, metin: 'Başka bir tımar' },
];

let scrollMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollMock = vi.fn();
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: scrollMock,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('SohbetIciArama', () => {
  it('açılınca odaklanır, sayar, Enter/Shift+Enter ve düğmelerle gezinir, Escape kapatır', async () => {
    const onKapat = vi.fn();
    const { container } = render(
      <Deneme mesajlar={ILK_MESAJLAR} onKapat={onKapat} />,
    );

    const girdi = screen.getByRole('searchbox', { name: 'Bu sohbette ara' });
    expect(girdi).toHaveFocus();
    expect(girdi).toHaveAttribute('placeholder', 'Bu sohbette ara…');
    expect(screen.getByRole('status')).toHaveTextContent('0 / 0');
    expect(
      screen.getByText('Yalnız yüklenmiş mesajlarda arar.'),
    ).toBeInTheDocument();

    fireEvent.change(girdi, { target: { value: 'timar' } });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('1 / 3'),
    );

    await waitFor(() => expect(scrollMock).toHaveBeenCalled());
    expect(container.querySelector('[data-mesaj-id="1"]')).toHaveAttribute(
      'data-vurgulu',
    );

    fireEvent.keyDown(girdi, { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('2 / 3');
    expect(container.querySelector('[data-mesaj-id="2"]')).toHaveAttribute(
      'data-vurgulu',
    );

    fireEvent.keyDown(girdi, { key: 'Enter', shiftKey: true });
    expect(screen.getByRole('status')).toHaveTextContent('1 / 3');

    fireEvent.keyDown(girdi, { key: 'Enter', shiftKey: true });
    expect(screen.getByRole('status')).toHaveTextContent('3 / 3');

    fireEvent.click(screen.getByRole('button', { name: 'Sonraki sonuç' }));
    expect(screen.getByRole('status')).toHaveTextContent('1 / 3');

    fireEvent.click(screen.getByRole('button', { name: 'Önceki sonuç' }));
    expect(screen.getByRole('status')).toHaveTextContent('3 / 3');

    fireEvent.keyDown(girdi, { key: 'Escape' });
    expect(onKapat).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Aramayı kapat' }));
    expect(onKapat).toHaveBeenCalledTimes(2);
  });

  it('eşleşme yoksa "Sonuç yok" gösterir ve gezinme düğmelerini kapatır', async () => {
    render(<Deneme mesajlar={[{ id: 1, metin: 'Osmanlı tarihi' }]} />);
    const girdi = screen.getByRole('searchbox', { name: 'Bu sohbette ara' });

    fireEvent.change(girdi, { target: { value: 'fransız' } });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('Sonuç yok'),
    );

    expect(screen.getByRole('button', { name: 'Önceki sonuç' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sonraki sonuç' })).toBeDisabled();
  });

  it('daha eski mesaj varsa yükleme düğmesini gösterir, yüklenirken kapatır', () => {
    const onEskiYukle = vi.fn();
    const { rerender } = render(
      <Deneme
        mesajlar={ILK_MESAJLAR}
        dahaEskiVar={false}
        onEskiYukle={onEskiYukle}
      />,
    );
    expect(
      screen.queryByRole('button', { name: 'Eski mesajları da yükle' }),
    ).not.toBeInTheDocument();

    rerender(
      <Deneme
        mesajlar={ILK_MESAJLAR}
        dahaEskiVar
        onEskiYukle={onEskiYukle}
      />,
    );
    const yukleDugmesi = screen.getByRole('button', {
      name: 'Eski mesajları da yükle',
    });
    fireEvent.click(yukleDugmesi);
    expect(onEskiYukle).toHaveBeenCalledTimes(1);

    rerender(
      <Deneme
        mesajlar={ILK_MESAJLAR}
        dahaEskiVar
        eskiYukleniyor
        onEskiYukle={onEskiYukle}
      />,
    );
    const bekleyenDugme = screen.getByRole('button', { name: 'Yükleniyor…' });
    expect(bekleyenDugme).toBeDisabled();
    fireEvent.click(bekleyenDugme);
    expect(onEskiYukle).toHaveBeenCalledTimes(1);
  });

  it('içerik imzası değişince eşleşmeleri yeniden hesaplar ve etkin sırayı korur', async () => {
    const { rerender } = render(<Deneme mesajlar={ILK_MESAJLAR} />);
    const girdi = screen.getByRole('searchbox', { name: 'Bu sohbette ara' });

    fireEvent.change(girdi, { target: { value: 'timar' } });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('1 / 3'),
    );
    fireEvent.keyDown(girdi, { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('2 / 3');

    const yeniMesajlar = [
      ...ILK_MESAJLAR,
      { id: 4, metin: 'Yeni gelen Tımar notu' },
    ];
    rerender(<Deneme mesajlar={yeniMesajlar} />);
    expect(screen.getByRole('status')).toHaveTextContent('2 / 4');
  });

  it('Highlight API yokken arama çalışır ve hata vermez', async () => {
    render(<Deneme mesajlar={ILK_MESAJLAR} />);
    const girdi = screen.getByRole('searchbox', { name: 'Bu sohbette ara' });

    fireEvent.change(girdi, { target: { value: 'timar' } });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('1 / 3'),
    );
    fireEvent.keyDown(girdi, { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('2 / 3');
  });

  it('Highlight API varsa tüm ve etkin eşleşmeleri kaydeder, kapanınca temizler', async () => {
    class TaklitHighlight {
      araliklar: Range[] = [];
      priority = 0;

      constructor(...araliklar: Range[]) {
        this.araliklar.push(...araliklar);
      }

      add(aralik: Range) {
        this.araliklar.push(aralik);
      }
    }

    const kayit = new Map<string, TaklitHighlight>();
    vi.stubGlobal('Highlight', TaklitHighlight);
    vi.stubGlobal('CSS', {
      highlights: {
        set: (ad: string, vurgu: TaklitHighlight) => {
          kayit.set(ad, vurgu);
        },
        delete: (ad: string) => {
          kayit.delete(ad);
        },
      },
    });

    const { unmount } = render(
      <Deneme
        mesajlar={[
          { id: 1, metin: 'Tımar bir' },
          { id: 2, metin: 'Tımar iki' },
        ]}
      />,
    );
    const girdi = screen.getByRole('searchbox', { name: 'Bu sohbette ara' });
    fireEvent.change(girdi, { target: { value: 'timar' } });

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('1 / 2'),
    );
    expect(kayit.get('sohbet-arama')?.araliklar).toHaveLength(2);
    expect(kayit.get('sohbet-arama-etkin')?.araliklar).toHaveLength(1);
    expect(kayit.get('sohbet-arama-etkin')?.araliklar[0]?.toString()).toBe(
      'Tımar',
    );

    fireEvent.keyDown(girdi, { key: 'Enter' });
    expect(screen.getByRole('status')).toHaveTextContent('2 / 2');
    expect(
      kayit
        .get('sohbet-arama-etkin')
        ?.araliklar[0]?.startContainer.parentElement?.getAttribute(
          'data-mesaj-id',
        ),
    ).toBe('2');

    unmount();
    expect(kayit.has('sohbet-arama')).toBe(false);
    expect(kayit.has('sohbet-arama-etkin')).toBe(false);
  });

  it('tek bir stil öğesiyle vurgu renklerini tema değişkenlerinden verir', () => {
    const { container } = render(<Deneme mesajlar={ILK_MESAJLAR} />);
    const stiller = container.querySelectorAll('style');
    expect(stiller).toHaveLength(1);
    const kural = stiller[0].textContent ?? '';
    expect(kural).toContain('::highlight(sohbet-arama)');
    expect(kural).toContain('::highlight(sohbet-arama-etkin)');
    expect(kural).toContain('var(--renk-seftali)');
    expect(kural).toContain('var(--renk-bordo)');
    expect(kural).not.toMatch(/#[0-9a-f]{3,8}/i);
  });
});
