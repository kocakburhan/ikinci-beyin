import gravurUrl from './gravur.svg';

export interface GravurProps {
  /** Cevap açıkken ya da içerik uzunken gravürü metnin arkasında soluklaştırır. */
  soluk?: boolean;
  className?: string;
}

/** Kartın alt kenarındaki dekoratif gravür (tek ölçeklenebilir SVG). */
export function Gravur({ soluk = false, className = '' }: GravurProps) {
  return (
    <img
      src={gravurUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`tekrar-gravur${soluk ? ' tekrar-gravur--soluk' : ''}${className ? ` ${className}` : ''}`}
    />
  );
}
