export interface BlokUyariProps {
  tur: string;
  baslik?: string;
  hata: string;
}

export function BlokUyari({ tur, baslik, hata }: BlokUyariProps) {
  return (
    <aside
      role="alert"
      data-blok-uyari="true"
      className="ib-blok-kart"
      style={{
        backgroundColor: 'var(--oku-hata-zemin)',
        borderColor: 'var(--oku-hata-cizgi)',
        color: 'var(--oku-hata-metin)',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 4 }}>
        {baslik ? `${baslik} (${tur})` : `Blok gösterilemedi (${tur})`}
      </div>
      <div style={{ fontSize: 14, color: 'var(--oku-metin)' }}>{hata}</div>
    </aside>
  );
}
