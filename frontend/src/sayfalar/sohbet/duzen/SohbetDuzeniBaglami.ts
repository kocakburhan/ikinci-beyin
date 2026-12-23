import { createContext, useContext } from 'react';
import type { Sohbet } from '../../../api';
import type { SohbetListesiVerisi } from './useSohbetListesiVerisi';

export type ListeKapsami =
  | { tur: 'genel' }
  | { tur: 'proje'; projeId: string; projeAdi: string | null };

export interface SohbetDuzeniDegeri {
  /** Liste ile sohbet yan yana mı (geniş ekran). */
  yanYana: boolean;
  /** Liste şu an görünür mü (geniş ekranda sütun, dar ekranda geçici panel). */
  listeGorunur: boolean;
  listeyiDegistir: () => void;
  kapsamBildir: (kapsam: ListeKapsami) => void;
  sohbetGuncellendi: (sohbet: Sohbet) => void;
  listeyiYenile: () => void;
  liste: SohbetListesiVerisi;
}

export const SohbetDuzeniBaglami = createContext<SohbetDuzeniDegeri | null>(null);

/** Sohbet düzeni içinde değilse (ör. testlerde tek başına çizilen sayfa) null döner. */
export function useSohbetDuzeni(): SohbetDuzeniDegeri | null {
  return useContext(SohbetDuzeniBaglami);
}
