const YOLLAR: Record<string, string> = {
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  metin: 'M5 6h14M5 11h14M5 16h9',
  foto: 'M4 7h3l2-2h6l2 2h3v12H4zM12 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  ses: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  dosya: 'M7 3h7l5 5v13H7zM14 3v5h5',
};

/** Yakalama türüne göre küçük çizgi ikonu. */
export function TurIkonu({ tur, boyut = 20 }: { tur: string; boyut?: number }) {
  const anahtar = tur in YOLLAR ? tur : 'dosya';
  return (
    <svg
      width={boyut}
      height={boyut}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-tur={tur}
    >
      <path d={YOLLAR[anahtar]} />
    </svg>
  );
}
