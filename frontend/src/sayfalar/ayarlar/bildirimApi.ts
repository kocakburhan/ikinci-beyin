import { istek } from '../../api/istemci';

export interface BildirimTercihleri {
  degisiklik: boolean;
  kaynak: boolean;
  tekrar: boolean;
  sinav: boolean;
  atlas?: boolean;
  bilgi?: boolean;
  israr?: 'sakin' | 'israrli';
  tekrar_saati: string;
}

export interface BildirimDurumu extends BildirimTercihleri {
  cihaz_abone: boolean;
  vapid_acik_anahtar: string | null;
}

const TABAN = '/api/bildirim';

export function bildirimTercihleriniGetir(signal?: AbortSignal) {
  return istek<BildirimDurumu>(`${TABAN}/tercihler`, { signal });
}

export function bildirimTercihleriniKaydet(veri: BildirimTercihleri) {
  return istek<BildirimDurumu>(`${TABAN}/tercihler`, { yontem: 'PUT', govde: veri });
}

export function cihazAboneliginiKaydet(abonelik: PushSubscription) {
  return istek<void>(`${TABAN}/abonelik`, { yontem: 'POST', govde: abonelik.toJSON() });
}

export function cihazAboneliginiSil() {
  return istek<void>(`${TABAN}/abonelik`, { yontem: 'DELETE' });
}

/**
 * Bu cihazda bildirimleri açar: izin ister, aboneliği alır ve sunucuya kaydeder.
 * İzin verilmezse `false` döner; abonelik kaydedildiyse `true` döner.
 */
export async function cihazBildiriminiAc(vapidAcikAnahtar: string): Promise<boolean> {
  const izin = await Notification.requestPermission();
  if (izin !== 'granted') return false;

  const kayit = await navigator.serviceWorker.ready;
  const anahtar = acikAnahtariCoz(vapidAcikAnahtar);
  let abonelik = await kayit.pushManager.getSubscription();
  const eskiAnahtar = abonelik?.options.applicationServerKey;
  if (abonelik && ((eskiAnahtar && !new Uint8Array(eskiAnahtar).every((bayt, i) => bayt === anahtar[i]))
      || (abonelik.expirationTime !== null && abonelik.expirationTime <= Date.now()))) {
    await abonelik.unsubscribe();
    abonelik = null;
  }
  abonelik ??= await kayit.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: anahtar });
  await cihazAboneliginiKaydet(abonelik);
  return true;
}

/** Bu cihazda bildirimleri kapatır: sunucu kaydını ve tarayıcı aboneliğini siler. */
export async function cihazBildiriminiKapat(): Promise<void> {
  await cihazAboneliginiSil();
  const kayit = 'serviceWorker' in navigator
    ? await navigator.serviceWorker.ready.catch(() => null)
    : null;
  const abonelik = await kayit?.pushManager.getSubscription().catch(() => null);
  await abonelik?.unsubscribe().catch(() => {});
}

export function acikAnahtariCoz(anahtar: string) {
  const base64 = anahtar.replace(/-/g, '+').replace(/_/g, '/');
  const ham = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(ham, (karakter) => karakter.charCodeAt(0));
}
