import type { ArkaPlanCalistiran, ArkaPlanIsKarti } from '../../api';

export type RozetTonu = 'opencode' | 'codex' | 'uygulama' | 'bilinmiyor';

export interface CalistiranEtiketi {
  metin: string;
  ton: RozetTonu;
  tahmini: boolean;
}

export interface IsAdGrubu {
  ad: string;
  adet: number;
}

const DUSUNME_DUZEYI_ETIKETLERI: Record<string, string> = {
  minimal: 'en düşük',
  low: 'düşük',
  medium: 'orta',
  high: 'yüksek',
  xhigh: 'çok yüksek',
  max: 'en yüksek',
};

/**
 * Sunucudan gelen düşünme düzeyi kodunu Türkçe etikete çevirir.
 * Bilinmeyen veya boş değerler için null döner.
 */
export function dusunmeDuzeyiMetni(effort: string | null | undefined): string | null {
  if (!effort) return null;
  return DUSUNME_DUZEYI_ETIKETLERI[effort] ?? null;
}

/**
 * Bağlantı adına göre rozet tonunu belirler.
 */
export function baglantiTonu(baglanti: string | null | undefined): RozetTonu {
  if (baglanti === 'opencode') return 'opencode';
  if (baglanti === 'codex') return 'codex';
  return 'bilinmiyor';
}

/**
 * Bağlantı, model ve düşünme düzeyini tek okunaklı satırda birleştirir.
 * Ör: "OpenCode · Muse Ember 1.1 · en yüksek düşünme"
 */
export function calistiranMetni(calistiran: ArkaPlanCalistiran): string {
  const parcalar: string[] = [];
  if (calistiran.baglanti_adi) {
    parcalar.push(calistiran.baglanti_adi);
  }
  if (calistiran.model_adi) {
    parcalar.push(calistiran.model_adi);
  }
  const dusunme = dusunmeDuzeyiMetni(calistiran.effort);
  if (dusunme) {
    parcalar.push(`${dusunme} düşünme`);
  }
  return parcalar.join(' · ') || 'Bilinmiyor';
}

/**
 * Bir iş kartı için "kim yapıyor / kim yapacak / kim yaptı" rozet bilgisini üretir.
 */
export function isCalistiranBilgisi(
  is: Pick<ArkaPlanIsKarti, 'calistiran' | 'yapay_zeka' | 'durum'>,
  varsayilanArkaPlan: ArkaPlanCalistiran,
): CalistiranEtiketi {
  if (is.calistiran) {
    return {
      metin: calistiranMetni(is.calistiran),
      ton: baglantiTonu(is.calistiran.baglanti),
      tahmini: false,
    };
  }

  if (!is.yapay_zeka) {
    return {
      metin: 'Uygulama',
      ton: 'uygulama',
      tahmini: false,
    };
  }

  // Çalışan iş bağlantıyı kurana kadar kim yaptığı henüz yazılmamış olur; arka plan seçimini göster.
  if (is.durum === 'bekliyor' || is.durum === 'calisiyor') {
    const hedef = calistiranMetni(varsayilanArkaPlan);
    return {
      metin: is.durum === 'bekliyor' ? `${hedef} tarafından yapılacak` : hedef,
      ton: baglantiTonu(varsayilanArkaPlan.baglanti),
      tahmini: true,
    };
  }

  return {
    metin: 'Bilinmiyor',
    ton: 'bilinmiyor',
    tahmini: false,
  };
}

/**
 * Saniye cinsinden süreyi okunaklı Türkçe biçime çevirir.
 * Ör: "25 sn", "42 dk", "1 sa 15 dk", "2 gün"
 */
export function sureBicimle(saniye: number): string {
  if (!Number.isFinite(saniye) || saniye < 0) return '';
  const yuvarlak = Math.floor(saniye);

  if (yuvarlak < 60) {
    return `${Math.max(1, yuvarlak)} sn`;
  }

  if (yuvarlak < 3600) {
    return `${Math.floor(yuvarlak / 60)} dk`;
  }

  if (yuvarlak < 86_400) {
    const saat = Math.floor(yuvarlak / 3600);
    const dk = Math.floor((yuvarlak % 3600) / 60);
    return dk > 0 ? `${saat} sa ${dk} dk` : `${saat} sa`;
  }

  const gun = Math.floor(yuvarlak / 86_400);
  const saat = Math.floor((yuvarlak % 86_400) / 3600);
  return saat > 0 ? `${gun} gün ${saat} sa` : `${gun} gün`;
}

/**
 * Çalışan bir işin ne zamandır sürdüğünü hesaplar.
 */
export function gecenSureMetni(basladi: number | null, simdi: number): string | null {
  if (typeof basladi !== 'number' || !Number.isFinite(basladi)) return null;
  return sureBicimle(Math.max(0, simdi - basladi));
}

/**
 * Tamamlanan bir işin ne kadar sürdüğünü hesaplar (bitti - basladi).
 */
export function tamamlanmaSuresiMetni(basladi: number | null, bitti: number | null): string | null {
  if (
    typeof basladi !== 'number' ||
    !Number.isFinite(basladi) ||
    typeof bitti !== 'number' ||
    !Number.isFinite(bitti) ||
    bitti < basladi
  ) {
    return null;
  }
  return sureBicimle(bitti - basladi);
}

/**
 * Geçmiş bir unix zamanını sunucu zamanına göre göreli metne çevirir.
 * Ör: "az önce", "12 dk önce", "3 sa önce", "2 gün önce"
 */
export function goreliZamanMetni(zaman: number | null, simdi: number): string | null {
  if (typeof zaman !== 'number' || !Number.isFinite(zaman)) return null;
  const fark = Math.max(0, simdi - zaman);

  if (fark < 45) return 'az önce';
  if (fark < 3600) return `${Math.max(1, Math.round(fark / 60))} dk önce`;
  if (fark < 86_400) return `${Math.max(1, Math.round(fark / 3600))} sa önce`;
  if (fark < 7 * 86_400) return `${Math.max(1, Math.round(fark / 86_400))} gün önce`;

  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
  }).format(new Date(zaman * 1000));
}

function sayiBulunmaEki(n: number): string {
  if (n === 0) return "'da";
  if (n === 10 || n === 30) return "'da";
  if (n === 20 || n === 50) return "'de";
  if (n === 40) return "'ta";
  switch (n % 10) {
    case 1:
    case 2:
    case 7:
    case 8:
      return "'de";
    case 3:
    case 4:
    case 5:
      return "'te";
    case 6:
    case 9:
    default:
      return "'da";
  }
}

function ayniGunMu(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Gelecekteki bir zamanı saat (+ gerekirse tarih) ve Türkçe bulunma ekiyle biçimler.
 * Ör: "18:30'da", "15 Aralık 09:15'te"
 */
export function gelecekSaatEkle(unixSaniye: number, simdi: number): string {
  const hedef = new Date(unixSaniye * 1000);
  const referans = new Date(simdi * 1000);
  const saat = new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(hedef);

  const ek = sayiBulunmaEki(hedef.getMinutes() === 0 ? hedef.getHours() : hedef.getMinutes());

  if (ayniGunMu(hedef, referans)) {
    return `${saat}${ek}`;
  }

  const tarih = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
  }).format(hedef);
  return `${tarih} ${saat}${ek}`;
}

/**
 * Kota bekleyen veya ertelenmiş işler için kullanıcı dostu açıklama üretir.
 */
export function beklemeAciklamasi(
  is: Pick<ArkaPlanIsKarti, 'kota_bekliyor' | 'ertelendi' | 'sonraki_deneme'>,
  simdi: number,
): string | null {
  const gelecekZaman =
    typeof is.sonraki_deneme === 'number' &&
    Number.isFinite(is.sonraki_deneme) &&
    is.sonraki_deneme > simdi
      ? gelecekSaatEkle(is.sonraki_deneme, simdi)
      : null;

  if (is.kota_bekliyor) {
    return gelecekZaman
      ? `Kullanım sınırı bekleniyor · ${gelecekZaman} sürecek`
      : 'Kullanım sınırı bekleniyor';
  }

  if (is.ertelendi) {
    return gelecekZaman
      ? `Ertelendi · ${gelecekZaman} yeniden denenecek`
      : 'Yeniden deneme bekleniyor';
  }

  return null;
}

/**
 * Sıradaki işleri iş adına göre gruplar ve adete göre azalan sıralar.
 */
export function siradakiAdGruplari(siradaki: ReadonlyArray<Pick<ArkaPlanIsKarti, 'ad'>>): IsAdGrubu[] {
  const sayac = new Map<string, number>();
  for (const is of siradaki) {
    sayac.set(is.ad, (sayac.get(is.ad) ?? 0) + 1);
  }
  return Array.from(sayac.entries())
    .map(([ad, adet]) => ({ ad, adet }))
    .sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'));
}

/**
 * İlerleme değerini 0-100 tam sayı aralığına sınırlar.
 */
export function ilerlemeSinirla(deger: number): number {
  if (!Number.isFinite(deger)) return 0;
  return Math.max(0, Math.min(100, Math.round(deger)));
}
