import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Proje } from '../../../api';
import { KaldiginYerSahnesi } from './KaldiginYerSahnesi';

const PROJE: Proje = {
  id: 'osmanli',
  ad: 'Osmanlı Tarihi II',
  tur: 'ders',
  arsivli: false,
  olusturuldu: 100,
  guncellendi: 200,
};

function sahneyiCiz(sohbet: { id: number; ad: string; son_etkinlik: number; harita?: string | null }) {
  return render(
    <MemoryRouter>
      <KaldiginYerSahnesi proje={PROJE} sohbet={sohbet} onGezinme={vi.fn()} />
    </MemoryRouter>,
  );
}

describe('KaldiginYerSahnesi', () => {
  it('zihin haritası sohbetinde harita ekranına gider', () => {
    sahneyiCiz({ id: 5, ad: 'Harita: Kuruluş', son_etkinlik: 200, harita: 'kurulus' });

    expect(screen.getByRole('link', { name: /Sohbete devam et/ })).toHaveAttribute(
      'href',
      '/projeler/osmanli/harita/kurulus',
    );
    expect(screen.getByRole('link', { name: 'Projeyi aç' })).toHaveAttribute(
      'href',
      '/projeler/osmanli',
    );
  });

  it('haritası olmayan sohbette sohbet ekranına gider', () => {
    sahneyiCiz({ id: 7, ad: 'Tımar', son_etkinlik: 200, harita: null });

    expect(screen.getByRole('link', { name: /Sohbete devam et/ })).toHaveAttribute(
      'href',
      '/sohbet/7',
    );
  });
});
