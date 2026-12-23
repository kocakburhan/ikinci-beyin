import { istek } from '../../api/istemci';
import type {
  CevapKaydetYaniti,
  IsBaslatYaniti,
  SinavBaslatYaniti,
  SinavDetayi,
  SinavListesiYaniti,
  YeniDenemeIstegi,
  ZayifKonularYaniti,
} from './tipler';

export function sinavlariGetir(
  projeId: string,
  signal?: AbortSignal,
): Promise<SinavListesiYaniti> {
  return istek<SinavListesiYaniti>(
    `/api/sinavlar?proje_id=${encodeURIComponent(projeId)}`,
    { signal },
  );
}

export function sinavDetayGetir(
  projeId: string,
  dosya: string,
  signal?: AbortSignal,
): Promise<SinavDetayi> {
  return istek<SinavDetayi>(
    `/api/sinavlar/${encodeURIComponent(projeId)}/${encodeURIComponent(dosya)}`,
    { signal },
  );
}

export function yeniDenemeOlustur(govde: YeniDenemeIstegi): Promise<IsBaslatYaniti> {
  return istek<IsBaslatYaniti>('/api/sinavlar/deneme', {
    yontem: 'POST',
    govde,
  });
}

export function sinaviBaslat(
  projeId: string,
  dosya: string,
): Promise<SinavBaslatYaniti> {
  return istek<SinavBaslatYaniti>(
    `/api/sinavlar/${encodeURIComponent(projeId)}/${encodeURIComponent(dosya)}/baslat`,
    { yontem: 'POST', govde: {} },
  );
}

export function cevapTaslagiKaydet(
  projeId: string,
  dosya: string,
  soruNo: number,
  metin: string,
): Promise<CevapKaydetYaniti> {
  return istek<CevapKaydetYaniti>(
    `/api/sinavlar/${encodeURIComponent(projeId)}/${encodeURIComponent(dosya)}/cevaplar/${soruNo}`,
    { yontem: 'PUT', govde: { metin } },
  );
}

export function sinaviGonder(
  projeId: string,
  dosya: string,
): Promise<IsBaslatYaniti> {
  return istek<IsBaslatYaniti>(
    `/api/sinavlar/${encodeURIComponent(projeId)}/${encodeURIComponent(dosya)}/gonder`,
    { yontem: 'POST', govde: {} },
  );
}

export function eksikleriKartlaraCevir(
  projeId: string,
  dosya: string,
): Promise<IsBaslatYaniti> {
  return istek<IsBaslatYaniti>(
    `/api/sinavlar/${encodeURIComponent(projeId)}/${encodeURIComponent(dosya)}/kartlara-cevir`,
    { yontem: 'POST', govde: {} },
  );
}

export function zayifKonulariGetir(
  projeId?: string,
  signal?: AbortSignal,
): Promise<ZayifKonularYaniti> {
  const sorgu = projeId ? `?proje_id=${encodeURIComponent(projeId)}` : '';
  return istek<ZayifKonularYaniti>(`/api/zayif-konular${sorgu}`, { signal });
}
