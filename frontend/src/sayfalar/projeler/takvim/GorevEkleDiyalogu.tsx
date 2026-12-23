import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  calismaBaslat,
  calismaDegistiBildir,
  etkinlikEkle,
  etkinlikGuncelle,
  etkinlikSil,
  gorevEkle,
  gorevGuncelle,
  gorevSil,
  hedefEkle,
  hedefGuncelle,
  hedefSil,
  takvimAyarlariniGetir,
  takvimiGetir,
  type EtkinlikDegisikligi,
  type EtkinlikGirdisi,
  type EtkinlikKapsami,
  type GorevDegisikligi,
  type GorevGirdisi,
  type HedefDegisikligi,
  type HedefGirdisi,
  type Proje,
  type TakvimAyarlari,
  type TakvimGorunumu,
  type TakvimOgeTuru,
} from '../../../api';
import { OgeDuzenleyici } from '../../takvim/OgeDuzenleyici';
import { bugun as bugunAl, gunEkle } from '../../takvim/tarih';
import { projeGorevleriDegistiBildir } from './useProjeGorevleri';

export interface GorevEkleDiyaloguOzellikleri {
  /** Önceden seçili proje; verilmezse kullanıcı seçer. */
  projeId?: string;
  /** Seçilebilecek projeler (arşivliler gösterilmez). */
  projeler: Proje[];
  onKapat: () => void;
}

function bosGorunum(bugunGun: string): TakvimGorunumu {
  return {
    baslangic: bugunGun,
    bitis: bugunGun,
    bugun: bugunGun,
    etkinlikler: [],
    gorevler: [],
    hedefler: [],
    kendiliginden: [],
    gunler: [],
    oneri_sayisi: 0,
    uyarilar: [],
  };
}

/** Takvim'in kendi düzenleyicisiyle görev ekler; ekleyince PROJE_GOREVLERI_OLAYI yayınlanır. */
export function GorevEkleDiyalogu({
  projeId,
  projeler,
  onKapat,
}: GorevEkleDiyaloguOzellikleri) {
  const bugunGun = bugunAl();
  const [veri, setVeri] = useState<TakvimGorunumu>(() => bosGorunum(bugunGun));
  const [ayarlar, setAyarlar] = useState<TakvimAyarlari | undefined>(undefined);

  useEffect(() => {
    let iptal = false;
    const bas = gunEkle(bugunGun, -7);
    const bit = gunEkle(bugunGun, 30);
    takvimiGetir(bas, bit)
      .then((yanit) => {
        if (iptal) return;
        if (
          yanit &&
          Array.isArray(yanit.gorevler) &&
          Array.isArray(yanit.etkinlikler) &&
          Array.isArray(yanit.hedefler)
        ) {
          setVeri(yanit);
        }
      })
      .catch(() => {
        // Düzenleyici boş görünümle de açılabilir; kayıt hatası düzenleyicide gösterilir.
      });
    takvimAyarlariniGetir()
      .then((yanit) => {
        if (iptal) return;
        if (yanit && typeof yanit === 'object' && 'etkinlik_hatirlat_dk' in yanit) {
          setAyarlar(yanit);
        }
      })
      .catch(() => {
        // Varsayılan hatırlatma ayarıyla devam edilir.
      });
    return () => {
      iptal = true;
    };
  }, [bugunGun]);

  const secim = useMemo(
    () => ({
      yeni: {
        tur: 'gorev' as const,
        ...(projeId ? { proje: projeId } : {}),
      },
    }),
    [projeId],
  );

  const aktifProjeler = useMemo(
    () => projeler.filter((proje) => !proje.arsivli || proje.id === projeId),
    [projeId, projeler],
  );

  const onGorevKaydet = useCallback(
    async (id: string | null, girdi: GorevGirdisi | GorevDegisikligi) => {
      if (id === null) {
        await gorevEkle(girdi as GorevGirdisi);
      } else {
        await gorevGuncelle(id, girdi as GorevDegisikligi);
      }
      projeGorevleriDegistiBildir();
    },
    [],
  );

  const onEtkinlikKaydet = useCallback(
    async (
      id: string | null,
      girdi: EtkinlikGirdisi | EtkinlikDegisikligi,
      kapsam?: EtkinlikKapsami,
    ) => {
      if (id === null) {
        await etkinlikEkle(girdi as EtkinlikGirdisi);
      } else {
        await etkinlikGuncelle(id, girdi as EtkinlikDegisikligi, kapsam);
      }
    },
    [],
  );

  const onHedefKaydet = useCallback(
    async (id: string | null, girdi: HedefGirdisi | HedefDegisikligi) => {
      if (id === null) {
        await hedefEkle(girdi as HedefGirdisi);
      } else {
        await hedefGuncelle(id, girdi as HedefDegisikligi);
      }
    },
    [],
  );

  const onSil = useCallback(
    async (tur: TakvimOgeTuru, id: string, kapsam?: EtkinlikKapsami) => {
      if (tur === 'gorev') {
        await gorevSil(id);
        projeGorevleriDegistiBildir();
      } else if (tur === 'etkinlik') {
        await etkinlikSil(id, kapsam);
      } else {
        await hedefSil(id);
      }
    },
    [],
  );

  const onCalismaBaslat = useCallback(async (gorevId: string) => {
    await calismaBaslat({ gorev_id: gorevId });
    calismaDegistiBildir();
  }, []);

  return (
    <OgeDuzenleyici
      secim={secim}
      veri={veri}
      projeler={aktifProjeler}
      ayarlar={ayarlar}
      onGorevKaydet={onGorevKaydet}
      onEtkinlikKaydet={onEtkinlikKaydet}
      onHedefKaydet={onHedefKaydet}
      onSil={onSil}
      onCalismaBaslat={onCalismaBaslat}
      onKapat={onKapat}
    />
  );
}
