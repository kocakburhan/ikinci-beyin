import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import type { ProjeBildirimi } from './ProjeMenusu';

const SURE_MS = 4800;

/**
 * Değişiklik sonrası alt ortadaki kısa bildirim ve "Geri al" (demo: #toast, say()).
 * Kullanım: const [bildirimKutusu, bildir] = useProjeBildirimi(); … {bildirimKutusu}
 */
export function useProjeBildirimi(): [ReactElement, (bildirim: ProjeBildirimi) => void] {
  const [bildirim, setBildirim] = useState<ProjeBildirimi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const zamanlayici = useRef<number | undefined>(undefined);

  const bildir = useCallback((yeni: ProjeBildirimi) => {
    window.clearTimeout(zamanlayici.current);
    setHata(null);
    setBildirim(yeni);
    zamanlayici.current = window.setTimeout(() => setBildirim(null), SURE_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(zamanlayici.current), []);

  async function geriAl() {
    if (!bildirim?.geriAl) return;
    window.clearTimeout(zamanlayici.current);
    try {
      await bildirim.geriAl();
      setBildirim(null);
    } catch (err) {
      setHata(err instanceof Error ? err.message : 'Geri alınamadı.');
    }
  }

  const kutu = (
    <div className="pj-bildirim" role="status" aria-live="polite">
      {bildirim ? (
        <>
          <span>{hata ?? bildirim.mesaj}</span>
          {bildirim.geriAl && !hata ? (
            <button type="button" className="pj-bildirim__geri" onClick={() => void geriAl()}>
              Geri al
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
  return [kutu, bildir];
}
