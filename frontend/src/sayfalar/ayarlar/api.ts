import { istek } from '../../api/istemci';

export interface YedekDurumu {
  durum: 'basarili' | 'hata' | 'bilinmiyor';
  son_basarili?: string | null;
  son_deneme?: string | null;
  uzak_hedef?: boolean;
}

export interface KurallarYaniti {
  metin: string;
  maddeler: string[];
}

export async function yedekDurumunuGetir(signal?: AbortSignal): Promise<YedekDurumu> {
  const veri = await istek<YedekDurumu | undefined>('/api/yedek/durum', { signal });
  if (!veri || typeof veri !== 'object' || !('durum' in veri)) {
    return { durum: 'bilinmiyor' };
  }
  return veri;
}

export async function kurallariGetir(signal?: AbortSignal): Promise<KurallarYaniti> {
  const veri = await istek<KurallarYaniti | undefined>('/api/kurallar', { signal });
  if (!veri || typeof veri !== 'object' || !Array.isArray(veri.maddeler)) {
    return { metin: '', maddeler: [] };
  }
  return veri;
}

export function kurallariKaydet(metin: string): Promise<KurallarYaniti> {
  return istek<KurallarYaniti>('/api/kurallar', {
    yontem: 'PUT',
    govde: { metin },
  });
}

function varsayilanDosyaAdi(): string {
  const bugun = new Date().toISOString().slice(0, 10);
  return `ikinci-beyin-${bugun}.zip`;
}

/**
 * Arşiv büyük olabileceği için tarayıcıya doğrudan indirtilir: dosya belleğe alınmaz,
 * telefonda da diske akar. Oturum çerezi aynı kökende kendiliğinden gider.
 */
export function hepsiniIndir(): string {
  const dosyaAdi = varsayilanDosyaAdi();
  const baglanti = document.createElement('a');
  baglanti.href = '/api/disa-aktar';
  baglanti.download = dosyaAdi;
  baglanti.style.display = 'none';
  document.body.appendChild(baglanti);
  baglanti.click();
  baglanti.remove();
  return dosyaAdi;
}

export interface GirisAnahtari {
  id: string;
  ad: string;
  olusturuldu: number;
  son_kullanim: number | null;
}

const ANAHTARLAR = '/api/giris/anahtarlar';
const ESLESTIRME_BAGLANTISI = '/api/giris/eslestirme-baglantisi';

export function girisAnahtarlariniGetir(signal?: AbortSignal) {
  return istek<GirisAnahtari[]>(ANAHTARLAR, { signal });
}

export function girisAnahtariniAdlandir(id: string, ad: string) {
  return istek<void>(`${ANAHTARLAR}/${encodeURIComponent(id)}`, {
    yontem: 'PATCH',
    govde: { ad },
  });
}

export function girisAnahtariniSil(id: string) {
  return istek<void>(`${ANAHTARLAR}/${encodeURIComponent(id)}`, { yontem: 'DELETE' });
}

export interface EslestirmeBaglantisi {
  baglanti: string;
  bitis: number;
}

export function eslestirmeBaglantisiOlustur(cihazAdi: string) {
  return istek<EslestirmeBaglantisi>(ESLESTIRME_BAGLANTISI, {
    yontem: 'POST',
    govde: { cihaz_adi: cihazAdi || null },
  });
}

export function eslestirmeBaglantisiniIptalEt(baglanti: string) {
  const kod = new URL(baglanti).hash.slice(1);
  return istek<void>(`${ESLESTIRME_BAGLANTISI}/iptal`, {
    yontem: 'POST',
    govde: { kod },
  });
}
