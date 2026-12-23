import { useEffect } from 'react';
import type { OturumDurumu } from '../oturum/oturum';

export function useOturumOnbellegi(durum: OturumDurumu, yenile: () => Promise<void>) {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || durum === 'kapali') return;

    function oturumuDogrula() {
      if (navigator.onLine) void yenile();
    }

    // İlk kurulumda oturum isteği worker sayfayı denetlemeye başlamadan önce bitmiş olabilir.
    navigator.serviceWorker.addEventListener('controllerchange', oturumuDogrula);
    window.addEventListener('online', oturumuDogrula);
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', oturumuDogrula);
      window.removeEventListener('online', oturumuDogrula);
    };
  }, [durum, yenile]);
}
