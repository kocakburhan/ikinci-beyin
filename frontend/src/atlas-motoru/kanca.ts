import type { Map as Harita } from 'maplibre-gl';
import type { AtlasMotoru, MotorSecenekleri } from './arayuz';
import type { Sahne } from './veri';

export interface Gecis {
  onceki: HTMLCanvasElement;
  eskiYil: number;
  yeniYil: number;
  sinyal: AbortSignal;
}
export interface Etkiler extends Partial<Pick<AtlasMotoru, 'izSur' | 'mercek' | 'kadrajaGit' | 'yokEt'>> {
  suluboya?: (gecis: Gecis) => Promise<void>;
}
export type EtkiKur = (harita: Harita, secenek: MotorSecenekleri, sahne: () => Readonly<Sahne>) => Etkiler;

// P7, etkiler/index.ts içinden "etkileriKur" dışa açınca kendiliğinden bağlanır.
export const etkileriKur = Object.values(
  import.meta.glob<{ etkileriKur: EtkiKur }>('./etkiler/index.ts', { eager: true }),
)[0]?.etkileriKur;
