import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ApiHatasi, mesajGonder, mesajlariGetir, sohbetOlustur, type Proje } from '../../api';
import { Dugme, Maskot, type MaskotHali } from '../../bilesenler';

interface HizliSoruOzellikleri {
  projeler: Proje[];
  projelerYukleniyor: boolean;
  projeListesiHatali: boolean;
  onKapat: () => void;
  onProjeOlustur: () => void;
  onYenile: () => void;
}

export function HizliSoruDiyalogu({
  projeler, projelerYukleniyor, projeListesiHatali, onKapat, onProjeOlustur, onYenile,
}: HizliSoruOzellikleri) {
  const navigate = useNavigate();
  const diyalog = useRef<HTMLDialogElement>(null);
  const gonderimSuruyor = useRef(false);
  const oncekiMesajiDogrula = useRef(false);
  const [soru, setSoru] = useState('');
  const [projeSecimi, setProjeSecimi] = useState('');
  const [sohbetId, setSohbetId] = useState<number | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const maskotHali: MaskotHali =
    hata || projeListesiHatali
      ? 'sasirmis'
      : gonderiliyor
        ? 'dusunceli'
        : !projelerYukleniyor && projeler.length === 0
          ? 'uyuyor'
          : 'standart';

  const sonProje = projeler.reduce<Proje | undefined>(
    (son, proje) => !son || proje.guncellendi > son.guncellendi ? proje : son,
    undefined,
  );
  const projeId = projeler.find((proje) => proje.id === projeSecimi)?.id ?? sonProje?.id ?? '';

  useEffect(() => {
    const pencere = diyalog.current;
    pencere?.showModal();
    return () => pencere?.close();
  }, []);

  async function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    const metin = soru.trim();
    if (!metin || !projeId || gonderimSuruyor.current) return;

    gonderimSuruyor.current = true;
    setGonderiliyor(true);
    setHata(null);
    let id = sohbetId;
    try {
      if (id === null) {
        const sohbet = await sohbetOlustur(projeId, {
          ad: [...metin].slice(0, 160).join('').trimEnd(),
          harness: 'codex',
        });
        id = sohbet.id;
        setSohbetId(id);
      }

      // Bağlantı ilk yanıtı kaybettiyse aynı soruyu bir daha göndermeden geçmişi kontrol et.
      const oncekiMesaj = oncekiMesajiDogrula.current
        ? (await mesajlariGetir(id)).mesajlar.some((mesaj) => mesaj.rol === 'kullanici' && mesaj.icerik === metin)
        : false;
      if (!oncekiMesaj) await mesajGonder(id, metin);
      if (diyalog.current?.open) {
        onKapat();
        void navigate(`/sohbet/${id}`);
      }
    } catch (err) {
      if (id !== null && err instanceof ApiHatasi && (err.durum === 0 || err.durum >= 500)) {
        oncekiMesajiDogrula.current = true;
      }
      setHata(id === null ? 'Sohbet açılamadı. Tekrar deneyebilirsin.' : 'Soru gönderilemedi. Tekrar deneyebilirsin.');
    } finally {
      gonderimSuruyor.current = false;
      setGonderiliyor(false);
    }
  }

  return (
    <dialog
      ref={diyalog}
      aria-labelledby="hizli-soru-baslik"
      onCancel={(olay) => {
        olay.preventDefault();
        if (!gonderimSuruyor.current) onKapat();
      }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-auto rounded-[18px] border border-cizgi bg-yuzey p-5 text-metin shadow-xl backdrop:bg-black/40"
    >
      <div className="mb-4 flex items-center gap-3">
        <Maskot hal={maskotHali} boyut={44} dekoratif />
        <h2 id="hizli-soru-baslik" className="m-0 text-xl font-bold">Hızlı soru</h2>
      </div>
      {projelerYukleniyor ? (
        <>
          <p role="status" className="mt-0 text-ikincil">Projeler yükleniyor…</p>
          <Dugme tur="sade" onClick={onKapat}>Kapat</Dugme>
        </>
      ) : projeListesiHatali ? (
        <>
          <p role="alert" className="mt-0 text-hata">Projeler yüklenemedi.</p>
          <div className="flex justify-end gap-2">
            <Dugme tur="sade" onClick={onKapat}>Kapat</Dugme>
            <Dugme onClick={onYenile}>Tekrar dene</Dugme>
          </div>
        </>
      ) : projeler.length === 0 ? (
        <>
          <p className="mt-0 text-ikincil">Hızlı soru sormak için önce bir proje oluştur.</p>
          <div className="flex justify-end gap-2">
            <Dugme tur="sade" onClick={onKapat}>Kapat</Dugme>
            <Dugme onClick={onProjeOlustur}>Proje oluştur</Dugme>
          </div>
        </>
      ) : (
        <form onSubmit={gonder} className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Soru
            <input
              autoFocus
              type="text"
              value={soru}
              onChange={(olay) => setSoru(olay.target.value)}
              maxLength={64000}
              readOnly={gonderiliyor || sohbetId !== null}
              className="min-h-11 rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Hangi projede soralım?
            <select
              value={projeId}
              onChange={(olay) => setProjeSecimi(olay.target.value)}
              disabled={gonderiliyor || sohbetId !== null}
              className="min-h-11 rounded-[12px] border border-cizgi bg-zemin px-3.5 text-[15px] font-normal"
            >
              {projeler.map((proje) => <option key={proje.id} value={proje.id}>{proje.ad}</option>)}
            </select>
          </label>
          {hata && <p role="alert" className="m-0 text-sm font-medium text-hata">{hata}</p>}
          <div className="flex justify-end gap-2">
            <Dugme tur="sade" onClick={onKapat} disabled={gonderiliyor}>Vazgeç</Dugme>
            <Dugme type="submit" disabled={!soru.trim() || gonderiliyor}>
              {gonderiliyor ? 'Gönderiliyor…' : hata ? 'Tekrar dene' : 'Gönder'}
            </Dugme>
          </div>
        </form>
      )}
    </dialog>
  );
}
