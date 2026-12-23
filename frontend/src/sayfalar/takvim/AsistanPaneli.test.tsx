import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { YanSohbetPaneliOzellikleri } from '../sohbet/YanSohbetPaneli';
import { AsistanPaneli, TAKVIM_SOHBET_CIPLERI } from './AsistanPaneli';

const yakalanan = vi.hoisted(() => ({
  props: null as YanSohbetPaneliOzellikleri | null,
}));

vi.mock('../sohbet/YanSohbetPaneli', () => ({
  YanSohbetPaneli: (props: YanSohbetPaneliOzellikleri) => {
    yakalanan.props = props;
    return <div data-testid="yan-sohbet-paneli" data-sohbet-id={props.sohbetId} />;
  },
}));

vi.mock('../../bilesenler', async (orijinal) => {
  const gercek = await orijinal<typeof import('../../bilesenler')>();
  return {
    ...gercek,
    Maskot: () => <span data-testid="maskot" />,
  };
});

describe('AsistanPaneli', () => {
  it('geniş ekranda yan panel olarak açılır ve 4 hazır çipi verir', async () => {
    const user = userEvent.setup();
    const onKapat = vi.fn();

    render(
      <AsistanPaneli
        acik
        yanPanel
        sohbetId={88}
        yukleniyor={false}
        hata={null}
        yenilemeAnahtari={0}
        onTurDurumu={vi.fn()}
        onTekrarDene={vi.fn()}
        onKapat={onKapat}
      />,
    );

    expect(screen.getByTestId('maskot')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Takvim asistanı' })).toBeInTheDocument();
    expect(screen.getByTestId('yan-sohbet-paneli')).toHaveAttribute('data-sohbet-id', '88');
    expect(yakalanan.props?.cipler).toEqual(TAKVIM_SOHBET_CIPLERI);

    await user.click(screen.getByRole('button', { name: 'Asistanı kapat' }));
    expect(onKapat).toHaveBeenCalledTimes(1);
  });

  it('dar ekranda alttan açılan diyalog olarak açılır ve hata durumunda Tekrar dene sunar', async () => {
    const user = userEvent.setup();
    const onTekrarDene = vi.fn();

    render(
      <AsistanPaneli
        acik
        yanPanel={false}
        sohbetId={null}
        yukleniyor={false}
        hata="Bağlantı kurulamadı."
        yenilemeAnahtari={0}
        onTurDurumu={vi.fn()}
        onTekrarDene={onTekrarDene}
        onKapat={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Takvim asistanı' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Bağlantı kurulamadı.');

    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(onTekrarDene).toHaveBeenCalledTimes(1);
  });
});
