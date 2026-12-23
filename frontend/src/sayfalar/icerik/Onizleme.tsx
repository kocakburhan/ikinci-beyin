import { MarkdownGoster } from '../../okuyucu';
import type { TaslakAyrinti } from './api';

const ATIFLAR = /(?<!\\)[ \t]*\[@[\w.-]+(?:\s*,[^\[\]\n;]+)?(?:;\s*@[\w.-]+(?:\s*,[^\[\]\n;]+)?)*\]/g;
const GONDERI_BASLIGI = /^(?:#{1,6}[ \t]+)?(?:gönderi|tweet)[ \t]+\d+(?:[ \t]*\/\s*\d+)?[ \t]*[:.)–-]?[ \t]*(.*)$/iu;
const NUMARALI_GONDERI = /^\s*(?:\((\d+)\/\d+\)|(\d+)\/\d+)(?:[ \t]+(.*)|\s*)$/;
/** Ajanın gönderileri numaralı liste olarak yazdığı taslaklar: "1. Metin … 1/5". */
const LISTE_GONDERISI = /^ {0,3}\d{1,2}[.)][ \t]+(.+)$/;
const TASLAK_BASLIGI = /^ {0,3}#{1,6}[ \t]+taslak[ \t]*$/iu;

export function yayinParcalari(taslak: Pick<TaslakAyrinti, 'govde' | 'bicim' | 'platform'>) {
  const karusel = taslak.bicim === 'karusel';
  const flood = taslak.platform === 'x' && taslak.bicim === 'flood';
  const ayir = karusel || flood;
  const parcalar: string[] = [];
  let satirlar: string[] = [];
  let cit: string | undefined;

  function parcayiBitir() {
    const metin = satirlar.join('\n').trim();
    if (metin) parcalar.push(metin);
    satirlar = [];
  }

  for (const satir of taslak.govde.split(/\r?\n/)) {
    if (cit) {
      satirlar.push(satir);
      const son = satir.trim();
      if (son.startsWith(cit) && [...son].every((harf) => harf === cit?.[0])) cit = undefined;
      continue;
    }
    const acilis = /^ {0,3}(`{3,}|~{3,})/.exec(satir);
    if (acilis) {
      cit = acilis[1];
      satirlar.push(satir);
      continue;
    }
    if (ayir && /^ {0,3}---[ \t]*$/.test(satir)) {
      parcayiBitir();
      continue;
    }
    if (ayir && TASLAK_BASLIGI.test(satir)) continue;
    const baslik = flood ? GONDERI_BASLIGI.exec(satir) : null;
    const numara = flood ? NUMARALI_GONDERI.exec(satir) : null;
    const liste = flood && !baslik && !numara ? LISTE_GONDERISI.exec(satir) : null;
    if (baslik || numara || liste) {
      parcayiBitir();
      const metin = baslik?.[1] ?? numara?.[3] ?? liste?.[1];
      if (metin) satirlar.push(metin.replace(ATIFLAR, ''));
      continue;
    }
    satirlar.push(satir.replace(ATIFLAR, ''));
  }
  parcayiBitir();
  return parcalar;
}

export function kopyalanacakMetin(taslak: TaslakAyrinti, parcalar: string[]) {
  const metin = parcalar.join('\n\n---\n\n');
  return [metin, taslak.kaynaklar && `## Kaynaklar\n\n${taslak.kaynaklar}`].filter(Boolean).join('\n\n');
}

export function Onizleme({ taslak, parcalar }: { taslak: TaslakAyrinti; parcalar: string[] }) {
  const parcaAdi = taslak.bicim === 'karusel' ? 'Slayt' : taslak.bicim === 'flood' && taslak.platform === 'x' ? 'Gönderi' : null;
  return (
    <div className={parcaAdi ? 'grid gap-3 md:grid-cols-2' : 'grid gap-3'}>
      {parcalar.map((parca, indeks) => (
        <section key={indeks} className="min-w-0 rounded-[14px] border border-cizgi">
          {parcaAdi && <h4 className="m-0 border-b border-cizgi px-4 py-3 text-sm text-ikincil">{parcaAdi} {indeks + 1}</h4>}
          <MarkdownGoster metin={parca} className="rounded-b-[14px] px-4 py-2 break-words" />
        </section>
      ))}
      {parcalar.length === 0 && <p className="text-ikincil">Önizlenecek metin yok.</p>}
    </div>
  );
}
