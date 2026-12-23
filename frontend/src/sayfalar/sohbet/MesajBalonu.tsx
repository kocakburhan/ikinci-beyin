import { Link } from 'react-router';
import type { DegisiklikDurumu, Mesaj, SohbetGorseli } from '../../api';
import { Maskot, type MaskotHali } from '../../bilesenler';
import { MarkdownGoster } from '../../okuyucu';
import { CalismaAdimlari } from './CalismaAdimlari';
import { DegisiklikKarti } from './DegisiklikKarti';
import { MesajEylemleri } from './eylemler/MesajEylemleri';
import { GorselKutuphaneKarti } from './GorselKutuphaneKarti';
import { mesajSaati } from './ortak/mesajTarihi';
import { useSohbetWikiBaglantisi } from './useSohbetWikiBaglantisi';
import {
  mesajCalismaAdimlari,
  mesajDegisiklikKarti,
  mesajEkleriniAyir,
  mesajHataMetni,
} from './sohbetYardimcilari';

export interface MesajBalonuOzellikleri {
  mesaj: Mesaj;
  onDegisiklikDurumu: (kimlik: string, yeniDurum: DegisiklikDurumu) => void;
  onGorselGuncellendi?: (gorsel: SohbetGorseli) => void;
  /** Son yanıtta kısa süreli sevinç gibi geçici hâller. Hata varsa şaşkın görünür. */
  maskotHali?: MaskotHali;
  /** Asistan yanıtı eylemleri (Kopyala her zaman; Alıntıla/Dönüştür yalnız işlev verilirse). */
  projeId?: string | null;
  onAlintila?: (metin: string) => void;
  onIstekHazirla?: (metin: string) => void;
}

/** Mesajın sonunda küçük, soluk saat ("14:32", İstanbul saati). */
export function MesajSaati({ zaman, className = '' }: { zaman: number; className?: string }) {
  const saat = mesajSaati(zaman);
  return (
    <time
      dateTime={new Date(zaman * 1000).toISOString()}
      aria-label={`Saat ${saat}`}
      className={`pointer-events-none select-none whitespace-nowrap text-[11px] leading-none tabular-nums ${className}`}
    >
      {saat}
    </time>
  );
}

export function YanitMetni({
  metin,
  projeId,
  gomulu = true,
}: {
  metin: string;
  projeId: string | null;
  gomulu?: boolean;
}) {
  const onWikiBaglanti = useSohbetWikiBaglantisi(projeId);
  return <MarkdownGoster gomulu={gomulu} metin={metin} onWikiBaglanti={onWikiBaglanti} />;
}

export function MesajBalonu({
  mesaj,
  onDegisiklikDurumu,
  onGorselGuncellendi,
  maskotHali,
  projeId = null,
  onAlintila,
  onIstekHazirla,
}: MesajBalonuOzellikleri) {
  if (mesaj.rol === 'kullanici') {
    const { metin, ekler } = mesajEkleriniAyir(mesaj.icerik);
    const gorseller = mesaj.gorseller ?? [];
    return (
      <div className="flex flex-col items-end gap-1.5">
        {metin || gorseller.length > 0 ? (
          <div className="relative flex max-w-[85%] flex-col gap-2 rounded-[18px_18px_4px_18px] bg-bordo px-4 py-2.5 text-[15px] leading-relaxed text-bordo-uzeri sm:max-w-[75%] md:max-w-[540px] md:text-[16px]">
            {gorseller.length > 0 ? (
              <div aria-label="Mesaj görselleri" className="flex flex-wrap gap-2">
                {gorseller.map((gorsel) => (
                  <a
                    key={gorsel.id}
                    href={gorsel.adres}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block h-24 w-24 overflow-hidden rounded-[12px] border border-white/20 bg-yuzey transition-opacity hover:opacity-90 sm:h-28 sm:w-28"
                  >
                    <img
                      src={gorsel.adres}
                      alt={gorsel.ad}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </a>
                ))}
              </div>
            ) : null}
            {metin ? (
              <div className="whitespace-pre-wrap break-words">
                {metin}
                {/* Saate yer açan görünmez boşluk: son satır saatin altına girmez. */}
                <span aria-hidden="true" className="inline-block w-11" />
              </div>
            ) : null}
            <MesajSaati
              zaman={mesaj.zaman}
              className={`text-bordo-uzeri opacity-75 ${
                metin ? 'absolute bottom-2 right-3.5' : 'self-end'
              }`}
            />
          </div>
        ) : null}
        {ekler.length > 0 ? (
          <div
            aria-label="Mesaj ekleri"
            className="flex max-w-[85%] flex-wrap justify-end gap-1.5 sm:max-w-[75%] md:max-w-[540px]"
          >
            {ekler.map((ek, indeks) =>
              ek.citekey ? (
                <Link
                  key={`${ek.citekey}-${indeks}`}
                  to={`/kutuphane?kaynak=${encodeURIComponent(ek.citekey)}`}
                  className="inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-full border border-cizgi bg-yuzey px-3.5 py-1.5 text-[13px] font-semibold text-baglanti no-underline transition-colors hover:border-baglanti hover:bg-toz-pembe hover:text-baglanti-hover"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                  </svg>
                  <span className="truncate">{ek.baslik}</span>
                </Link>
              ) : (
                <span
                  key={`${ek.baslik}-${indeks}`}
                  className="inline-flex min-h-[44px] max-w-full items-center gap-1.5 rounded-full border border-cizgi bg-yuzey px-3.5 py-1.5 text-[13px] font-semibold text-metin"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                  </svg>
                  <span className="truncate">{ek.baslik}</span>
                </span>
              ),
            )}
          </div>
        ) : null}
        {gorseller.length > 0 ? (
          <div className="flex max-w-[85%] flex-col items-end gap-1.5 sm:max-w-[75%] md:max-w-[540px]">
            {gorseller.map((gorsel) => (
              <GorselKutuphaneKarti
                key={gorsel.id}
                gorsel={gorsel}
                coklu={gorseller.length > 1}
                onGuncellendi={onGorselGuncellendi}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (mesaj.rol === 'sistem') {
    return (
      <div className="flex justify-center">
        <div className="max-w-[90%] rounded-full border border-cizgi bg-yuzey px-3.5 py-1.5 text-center text-[13px] text-ikincil">
          {mesaj.icerik}
        </div>
      </div>
    );
  }

  const kart = mesajDegisiklikKarti(mesaj.ek_veriler);
  const hata = mesajHataMetni(mesaj.ek_veriler);
  const adimlar = mesajCalismaAdimlari(mesaj.ek_veriler);
  const yalnizcaHata = Boolean(hata && mesaj.icerik.trim() === hata.trim());

  return (
    <div className="flex items-start gap-2.5 md:gap-3">
      <Maskot
        boyut={40}
        bicim="yuz"
        hal={hata ? 'sasirmis' : (maskotHali ?? 'standart')}
        dekoratif
        className="mt-0.5"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:max-w-[85%] md:max-w-[760px]">
        {!yalnizcaHata && mesaj.icerik.trim() ? (
          <div className="min-w-0 overflow-x-auto rounded-[4px_18px_18px_18px] border border-cizgi bg-yuzey px-4 py-3 text-[15px] leading-relaxed text-metin md:px-5 md:py-3.5 md:text-[16px]">
            <YanitMetni metin={mesaj.icerik} projeId={projeId} />
            <div className="-mb-1 mt-1 flex justify-end">
              <MesajSaati zaman={mesaj.zaman} className="text-ikincil" />
            </div>
          </div>
        ) : null}

        {adimlar.length > 0 ? <CalismaAdimlari adimlar={adimlar} /> : null}

        {hata ? (
          <div
            role="alert"
            className="rounded-[14px] border border-hata/30 bg-hata-zemin px-3.5 py-2.5 text-[14px] font-medium text-hata"
          >
            {hata}
          </div>
        ) : null}

        {kart ? (
          <DegisiklikKarti kart={kart} onDurumDegisti={onDegisiklikDurumu} />
        ) : null}

        {yalnizcaHata || !mesaj.icerik.trim() ? (
          <MesajSaati zaman={mesaj.zaman} className="self-end text-ikincil" />
        ) : null}

        {!yalnizcaHata && mesaj.icerik.trim() ? (
          <MesajEylemleri
            mesaj={mesaj}
            projeId={projeId}
            onAlintila={onAlintila}
            onIstekHazirla={onIstekHazirla}
          />
        ) : null}
      </div>
    </div>
  );
}
