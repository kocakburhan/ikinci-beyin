import { Link } from 'react-router';
import { Maskot } from '../../bilesenler';
import { DERECE_ADLARI, vadeMetni } from './tarihler';
import type { Derece, Flashcard } from './tipler';

export interface OturumSonucu {
  kart: Flashcard;
  derece: Derece;
}

export interface OturumSonuProps {
  tur: 'planli' | 'alistirma';
  /** Kapsamda hiç kart yok (henüz kart üretilmemiş). */
  hicKartYok: boolean;
  projeId: string | null;
  sonuclar: OturumSonucu[];
  /** Şimdiden sonraki en yakın gerçek vade (unix sn). */
  sonrakiVade: number | null;
  /** Bugünkü yeni kart sınırı dolduğu için bekleyen yeni kart sayısı (0 ise yok). */
  sinirdaBekleyenYeni: number;
  onZorCalis: (kartlar: Flashcard[]) => void;
  onRapor: () => void;
  onOturumaDon?: () => void;
  onKartEkle?: () => void;
}

export function OturumSonu({
  tur,
  hicKartYok,
  projeId,
  sonuclar,
  sonrakiVade,
  sinirdaBekleyenYeni,
  onZorCalis,
  onRapor,
  onOturumaDon,
  onKartEkle,
}: OturumSonuProps) {
  if (hicKartYok && tur === 'planli') {
    return (
      <div className="tekrar-bitis">
        <Maskot boyut={112} hal="uyuyor" dekoratif />
        <h2>Henüz kart yok</h2>
        <p>
          {projeId ? 'Bu derste henüz tekrar kartı yok.' : 'Henüz tekrar kartın yok.'} Bir ders sohbetinde beyinden
          çalıştığın konu için kart hazırlamasını isteyebilirsin.
        </p>
        <div className="tekrar-bitis-eylemler">
          <Link className="tekrar-dugme-birincil" to={projeId ? `/projeler/${encodeURIComponent(projeId)}` : '/projeler'}>
            Sohbete git
          </Link>
          {onKartEkle ? (
            <button type="button" className="tekrar-dugme-cizgili" onClick={onKartEkle}>
              Kart ekle
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  // Aynı kart birden çok kez çalışıldıysa en son derece geçerlidir.
  const sonDerece = new Map<string, OturumSonucu>();
  for (const s of sonuclar) sonDerece.set(`${s.kart.proje_id}/${s.kart.kart_id}`, s);
  const zorlar = [...sonDerece.values()].filter((s) => s.derece <= 2).map((s) => s.kart);
  const sayim = [0, 0, 0, 0];
  for (const s of sonuclar) sayim[s.derece - 1] += 1;
  const calisilan = sonDerece.size;

  return (
    <div className="tekrar-bitis">
      <Maskot boyut={112} hal={calisilan ? 'alkis' : 'uyuyor'} dekoratif />
      <h2>{tur === 'alistirma' ? 'Alıştırma tamam' : calisilan ? 'Oturum tamamlandı' : 'Şu an tekrar edilecek kart yok'}</h2>
      {calisilan ? (
        <p>
          {calisilan} kart çalıştın
          {sonuclar.length !== calisilan ? ` (${sonuclar.length} değerlendirme)` : ''}.{' '}
          {zorlar.length
            ? `${zorlar.length} kartı yeniden çalışabilirsin${tur === 'planli' ? '; bu çalışma tekrar tarihlerini değiştirmez' : ''}.`
            : 'Bütün kartları “İyi” ya da “Kolay” olarak işaretledin.'}
        </p>
      ) : null}
      {calisilan ? (
        <ul className="tekrar-bitis-dereceler" aria-label="Derecelerin">
          {sayim.map((n, i) =>
            n ? (
              <li key={DERECE_ADLARI[i]} className={`tekrar-derece-etiketi tekrar-derece-${i + 1}`}>
                {DERECE_ADLARI[i]} · {n}
              </li>
            ) : null,
          )}
        </ul>
      ) : null}
      {tur === 'planli' ? (
        <p>
          {sonrakiVade !== null
            ? `Sıradaki tekrar ${vadeMetni(sonrakiVade)}.`
            : sinirdaBekleyenYeni
              ? ''
              : 'Şimdilik planlanmış başka tekrar yok.'}
          {sinirdaBekleyenYeni
            ? ` Bugünkü yeni kart sınırına ulaştın; ${sinirdaBekleyenYeni} yeni kart yarın sırayla açılacak.`
            : ''}
        </p>
      ) : null}
      <div className="tekrar-bitis-eylemler">
        {zorlar.length ? (
          <button type="button" className="tekrar-dugme-birincil" onClick={() => onZorCalis(zorlar)}>
            Zorlandıklarımı çalış
          </button>
        ) : null}
        {!calisilan && onKartEkle ? (
          <button type="button" className="tekrar-dugme-cizgili" onClick={onKartEkle}>
            Kart ekle
          </button>
        ) : null}
        {tur === 'alistirma' && onOturumaDon ? (
          <button type="button" className="tekrar-dugme-cizgili" onClick={onOturumaDon}>
            Oturuma dön
          </button>
        ) : (
          <button type="button" className="tekrar-dugme-cizgili" onClick={onRapor}>
            Raporu gör
          </button>
        )}
      </div>
    </div>
  );
}
