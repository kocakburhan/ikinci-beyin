import { useEffect, useRef, useState, type ReactNode } from 'react';
import { hataMetni, yazimIstek, type Stil } from './api';
import { Maskot } from '../../bilesenler';

const stiller = {
  isnad: {
    ad: 'İSNAD 2',
    aciklama: 'Türkiye’de tarih ve ilahiyat dergilerinde yaygındır. Atıflar dipnotta gösterilir.',
    ornek: <>Halil İnalcık, <i>The Ottoman Empire: The Classical Age, 1300–1600</i> (London: Weidenfeld and Nicolson, 1973), 12.</>,
  },
  chicago: {
    ad: 'Chicago',
    aciklama: 'Uluslararası tarih yayınlarında yaygındır. Atıflar dipnotta gösterilir.',
    ornek: <>Halil İnalcık, <i>The Ottoman Empire: The Classical Age, 1300–1600</i> (Weidenfeld and Nicolson, 1973), 12.</>,
  },
  apa: {
    ad: 'APA 7',
    aciklama: 'Sosyal bilimlerde yaygındır. Metin içinde yazarın soyadı ve yayın yılı gösterilir.',
    ornek: <>(İnalcık, 1973, s. 12)</>,
  },
} satisfies Record<Stil, { ad: string; aciklama: string; ornek: ReactNode }>;

export function atifStiliAdi(stil: Stil) {
  return stiller[stil].ad;
}

export function AtifStiliDialogu({ id, mevcut, kapat, kaydedildi }: {
  id: string;
  mevcut: Stil | null;
  kapat: () => void;
  kaydedildi: (stil: Stil) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [stil, setStil] = useState(mevcut);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState('');

  useEffect(() => {
    const pencere = dialog.current;
    if (!pencere) return;
    if (typeof pencere.showModal === 'function') {
      pencere.showModal();
      return () => pencere.close();
    }
    pencere.open = true;
  }, []);

  async function kaydet() {
    if (!stil || bekliyor) return;
    setBekliyor(true);
    setHata('');
    try {
      const veri = await yazimIstek<{ atif_stili: Stil }>(id, '/atif-stili', {
        yontem: 'PUT', govde: { stil },
      });
      kaydedildi(veri.atif_stili);
    } catch (hata) {
      setHata(hataMetni(hata));
    } finally {
      setBekliyor(false);
    }
  }

  return (
    <dialog ref={dialog} className="yazim-stil-penceresi" aria-labelledby="yazim-stil-baslik"
      onCancel={(e) => { e.preventDefault(); if (!bekliyor) kapat(); }}>
      <form onSubmit={(e) => { e.preventDefault(); void kaydet(); }}>
        <h2 id="yazim-stil-baslik" className="flex items-center gap-2">
          <Maskot hal="dusunceli" boyut={44} dekoratif />
          Atıf stilini seç
        </h2>
        <fieldset disabled={bekliyor} aria-label="Atıf stilleri">
          {(Object.keys(stiller) as Stil[]).map((deger) => {
            const secenek = stiller[deger];
            return (
              <label key={deger} className="yazim-stil-secenegi">
                <input type="radio" name="atif-stili" value={deger} checked={stil === deger}
                  onChange={() => setStil(deger)} aria-labelledby={`yazim-stil-${deger}`}
                  aria-describedby={`yazim-stil-aciklama-${deger}`} />
                <span>
                  <strong id={`yazim-stil-${deger}`}>{secenek.ad}</strong>
                  <span id={`yazim-stil-aciklama-${deger}`}>{secenek.aciklama}</span>
                  <small>{deger === 'apa' ? 'Metin içinde' : 'Dipnotta'} {secenek.ornek}</small>
                </span>
              </label>
            );
          })}
        </fieldset>
        {hata && <p role="alert">{hata}</p>}
        <div className="yazim-satir yazim-editor-alt">
          <button type="button" onClick={kapat} disabled={bekliyor}>{mevcut ? 'Vazgeç' : 'Daha sonra'}</button>
          <button className="yazim-birincil" disabled={!stil || stil === mevcut || bekliyor}>
            {bekliyor ? 'Kaydediliyor…' : 'Atıf stilini kaydet'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
