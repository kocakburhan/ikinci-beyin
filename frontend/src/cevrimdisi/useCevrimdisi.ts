import { useSyncExternalStore } from 'react';

function dinle(bildir: () => void) {
  window.addEventListener('online', bildir);
  window.addEventListener('offline', bildir);
  return () => {
    window.removeEventListener('online', bildir);
    window.removeEventListener('offline', bildir);
  };
}

export const BAGLANTI_GEREKLI = 'Değişiklik yapmak için internet bağlantısı gerekli.';

export function useCevrimdisi() {
  return useSyncExternalStore(dinle, () => !navigator.onLine, () => false);
}
