import { tarihiBicimle } from '../projeler/projeYardimcilari';

/**
 * Unix saniye cinsinden zamanı sade Türkçe göreli zamana çevirir.
 */
export function goreliZaman(unixSaniye: number, simdi: Date = new Date()): string {
  if (!Number.isFinite(unixSaniye)) return '';
  const farkSn = Math.floor(simdi.getTime() / 1000 - unixSaniye);
  if (farkSn < 60) return 'Az önce';
  const farkDk = Math.floor(farkSn / 60);
  if (farkDk < 60) return `${farkDk} dk önce`;
  const farkSaat = Math.floor(farkDk / 60);
  if (farkSaat < 24) return `${farkSaat} saat önce`;
  const farkGun = Math.floor(farkSaat / 24);
  if (farkGun < 7) return `${farkGun} gün önce`;
  return tarihiBicimle(unixSaniye);
}
