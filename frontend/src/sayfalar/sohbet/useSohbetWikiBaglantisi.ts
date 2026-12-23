import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { istek } from '../../api/istemci';
import { wikiVarSorgula } from '../ansiklopedi/api';
import { wikiYolundanAdrese } from '../ansiklopedi/yardimcilar';

interface ProjeDosyasi {
  yol: string;
  hedef: string;
}

function dosyaAdi(yol: string): string {
  return yol.split('/').pop() ?? yol;
}

/** `[[kimlik]]` bir proje dosyasının adıysa (uzantılı ya da `.md`'siz) o dosyanın açılış adresi. */
export function projeDosyasiAdresi(dosyalar: ProjeDosyasi[], kimlik: string): string | null {
  const aranan = kimlik.trim().toLocaleLowerCase('tr-TR');
  const eslesen =
    dosyalar.find((d) => dosyaAdi(d.yol).toLocaleLowerCase('tr-TR') === aranan) ??
    dosyalar.find((d) => dosyaAdi(d.yol).toLocaleLowerCase('tr-TR') === `${aranan}.md`) ??
    dosyalar.find((d) => d.yol.toLocaleLowerCase('tr-TR').replace(/\.md$/, '') === aranan);
  return eslesen?.hedef ?? null;
}

/**
 * Sohbet yanıtlarındaki `[[kimlik]]` bağlantıları: önce ansiklopedi sayfası, yoksa sohbetin
 * projesindeki not ya da belge açılır; ikisi de yoksa ansiklopedide aranır.
 */
export function useSohbetWikiBaglantisi(projeId: string | null | undefined) {
  const navigate = useNavigate();
  return useCallback(
    (kimlik: string) => {
      const aramaAdresi = `/ansiklopedi?q=${encodeURIComponent(kimlik)}`;
      void (async () => {
        try {
          const yol = (await wikiVarSorgula([kimlik]))[kimlik];
          const adres = yol ? wikiYolundanAdrese(yol) : null;
          if (adres) return void navigate(adres);
        } catch {
          // Ansiklopedi sorgusu düşerse proje dosyalarına bakılır.
        }
        if (projeId) {
          try {
            const liste = await istek<{ dosyalar: ProjeDosyasi[] }>(
              `/api/projeler/${encodeURIComponent(projeId)}/dosyalar`,
            );
            const adres = projeDosyasiAdresi(liste.dosyalar, kimlik);
            if (adres) {
              if (adres.startsWith('/api/')) window.location.assign(adres);
              else void navigate(adres);
              return;
            }
          } catch {
            // Liste alınamazsa aramaya düşülür.
          }
        }
        void navigate(aramaAdresi);
      })();
    },
    [navigate, projeId],
  );
}
