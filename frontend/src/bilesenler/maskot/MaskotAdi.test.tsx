import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaskotAdiSaglayici, useMaskotAdi } from './MaskotAdi';

function jsonYanit(veri: unknown, status = 200): Response {
  return new Response(JSON.stringify(veri), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('MaskotAdi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('sağlayıcı olmadan güvenli varsayılan döner', async () => {
    const { result } = renderHook(() => useMaskotAdi());
    expect(result.current.ad).toBeNull();
    await act(async () => {
      await result.current.kaydet('Pıtırcık');
    });
    expect(result.current.ad).toBeNull();
  });

  it('açılışta adı yükler ve kaydetme sonrası günceller', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/maskot' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonYanit({ ad: 'Pamuk' }));
      }
      if (url === '/api/maskot' && init?.method === 'PUT') {
        return Promise.resolve(jsonYanit({ ad: 'Pıtırcık' }));
      }
      return Promise.reject(new Error(`Beklenmeyen istek: ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const wrapper = ({ children }: { children: ReactNode }) => (
      <MaskotAdiSaglayici>{children}</MaskotAdiSaglayici>
    );

    const { result } = renderHook(() => useMaskotAdi(), { wrapper });

    await waitFor(() => {
      expect(result.current.ad).toBe('Pamuk');
    });

    await act(async () => {
      await result.current.kaydet('Pıtırcık');
    });

    expect(result.current.ad).toBe('Pıtırcık');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/maskot',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ ad: 'Pıtırcık' }),
      }),
    );
  });
});
