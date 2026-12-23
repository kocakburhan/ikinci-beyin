import type { InputHTMLAttributes, Ref } from 'react';

export interface AramaKutusuOzellikleri
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  etiket?: string;
  ref?: Ref<HTMLInputElement>;
}

/**
 * Prototipteki büyüteç ikonlu arama kutusu. En az 44 px dokunma yüksekliğine sahiptir.
 */
export function AramaKutusu({
  etiket = 'Ara',
  placeholder = 'Ara…',
  className = '',
  ...diger
}: AramaKutusuOzellikleri) {
  return (
    <label
      className={`flex min-h-[44px] items-center gap-2.5 rounded-[14px] border border-cizgi bg-yuzey px-4 text-[15px] text-ikincil focus-within:border-baglanti ${className}`}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
      <input
        type="search"
        aria-label={etiket}
        placeholder={placeholder}
        className="min-w-0 flex-1 border-none bg-transparent text-[15px] text-metin outline-none placeholder:text-ikincil"
        {...diger}
      />
    </label>
  );
}
