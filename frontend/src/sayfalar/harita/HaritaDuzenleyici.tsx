import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { kaynakBasligi, kaynaklariGetir, type KaynakGorunumu } from '../../api/kaynaklar';
import { wikiListesiGetir } from '../ansiklopedi/api';
import type { WikiSayfaOzeti } from '../ansiklopedi/tipler';
import { RenkSecici } from './RenkSecici';
import type { HaritaDuzenleyiciOzellikleri } from './tipler';
import './duzenleyici.css';

function tekSatirYap(metin: string): string {
  return metin.replace(/\r?\n|\r/g, ' ');
}

function boyutAyarla(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

export function HaritaDuzenleyici({
  dugum,
  projeId,
  dalRengi,
  renkOdakli = false,
  ilkKardes,
  sonKardes,
  onDegistir,
  onSiraDegistir,
  onKapat,
}: HaritaDuzenleyiciOzellikleri) {
  const baslikId = useId();
  const aciklamaId = useId();
  const ansiklopediId = useId();
  const kaynakId = useId();
  const sayfaNoId = useId();

  const [baslik, setBaslik] = useState(dugum.baslik);
  const [aciklama, setAciklama] = useState(dugum.aciklama);

  const [wikiSorgu, setWikiSorgu] = useState('');
  const [wikiSonuclar, setWikiSonuclar] = useState<WikiSayfaOzeti[]>([]);
  const [wikiAraniyor, setWikiAraniyor] = useState(false);
  const [wikiHata, setWikiHata] = useState<string | null>(null);
  const [wikiAdlari, setWikiAdlari] = useState<Record<string, string>>({});

  const [kaynakSorgu, setKaynakSorgu] = useState('');
  const [sayfaNo, setSayfaNo] = useState('');
  const [kaynakSonuclar, setKaynakSonuclar] = useState<KaynakGorunumu[]>([]);
  const [kaynakAraniyor, setKaynakAraniyor] = useState(false);
  const [kaynakHata, setKaynakHata] = useState<string | null>(null);

  const baslikRef = useRef<HTMLTextAreaElement>(null);
  const aciklamaRef = useRef<HTMLTextAreaElement>(null);
  const renkBolumuRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setBaslik(dugum.baslik);
  }, [dugum.id, dugum.baslik]);

  useEffect(() => {
    setAciklama(dugum.aciklama);
  }, [dugum.id, dugum.aciklama]);

  useLayoutEffect(() => {
    boyutAyarla(baslikRef.current);
  }, [baslik, dugum.id]);

  useLayoutEffect(() => {
    boyutAyarla(aciklamaRef.current);
  }, [aciklama, dugum.id]);

  useEffect(() => {
    if (!renkOdakli) return;
    const bolum = renkBolumuRef.current;
    if (!bolum) return;
    if (typeof bolum.scrollIntoView === 'function') {
      bolum.scrollIntoView({ block: 'nearest' });
    }
    bolum.focus();
  }, [renkOdakli, dugum.id]);

  useEffect(() => {
    const q = wikiSorgu.trim();
    if (!q) {
      setWikiSonuclar([]);
      setWikiAraniyor(false);
      setWikiHata(null);
      return;
    }

    const iptal = new AbortController();
    setWikiAraniyor(true);
    setWikiHata(null);
    const zamanlayici = setTimeout(() => {
      wikiListesiGetir({ q, proje_id: projeId, limit: 8 }, iptal.signal)
        .then((yanit) => {
          setWikiSonuclar(yanit.sayfalar);
          setWikiAraniyor(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setWikiSonuclar([]);
          setWikiHata('Ansiklopedi araması yapılamadı.');
          setWikiAraniyor(false);
        });
    }, 200);

    return () => {
      clearTimeout(zamanlayici);
      iptal.abort();
    };
  }, [wikiSorgu, projeId]);

  useEffect(() => {
    const q = kaynakSorgu.trim();
    if (!q) {
      setKaynakSonuclar([]);
      setKaynakAraniyor(false);
      setKaynakHata(null);
      return;
    }

    const iptal = new AbortController();
    setKaynakAraniyor(true);
    setKaynakHata(null);
    const zamanlayici = setTimeout(() => {
      kaynaklariGetir({ q, projeId }, iptal.signal)
        .then((yanit) => {
          setKaynakSonuclar(yanit.slice(0, 8));
          setKaynakAraniyor(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setKaynakSonuclar([]);
          setKaynakHata('Kaynak araması yapılamadı.');
          setKaynakAraniyor(false);
        });
    }, 200);

    return () => {
      clearTimeout(zamanlayici);
      iptal.abort();
    };
  }, [kaynakSorgu, projeId]);

  function ansiklopediEkle(sayfa: WikiSayfaOzeti) {
    setWikiAdlari((onceki) => ({ ...onceki, [sayfa.id]: sayfa.baslik }));
    if (!dugum.ansiklopedi.includes(sayfa.id)) {
      onDegistir({ ansiklopedi: [...dugum.ansiklopedi, sayfa.id] });
    }
    setWikiSorgu('');
    setWikiSonuclar([]);
  }

  function ansiklopediKaldir(id: string) {
    onDegistir({ ansiklopedi: dugum.ansiklopedi.filter((x) => x !== id) });
  }

  function kaynakEkle(kaynak: KaynakGorunumu) {
    const temizSayfa = sayfaNo.trim();
    const atif = temizSayfa ? `[@${kaynak.citekey}, s. ${temizSayfa}]` : `[@${kaynak.citekey}]`;
    if (!dugum.kaynaklar.includes(atif)) {
      onDegistir({ kaynaklar: [...dugum.kaynaklar, atif] });
    }
    setKaynakSorgu('');
    setSayfaNo('');
    setKaynakSonuclar([]);
  }

  function kaynakKaldir(atif: string) {
    onDegistir({ kaynaklar: dugum.kaynaklar.filter((x) => x !== atif) });
  }

  return (
    <aside className="harita-duzenleyici" aria-label="Kutu düzenleyici">
      <div className="harita-duzenleyici-ust">
        <h2 className="harita-duzenleyici-baslik">Kutuyu düzenle</h2>
        <button
          type="button"
          className="harita-duzenleyici-kapat"
          onClick={onKapat}
        >
          Kapat
        </button>
      </div>

      <div className="harita-duzenleyici-govde">
        <div className="harita-alan">
          <label className="harita-etiket" htmlFor={baslikId}>
            Başlık
          </label>
          <textarea
            ref={baslikRef}
            id={baslikId}
            rows={1}
            className="harita-yazi-alani harita-yazi-alani-baslik"
            value={baslik}
            placeholder="Kutu başlığı"
            onChange={(e) => {
              const temiz = tekSatirYap(e.target.value);
              setBaslik(temiz);
              onDegistir({ baslik: temiz });
            }}
          />
        </div>

        <div className="harita-alan">
          <label className="harita-etiket" htmlFor={aciklamaId}>
            Açıklama
          </label>
          <textarea
            ref={aciklamaRef}
            id={aciklamaId}
            rows={3}
            className="harita-yazi-alani"
            value={aciklama}
            placeholder="Not veya açıklama ekle"
            onChange={(e) => {
              const yeni = e.target.value;
              setAciklama(yeni);
              onDegistir({ aciklama: yeni });
            }}
          />
        </div>

        <div className="harita-alan">
          <label className="harita-etiket" htmlFor={ansiklopediId}>
            Ansiklopedi bağlantısı
          </label>
          {dugum.ansiklopedi.length > 0 ? (
            <ul className="harita-cip-listesi">
              {dugum.ansiklopedi.map((id) => (
                <li key={id} className="harita-cip">
                  <span className="harita-cip-metin">{wikiAdlari[id] ?? id}</span>
                  <button
                    type="button"
                    className="harita-cip-kaldir"
                    aria-label={`${wikiAdlari[id] ?? id} bağlantısını kaldır`}
                    onClick={() => ansiklopediKaldir(id)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            id={ansiklopediId}
            type="search"
            className="harita-girdi"
            value={wikiSorgu}
            placeholder="Ansiklopedide ara…"
            onChange={(e) => setWikiSorgu(e.target.value)}
          />
          {wikiAraniyor ? <p className="harita-durum">Aranıyor…</p> : null}
          {wikiHata ? <p className="harita-hata">{wikiHata}</p> : null}
          {wikiSonuclar.length > 0 ? (
            <ul className="harita-arama-listesi" aria-label="Ansiklopedi arama sonuçları">
              {wikiSonuclar.map((sayfa) => (
                <li key={sayfa.id}>
                  <button
                    type="button"
                    className="harita-arama-oge"
                    onClick={() => ansiklopediEkle(sayfa)}
                  >
                    <span>{sayfa.baslik}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="harita-alan">
          <label className="harita-etiket" htmlFor={kaynakId}>
            Kaynak
          </label>
          {dugum.kaynaklar.length > 0 ? (
            <ul className="harita-cip-listesi">
              {dugum.kaynaklar.map((atif) => (
                <li key={atif} className="harita-cip">
                  <span className="harita-cip-metin">{atif}</span>
                  <button
                    type="button"
                    className="harita-cip-kaldir"
                    aria-label={`${atif} kaynağını kaldır`}
                    onClick={() => kaynakKaldir(atif)}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="harita-kaynak-girdiler">
            <input
              id={kaynakId}
              type="search"
              className="harita-girdi"
              value={kaynakSorgu}
              placeholder="Kütüphanede ara…"
              onChange={(e) => setKaynakSorgu(e.target.value)}
            />
            <input
              id={sayfaNoId}
              type="text"
              className="harita-girdi harita-girdi-sayfa"
              aria-label="Sayfa numarası"
              value={sayfaNo}
              placeholder="Sayfa"
              onChange={(e) => setSayfaNo(e.target.value)}
            />
          </div>
          {kaynakAraniyor ? <p className="harita-durum">Aranıyor…</p> : null}
          {kaynakHata ? <p className="harita-hata">{kaynakHata}</p> : null}
          {kaynakSonuclar.length > 0 ? (
            <ul className="harita-arama-listesi" aria-label="Kaynak arama sonuçları">
              {kaynakSonuclar.map((kaynak) => (
                <li key={kaynak.citekey}>
                  <button
                    type="button"
                    className="harita-arama-oge"
                    onClick={() => kaynakEkle(kaynak)}
                  >
                    <span>{kaynakBasligi(kaynak.kunye.baslik)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <section
          ref={renkBolumuRef}
          tabIndex={-1}
          className="harita-alan harita-renk-bolumu"
          aria-label="Renk"
        >
          <span className="harita-etiket">Renk</span>
          <RenkSecici
            deger={dugum.renk}
            dalRengi={dalRengi}
            onSec={(renk) => onDegistir({ renk })}
          />
        </section>

        <section className="harita-alan" aria-label="Sıra">
          <span className="harita-etiket">Sıra</span>
          <div className="harita-sira-dugmeler">
            <button
              type="button"
              className="harita-sira-dugme"
              disabled={ilkKardes}
              onClick={() => onSiraDegistir(-1)}
            >
              Yukarı
            </button>
            <button
              type="button"
              className="harita-sira-dugme"
              disabled={sonKardes}
              onClick={() => onSiraDegistir(1)}
            >
              Aşağı
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
}
