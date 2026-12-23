import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import { istek } from './istemci';
import type { AktifOturum, GirisYaniti, OturumCihazi } from './tipler';

export function oturumuGetir(signal?: AbortSignal): Promise<OturumCihazi> {
  return istek<OturumCihazi>('/api/oturum', { signal, yetkisizBildir: false });
}

export function oturumlariGetir(): Promise<AktifOturum[]> {
  return istek<AktifOturum[]>('/api/oturumlar');
}

export function oturumuIptalEt(id: number): Promise<void> {
  return istek<void>(`/api/oturumlar/${id}`, { yontem: 'DELETE' });
}

export function cikisYap(): Promise<void> {
  return istek<void>('/api/cikis', { yontem: 'POST' });
}

export function eslestir(kod: string, cihazAdi?: string | null): Promise<GirisYaniti> {
  return istek<GirisYaniti>('/api/giris/eslestir', {
    yontem: 'POST',
    govde: cihazAdi ? { kod, cihaz_adi: cihazAdi } : { kod },
    yetkisizBildir: false,
  });
}

export function sifreyleGir(sifre: string, cihazAdi: string): Promise<GirisYaniti> {
  return istek<GirisYaniti>('/api/giris/sifre', {
    yontem: 'POST',
    govde: { sifre, cihaz_adi: cihazAdi },
    yetkisizBildir: false,
  });
}

export function yedekSifreAyarla(sifre: string): Promise<void> {
  return istek<void>('/api/giris/yedek-sifre', {
    yontem: 'PUT',
    govde: { sifre },
  });
}

export function yedekSifreKaldir(): Promise<void> {
  return istek<void>('/api/giris/yedek-sifre', {
    yontem: 'DELETE',
  });
}

export function passkeyKayitBaslat(): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return istek<PublicKeyCredentialCreationOptionsJSON>('/api/giris/passkey/kayit/baslat', {
    yontem: 'POST',
  });
}

export function passkeyKayitBitir(credential: RegistrationResponseJSON): Promise<void> {
  return istek<void>('/api/giris/passkey/kayit/bitir', {
    yontem: 'POST',
    govde: { credential },
  });
}

export function passkeyGirisBaslat(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return istek<PublicKeyCredentialRequestOptionsJSON>('/api/giris/passkey/baslat', {
    yontem: 'POST',
    yetkisizBildir: false,
  });
}

export function passkeyGirisBitir(
  credential: AuthenticationResponseJSON,
  cihazAdi: string,
): Promise<GirisYaniti> {
  return istek<GirisYaniti>('/api/giris/passkey/bitir', {
    yontem: 'POST',
    govde: { credential, cihaz_adi: cihazAdi },
    yetkisizBildir: false,
  });
}
