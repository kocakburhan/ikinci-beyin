import type { TakvimHedefi } from '../../api';
import { HedefKarti } from './HedefKarti';
import { aySonu, gunEkle, haftaBasi } from './tarih';
import type { TakvimGorunumOzellikleri } from './tipler';
import './takvim-belirtec.css';
import './liste.css';

interface HedefBolumu {
  anahtar: 'hafta' | 'ay' | 'uzun' | 'biten';
  baslik: string;
  hedefler: TakvimHedefi[];
}

export function HedeflerGorunumu({
  veri,
  eylemler,
  projeler,
  ayarlar,
}: TakvimGorunumOzellikleri) {
  const bugunGun = veri.bugun;
  const haftaSonu = gunEkle(haftaBasi(bugunGun), 6);
  const ayinSonu = aySonu(bugunGun);

  const hafta: TakvimHedefi[] = [];
  const ay: TakvimHedefi[] = [];
  const uzun: TakvimHedefi[] = [];
  const biten: TakvimHedefi[] = [];

  for (const hedef of veri.hedefler) {
    const tamamlandiVeyaBirakildi =
      hedef.durum === 'birakildi' || hedef.oran >= 1 || hedef.bitis < bugunGun;

    if (tamamlandiVeyaBirakildi) {
      biten.push(hedef);
    } else if (hedef.donem === 'hafta' || hedef.bitis <= haftaSonu) {
      hafta.push(hedef);
    } else if (hedef.donem === 'ay' || hedef.bitis <= ayinSonu) {
      ay.push(hedef);
    } else {
      uzun.push(hedef);
    }
  }

  const tumBolumler: HedefBolumu[] = [
    { anahtar: 'hafta', baslik: 'Bu hafta', hedefler: hafta },
    { anahtar: 'ay', baslik: 'Bu ay', hedefler: ay },
    { anahtar: 'uzun', baslik: 'Uzun dönem', hedefler: uzun },
    { anahtar: 'biten', baslik: 'Biten / bırakılan', hedefler: biten },
  ];
  const bolumler = tumBolumler.filter((b) => b.hedefler.length > 0);

  return (
    <div className="tk tk-liste-sayfa takvim-liste-sayfa">
      <div className="inside">
        {bolumler.length === 0 ? (
          <p className="empty">
            Henüz eklenmiş bir hedef yok; bu hafta için küçük bir hedefle başlayabilirsin.
          </p>
        ) : (
          <div className="tk-gruplar">
            {bolumler.map((bolum) => (
              <section key={bolum.anahtar} className="tk-bolum takvim-bolum">
                <div className="row spread takvim-bolum__baslik-satiri">
                  <h2 className="takvim-bolum__baslik tk-grup-baslik">{bolum.baslik}</h2>
                  <span className="badge takvim-bolum__sayi">{bolum.hedefler.length}</span>
                </div>
                <div className="tk-hedef-izgara">
                  {bolum.hedefler.map((hedef) => (
                    <HedefKarti
                      key={hedef.id}
                      hedef={hedef}
                      bugun={bugunGun}
                      gorevler={veri.gorevler}
                      projeler={projeler}
                      eylemler={eylemler}
                      ayarlar={ayarlar}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
