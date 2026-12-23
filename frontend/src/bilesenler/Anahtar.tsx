export interface AnahtarOzellikleri {
  acik: boolean;
  onDegis: (yeniDeger: boolean) => void;
  etiket: string;
  aciklama?: string;
  id?: string;
  disabled?: boolean;
}

/**
 * Ayarlar ekranındaki erişilebilir açma/kapama anahtarı (role="switch").
 * Dokunma hedefi en az 44 px yüksekliğindedir.
 */
export function Anahtar({
  acik,
  onDegis,
  etiket,
  aciklama,
  id,
  disabled = false,
}: AnahtarOzellikleri) {
  return (
    <div className="flex min-h-[44px] items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span id={id ? `${id}-etiket` : undefined} className="text-[15px] font-semibold text-metin">
          {etiket}
        </span>
        {aciklama ? (
          <span className="text-[13px] text-ikincil">{aciklama}</span>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={acik}
        aria-labelledby={id ? `${id}-etiket` : undefined}
        aria-label={!id ? etiket : undefined}
        disabled={disabled}
        onClick={() => onDegis(!acik)}
        className="inline-flex min-h-[44px] min-w-[48px] shrink-0 cursor-pointer items-center justify-center bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-55"
      >
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 items-center rounded-full p-[3px] transition-colors ${
            acik
              ? 'justify-end bg-fistik'
              : 'justify-start bg-[var(--renk-anahtar-pasif)]'
          }`}
        >
          <span className="h-[22px] w-[22px] rounded-full bg-[var(--renk-anahtar-topuz)] shadow-xs" />
        </span>
      </button>
    </div>
  );
}
