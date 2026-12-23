import { useEffect, useState, type FormEvent } from 'react';
import { isiGetir } from '../../api/isler';
import type { IsKaydi } from '../../api/tipler';
import { ApiHatasi } from '../../api/istemci';
import { Maskot, useGeciciMaskot, useGecis } from '../../bilesenler';
import { atifStiliAdi } from './AtifStiliDialogu';
import { hataMetni, sablonYukle, yazimIstek, yazimYolu, type SablonDurumu, type Stil } from './api';

export function BelgePaneli({ id, stil, stilSor, sablonDurumu, sablonGuncelle, bos, kaydedilmemis }: {
  id: string; stil: Stil | null; stilSor: (eksik?: boolean) => void;
  sablonDurumu: SablonDurumu; sablonGuncelle: (durum: SablonDurumu) => void;
  bos: boolean; kaydedilmemis: boolean;
}) {
  const [bicim, setBicim] = useState<'docx' | 'pdf'>('docx');
  const [isId, setIsId] = useState<number>();
  const [kayit, setKayit] = useState<IsKaydi>();
  const [bekliyor, setBekliyor] = useState(false);
  const [sablonYukleniyor, setSablonYukleniyor] = useState(false);
  const [hata, setHata] = useState('');
  const [beyan, setBeyan] = useState('');
  const [hal, goster] = useGeciciMaskot('standart');
  useGecis(kayit?.durum, (_, durum) => {
    if (durum === 'bitti') goster('alkis');
  });

  useEffect(() => {
    if (!isId) return;
    let timer: ReturnType<typeof setTimeout>;
    let iptal = false;
    const yokla = async () => {
      try {
        const is = await isiGetir(isId);
        if (iptal) return;
        setHata('');
        setKayit(is);
        if (is.durum === 'bekliyor' || is.durum === 'calisiyor') timer = setTimeout(yokla, 1500);
        else setBekliyor(false);
      } catch (hata) {
        if (iptal) return;
        setHata(hataMetni(hata));
        timer = setTimeout(yokla, 3000);
      }
    };
    void yokla();
    return () => { iptal = true; clearTimeout(timer); };
  }, [isId]);

  async function ciktiAl(event: FormEvent) {
    event.preventDefault();
    if (!stil) {
      stilSor();
      return;
    }
    setBekliyor(true);
    setKayit(undefined);
    setIsId(undefined);
    setHata('');
    try {
      const { is_id } = await yazimIstek<{ is_id: number }>(id, '/ciktilar', {
        yontem: 'POST', govde: { bicim },
      });
      setIsId(is_id);
    } catch (hata) {
      if (hata instanceof ApiHatasi && hata.kod === 'atif_stili_gerekli') stilSor(true);
      else setHata(hataMetni(hata));
      setBekliyor(false);
    }
  }

  async function beyanAl() {
    setHata('');
    try {
      const sonuc = await yazimIstek<{ metin: string }>(id, '/beyan');
      setBeyan(sonuc.metin);
    } catch (hata) {
      setHata(hataMetni(hata));
    }
  }

  async function dosyayiYukle(dosya: File) {
    setHata('');
    setSablonYukleniyor(true);
    try {
      const sonuc = await sablonYukle(id, dosya);
      sablonGuncelle(sonuc.sablon_durumu);
      setKayit(undefined);
      setIsId(undefined);
    } catch (hata) {
      setHata(hataMetni(hata));
    } finally {
      setSablonYukleniyor(false);
    }
  }

  const sablonMetni = {
    varsayilan: 'Türkiye’de yaygın tez biçimi kullanılıyor. Üniversitenin Word şablonunu yüklersen o kullanılır.',
    proje: 'Projeye ait Word şablonu kullanılıyor.',
    secim_gerekli: 'Proje şablonunu belirlemek için üniversitenin Word şablonunu yükle.',
  }[sablonDurumu];

  return (
    <section className="yazim-kart">
      <h2>Çıktı al</h2>
      <p><strong>Şablon</strong> · {sablonMetni}</p>
      <label className="yazim-dosya-secici">
        <input type="file" accept=".docx" className="yazim-gizli-dosya" aria-label="Üniversitenin Word şablonunu yükle"
          disabled={bekliyor || sablonYukleniyor} onChange={(e) => {
            const dosya = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (dosya) void dosyayiYukle(dosya);
          }} />
        <span className="yazim-dugme" aria-hidden="true">Üniversitenin Word şablonunu yükle</span>
      </label>
      {sablonYukleniyor && <p role="status">Şablon yükleniyor…</p>}
      <div className="yazim-satir yazim-satir--orta">
        <p><strong>Atıf stili</strong> · {stil ? atifStiliAdi(stil) : 'Henüz seçilmedi'}</p>
        <button type="button" disabled={bekliyor} onClick={() => stilSor()}>
          {stil ? 'Atıf stilini değiştir' : 'Atıf stilini seç'}
        </button>
      </div>
      <form className="yazim-satir" onSubmit={ciktiAl}>
        <label>Belge biçimi
          <select value={bicim} onChange={(e) => setBicim(e.target.value as typeof bicim)} disabled={bekliyor}>
            <option value="docx">Word (DOCX)</option><option value="pdf">PDF</option>
          </select>
        </label>
        <button className="yazim-birincil" disabled={bekliyor || sablonYukleniyor || (!!stil && (bos || kaydedilmemis))}>
          Belgeyi hazırla
        </button>
      </form>
      {kaydedilmemis && <p>Çıktı almadan önce bölümdeki değişiklikleri kaydet.</p>}
      {(bekliyor || kayit) && (
        <div className="flex flex-wrap items-center gap-2">
          {!hata && <Maskot hal={kayit?.durum === 'hata' ? 'sasirmis' : bekliyor ? 'okuyor' : hal} boyut={44} dekoratif />}
          {bekliyor && <p role="status">{kayit?.ilerleme_metni || 'Belge hazırlanıyor…'}</p>}
          {kayit?.durum === 'hata' && <p role="alert">{kayit.hata_mesaji || 'Belge hazırlanamadı.'}</p>}
          {kayit?.durum === 'bitti' && <>
            {kayit.ilerleme_metni && <p role="status">{kayit.ilerleme_metni}</p>}
            <a className="yazim-dugme" href={`${yazimYolu(id)}/ciktilar/${kayit.id}`}>Belgeyi indir</a>
          </>}
        </div>
      )}
      <h2>Yapay zekâ kullanım beyanı</h2>
      <div className="yazim-aciklama">
        <p>
          Yazdığın her paragrafın yanında kimin yazdığını gösteren küçük bir etiket durur:
          <strong> Sen</strong> (kendin yazdın), <strong>YZ · onaylı</strong> (yapay zekâ önerdi, sen okuyup onayladın)
          ya da <strong>Karma</strong> (yapay zekâ önerdi, sen değiştirdin).
        </p>
        <p>
          Birçok dergi ve üniversite, çalışmada yapay zekâdan yararlanıldıysa bunun açıkça belirtilmesini istiyor.
          Bu düğme etiketlere bakarak teslim edeceğin çalışmaya ekleyebileceğin hazır bir beyan cümlesi yazar.
          Böylece metnin hangi kısmının sana ait olduğunu her zaman bilirsin; hocan ya da jüri sorduğunda da hazırlıklı olursun.
        </p>
      </div>
      <button type="button" onClick={() => void beyanAl()} disabled={kaydedilmemis}>Beyan taslağını getir</button>
      {beyan && <textarea aria-label="Yapay zekâ kullanım beyanı taslağı" readOnly value={beyan} rows={4} />}
      {hata && <div className="flex items-center gap-2">
        <Maskot hal="sasirmis" boyut={44} dekoratif />
        <p role="alert">{hata}</p>
      </div>}
    </section>
  );
}
