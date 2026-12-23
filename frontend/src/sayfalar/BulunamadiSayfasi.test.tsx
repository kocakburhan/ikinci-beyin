import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import BulunamadiSayfasi from './BulunamadiSayfasi';

describe('BulunamadiSayfasi', () => {
  it('şaşırmış maskot, başlık ve ana sayfaya dönüş bağlantısı gösterir', () => {
    const { container } = render(
      <MemoryRouter>
        <BulunamadiSayfasi />
      </MemoryRouter>,
    );

    expect(container.querySelector('[data-hal="sasirmis"]')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Bu sayfa bulunamadı' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ana sayfaya dön' })).toHaveAttribute('href', '/');
  });
});
