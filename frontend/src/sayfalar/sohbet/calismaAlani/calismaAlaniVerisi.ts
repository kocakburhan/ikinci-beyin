import type { Element } from 'hast';
import { visit } from 'unist-util-visit';
import type { DegisiklikKartiVerisi, Mesaj, SohbetGorseli } from '../../../api';
import { isleVeAgacUret } from '../../../okuyucu/isle';
import {
  mesajDegisiklikKarti,
  mesajEkleriniAyir,
} from '../sohbetYardimcilari';

export interface CalismaAlaniVerisi {
  kaynaklar: Array<{
    citekey: string;
    konum: string | null;
    mesajIdleri: number[];
  }>;
  ekler: Array<{ baslik: string; citekey: string | null; mesajId: number }>;
  gorseller: Array<{ gorsel: SohbetGorseli; mesajId: number }>;
  degisiklikler: Array<{ kart: DegisiklikKartiVerisi; mesajId: number }>;
}

interface BulunanAtif {
  citekey: string;
  konum: string | null;
}

/**
 * Asistan metnindeki atıfları mevcut Markdown işleme hattından geçirip
 * ağaçtaki `ib-atif` öğelerinden toplar. Kod bloklarını hat kendisi atlar.
 */
function metindekiAtiflariBul(metin: string): BulunanAtif[] {
  if (!metin.includes('[@')) return [];

  const { hast } = isleVeAgacUret(metin);
  const atiflar: BulunanAtif[] = [];

  visit(hast, 'element', (dugum: Element) => {
    if (dugum.tagName !== 'ib-atif') return;
    const hamCitekey = dugum.properties?.dataCitekey;
    if (typeof hamCitekey !== 'string' || !hamCitekey.trim()) return;

    const hamKonum = dugum.properties?.dataKonum;
    const konum =
      typeof hamKonum === 'string' && hamKonum.trim() ? hamKonum.trim() : null;

    atiflar.push({ citekey: hamCitekey.trim(), konum });
  });

  return atiflar;
}

/**
 * Açık sohbetin yüklü mesajlarından çalışma alanı verisini türetir:
 * kaynaklar (asistan atıfları + kullanıcı eklerindeki citekey'ler, tekilleştirilmiş),
 * kullanıcı ekleri, görseller ve değişiklik kartları.
 */
export function calismaAlaniTuret(mesajlar: Mesaj[]): CalismaAlaniVerisi {
  const kaynakHaritasi = new Map<
    string,
    { citekey: string; konum: string | null; mesajIdleri: number[] }
  >();
  const ekler: CalismaAlaniVerisi['ekler'] = [];
  const gorseller: CalismaAlaniVerisi['gorseller'] = [];
  const degisiklikler: CalismaAlaniVerisi['degisiklikler'] = [];

  function kaynakEkle(citekey: string, konum: string | null, mesajId: number) {
    const mevcut = kaynakHaritasi.get(citekey);
    if (!mevcut) {
      kaynakHaritasi.set(citekey, {
        citekey,
        konum,
        mesajIdleri: [mesajId],
      });
      return;
    }
    if (mevcut.konum === null && konum !== null) {
      mevcut.konum = konum;
    }
    if (!mevcut.mesajIdleri.includes(mesajId)) {
      mevcut.mesajIdleri.push(mesajId);
    }
  }

  for (const mesaj of mesajlar) {
    if (mesaj.rol === 'asistan') {
      for (const atif of metindekiAtiflariBul(mesaj.icerik)) {
        kaynakEkle(atif.citekey, atif.konum, mesaj.id);
      }
    } else if (mesaj.rol === 'kullanici') {
      const { ekler: mesajEkleri } = mesajEkleriniAyir(mesaj.icerik);
      for (const ek of mesajEkleri) {
        ekler.push({
          baslik: ek.baslik,
          citekey: ek.citekey,
          mesajId: mesaj.id,
        });
        if (ek.citekey) {
          kaynakEkle(ek.citekey, null, mesaj.id);
        }
      }
    }

    for (const gorsel of mesaj.gorseller ?? []) {
      gorseller.push({ gorsel, mesajId: mesaj.id });
    }

    const kart = mesajDegisiklikKarti(mesaj.ek_veriler);
    if (kart) {
      degisiklikler.push({ kart, mesajId: mesaj.id });
    }
  }

  return {
    kaynaklar: Array.from(kaynakHaritasi.values()),
    ekler,
    gorseller,
    degisiklikler,
  };
}
