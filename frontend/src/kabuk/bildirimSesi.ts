const DEPO_ANAHTARI = 'beyin-bildirim-sesi';
export const BILDIRIM_SESI_YOLU = '/sesler/hatirlatma.ogg';

/** Uygulama içi bildirim sesinin açık olup olmadığını döner (varsayılan: açık). */
export function bildirimSesiAcikMi(): boolean {
  try {
    const deger = localStorage.getItem(DEPO_ANAHTARI);
    return deger !== 'kapali' && deger !== 'false' && deger !== '0';
  } catch {
    return true;
  }
}

/** Uygulama içi bildirim sesini açar veya kapatır. */
export function bildirimSesiniAyarla(acik: boolean): void {
  try {
    localStorage.setItem(DEPO_ANAHTARI, acik ? 'acik' : 'kapali');
  } catch {
    // Depolama erişimi yoksa sessizce geç.
  }
}

/** Hatırlatma sesini %70 ses düzeyinde çalar; tarayıcı engellerse sessizce geçer. */
export function bildirimSesiCal(): void {
  try {
    if (typeof Audio === 'undefined') return;
    const ses = new Audio(BILDIRIM_SESI_YOLU);
    ses.volume = 0.7;
    void ses.play()?.catch(() => {});
  } catch {
    // Oynatma reddedilirse sessizce geç.
  }
}
