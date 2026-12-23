import { useMemo } from 'react';
import { YanSohbetPaneli, type HazirSohbetCipi } from '../sohbet/YanSohbetPaneli';
import type { HaritaSohbetPaneliOzellikleri } from './tipler';

interface HaritaHazirOneri extends HazirSohbetCipi {
  projeTuru?: 'ders' | 'yazim';
}

const HAZIR_ONERILER: readonly HaritaHazirOneri[] = [
  {
    etiket: 'Eksikleri sor',
    metin: 'Haritama bak; eksik gördüğün yerleri bana soru olarak sor, henüz bir şey ekleme.',
  },
  {
    etiket: 'Taslak öner',
    metin: 'Bu konu için ilk ana dalları öneri olarak ekler misin?',
  },
  {
    etiket: 'Kart hazırla',
    metin: 'Bu haritadaki onaylı kutulardan tekrar kartları hazırla.',
    projeTuru: 'ders',
  },
  {
    etiket: 'Bölüm planına çevir',
    metin: 'Bu haritayı bölüm planına çevirmeyi öner; onayımdan önce yazma.',
    projeTuru: 'yazim',
  },
];

export function HaritaSohbetPaneli({
  sohbetId,
  projeTuru,
  onTurDurumu,
}: HaritaSohbetPaneliOzellikleri) {
  const cipler = useMemo(
    () => HAZIR_ONERILER.filter((o) => !o.projeTuru || o.projeTuru === projeTuru),
    [projeTuru],
  );

  return (
    <YanSohbetPaneli
      sohbetId={sohbetId}
      cipler={cipler}
      onTurDurumu={onTurDurumu}
      bosBaslik="Birlikte harita kuralım"
      bosMetin="Aşağıdaki hazır önerilerden birine dokunabilir ya da kendi sorunu yazabilirsin."
      etiket="Harita sohbeti"
    />
  );
}
