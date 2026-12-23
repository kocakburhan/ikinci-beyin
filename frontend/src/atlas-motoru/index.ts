import type { AtlasMotoru, MotorOlayi, MotorOlusturucu } from './arayuz';

type Motor = Omit<AtlasMotoru, 'dinle'>;

export type * from './arayuz';

// P6 eşzamanlı bir nesne bekliyor. Modül yüklenirken ilk kadraj ve seçim
// dahil tüm çağrıları geliş sırasıyla sakla, kapanmış ekranı tekrar kurma.
export const atlasMotoruOlustur: MotorOlusturucu = (secenekler) => {
  const dinleyiciler = new Set<(olay: MotorOlayi) => void>();
  const bildir = (olay: MotorOlayi) => dinleyiciler.forEach((d) => d(olay));
  const bekleyen: ((m: Motor) => void)[] = [];
  let motor: Motor | undefined;
  let kapali = false;
  function uygula(is: (m: Motor) => void) {
    if (kapali) return;
    if (motor) is(motor);
    else bekleyen.push(is);
  }
  import('./motor')
    .then(({ kur }) => {
      if (kapali) return;
      motor = kur(secenekler, bildir);
      for (const is of bekleyen) is(motor);
      bekleyen.length = 0;
    })
    .catch(() => {
      kapat();
      bildir({ tur: 'hata', mesaj: 'Harita başlatılamadı. Sayfayı yeniden açmayı deneyin.' });
    });
  function kapat() {
    kapali = true;
    bekleyen.length = 0;
    motor?.yokEt();
    motor = undefined;
  }
  return {
    kayitlariAyarla: (a) => uygula((m) => m.kayitlariAyarla(a)),
    yilAyarla: (a, b) => uygula((m) => m.yilAyarla(a, b)),
    secimAyarla: (a) => uygula((m) => m.secimAyarla(a)),
    kadrajaGit: (a, b) => uygula((m) => m.kadrajaGit(a, b)),
    kaydaOdaklan: (a, b) => uygula((m) => m.kaydaOdaklan(a, b)),
    katmanlariAyarla: (a) => uygula((m) => m.katmanlariAyarla(a)),
    temaAyarla: (a) => uygula((m) => m.temaAyarla(a)),
    karsilastir: (a) => uygula((m) => m.karsilastir(a)),
    izSur: (a) => uygula((m) => m.izSur(a)),
    mercek: (a) => uygula((m) => m.mercek(a)),
    okuyucuVerisi: (a) => uygula((m) => m.okuyucuVerisi(a)),
    dinle(d) {
      dinleyiciler.add(d);
      return () => dinleyiciler.delete(d);
    },
    yokEt() {
      dinleyiciler.clear();
      kapat();
    },
  };
};
