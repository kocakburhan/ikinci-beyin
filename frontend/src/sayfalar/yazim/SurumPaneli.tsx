import { useEffect, useState } from 'react';
import { bolumYolu, hataMetni, yazimIstek, type Bolum, type Surum } from './api';

const tarih = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const yazarlar: Record<string, string> = { kullanici: 'Sen', ajan: 'Beyin', sistem: 'Sistem' };

/** Kayıt mesajındaki iç işaretleri ("[Tur #6]", "[..., iş #10]") kullanıcıya göstermez. */
export function surumMesaji(mesaj: string): string {
  const sade = mesaj.replace(/\s*\[[^\]]*#\d+\]\s*$/, '').trim();
  return sade === 'Sohbet değişiklikleri' ? 'Sohbette yapılan değişiklikler' : sade || mesaj;
}

export function SurumPaneli({ id, bolum, kirli, kaydet }: {
  id: string; bolum: Bolum; kirli: boolean; kaydet: (bolum: Bolum) => void;
}) {
  const [surumler, setSurumler] = useState<Surum[]>([]);
  const [eski, setEski] = useState('');
  const [yeni, setYeni] = useState('');
  const [fark, setFark] = useState<string>();
  const [hata, setHata] = useState('');
  const [mesaj, setMesaj] = useState('');
  const [bekliyor, setBekliyor] = useState(true);
  const yol = bolumYolu(bolum.id);

  useEffect(() => {
    const iptal = new AbortController();
    setBekliyor(true);
    setFark(undefined);
    void yazimIstek<Surum[]>(id, yol + '/gecmis', { signal: iptal.signal }).then((kayitlar) => {
      setSurumler(kayitlar);
      setYeni(kayitlar[0]?.commit ?? '');
      setEski(kayitlar[1]?.commit ?? kayitlar[0]?.commit ?? '');
    }).catch((hata) => {
      if (!iptal.signal.aborted) setHata(hataMetni(hata));
    }).finally(() => { if (!iptal.signal.aborted) setBekliyor(false); });
    return () => iptal.abort();
  }, [id, yol, bolum.surum]);

  async function karsilastir() {
    setBekliyor(true);
    setHata('');
    setMesaj('');
    try {
      const sorgu = new URLSearchParams({ eski, yeni });
      setFark((await yazimIstek<{ fark: string }>(id, yol + '/karsilastir?' + sorgu)).fark);
    } catch (hata) {
      setHata(hataMetni(hata));
    } finally {
      setBekliyor(false);
    }
  }

  async function geriDon() {
    if (!window.confirm('Bölüm seçtiğin sürüme dönecek. Devam edilsin mi?')) return;
    setBekliyor(true);
    setHata('');
    setMesaj('');
    try {
      const guncel = await yazimIstek<Bolum>(id, yol + '/geri-don', {
        yontem: 'POST', govde: { eski, surum: bolum.surum },
      });
      setMesaj('Önceki sürüme dönüldü.');
      kaydet(guncel);
    } catch (hata) {
      setHata(hataMetni(hata));
    } finally {
      setBekliyor(false);
    }
  }

  const secenekler = surumler.map((s) => (
    <option key={s.commit} value={s.commit}>{tarih.format(new Date(s.zaman))} · {yazarlar[s.yazar] ?? s.yazar}</option>
  ));
  return (
    <section className="yazim-kart">
      <h2>Sürüm geçmişi</h2>
      {surumler.length > 0 && (
        <>
          <ul className="yazim-gecmis">{surumler.map((s) => (
            <li key={s.commit}><time dateTime={s.zaman}>{tarih.format(new Date(s.zaman))}</time>
              <span>{yazarlar[s.yazar] ?? s.yazar} · {surumMesaji(s.mesaj)}</span></li>
          ))}</ul>
          <div className="yazim-satir">
            <label>Önceki sürüm<select value={eski} onChange={(e) => { setEski(e.target.value); setFark(undefined); setMesaj(''); }} disabled={bekliyor}>{secenekler}</select></label>
            <label>Sonraki sürüm<select value={yeni} onChange={(e) => { setYeni(e.target.value); setFark(undefined); setMesaj(''); }} disabled={bekliyor}>{secenekler}</select></label>
            <button type="button" onClick={() => void karsilastir()} disabled={bekliyor || eski === yeni}>Karşılaştır</button>
            <button type="button" onClick={() => void geriDon()} disabled={kirli || bekliyor || eski === surumler[0]?.commit}>Önceki sürüme dön</button>
          </div>
        </>
      )}
      {bekliyor && <p role="status">Sürümler okunuyor…</p>}
      {mesaj && <p role="status">{mesaj}</p>}
      {kirli && <p>Önce bölümdeki düzenlemeyi kaydet veya geri al.</p>}
      {hata && <p role="alert">{hata}</p>}
      {fark !== undefined && (fark ? <pre className="yazim-fark" aria-label="Sürüm farkı">
        {fark.split('\n').slice(2).map((satir, i) => (
          <span key={i} data-fark={satir[0]}>{satir}{'\n'}</span>
        ))}
      </pre> : <p>Bu iki sürüm aynı.</p>)}
    </section>
  );
}
