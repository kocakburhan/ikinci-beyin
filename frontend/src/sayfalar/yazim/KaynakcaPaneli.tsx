import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { hataMetni, yazimIstek, type Kaynak, type YazimProjesi } from './api';
import { Metin } from './Metin';

export function KaynakcaPaneli({ proje, ekle }: {
  proje: YazimProjesi; ekle: (kaynak: Kaynak[]) => void;
}) {
  const [bicim, setBicim] = useState<'doi' | 'isbn' | 'bibtex' | 'ris'>('doi');
  const [metin, setMetin] = useState('');
  const [dosyaAdi, setDosyaAdi] = useState('');
  const [bekliyor, setBekliyor] = useState(false);
  const [mesaj, setMesaj] = useState('');
  const [hata, setHata] = useState('');
  const dosyaBicimi = bicim === 'ris' || bicim === 'bibtex';
  const projeKaynaklari = proje.kaynaklar
    .filter((kaynak) => kaynak.projede)
    .sort((a, b) => a.baslik.localeCompare(b.baslik, 'tr'));

  async function iceAktar(event: FormEvent) {
    event.preventDefault();
    setBekliyor(true);
    setHata('');
    setMesaj('');
    try {
      const kayitlar = await yazimIstek<Kaynak[]>(proje.id, '/kaynakca', {
        yontem: 'POST', govde: { bicim, metin },
      });
      ekle(kayitlar);
      setMesaj(`${kayitlar.length} kaynak bu projeye bağlandı.`);
      setMetin('');
      setDosyaAdi('');
    } catch (hata) {
      setHata(hataMetni(hata));
    } finally {
      setBekliyor(false);
    }
  }

  async function dosyaOku(dosya?: File) {
    setHata('');
    setMetin('');
    if (!dosya) return;
    if (dosya.size > 1_000_000) {
      setHata('Kaynakça dosyası 1 MB sınırını aşıyor.');
      return;
    }
    try {
      setMetin(await dosya.text());
    } catch {
      setHata('Kaynakça dosyası okunamadı.');
    }
  }

  return (
    <>
      <section className="yazim-kart">
        <h2>Literatür matrisi</h2>
        {proje.matris.sutunlar.length > 0 ? (
          <div className="yazim-tablo">
            <table>
              <thead><tr>{proje.matris.sutunlar.map((sutun, i) => <th scope="col" key={i}>{sutun}</th>)}</tr></thead>
              <tbody>{proje.matris.satirlar.map((satir, i) => (
                <tr key={i}>{satir.map((hucre, j) => j === 0 ? (
                  <th scope="row" key={j}><Metin metin={hucre} wiki={proje.wiki} /></th>
                ) : <td key={j}><Metin metin={hucre} wiki={proje.wiki} /></td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p>Proje sohbetinde kaynakları ve temaları karşılaştırarak matrisi oluşturabilirsin.</p>}
      </section>
      <section className="yazim-kart">
        <h2>Kaynakça</h2>
        {projeKaynaklari.length ? (
          <ul className="yazim-kaynakca-listesi" aria-label="Bu projenin kaynakları">
            {projeKaynaklari.map((kaynak) => (
              <li key={kaynak.citekey}>
                <Link to={`/okuyucu/kaynak/${encodeURIComponent(kaynak.citekey)}`}>{kaynak.baslik}</Link>
              </li>
            ))}
          </ul>
        ) : <p>Bu projeye henüz kaynak bağlanmadı. Aşağıdan ekleyebilir ya da kütüphanendeki bir kaynağı projeye bağlayabilirsin.</p>}
        <form className="yazim-satir" onSubmit={iceAktar}>
          <label>Kaynak ekleme yöntemi
            <select value={bicim} onChange={(e) => { setBicim(e.target.value as typeof bicim); setMetin(''); setDosyaAdi(''); }} disabled={bekliyor}>
              <option value="doi">DOI</option><option value="isbn">ISBN</option>
              <option value="bibtex">BibTeX dosyası</option><option value="ris">RIS dosyası</option>
            </select>
          </label>
          {dosyaBicimi ? <label key={bicim} className="yazim-dosya-secici">
            <input type="file" accept={bicim === 'ris' ? '.ris' : '.bib,.bibtex'} className="yazim-gizli-dosya"
              aria-label="Kaynakça dosyası"
              onChange={(e) => {
                const dosya = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                setDosyaAdi(dosya?.name ?? '');
                void dosyaOku(dosya);
              }}
              disabled={bekliyor} />
            <span className="yazim-dugme" aria-hidden="true">Kaynakça dosyası seç</span>
            {dosyaAdi && <span className="yazim-dosya-adi">{dosyaAdi}</span>}
          </label> : <label>{bicim.toUpperCase()}
            <input value={metin} onChange={(e) => setMetin(e.target.value)} maxLength={512} disabled={bekliyor} />
          </label>}
          <button className="yazim-birincil" disabled={bekliyor || !metin.trim()}>
            {bekliyor ? 'Kaynak aranıyor…' : dosyaBicimi ? 'İçe aktar' : 'Künyeyi bul ve ekle'}
          </button>
        </form>
        {mesaj && <p role="status">{mesaj}</p>}
        {hata && <p role="alert">{hata}</p>}
      </section>
    </>
  );
}
