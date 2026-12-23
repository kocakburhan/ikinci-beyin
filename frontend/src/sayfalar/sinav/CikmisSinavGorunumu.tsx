import { useState } from 'react';
import { Link } from 'react-router';
import { Cip, Dugme, Kart } from '../../bilesenler';
import { MarkdownGoster, type AtifBilgisi } from '../../okuyucu';
import type { SinavSorusu } from './tipler';
import { wikiYolundanAdrese } from './yardimcilar';

export interface CikmisSinavGorunumuOzellikleri {
  sorular: SinavSorusu[];
  onAtif: (atif: AtifBilgisi) => void;
  onWikiBaglanti: (id: string) => void;
}

function CikmisSoruKarti({
  soru,
  onAtif,
  onWikiBaglanti,
}: {
  soru: SinavSorusu;
  onAtif: (atif: AtifBilgisi) => void;
  onWikiBaglanti: (id: string) => void;
}) {
  const [ornekAcik, setOrnekAcik] = useState(false);

  return (
    <Kart className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold text-baglanti">SORU {soru.no}</span>
        {soru.puan !== null ? (
          <span className="text-[13px] text-ikincil">· {soru.puan} puan</span>
        ) : null}
        {soru.konular.map((k) => {
          const adres = k.yol ? wikiYolundanAdrese(k.yol) : null;
          const ad = k.baslik ?? k.id;
          return adres ? (
            <Link key={k.id} to={adres} className="no-underline">
              <Cip ton="pembe">{ad}</Cip>
            </Link>
          ) : (
            <Cip key={k.id} ton="sade">
              {ad}
            </Cip>
          );
        })}
      </div>

      <div className="font-okuma text-[18px] font-semibold leading-snug text-metin">
        <MarkdownGoster gomulu
          metin={soru.metin}
          onAtif={onAtif}
          onWikiBaglanti={onWikiBaglanti}
        />
      </div>

      {soru.siklar && soru.siklar.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14.5px] text-metin">
          {soru.siklar.map((sik) => (
            <li
              key={sik.harf}
              className="flex items-start gap-2 rounded-[12px] border border-ince-cizgi bg-zemin/40 px-3.5 py-2"
            >
              <span className="font-bold text-ikincil">{sik.harf})</span>
              <span>{sik.metin}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {soru.ornek_cevap ? (
        <div className="flex flex-col gap-2 pt-1">
          <div>
            <Dugme
              type="button"
              tur="sade"
              onClick={() => setOrnekAcik((acik) => !acik)}
              aria-expanded={ornekAcik}
            >
              {ornekAcik ? 'Örnek cevabı gizle' : 'Örnek cevabı gör'}
            </Dugme>
          </div>
          {ornekAcik ? (
            <div className="rounded-[14px] border border-[var(--renk-yesil-kart-cizgi)] bg-[var(--renk-yesil-kart-zemin)] px-4 py-3.5 text-[14.5px] leading-relaxed text-metin">
              <MarkdownGoster gomulu
                metin={soru.ornek_cevap}
                onAtif={onAtif}
                onWikiBaglanti={onWikiBaglanti}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </Kart>
  );
}

export function CikmisSinavGorunumu({
  sorular,
  onAtif,
  onWikiBaglanti,
}: CikmisSinavGorunumuOzellikleri) {
  if (sorular.length === 0) {
    return (
      <Kart>
        <p className="m-0 text-[15px] text-ikincil">Bu çıkmış sınavda henüz soru yok.</p>
      </Kart>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="note"
        className="rounded-[14px] border border-[var(--renk-seftali-kart-cizgi)] bg-[var(--renk-seftali-kart-zemin)] px-4 py-3 text-[14px] font-semibold text-seftali-metin"
      >
        Çıkmış sınav soruları yalnızca okunur.
      </div>
      {sorular.map((soru) => (
        <CikmisSoruKarti
          key={soru.no}
          soru={soru}
          onAtif={onAtif}
          onWikiBaglanti={onWikiBaglanti}
        />
      ))}
    </div>
  );
}
