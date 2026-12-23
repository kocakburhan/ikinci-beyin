import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiHatasi, istek } from '../api/istemci';
import {
  CALISMA_OLAYI,
  aktifCalismayiGetir,
  calismaBitir,
  calismaDegistiBildir,
  gorevGuncelle,
} from '../api/takvim';
import type { CalismaOturumu } from '../api/tipler';
import { Dugme } from '../bilesenler';

interface OdakOturumu extends CalismaOturumu {
  duraklatildi_an?: number | null;
  duraklama_saniye?: number;
}

export const ODAK_KUCUK_ANAHTARI = 'beyin:odak-bandi-kucuk';

/** Saniyeyi "24:13" ya da bir saati geçince "1:24:13" olarak yazar. */
export function sureyiYaz(saniye: number): string {
  const s = Math.max(0, Math.floor(saniye));
  const sa = Math.floor(s / 3600);
  const dk = Math.floor((s % 3600) / 60);
  const sn = s % 60;
  const iki = (n: number) => String(n).padStart(2, '0');
  return sa > 0 ? `${sa}:${iki(dk)}:${iki(sn)}` : `${iki(dk)}:${iki(sn)}`;
}

function kucukOku(): boolean {
  try {
    return localStorage.getItem(ODAK_KUCUK_ANAHTARI) === '1';
  } catch {
    return false;
  }
}

type Akis =
  | { adim: 'yok' }
  | { adim: 'not' }
  | { adim: 'gorev'; gorevId: string; baslik: string };

function hataMetni(err: unknown, varsayilan: string): string {
  return err instanceof ApiHatasi ? err.mesaj : varsayilan;
}

/**
 * Süren odak oturumunu içerik alanının üstünde ince bir bant olarak gösterir.
 * Oturum yoksa hiçbir şey çizmez.
 */
export function OdakBandi() {
  const [oturum, setOturum] = useState<OdakOturumu | null>(null);
  const [simdi, setSimdi] = useState(() => Date.now());
  const [kucuk, setKucuk] = useState(kucukOku);
  const [akis, setAkis] = useState<Akis>({ adim: 'yok' });
  const [not, setNot] = useState('');
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const yukle = useCallback(() => {
    aktifCalismayiGetir()
      .then((o) => setOturum(o as OdakOturumu | null))
      .catch(() => {
        // Sayaç alınamazsa bant sessizce görünmez.
      });
  }, []);

  useEffect(() => {
    yukle();
    const gorunurOlunca = () => {
      if (document.visibilityState === 'visible') yukle();
    };
    window.addEventListener(CALISMA_OLAYI, yukle);
    document.addEventListener('visibilitychange', gorunurOlunca);
    return () => {
      window.removeEventListener(CALISMA_OLAYI, yukle);
      document.removeEventListener('visibilitychange', gorunurOlunca);
    };
  }, [yukle]);

  useEffect(() => {
    if (!oturum || oturum.duraklatildi_an != null) return undefined;
    setSimdi(Date.now());
    const zamanlayici = window.setInterval(() => setSimdi(Date.now()), 1000);
    return () => window.clearInterval(zamanlayici);
  }, [oturum]);

  async function duraklatVeyaDevamEt() {
    if (!oturum || mesgul) return;
    const durakli = oturum.duraklatildi_an != null;
    setMesgul(true);
    setHata(null);
    try {
      const guncel = await istek<OdakOturumu>(
        `/api/takvim/calisma/${durakli ? 'devam' : 'duraklat'}`,
        { yontem: 'POST' },
      );
      setOturum(guncel);
      setSimdi(Date.now());
      calismaDegistiBildir();
    } catch (err) {
      setHata(hataMetni(err, durakli ? 'Çalışma devam ettirilemedi.' : 'Çalışma duraklatılamadı.'));
    } finally {
      setMesgul(false);
    }
  }

  function kucultmeyiAyarla(deger: boolean) {
    setKucuk(deger);
    try {
      localStorage.setItem(ODAK_KUCUK_ANAHTARI, deger ? '1' : '0');
    } catch {
      // Saklanamazsa tercih yalnızca bu oturumda geçerli olur.
    }
  }

  async function bitir(olay: FormEvent) {
    olay.preventDefault();
    if (!oturum || mesgul) return;
    const gorevId = oturum.gorev_id;
    const baslik = oturum.gorev_basligi ?? 'Görev';
    setMesgul(true);
    setHata(null);
    try {
      await calismaBitir(not.trim() || undefined);
      setNot('');
      setOturum(null);
      calismaDegistiBildir();
      setAkis(gorevId ? { adim: 'gorev', gorevId, baslik } : { adim: 'yok' });
    } catch (err) {
      setHata(hataMetni(err, 'Çalışma bitirilemedi.'));
    } finally {
      setMesgul(false);
    }
  }

  async function gorevSonucu(tamam: boolean) {
    if (akis.adim !== 'gorev' || mesgul) return;
    if (!tamam) {
      setAkis({ adim: 'yok' });
      setHata(null);
      return;
    }
    setMesgul(true);
    setHata(null);
    try {
      await gorevGuncelle(akis.gorevId, { durum: 'tamam' });
      setAkis({ adim: 'yok' });
      calismaDegistiBildir();
    } catch (err) {
      setHata(hataMetni(err, 'Görev güncellenemedi.'));
    } finally {
      setMesgul(false);
    }
  }

  const bandSinifi =
    'mb-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] border border-[var(--renk-pembe-kart-cizgi)] bg-[var(--renk-pembe-kart-zemin)] px-3.5 py-2 text-[14px] text-metin';

  if (akis.adim === 'gorev') {
    return (
      <div role="region" aria-label="Odak sayacı" className={bandSinifi}>
        <span className="min-w-0 flex-1 basis-[180px] font-semibold">
          “{akis.baslik}” görevi tamamlandı mı?
        </span>
        <div className="flex gap-2">
          <Dugme tur="onay" disabled={mesgul} onClick={() => void gorevSonucu(true)}>
            Evet
          </Dugme>
          <Dugme tur="sade" disabled={mesgul} onClick={() => void gorevSonucu(false)}>
            Hayır
          </Dugme>
        </div>
        {hata ? (
          <p role="alert" className="m-0 basis-full text-[13px] text-hata">
            {hata}
          </p>
        ) : null}
      </div>
    );
  }

  if (!oturum) return null;

  const durakli = oturum.duraklatildi_an != null;
  const bitisMs = durakli ? (oturum.duraklatildi_an as number) * 1000 : simdi;
  const duraklamaMs = (oturum.duraklama_saniye ?? 0) * 1000;
  const sure = sureyiYaz((bitisMs - oturum.baslangic * 1000 - duraklamaMs) / 1000);
  const baslik = oturum.gorev_basligi || 'Serbest çalışma';

  if (kucuk) {
    return (
      <div className="mb-3 flex">
        <button
          type="button"
          onClick={() => kucultmeyiAyarla(false)}
          aria-label={durakli ? `Odak sayacı ${sure}, duraklatıldı, genişlet` : `Odak sayacı ${sure}, genişlet`}
          className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full border border-[var(--renk-pembe-kart-cizgi)] bg-[var(--renk-pembe-kart-zemin)] px-4 text-[14px] font-bold tabular-nums text-metin"
        >
          {durakli ? `${sure} · Duraklatıldı` : sure}
        </button>
      </div>
    );
  }

  if (akis.adim === 'not') {
    return (
      <form
        role="region"
        aria-label="Odak sayacı"
        onSubmit={(olay) => void bitir(olay)}
        className={bandSinifi}
      >
        <label className="flex min-w-0 flex-1 basis-[220px] flex-col gap-1 text-[13px] text-ikincil">
          Kısa bir not eklemek ister misin? (isteğe bağlı)
          <input
            type="text"
            value={not}
            onChange={(olay) => setNot(olay.target.value)}
            disabled={mesgul}
            maxLength={200}
            className="min-h-[44px] w-full min-w-0 rounded-[12px] border border-cizgi bg-yuzey px-3 text-[15px] text-metin"
          />
        </label>
        <div className="flex gap-2">
          <Dugme type="submit" disabled={mesgul}>
            {mesgul ? 'Bitiriliyor…' : 'Bitir'}
          </Dugme>
          <Dugme
            tur="sade"
            disabled={mesgul}
            onClick={() => {
              setAkis({ adim: 'yok' });
              setHata(null);
            }}
          >
            Vazgeç
          </Dugme>
        </div>
        {hata ? (
          <p role="alert" className="m-0 basis-full text-[13px] text-hata">
            {hata}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <div role="region" aria-label="Odak sayacı" className={bandSinifi}>
      <span className="min-w-0 flex-1 basis-[140px] truncate font-semibold">{baslik}</span>
      {durakli ? <span className="text-[13px] font-semibold text-ikincil">Duraklatıldı</span> : null}
      <span className="font-bold tabular-nums">{sure}</span>
      <div className="flex flex-wrap gap-2">
        <Dugme tur="sade" disabled={mesgul} onClick={() => void duraklatVeyaDevamEt()}>
          {durakli ? 'Devam et' : 'Duraklat'}
        </Dugme>
        <Dugme tur="birincil" onClick={() => setAkis({ adim: 'not' })}>
          Bitir
        </Dugme>
        <Dugme tur="sade" aria-label="Küçült" onClick={() => kucultmeyiAyarla(true)}>
          Küçült
        </Dugme>
      </div>
      {hata ? (
        <p role="alert" className="m-0 basis-full text-[13px] text-hata">
          {hata}
        </p>
      ) : null}
    </div>
  );
}
