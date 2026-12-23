import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiHatasi } from '../../api';
import { Dugme } from '../../bilesenler';
import {
  eslestirmeBaglantisiOlustur,
  eslestirmeBaglantisiniIptalEt,
  type EslestirmeBaglantisi,
} from './api';
import { GuvenlikDiyalogu } from './GuvenlikDiyalogu';

export function CihazEkle({ onKapat }: { onKapat: () => void }) {
  const [acik, setAcik] = useState(false);
  const [cihazAdi, setCihazAdi] = useState('');
  const [baglanti, setBaglanti] = useState<EslestirmeBaglantisi | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [mesaj, setMesaj] = useState<string | null>(null);
  const baglantiAlani = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!baglanti) return;
    const zamanlayici = window.setTimeout(() => {
      setBaglanti(null);
      setMesaj('Bağlantının süresi doldu.');
    }, Math.max(0, baglanti.bitis * 1000 - Date.now()));
    return () => window.clearTimeout(zamanlayici);
  }, [baglanti]);

  function kapat() {
    setAcik(false);
    setHata(null);
    setMesaj(null);
    onKapat();
  }

  async function olustur(olay: FormEvent) {
    olay.preventDefault();
    if (bekliyor) return;
    setBekliyor(true);
    setHata(null);
    setMesaj(null);
    try {
      setBaglanti(await eslestirmeBaglantisiOlustur(cihazAdi.trim()));
      setCihazAdi('');
    } catch (err) {
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Bağlantı oluşturulamadı. Lütfen tekrar dene.');
    } finally {
      setBekliyor(false);
    }
  }

  async function kopyala() {
    if (!baglanti) return;
    setHata(null);
    setMesaj(null);
    try {
      await navigator.clipboard.writeText(baglanti.baglanti);
      setMesaj('Bağlantı kopyalandı.');
    } catch {
      baglantiAlani.current?.focus();
      baglantiAlani.current?.select();
      setHata('Bağlantı kopyalanamadı. Seçili bağlantıyı kendin kopyalayabilirsin.');
    }
  }

  async function iptalEt() {
    if (!baglanti || bekliyor) return;
    setBekliyor(true);
    setHata(null);
    setMesaj(null);
    try {
      await eslestirmeBaglantisiniIptalEt(baglanti.baglanti);
      setBaglanti(null);
      setMesaj('Bağlantı iptal edildi.');
    } catch (err) {
      if (err instanceof ApiHatasi && err.kod === 'etkin_baglanti_bulunamadi') {
        setBaglanti(null);
      }
      setHata(err instanceof ApiHatasi ? err.mesaj : 'Bağlantı iptal edilemedi. Lütfen tekrar dene.');
    } finally {
      setBekliyor(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ince-cizgi pt-3">
        <p className="m-0 text-[13px] text-ikincil">Başka bir cihazda aynı hesaba giriş yap.</p>
        <Dugme type="button" tur="sade" onClick={() => setAcik(true)}>Başka cihaz ekle</Dugme>
      </div>
      {acik && (
        <GuvenlikDiyalogu baslik="Başka cihaz ekle" bekliyor={bekliyor} onKapat={kapat}>
          <div className="flex flex-col gap-3">
            {baglanti ? (
              <>
                <p className="m-0 text-[14px] text-ikincil">
                  Bağlantıyı eklemek istediğin cihazda aç. 30 dakika içinde, yalnızca bir kez kullanılabilir.
                </p>
                <label className="flex flex-col gap-1 text-[14px] font-semibold">
                  Eşleştirme bağlantısı
                  <input
                    ref={baglantiAlani}
                    readOnly
                    value={baglanti.baglanti}
                    className="min-h-[44px] min-w-0 rounded-[12px] border border-cizgi bg-zemin px-3 font-normal"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Dugme type="button" onClick={kopyala} disabled={bekliyor}>Bağlantıyı kopyala</Dugme>
                  <Dugme type="button" tur="sade" onClick={iptalEt} disabled={bekliyor}>
                    Bağlantıyı iptal et
                  </Dugme>
                </div>
              </>
            ) : (
              <form onSubmit={olustur} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-[14px] font-semibold">
                  Cihaz adı (isteğe bağlı)
                  <input
                    value={cihazAdi}
                    onChange={(olay) => setCihazAdi(olay.target.value)}
                    maxLength={120}
                    disabled={bekliyor}
                    className="min-h-[44px] rounded-[12px] border border-cizgi bg-zemin px-3 font-normal"
                  />
                </label>
                <Dugme type="submit" disabled={bekliyor}>Bağlantı oluştur</Dugme>
              </form>
            )}
            {mesaj && <p role="status" className="m-0 text-[13px] text-yesil-metin">{mesaj}</p>}
            {hata && <p role="alert" className="m-0 text-[13px] text-hata">{hata}</p>}
            <div className="flex justify-end">
              <Dugme type="button" tur="sade" disabled={bekliyor} onClick={kapat}>Kapat</Dugme>
            </div>
          </div>
        </GuvenlikDiyalogu>
      )}
    </>
  );
}
