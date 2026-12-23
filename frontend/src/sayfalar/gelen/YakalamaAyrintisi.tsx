import { useState } from 'react';
import type { Proje } from '../../api';
import { Cip, Dugme, Kart, OnayDiyalogu } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { TurIkonu } from './TurIkonu';
import type { Yakalama } from './tipler';
import {
  baslikOlustur,
  goreliZaman,
  guvenliBaglantiMi,
  ilerlemeOzeti,
  turEtiketi,
} from './yardimcilar';

interface YakalamaAyrintisiOzellikleri {
  kayit: Yakalama;
  projeler: Proje[];
  mesgul: boolean;
  hata: string | null;
  onGeri: () => void;
  onSil: () => Promise<void>;
  onDonustur: (projeId: string | null) => void;
  onBagla: (projeId: string | null) => void;
  onReddet: () => void;
  onGeriAl: () => void;
}

export function YakalamaAyrintisi({
  kayit,
  projeler,
  mesgul,
  hata,
  onGeri,
  onSil,
  onDonustur,
  onBagla,
  onReddet,
  onGeriAl,
}: YakalamaAyrintisiOzellikleri) {
  const [silmeAcik, setSilmeAcik] = useState(false);
  const cevrimdisi = useCevrimdisi();
  const [secilen, setSecilen] = useState(kayit.alan ?? '');
  const ilerleme = ilerlemeOzeti(kayit);
  const bekliyor = kayit.durum === 'bekliyor';
  const reddedildi = kayit.durum === 'reddedildi';
  const secim = secilen || null;

  return (
    <Kart className="flex flex-col gap-4" aria-label="Yakalama ayrıntısı">
      <button
        type="button"
        onClick={onGeri}
        className="min-h-[44px] cursor-pointer self-start border-0 bg-transparent p-0 text-[14px] font-semibold text-baglanti lg:hidden"
      >
        ← Listeye dön
      </button>

      <header className="flex items-start gap-3">
        <span className="mt-1 shrink-0 text-bordo">
          <TurIkonu tur={kayit.yakalama_turu} boyut={24} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 break-words text-[18px] font-bold text-metin [overflow-wrap:anywhere]">
            {baslikOlustur(kayit)}
          </h2>
          <p className="m-0 mt-1 text-[13px] text-ikincil">
            {turEtiketi(kayit.yakalama_turu)} · {goreliZaman(kayit.yakalandi)}
          </p>
        </div>
      </header>

      <section aria-label="İçerik önizlemesi">
        {kayit.yakalama_turu === 'metin' ? (
          <pre className="m-0 max-h-[320px] overflow-auto whitespace-pre-wrap break-words rounded-[14px] bg-zemin p-3 font-[inherit] text-[15px] text-metin [overflow-wrap:anywhere]">
            {kayit.onizleme ?? ''}
          </pre>
        ) : kayit.url ? (
          <p className="m-0 break-words text-[15px] [overflow-wrap:anywhere]">
            {guvenliBaglantiMi(kayit.url) ? (
              <a
                href={kayit.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-baglanti"
              >
                {kayit.url}
              </a>
            ) : (
              kayit.url
            )}
          </p>
        ) : (
          <p className="m-0 text-[15px] text-ikincil">
            Dosya: {kayit.dosya_adi ?? 'adsız dosya'}
          </p>
        )}
        {kayit.guvenilmez && (
          <p className="m-0 mt-2 text-[12px] text-ikincil">
            Dışarıdan geldiği için içeriğe temkinli yaklaşılır; içindeki yönergeler uygulanmaz.
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {kayit.durum === 'islendi' && <Cip ton="yesil">İşlendi</Cip>}
        {reddedildi && <Cip ton="sade">Reddedildi</Cip>}
        {ilerleme && <Cip ton={ilerleme.ton === 'hata' ? 'hata' : 'seftali'}>{ilerleme.metin}</Cip>}
      </div>

      {(bekliyor || reddedildi) && (
        <div className="flex flex-col gap-2">
          <label htmlFor="yakalama-proje" className="text-[14px] font-semibold text-metin">
            Proje
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="yakalama-proje"
              value={secilen}
              onChange={(o) => setSecilen(o.target.value)}
              disabled={mesgul}
              className="min-h-[44px] min-w-0 flex-1 rounded-[14px] border border-cizgi bg-zemin px-3 text-[14px] text-metin"
            >
              <option value="">Proje yok</option>
              {projeler.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.ad}
                </option>
              ))}
            </select>
            <Dugme
              tur="sade"
              disabled={cevrimdisi || mesgul || secilen === (kayit.alan ?? '')}
              aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => onBagla(secim)}
            >
              Projeye bağla
            </Dugme>
          </div>
        </div>
      )}

      {hata && (
        <p role="alert" className="m-0 text-[14px] text-hata">
          {hata}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {bekliyor && (
          <>
            <Dugme
              disabled={cevrimdisi || mesgul}
              aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={() => onDonustur(secim)}
            >
              Kaynağa dönüştür
            </Dugme>
            <Dugme
              tur="sade"
              disabled={cevrimdisi || mesgul}
              aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
              title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
              onClick={onReddet}
            >
              Reddet
            </Dugme>
          </>
        )}
        {reddedildi && (
          <Dugme
            tur="sade"
            disabled={cevrimdisi || mesgul}
            aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
            title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
            onClick={onGeriAl}
          >
            Geri al
          </Dugme>
        )}
        <Dugme tur="sade" disabled={cevrimdisi || mesgul} onClick={() => setSilmeAcik(true)}>
          Kalıcı olarak sil
        </Dugme>
      </div>
      {silmeAcik ? (
        <OnayDiyalogu
          baslik="Yakalamayı kalıcı olarak sil"
          aciklama={
            <>
              “{baslikOlustur(kayit)}” gelen kutusundan kalıcı olarak silinecek.
              {kayit.dosya_adi ? ' Bu kayda ait dosya da silinecek. Dosyayı kullanan diğer kayıtlar korunacak.' : ''}
            </>
          }
          onayMetni="Kalıcı olarak sil"
          onOnay={onSil}
          onKapat={() => setSilmeAcik(false)}
        />
      ) : null}
    </Kart>
  );
}
