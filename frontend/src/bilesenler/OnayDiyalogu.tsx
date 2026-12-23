import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Dugme } from './Dugme';

interface OnayDiyaloguOzellikleri {
  baslik: string;
  aciklama?: ReactNode;
  onayMetni: string;
  onayEngelli?: boolean;
  girdi?: { etiket: string; ilkDeger?: string; beklenen?: string };
  onOnay: (deger: string) => Promise<void>;
  onKapat: () => void;
}

export function OnayDiyalogu({
  baslik, aciklama, onayMetni, onayEngelli, girdi, onOnay, onKapat,
}: OnayDiyaloguOzellikleri) {
  const ref = useRef<HTMLDialogElement>(null);
  const baslikId = useId();
  const aciklamaId = useId();
  const [deger, setDeger] = useState(girdi?.ilkDeger ?? '');
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const hazir = !girdi || (girdi.beklenen === undefined ? Boolean(deger.trim()) : deger === girdi.beklenen);

  useEffect(() => {
    const pencere = ref.current;
    if (!pencere) return;
    if (typeof pencere.showModal === 'function') pencere.showModal();
    else pencere.setAttribute('open', '');
    return () => {
      if (typeof pencere.close === 'function') pencere.close();
      else pencere.removeAttribute('open');
    };
  }, []);

  async function onayla(olay: FormEvent) {
    olay.preventDefault();
    if (!hazir || mesgul || onayEngelli) return;
    setMesgul(true);
    setHata(null);
    try {
      await onOnay(deger.trim());
      onKapat();
    } catch (err) {
      setHata(err instanceof Error ? err.message : 'İşlem tamamlanamadı. Tekrar dene.');
    } finally {
      setMesgul(false);
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={baslikId}
      aria-describedby={aciklama ? aciklamaId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!mesgul) onKapat();
      }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-[18px] border border-cizgi bg-yuzey p-5 text-metin shadow-xl backdrop:bg-black/45"
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => void onayla(e)}>
        <h2 id={baslikId} className="m-0 text-[20px] font-bold">{baslik}</h2>
        {aciklama ? <div id={aciklamaId} className="text-[15px] text-ikincil">{aciklama}</div> : null}
        {girdi ? (
          <label className="flex flex-col gap-1.5 text-[14px] font-semibold">
            {girdi.etiket}
            <input
              autoFocus
              value={deger}
              onChange={(e) => setDeger(e.target.value)}
              disabled={mesgul}
              maxLength={160}
              className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 text-metin"
            />
          </label>
        ) : null}
        {hata ? <p role="alert" className="m-0 text-[14px] text-hata">{hata}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Dugme tur="sade" autoFocus={!girdi} disabled={mesgul} onClick={onKapat}>Vazgeç</Dugme>
          <Dugme type="submit" disabled={!hazir || mesgul || onayEngelli}>
            {mesgul ? 'Bekle…' : onayMetni}
          </Dugme>
        </div>
      </form>
    </dialog>
  );
}
