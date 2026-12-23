import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Cip, Dugme } from '../../bilesenler';
import type { KaynakSayfasi, KaynakVurgusu, VurguRengi } from './tipler';
import type { SecimTaslagi } from './VurguCubugu';
import { VURGU_RENKLERI, vurgulariSayfaSirala } from './vurguKonum';

export interface VurgularPaneliProps {
  vurgular: KaynakVurgusu[];
  sayfalar: KaynakSayfasi[];
  bulunamayanIdler: ReadonlySet<string>;
  onVurguyaGit: (vurgu: KaynakVurgusu, sayfaIndeks: number) => void;
}

export function VurgularPaneli({
  vurgular,
  sayfalar,
  bulunamayanIdler,
  onVurguyaGit,
}: VurgularPaneliProps) {
  const [acik, setAcik] = useState(false);

  const sirali = useMemo(
    () => vurgulariSayfaSirala(vurgular, sayfalar),
    [vurgular, sayfalar],
  );

  return (
    <section
      aria-label="Vurgular"
      className="rounded-[var(--yaricap-kart)] border border-cizgi bg-yuzey px-4 py-3 sm:px-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-sm font-extrabold text-metin">Vurgular</h2>
          <Cip ton={vurgular.length > 0 ? 'pembe' : 'sade'}>{vurgular.length}</Cip>
        </div>
        <button
          type="button"
          aria-expanded={acik}
          aria-controls="kaynak-vurgular-listesi"
          onClick={() => setAcik((onceki) => !onceki)}
          className="min-h-[44px] cursor-pointer rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin px-3 text-xs font-bold text-metin hover:border-bordo"
        >
          {acik ? 'Gizle' : 'Göster'}
        </button>
      </div>

      {acik && (
        <div id="kaynak-vurgular-listesi" className="mt-2 border-t border-ince-cizgi pt-2">
          {sirali.length === 0 ? (
            <p className="m-0 py-2 text-xs text-ikincil">
              Henüz vurgu yok. Metin görünümünde bir bölüm seçerek vurgulayabilir veya kenar notu ekleyebilirsiniz.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
              {sirali.map(({ vurgu, sayfaIndeks }) => {
                const yeriBulunamadi =
                  bulunamayanIdler.has(vurgu.id) ||
                  (sayfalar.length > 0 && sayfaIndeks === -1);
                const kisaAlinti =
                  vurgu.alinti.length > 110 ? `${vurgu.alinti.slice(0, 110)}…` : vurgu.alinti;

                return (
                  <li key={vurgu.id}>
                    <button
                      type="button"
                      onClick={() => onVurguyaGit(vurgu, sayfaIndeks)}
                      className="flex min-h-[44px] w-full cursor-pointer items-start gap-2.5 rounded-[var(--yaricap-dugme-kucuk)] border border-transparent px-3 py-2 text-left transition-colors hover:border-cizgi hover:bg-zemin"
                    >
                      <span
                        className={`ib-vurgu-nokta ib-vurgu-nokta--kucuk ib-vurgu-nokta--${vurgu.renk} mt-1`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-metin">
                          “{kisaAlinti}”
                        </span>
                        {vurgu.not_metni && (
                          <span className="mt-1 block text-xs text-ikincil">
                            Not: {vurgu.not_metni}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {vurgu.sayfa && (
                          <span className="rounded-full bg-zemin px-2.5 py-0.5 text-xs font-bold text-ikincil">
                            {vurgu.sayfa}
                          </span>
                        )}
                        {yeriBulunamadi && (
                          <Cip ton="seftali">Yeri bulunamadı</Cip>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export interface VurguDuzenleDiyalogProps {
  vurgu?: KaynakVurgusu | null;
  yeniSecim?: SecimTaslagi | null;
  mesgul?: boolean;
  onKapat: () => void;
  onYeniKaydet?: (renk: VurguRengi, notMetni: string) => Promise<void> | void;
  onRenkDegistir?: (vurgu: KaynakVurgusu, renk: VurguRengi) => Promise<void> | void;
  onNotKaydet?: (vurgu: KaynakVurgusu, notMetni: string) => Promise<void> | void;
  onSil?: (vurgu: KaynakVurgusu) => Promise<void> | void;
}

export function VurguDuzenleDiyalog({
  vurgu,
  yeniSecim,
  mesgul = false,
  onKapat,
  onYeniKaydet,
  onRenkDegistir,
  onNotKaydet,
  onSil,
}: VurguDuzenleDiyalogProps) {
  const yeniMod = !vurgu && Boolean(yeniSecim);
  const [renk, setRenk] = useState<VurguRengi>(vurgu?.renk ?? 'pembe');
  const [notMetni, setNotMetni] = useState<string>(vurgu?.not_metni ?? '');
  const [silmeOnayi, setSilmeOnayi] = useState<boolean>(false);

  const vurguId = vurgu?.id ?? null;

  useEffect(() => {
    setRenk(vurgu?.renk ?? 'pembe');
    setNotMetni(vurgu?.not_metni ?? '');
    setSilmeOnayi(false);
    // Yalnızca farklı bir vurgu veya yeni seçim açıldığında form alanlarını sıfırla;
    // aynı vurgunun renk güncellemesi dönerken yazılmakta olan notu silme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vurguId, yeniSecim]);

  useEffect(() => {
    if (!vurgu && !yeniSecim) return;
    const tusDinle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onKapat();
      }
    };
    window.addEventListener('keydown', tusDinle);
    return () => window.removeEventListener('keydown', tusDinle);
  }, [vurgu, yeniSecim, onKapat]);

  if (!vurgu && !yeniSecim) {
    return null;
  }

  const alinti = vurgu?.alinti ?? yeniSecim?.alinti ?? '';
  const sayfa = vurgu?.sayfa ?? yeniSecim?.sayfa ?? null;
  const baslik = yeniMod ? 'Vurgu ve kenar notu ekle' : 'Vurgu ve kenar notu';

  const formuGonder = (e: FormEvent) => {
    e.preventDefault();
    if (yeniMod && onYeniKaydet) {
      void onYeniKaydet(renk, notMetni.trim());
    } else if (vurgu && onNotKaydet) {
      void onNotKaydet(vurgu, notMetni.trim());
    }
  };

  const renkTiklandi = (yeniRenk: VurguRengi) => {
    setRenk(yeniRenk);
    if (vurgu && onRenkDegistir && yeniRenk !== vurgu.renk) {
      void onRenkDegistir(vurgu, yeniRenk);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onKapat();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={baslik}
        className="w-full max-w-lg rounded-t-[22px] border border-cizgi bg-yuzey p-5 text-metin shadow-xl sm:rounded-[var(--yaricap-kart)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-base font-extrabold text-metin">{baslik}</h2>
            {sayfa && <span className="mt-0.5 block text-xs font-semibold text-ikincil">{sayfa}</span>}
          </div>
          <button
            type="button"
            onClick={onKapat}
            aria-label="Kapat"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin text-sm font-bold text-metin hover:border-bordo"
          >
            ✕
          </button>
        </div>

        <blockquote className="my-3 rounded-[var(--yaricap-dugme-kucuk)] border-l-4 border-bordo bg-zemin px-3.5 py-2.5 text-sm italic text-metin">
          {alinti.length > 260 ? `${alinti.slice(0, 260)}…` : alinti}
        </blockquote>

        <div className="mb-3">
          <div className="mb-1.5 text-xs font-bold text-ikincil">Vurgu rengi</div>
          <div role="group" aria-label="Vurgu rengi seç" className="flex flex-wrap gap-2">
            {VURGU_RENKLERI.map((secenek) => {
              const aktif = renk === secenek.deger;
              return (
                <button
                  key={secenek.deger}
                  type="button"
                  disabled={mesgul}
                  aria-pressed={aktif}
                  onClick={() => renkTiklandi(secenek.deger)}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--yaricap-dugme-kucuk)] border px-3 text-xs font-bold transition-colors ${
                    aktif
                      ? 'border-bordo bg-toz-pembe text-toz-pembe-metin'
                      : 'border-cizgi bg-zemin text-metin hover:border-bordo'
                  }`}
                >
                  <span
                    className={`ib-vurgu-nokta ib-vurgu-nokta--kucuk ib-vurgu-nokta--${secenek.deger}`}
                    aria-hidden="true"
                  />
                  {secenek.ad}
                </button>
              );
            })}
          </div>
        </div>

        {silmeOnayi && vurgu ? (
          <div
            role="alertdialog"
            aria-label="Vurgu silme onayı"
            className="rounded-[var(--yaricap-dugme)] border border-cizgi bg-hata-zemin p-4"
          >
            <p className="m-0 text-sm font-semibold text-hata">
              Bu vurgu{vurgu.not_metni ? ' ve kenar notu' : ''} kalıcı olarak silinecek. Devam etmek istiyor musunuz?
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <Dugme
                tur="sade"
                disabled={mesgul}
                onClick={() => setSilmeOnayi(false)}
              >
                Vazgeç
              </Dugme>
              <button
                type="button"
                disabled={mesgul}
                onClick={() => onSil && void onSil(vurgu)}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[14px] bg-hata px-5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                Evet, sil
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={formuGonder} className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="vurgu-kenar-notu-alani"
                className="mb-1 block text-xs font-bold text-ikincil"
              >
                Kenar notu
              </label>
              <textarea
                id="vurgu-kenar-notu-alani"
                rows={3}
                value={notMetni}
                onChange={(e) => setNotMetni(e.target.value)}
                placeholder="Bu bölümle ilgili notunuzu yazın…"
                className="w-full rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-zemin p-3 text-sm text-metin placeholder:text-ikincil focus:border-bordo focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {!yeniMod && vurgu && onSil ? (
                <button
                  type="button"
                  disabled={mesgul}
                  onClick={() => setSilmeOnayi(true)}
                  className="inline-flex min-h-[44px] cursor-pointer items-center rounded-[var(--yaricap-dugme-kucuk)] border border-cizgi bg-yuzey px-3.5 text-sm font-bold text-hata hover:bg-hata-zemin disabled:opacity-50"
                >
                  Vurguyu sil
                </button>
              ) : (
                <span />
              )}

              <div className="flex flex-wrap gap-2">
                <Dugme tur="sade" disabled={mesgul} onClick={onKapat}>
                  Vazgeç
                </Dugme>
                <Dugme tur={yeniMod ? 'onay' : 'birincil'} type="submit" disabled={mesgul}>
                  {yeniMod ? 'Kaydet' : 'Notu kaydet'}
                </Dugme>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
