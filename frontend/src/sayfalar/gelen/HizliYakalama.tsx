import { useRef, useState, type FormEvent } from 'react';
import type { Proje } from '../../api';
import { Dugme, Kart } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { useYuklemeDeposu } from '../../bilesenler/yukleme';
import { metinYakala } from './api';
import { girdiyiAyir } from './yardimcilar';

interface HizliYakalamaOzellikleri {
  projeler: Proje[];
  onYakalandi: () => void;
  /** Dosya yüklemesi başlayınca (Yüklemeler sekmesine geçmek için). */
  onDosyaYuklemesiBasladi?: () => void;
}

/** Gelen kutusuna giden dosya yüklemelerinin ortak depodaki bağlamı. */
export const GELEN_YUKLEME_BAGLAMI = 'gelen';

export function HizliYakalama({
  projeler,
  onYakalandi,
  onDosyaYuklemesiBasladi,
}: HizliYakalamaOzellikleri) {
  const cevrimdisi = useCevrimdisi();
  const { depo } = useYuklemeDeposu();
  const [girdi, setGirdi] = useState('');
  const [projeId, setProjeId] = useState('');
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const dosyaGirdisi = useRef<HTMLInputElement>(null);

  const bitir = (mesaj: string) => {
    setBilgi(mesaj);
    setGirdi('');
    onYakalandi();
  };

  const hatayiYaz = (h: unknown) => {
    setHata(h instanceof Error && h.message ? h.message : 'Gönderilemedi. Lütfen tekrar dene.');
  };

  const gonder = async (olay: FormEvent) => {
    olay.preventDefault();
    if (cevrimdisi) return;
    const ayrik = girdiyiAyir(girdi);
    if (!ayrik.url && !ayrik.metin) return;
    setGonderiliyor(true);
    setHata(null);
    setBilgi(null);
    try {
      await metinYakala({ ...ayrik, projeId: projeId || null });
      bitir('Gelen kutusuna eklendi.');
    } catch (h) {
      hatayiYaz(h);
    } finally {
      setGonderiliyor(false);
    }
  };

  const dosyaSecildi = (dosya: File | undefined) => {
    if (!dosya || cevrimdisi) return;
    setHata(null);
    // Yükleme uygulama genelindeki depoda sürer; ekrandan ayrılınca kesilmez ve kaybolmaz.
    void depo.yukle([dosya], {
      baglam: GELEN_YUKLEME_BAGLAMI,
      projeId: projeId || null,
      hedefYol: '/gelen?sekme=yuklemeler',
      hedef: 'gelen',
      takipEt: false,
    });
    setBilgi('Dosya yükleniyor. İlerlemesini Yüklemeler sekmesinde görebilirsin.');
    if (dosyaGirdisi.current) dosyaGirdisi.current.value = '';
    onDosyaYuklemesiBasladi?.();
  };

  return (
    <Kart>
      <form onSubmit={gonder} className="flex flex-col gap-3" aria-label="Hızlı yakalama">
        <label htmlFor="hizli-yakalama" className="text-[14px] font-semibold text-metin">
          Hızlı yakala
        </label>
        <textarea
          id="hizli-yakalama"
          value={girdi}
          onChange={(o) => setGirdi(o.target.value)}
          rows={2}
          placeholder="Bir metin ya da bağlantı yapıştır"
          className="w-full resize-y rounded-[14px] border border-cizgi bg-zemin p-3 text-[15px] text-metin placeholder:text-ikincil"
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Yakalanan için proje"
            value={projeId}
            onChange={(o) => setProjeId(o.target.value)}
            className="min-h-[44px] min-w-0 flex-1 rounded-[14px] border border-cizgi bg-zemin px-3 text-[14px] text-metin sm:flex-none"
          >
            <option value="">Proje yok</option>
            {projeler.map((p) => (
              <option key={p.id} value={p.id}>
                {p.ad}
              </option>
            ))}
          </select>
          <Dugme
            type="submit"
            disabled={cevrimdisi || gonderiliyor || !girdi.trim()}
            aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
            title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
          >
            {gonderiliyor ? 'Gönderiliyor…' : 'Gönder'}
          </Dugme>
          <Dugme
            tur="sade"
            disabled={cevrimdisi || gonderiliyor}
            aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
            title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
            onClick={() => dosyaGirdisi.current?.click()}
          >
            Dosya seç
          </Dugme>
          <input
            ref={dosyaGirdisi}
            type="file"
            data-testid="dosya-girdisi"
            aria-label="Yakalanacak dosya"
            disabled={cevrimdisi || gonderiliyor}
            className="sr-only"
            tabIndex={-1}
            onChange={(o) => dosyaSecildi(o.target.files?.[0])}
          />
        </div>
        {hata && (
          <p role="alert" className="m-0 text-[14px] text-hata">
            {hata}
          </p>
        )}
        {bilgi && (
          <p role="status" className="m-0 text-[14px] text-yesil-metin">
            {bilgi}
          </p>
        )}
      </form>
    </Kart>
  );
}
