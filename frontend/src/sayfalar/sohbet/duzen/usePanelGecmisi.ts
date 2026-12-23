import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Geçici panelin açık olduğunu gezinme geçmişine yazar: panel açılınca aynı adrese yeni bir
 * geçmiş kaydı eklenir. Böylece telefonun geri tuşu önce paneli kapatır, sonra sayfadan çıkar.
 */
export function usePanelGecmisi(ad: string): { acik: boolean; ac: () => void; kapat: () => void } {
  const konum = useLocation();
  const navigate = useNavigate();
  const durum = (konum.state ?? null) as { panel?: string } | null;
  const acik = durum?.panel === ad;

  const ac = useCallback(() => {
    if (acik) return;
    void navigate(
      { pathname: konum.pathname, search: konum.search, hash: konum.hash },
      { state: { ...(durum ?? {}), panel: ad } },
    );
  }, [acik, ad, durum, konum.hash, konum.pathname, konum.search, navigate]);

  const kapat = useCallback(() => {
    if (!acik) return;
    void navigate(-1);
  }, [acik, navigate]);

  return { acik, ac, kapat };
}
