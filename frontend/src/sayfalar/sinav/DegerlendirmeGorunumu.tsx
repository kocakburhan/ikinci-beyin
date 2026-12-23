import { useState } from 'react';
import { Link } from 'react-router';
import { Cip, Dugme, Kart, Maskot } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { MarkdownGoster, type AtifBilgisi } from '../../okuyucu';
import { eksikleriKartlaraCevir } from './api';
import type { SinavDetayi, SinavSorusu } from './tipler';
import { useIsTakip } from './useIsTakip';
import {
  oranCubuguRengi,
  puanHali,
  sinavHataMesaji,
  wikiYolundanAdrese,
  yuzdeBicimle,
} from './yardimcilar';

export interface DegerlendirmeGorunumuOzellikleri {
  sinav: SinavDetayi;
  onAtif: (atif: AtifBilgisi) => void;
  onWikiBaglanti: (id: string) => void;
}

interface SoruDegerlendirmeKartiOzellikleri {
  soru: SinavSorusu;
  onAtif: (atif: AtifBilgisi) => void;
  onWikiBaglanti: (id: string) => void;
}

function SoruDegerlendirmeKarti({
  soru,
  onAtif,
  onWikiBaglanti,
}: SoruDegerlendirmeKartiOzellikleri) {
  const [ornekAcik, setOrnekAcik] = useState(false);
  const deg = soru.degerlendirme;
  const olcutler = deg?.olcutler ?? [];

  return (
    <article className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr] lg:items-start">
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
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14px]">
            {soru.siklar.map((sik) => {
              const kullaniciSecti =
                soru.cevap?.trim().toUpperCase() === sik.harf.trim().toUpperCase();
              const dogruSik =
                deg?.dogru_sik?.trim().toUpperCase() === sik.harf.trim().toUpperCase();

              return (
                <li
                  key={sik.harf}
                  className={`flex items-start gap-2 rounded-[12px] border px-3 py-2 ${
                    dogruSik
                      ? 'border-[var(--renk-yesil-kart-cizgi)] bg-[var(--renk-yesil-kart-zemin)] font-semibold text-metin'
                      : kullaniciSecti
                        ? 'border-hata/40 bg-hata-zemin text-metin'
                        : 'border-ince-cizgi bg-zemin/40 text-ikincil'
                  }`}
                >
                  <span className="font-bold">{sik.harf})</span>
                  <span className="flex-1">{sik.metin}</span>
                  {dogruSik ? <Cip ton="yesil">Doğru</Cip> : null}
                  {kullaniciSecti && !dogruSik ? <Cip ton="hata">Senin seçimin</Cip> : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {soru.cevap !== null && soru.cevap.trim() !== '' ? (
          <div className="flex flex-col gap-1 rounded-[14px] border border-ince-cizgi bg-zemin/50 px-3.5 py-3">
            <span className="text-[12.5px] font-bold text-ikincil">Senin cevabın</span>
            <p className="m-0 whitespace-pre-wrap text-[14.5px] leading-relaxed text-metin">
              {soru.cevap}
            </p>
          </div>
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

      {deg ? (
        <div className="flex flex-col gap-3">
          <Kart className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <Maskot boyut={44} hal={puanHali(deg.puan, deg.tam_puan)} dekoratif />
              <div className="flex min-w-0 flex-1 flex-col">
                <h3 className="m-0 text-[16px] font-bold text-metin">
                  Soru {soru.no} değerlendirmesi
                </h3>
                {soru.konular.length > 0 ? (
                  <span className="truncate text-[13px] text-ikincil">
                    {soru.konular.map((k) => k.baslik ?? k.id).join(' · ')}
                  </span>
                ) : null}
              </div>
              {deg.puan !== null && deg.tam_puan !== null ? (
                <span className="shrink-0 text-[26px] font-bold tabular-nums text-yesil-metin">
                  {deg.puan}
                  <span className="text-[15px] font-semibold text-ikincil">/{deg.tam_puan}</span>
                </span>
              ) : null}
            </div>

            {olcutler.length > 0 ? (
              <div className="grid grid-cols-[minmax(88px,110px)_minmax(0,1fr)_44px] items-center gap-x-2.5 gap-y-2 text-[13px]">
                {olcutler.map((olcut) => {
                  const oran = olcut.tam > 0 ? olcut.puan / olcut.tam : 0;
                  const yuzde = yuzdeBicimle(oran);
                  return (
                    <div key={olcut.ad} className="contents">
                      <span className="truncate text-metin">{olcut.ad}</span>
                      <span
                        role="progressbar"
                        aria-label={`${olcut.ad} ölçütü`}
                        aria-valuenow={olcut.puan}
                        aria-valuemin={0}
                        aria-valuemax={olcut.tam}
                        className="block h-2 overflow-hidden rounded-full bg-ince-cizgi"
                      >
                        <span
                          style={{ width: `${yuzde}%` }}
                          className={`block h-2 rounded-full ${oranCubuguRengi(oran)}`}
                        />
                      </span>
                      <span className="text-right font-semibold tabular-nums text-metin">
                        {olcut.puan}/{olcut.tam}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {deg.dogru_sik ? (
              <p className="m-0 text-[14px] text-metin">
                <strong className="text-yesil-metin">Doğru şık:</strong> {deg.dogru_sik}
              </p>
            ) : null}
          </Kart>

          {deg.guclu || deg.eksik || deg.yanlis ? (
            <Kart className="flex flex-col gap-2.5 text-[14px] leading-relaxed text-metin">
              {deg.guclu ? (
                <p className="m-0">
                  <strong className="text-yesil-metin">Güçlü:</strong> {deg.guclu}
                </p>
              ) : null}
              {deg.eksik ? (
                <p className="m-0">
                  <strong className="text-baglanti">Eksik:</strong> {deg.eksik}
                </p>
              ) : null}
              {deg.yanlis ? (
                <p className="m-0">
                  <strong className="text-hata">Yanlış:</strong> {deg.yanlis}
                </p>
              ) : null}
            </Kart>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function DegerlendirmeGorunumu({
  sinav,
  onAtif,
  onWikiBaglanti,
}: DegerlendirmeGorunumuOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const [kartIsId, setKartIsId] = useState<number | null>(null);
  const [kartBaslatiliyor, setKartBaslatiliyor] = useState(false);
  const [kartTamamlandi, setKartTamamlandi] = useState(false);
  const [kartHata, setKartHata] = useState<string | null>(null);

  const kartTakibi = useIsTakip(kartIsId, () => {
    setKartIsId(null);
    setKartTamamlandi(true);
  });

  async function kartlaraCevirBaslat() {
    setKartBaslatiliyor(true);
    setKartHata(null);
    try {
      const yanit = await eksikleriKartlaraCevir(sinav.proje_id, sinav.dosya);
      setKartIsId(yanit.is_id);
    } catch (err) {
      setKartHata(sinavHataMesaji(err, 'Kart oluşturma başlatılamadı. Lütfen tekrar dene.'));
    } finally {
      setKartBaslatiliyor(false);
    }
  }

  const birlesikKartHata = kartHata ?? kartTakibi.hata;

  return (
    <div className="flex flex-col gap-6">
      <Kart className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Maskot
            boyut={88}
            hal={kartTamamlandi ? 'alkis' : puanHali(sinav.alinan_puan, sinav.toplam_puan)}
          />
          <div className="flex flex-col gap-0.5">
            <h2 className="m-0 text-[18px] font-bold text-metin">Değerlendirme özeti</h2>
            <span className="text-[14px] text-ikincil">
              {sinav.soru_sayisi} soru değerlendirildi
            </span>
          </div>
        </div>

        {sinav.alinan_puan !== null && sinav.toplam_puan !== null ? (
          <div className="flex items-baseline gap-1">
            <span className="text-[34px] font-extrabold tabular-nums text-yesil-metin">
              {sinav.alinan_puan}
            </span>
            <span className="text-[18px] font-semibold text-ikincil">
              /{sinav.toplam_puan}
            </span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2.5">
          {kartTamamlandi ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Cip ton="yesil">Kartlar eklendi</Cip>
              <Link
                to={`/tekrar?proje=${encodeURIComponent(sinav.proje_id)}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[14px] bg-onay-zemin px-4 text-[14px] font-bold text-onay-metin no-underline hover:brightness-95"
              >
                Tekrara git
              </Link>
            </div>
          ) : (
            <Dugme
              type="button"
              tur="sade"
              onClick={() => void kartlaraCevirBaslat()}
              disabled={cevrimdisi || kartBaslatiliyor || kartTakibi.suruyor}
              aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined} title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
            >
              {kartBaslatiliyor || kartTakibi.suruyor
                ? 'Kartlar hazırlanıyor…'
                : 'Eksikleri karta çevir'}
            </Dugme>
          )}
        </div>
      </Kart>

      {birlesikKartHata ? (
        <div
          role="alert"
          className="rounded-[14px] border border-hata/30 bg-hata-zemin px-4 py-3 text-[14px] font-semibold text-hata"
        >
          {birlesikKartHata}
        </div>
      ) : null}

      {sinav.konu_sonuclari.length > 0 ? (
        <Kart className="flex flex-col gap-3">
          <h3 className="m-0 text-[16px] font-bold text-metin">Konu sonuçları</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sinav.konu_sonuclari.map((ks) => {
              const yuzde = yuzdeBicimle(ks.oran);
              const adres = ks.yol ? wikiYolundanAdrese(ks.yol) : null;
              const etiket = ks.baslik ?? ks.konu;

              return (
                <div key={ks.konu} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[14px]">
                    {adres ? (
                      <Link to={adres} className="font-semibold text-baglanti">
                        {etiket}
                      </Link>
                    ) : (
                      <span className="font-semibold text-metin">{etiket}</span>
                    )}
                    <span className="font-bold tabular-nums text-metin">%{yuzde}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-ince-cizgi">
                    <div
                      style={{ width: `${yuzde}%` }}
                      className={`h-2 rounded-full ${oranCubuguRengi(ks.oran)}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Kart>
      ) : null}

      <div className="flex flex-col gap-5">
        {sinav.sorular.map((soru) => (
          <SoruDegerlendirmeKarti
            key={soru.no}
            soru={soru}
            onAtif={onAtif}
            onWikiBaglanti={onWikiBaglanti}
          />
        ))}
      </div>
    </div>
  );
}
