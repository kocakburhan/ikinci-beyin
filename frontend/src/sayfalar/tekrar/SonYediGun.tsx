import { TekrarIkonu } from './tekrarIkonlari';
import type { GunOzeti } from './tipler';
import './grafik.css';

export interface SonYediGunProps {
  gunler: GunOzeti[];
  seri: { gun: number; bugun_calisildi: boolean };
  bugun: string;
  onGun: (gun: string) => void;
}

const AYLAR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const HAFTA_GUNLERI = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function gunParcala(gun: string): { gun: number; ay: number; haftaGunu: number } {
  const [yil, ay, gunSayisi] = gun.split('-').map(Number);
  const tarih = new Date(Date.UTC(yil, ay - 1, gunSayisi));
  return { gun: gunSayisi, ay, haftaGunu: tarih.getUTCDay() };
}

function tarihEtiketi(gun: string): string {
  const parca = gunParcala(gun);
  return `${parca.gun} ${AYLAR[parca.ay - 1] ?? ''}`.trim();
}

function kisaGunAdi(gun: string): string {
  return HAFTA_GUNLERI[gunParcala(gun).haftaGunu] ?? '';
}

export function SonYediGun({ gunler, seri, bugun, onGun }: SonYediGunProps) {
  const sirali = [...gunler].sort((a, b) => a.gun.localeCompare(b.gun));
  const toplamKart = gunler.reduce((toplam, g) => toplam + g.kart, 0);
  const toplamDegerlendirme = gunler.reduce((toplam, g) => toplam + g.degerlendirme, 0);
  const enBuyuk = gunler.reduce((enBuyukKart, g) => Math.max(enBuyukKart, g.kart), 0);
  const ozetEki =
    toplamKart === toplamDegerlendirme
      ? 'kart çalışıldı'
      : `kart · ${toplamDegerlendirme} değerlendirme`;

  return (
    <section className="tekrar-kutu tekrar-son-hafta" aria-labelledby="tekrar-son-hafta-baslik">
      <div className="tekrar-son-hafta-ust">
        <h3 id="tekrar-son-hafta-baslik">Son 7 gün</h3>
        {seri.gun > 0 ? (
          <span className="tekrar-seri-rozet">
            <TekrarIkonu ad="flame" boyut={16} />
            {seri.gun} gün
          </span>
        ) : (
          <span className="tekrar-seri-yok">Seri yok</span>
        )}
      </div>
      <p className="tekrar-hafta-ozet">
        <b>{toplamKart}</b> {ozetEki}
      </p>

      <div className="tekrar-hafta" role="group" aria-label="Son 7 günün kartları">
        {sirali.map((g) => {
          const bugunMu = g.gun === bugun;
          const yukseklik =
            enBuyuk === 0 ? '3px' : `${Math.max(0, (g.kart / enBuyuk) * 100)}%`;
          return (
            <button
              key={g.gun}
              type="button"
              className={`tekrar-hafta-gun${bugunMu ? ' tekrar-hafta-gun--bugun' : ''}`}
              aria-label={`${tarihEtiketi(g.gun)} · ${g.kart} kart, ${g.degerlendirme} değerlendirme`}
              aria-current={bugunMu ? 'date' : undefined}
              onClick={() => onGun(g.gun)}
            >
              <span className="tekrar-hafta-sayi">{g.kart}</span>
              <span className="tekrar-hafta-cubuk-alan" aria-hidden="true">
                <i
                  className={`tekrar-hafta-cubuk${bugunMu ? ' tekrar-hafta-cubuk--bugun' : ''}`}
                  style={{ height: yukseklik }}
                />
              </span>
              <span className="tekrar-hafta-gun-adi">{kisaGunAdi(g.gun)}</span>
            </button>
          );
        })}
      </div>

      <table className="tekrar-ekran-okuyucu">
        <caption>Son 7 gün çizelgesi</caption>
        <thead>
          <tr>
            <th scope="col">Gün</th>
            <th scope="col">Kart</th>
            <th scope="col">Değerlendirme</th>
          </tr>
        </thead>
        <tbody>
          {sirali.map((g) => (
            <tr key={g.gun}>
              <th scope="row">{tarihEtiketi(g.gun)}</th>
              <td>{g.kart}</td>
              <td>{g.degerlendirme}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
