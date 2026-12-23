import { useEffect, useId, useRef, type ReactNode } from 'react';

export function GuvenlikDiyalogu({
  baslik,
  bekliyor,
  onKapat,
  children,
}: {
  baslik: string;
  bekliyor: boolean;
  onKapat: () => void;
  children: ReactNode;
}) {
  const baslikId = useId();
  const diyalog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const pencere = diyalog.current;
    pencere?.showModal();
    return () => pencere?.close();
  }, []);

  return (
    <dialog
      ref={diyalog}
      aria-labelledby={baslikId}
      className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[16px] border border-cizgi bg-yuzey p-4 text-metin shadow-xl backdrop:bg-black/40"
      onCancel={(olay) => {
        olay.preventDefault();
        if (!bekliyor) onKapat();
      }}
    >
      <h3 id={baslikId} className="m-0 mb-3 break-words text-[18px] font-bold">{baslik}</h3>
      {children}
    </dialog>
  );
}
