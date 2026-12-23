import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ApiHatasi,
  modelleriGetir,
  sohbetiGetir,
  sohbetiGuncelle,
  type ModelListesi,
  type Sohbet,
} from '../../api';
import { ModelDegisimDiyalogu } from './ModelDegisimDiyalogu';
import { ModelSecici } from './ModelSecici';
import { etkinModelBilgisi, uyumluEffortSec, type SeciciBaglanti } from './sohbetYardimcilari';

interface BekleyenDegisim {
  tur: 'model' | 'baglanti';
  harness: SeciciBaglanti;
  model: string;
  effort: string | null;
}

/**
 * Yan panellerdeki (harita, yan sohbet) sohbetin model seçimi.
 * Sohbet ekranındaki seçicinin aynısını gösterir; sohbetin ortasında model
 * değişimi aynı uyarı diyaloğuyla onaylanır.
 */
export function useSohbetModelSecimi(
  sohbetId: number,
  mesajVar: boolean,
): { araclar: ReactNode; hata: ReactNode; diyalog: ReactNode } {
  const [sohbet, setSohbet] = useState<Sohbet | null>(null);
  const [modelListesi, setModelListesi] = useState<ModelListesi | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [bekleyen, setBekleyen] = useState<BekleyenDegisim | null>(null);
  const [diyalogHata, setDiyalogHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    setSohbet(null);
    void sohbetiGetir(sohbetId)
      .then((s) => {
        if (!iptal) setSohbet(s);
      })
      .catch(() => {});
    void modelleriGetir()
      .then((l) => {
        if (!iptal) setModelListesi(l);
      })
      .catch(() => {});
    return () => {
      iptal = true;
    };
  }, [sohbetId]);

  const kaydet = useCallback(
    async (govde: { harness?: SeciciBaglanti; model: string; effort: string | null }) => {
      setKaydediliyor(true);
      setHata(null);
      try {
        setSohbet(await sohbetiGuncelle(sohbetId, govde));
        return true;
      } catch (err) {
        setHata(err instanceof ApiHatasi ? err.mesaj : 'Model ayarı kaydedilemedi.');
        return false;
      } finally {
        setKaydediliyor(false);
      }
    },
    [sohbetId],
  );

  if (!sohbet || !modelListesi) {
    return { araclar: null, hata: null, diyalog: null };
  }
  const etkin = etkinModelBilgisi(sohbet, modelListesi);
  const gorunur =
    (modelListesi.modeller.length > 0 || (modelListesi.opencode?.modeller.length ?? 0) > 0) &&
    Boolean(etkin.modelAdi);

  function modelSecildi(yeniHarness: SeciciBaglanti, yeniModelId: string) {
    if (!modelListesi) return;
    const ayniHarness = yeniHarness === etkin.harness;
    if (ayniHarness && yeniModelId === etkin.modelId) return;
    const yeniModel =
      yeniHarness === 'opencode'
        ? modelListesi.opencode?.modeller.find((m) => m.id === yeniModelId)
        : modelListesi.modeller.find((m) => m.id === yeniModelId);
    if (!yeniModel) return;
    const varsayilanEffort =
      yeniHarness === 'opencode'
        ? (modelListesi.opencode?.varsayilan.effort ?? null)
        : modelListesi.varsayilan.effort;
    const effort = uyumluEffortSec(yeniModel, ayniHarness ? etkin.effort : null, varsayilanEffort);
    const degisim: BekleyenDegisim = {
      tur: ayniHarness ? 'model' : 'baglanti',
      harness: yeniHarness,
      model: yeniModelId,
      effort,
    };
    if (mesajVar) {
      setDiyalogHata(null);
      setBekleyen(degisim);
      return;
    }
    void kaydet(govdeOlustur(degisim));
  }

  function effortSecildi(yeniEffort: string) {
    if (!etkin.modelId || yeniEffort === etkin.effort) return;
    void kaydet({ model: etkin.modelId, effort: yeniEffort });
  }

  async function degisimiOnayla() {
    if (!bekleyen) return;
    setDiyalogHata(null);
    if (await kaydet(govdeOlustur(bekleyen))) {
      setBekleyen(null);
    } else {
      setDiyalogHata('Model değiştirilemedi.');
    }
  }

  return {
    araclar: gorunur ? (
      <ModelSecici
        modelListesi={modelListesi}
        seciliHarness={etkin.harness}
        seciliModelId={etkin.modelId}
        seciliModelAdi={etkin.modelAdi}
        seciliEffort={etkin.effort}
        kaydediliyor={kaydediliyor}
        onModelSec={modelSecildi}
        onEffortSec={effortSecildi}
      />
    ) : null,
    hata:
      hata && !bekleyen ? (
        <p role="alert" className="m-0 pt-1.5 text-[12px] font-medium text-hata">
          {hata}
        </p>
      ) : null,
    diyalog: (
      <ModelDegisimDiyalogu
        acik={bekleyen !== null}
        tur={bekleyen?.tur ?? 'model'}
        hedefHarness={bekleyen?.harness ?? 'codex'}
        islemSuruyor={kaydediliyor}
        hata={diyalogHata}
        onYineDeDegistir={() => void degisimiOnayla()}
        onVazgec={() => {
          setBekleyen(null);
          setDiyalogHata(null);
        }}
      />
    ),
  };
}

function govdeOlustur(d: BekleyenDegisim) {
  return d.tur === 'baglanti'
    ? { harness: d.harness, model: d.model, effort: d.effort }
    : { model: d.model, effort: d.effort };
}
