import { atlasMotoruOlustur } from './index';
import { atlasApi, type AtlasKaydi, type Koordinat } from '../api/atlas';
import '../index.css';

if (import.meta.env.DEV) void basla();

async function basla() {
  const dizin = await atlasApi.sinirDizini();
  const kap = document.querySelector<HTMLElement>('#atlas')!;
  const motor = atlasMotoruOlustur({
    kap,
    dizin,
    tema: 'acik',
    kip: 'tam',
    azaltilmisHareket: false,
    baslangic: { yil: 1141, kadraj: { merkez: [36, 58], yakinlik: 4.8 } },
  });
  const bilgi = document.querySelector('output')!;
  function yil(y: number) {
    motor.yilAyarla(y);
    bilgi.textContent = (y <= 0 ? 'MÖ ' + (1 - y) : y) + ' · Örnek kayıtlar · ' + dizin.atif;
  }
  motor.dinle((o) => {
    if (o.tur === 'hata') bilgi.textContent = o.mesaj;
    if (o.tur === 'kayit-secildi') motor.secimAyarla({ kayit: o.kayit, vurgulananDonem: null });
    console.info(o.tur, JSON.stringify(o));
  });
  const tarih = {
    edtf: '1141',
    gosterim: '1141',
    baslangic: 1141,
    bitis: 1141,
    yaklasik: false,
    belirsiz: false,
    ozgun: null,
  };
  function ornek(tip: AtlasKaydi['tip'], baslik: string, koordinat: Koordinat): AtlasKaydi {
    return {
      id: tip,
      tip,
      baslik,
      ozet: '',
      yol: '',
      tarih,
      koordinat: null,
      guzergah: [],
      baglantilar: tip === 'olay' ? ['kisi', 'kurum'] : [],
      devletler: [],
      projeler: [],
      onem: 1,
      nufus: null,
      konumlar: [
        {
          ad: baslik,
          sira: 0,
          yer: null,
          koordinat,
          tarih,
          tur: 'diger',
          kesinlik: tip === 'kisi' ? 'bolge' : 'kesin',
          yaricap_km: tip === 'kisi' ? 180 : null,
          dayanak: [],
        },
      ],
    };
  }
  motor.kayitlariAyarla([
    ornek('olay', 'Buluşma', [37, 60]),
    ornek('kisi', 'Seyyah', [43, 53]),
    ornek('kurum', 'Medrese', [33, 46]),
  ]);
  motor.secimAyarla({ kayit: 'olay', vurgulananDonem: null });
  yil(1141);
  Object.assign(window, { motor, yil });
}
