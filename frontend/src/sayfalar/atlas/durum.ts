import type { KatmanGorunurlugu } from '../../atlas-motoru/arayuz';
import {
  sorguYiliniCoz,
  VARSAYILAN_YIL,
  yilSinirla,
  type ZamanOlcegi,
} from './yardimcilar';

export type AtlasPaneli =
  | null
  | 'dizin'
  | 'arama'
  | 'karsilastir'
  | 'iz-sur'
  | 'katmanlar'
  | 'yil-sec';

export interface AtlasDurumu {
  yil: number;
  olcek: ZamanOlcegi;
  seciliKayitId: string | null;
  vurgulananDonemId: string | null;
  acikPanel: AtlasPaneli;
  aktifAnlatiId: string | null;
  katmanlar: KatmanGorunurlugu;
}

export const VARSAYILAN_KATMANLAR: KatmanGorunurlugu = {
  siyasi: true,
  kabartma: true,
  sehirler: true,
  baglantilar: true,
  guzergahlar: true,
  olay: true,
  kisi: true,
  kurum: true,
  yer: true,
};

export interface UrlAtlasParametreleri {
  yil: number | null;
  odak: string | null;
  anlati: string | null;
}

export function urlParametreleriniOku(params: URLSearchParams): UrlAtlasParametreleri {
  const yil = sorguYiliniCoz(params.get('yil'));
  const odakHam = params.get('odak')?.trim() ?? '';
  const anlatiHam = params.get('anlati')?.trim() ?? '';
  return {
    yil,
    odak: odakHam || null,
    anlati: anlatiHam || null,
  };
}

export function derinBaglantiVarMi(url: UrlAtlasParametreleri): boolean {
  return url.yil !== null || url.odak !== null || url.anlati !== null;
}

export function durumdanUrlParametreleri(
  durum: AtlasDurumu,
  mevcut?: URLSearchParams,
): URLSearchParams {
  const yeni = new URLSearchParams(mevcut ?? '');
  yeni.set('yil', String(durum.yil));

  if (durum.seciliKayitId) {
    yeni.set('odak', durum.seciliKayitId);
  } else {
    yeni.delete('odak');
  }

  if (durum.aktifAnlatiId) {
    yeni.set('anlati', durum.aktifAnlatiId);
  } else {
    yeni.delete('anlati');
  }

  return yeni;
}

export function baslangicDurumuOlustur(url?: UrlAtlasParametreleri): AtlasDurumu {
  const anlati = url?.anlati ?? null;
  return {
    yil: url?.yil !== null && url?.yil !== undefined ? yilSinirla(url.yil) : VARSAYILAN_YIL,
    olcek: 'yil',
    seciliKayitId: url?.odak ?? null,
    vurgulananDonemId: null,
    acikPanel: anlati ? 'iz-sur' : null,
    aktifAnlatiId: anlati,
    katmanlar: { ...VARSAYILAN_KATMANLAR },
  };
}

export type AtlasEylemi =
  | { tur: 'YIL_AYARLA'; yil: number }
  | { tur: 'OLCEK_AYARLA'; olcek: ZamanOlcegi }
  | { tur: 'KAYIT_SEC'; id: string | null; yil?: number | null }
  | { tur: 'DONEM_VURGULA'; id: string | null }
  | { tur: 'PANEL_AC'; panel: AtlasPaneli }
  | { tur: 'PANEL_DEGISTIR'; panel: Exclude<AtlasPaneli, null> }
  | { tur: 'ANLATI_SEC'; id: string | null }
  | { tur: 'KATMAN_DEGISTIR'; katman: keyof KatmanGorunurlugu; gorunur?: boolean }
  | { tur: 'KATMANLARI_AYARLA'; katmanlar: Partial<KatmanGorunurlugu> }
  | { tur: 'URL_ESITLE'; url: UrlAtlasParametreleri };

export function atlasReducer(durum: AtlasDurumu, eylem: AtlasEylemi): AtlasDurumu {
  switch (eylem.tur) {
    case 'YIL_AYARLA': {
      const yeniYil = yilSinirla(eylem.yil);
      if (yeniYil === durum.yil) return durum;
      return { ...durum, yil: yeniYil };
    }

    case 'OLCEK_AYARLA': {
      if (eylem.olcek === durum.olcek) return durum;
      return { ...durum, olcek: eylem.olcek };
    }

    case 'KAYIT_SEC': {
      const yeniYil =
        eylem.yil !== null && eylem.yil !== undefined ? yilSinirla(eylem.yil) : durum.yil;
      return {
        ...durum,
        seciliKayitId: eylem.id,
        yil: yeniYil,
        acikPanel: eylem.id && durum.acikPanel === 'karsilastir' ? null : durum.acikPanel,
      };
    }

    case 'DONEM_VURGULA': {
      if (eylem.id === durum.vurgulananDonemId) return durum;
      return { ...durum, vurgulananDonemId: eylem.id };
    }

    case 'PANEL_AC': {
      if (eylem.panel === durum.acikPanel) return durum;
      return {
        ...durum,
        acikPanel: eylem.panel,
        aktifAnlatiId: eylem.panel !== 'iz-sur' ? null : durum.aktifAnlatiId,
        seciliKayitId: eylem.panel === 'karsilastir' ? null : durum.seciliKayitId,
      };
    }

    case 'PANEL_DEGISTIR': {
      const sonraki: AtlasPaneli = durum.acikPanel === eylem.panel ? null : eylem.panel;
      return {
        ...durum,
        acikPanel: sonraki,
        aktifAnlatiId: sonraki !== 'iz-sur' ? null : durum.aktifAnlatiId,
        seciliKayitId: sonraki === 'karsilastir' ? null : durum.seciliKayitId,
      };
    }

    case 'ANLATI_SEC': {
      return {
        ...durum,
        aktifAnlatiId: eylem.id,
        acikPanel: eylem.id ? 'iz-sur' : durum.acikPanel === 'iz-sur' ? null : durum.acikPanel,
      };
    }

    case 'KATMAN_DEGISTIR': {
      const mevcut = durum.katmanlar[eylem.katman];
      const yeniDeger = eylem.gorunur ?? !mevcut;
      if (yeniDeger === mevcut) return durum;
      return {
        ...durum,
        katmanlar: {
          ...durum.katmanlar,
          [eylem.katman]: yeniDeger,
        },
      };
    }

    case 'KATMANLARI_AYARLA': {
      return {
        ...durum,
        katmanlar: {
          ...durum.katmanlar,
          ...eylem.katmanlar,
        },
      };
    }

    case 'URL_ESITLE': {
      const yeniYil = eylem.url.yil !== null ? yilSinirla(eylem.url.yil) : durum.yil;
      return {
        ...durum,
        yil: yeniYil,
        seciliKayitId: eylem.url.odak,
        aktifAnlatiId: eylem.url.anlati,
        acikPanel: eylem.url.anlati
          ? 'iz-sur'
          : durum.acikPanel === 'iz-sur'
            ? null
            : durum.acikPanel,
      };
    }
  }
}
