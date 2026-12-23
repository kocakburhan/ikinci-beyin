import type { Root } from 'mdast';
import type { ContainerDirective } from 'mdast-util-directive';
import { visit } from 'unist-util-visit';
import { bloguAyristirVeDogrula } from '../blokDogrulama';
import type { BlokKaydi, IslemeHatasi } from '../tipler';

export interface BlokToplayici {
  bloklar: BlokKaydi[];
  hatalar: IslemeHatasi[];
}

function hamGovdeyiCikar(kaynak: string, dugum: ContainerDirective): string {
  const baslangic = dugum.position?.start.offset;
  const bitis = dugum.position?.end.offset;
  if (baslangic === undefined || bitis === undefined) {
    return '';
  }

  const blokMetni = kaynak.slice(baslangic, bitis);
  const satirlar = blokMetni.split(/\r?\n/);
  if (satirlar.length <= 1) return '';

  // İlk satır :::ad{...} açılışıdır; son satır ::: kapanışıysa onu da çıkar.
  const sonSatir = satirlar[satirlar.length - 1];
  const sonSatirKapanisMi = /^\s*:{3,}\s*$/.test(sonSatir);
  const govdeSatirlari = sonSatirKapanisMi ? satirlar.slice(1, -1) : satirlar.slice(1);

  return govdeSatirlari.join('\n');
}

/**
 * :::ad{baslik="..."} ... ::: containerDirective düğümlerini yakalar,
 * ham gövdeyi YAML (veya :::html için ham HTML) olarak ayrıştırır, doğrular
 * ve özel ib-blok düğümüne dönüştürür.
 */
export function remarkBloklar(toplayici: BlokToplayici) {
  return (agac: Root, dosya: { value?: unknown }) => {
    const kaynak = String(dosya.value ?? '');
    let sayac = 0;

    visit(agac, 'containerDirective', (dugum: ContainerDirective) => {
      const kimlik = `blok-${++sayac}`;
      const tur = dugum.name;
      const nitelikler = dugum.attributes ?? {};
      const hamGovde = hamGovdeyiCikar(kaynak, dugum);
      const satir = dugum.position?.start.line;

      const kayit = bloguAyristirVeDogrula({
        kimlik,
        tur,
        nitelikler,
        hamGovde,
        satir,
      });

      toplayici.bloklar.push(kayit);
      if (!kayit.gecerli) {
        toplayici.hatalar.push({
          kaynak: 'blok',
          blokTuru: tur,
          mesaj: kayit.hata,
          satir,
        });
      }

      // İçeride remark-directive'in Markdown olarak ayrıştırdığı düğümleri temizle
      dugum.children = [];
      dugum.data = {
        ...(dugum.data ?? {}),
        hName: 'ib-blok',
        hProperties: {
          dataBlokKimlik: kimlik,
        },
      };
    });
  };
}
