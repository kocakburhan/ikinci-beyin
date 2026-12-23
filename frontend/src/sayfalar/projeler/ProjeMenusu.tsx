import { useEffect, useId, useRef, useState } from 'react';
import { projeyiGuncelle, projeyiSil, type Proje } from '../../api';
import { OnayDiyalogu } from '../../bilesenler';
import { useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';
import { ProjeIkonu, type ProjeIkonAdi } from './projeIkonlari';
import './proje-belirtec.css';
import './projeler-ortak.css';

/** Bir değişiklikten sonra sayfanın göstereceği kısa bildirim; geriAl varsa "Geri al" düğmesi çıkar. */
export interface ProjeBildirimi {
  mesaj: string;
  geriAl?: () => Promise<void>;
}

export interface ProjeMenusuOzellikleri {
  proje: Proje;
  onGuncellendi: (proje: Proje, bildirim?: ProjeBildirimi) => void;
  onSilindi: () => void;
  /** Verilmezse ilgili satır gösterilmez. */
  onAc?: () => void;
  onYeniSohbet?: () => void;
  onGorevEkle?: () => void;
  /** Üç nokta düğmesinin ek sınıfı. */
  dugmeSinifi?: string;
  mesgul?: boolean;
}

/**
 * Projenin üç nokta menüsü (demo: actions()). Liste kartında ve detay başlığında aynı bileşen.
 * Sabitleme, arşiv, yeniden adlandırma ve silme burada yapılır; yeni sohbet, görev ekleme ve
 * projeyi açma sayfaya bırakılır.
 */
export function ProjeMenusu({
  proje, onGuncellendi, onSilindi, onAc, onYeniSohbet, onGorevEkle, dugmeSinifi = '', mesgul,
}: ProjeMenusuOzellikleri) {
  const [acik, setAcik] = useState(false);
  const [islem, setIslem] = useState<'adlandir' | 'sil' | null>(null);
  const [calisiyor, setCalisiyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const cevrimdisi = useCevrimdisi();
  const pencere = useRef<HTMLDialogElement>(null);
  const baslikId = useId();
  const yazmaKapali = cevrimdisi || mesgul || calisiyor;

  useEffect(() => {
    const p = pencere.current;
    if (!p || !acik) return;
    if (typeof p.showModal === 'function') p.showModal();
    else p.setAttribute('open', '');
    return () => {
      if (typeof p.close === 'function') p.close();
      else p.removeAttribute('open');
    };
  }, [acik]);

  function kapat() {
    setAcik(false);
    setHata(null);
  }

  function sec(fn?: () => void) {
    kapat();
    fn?.();
  }

  async function degistir(veri: { sabit?: boolean; arsivli?: boolean }, mesaj: string, geri: { sabit?: boolean; arsivli?: boolean }) {
    setCalisiyor(true);
    setHata(null);
    try {
      const guncel = await projeyiGuncelle(proje.id, veri);
      kapat();
      onGuncellendi(guncel, {
        mesaj,
        geriAl: async () => onGuncellendi(await projeyiGuncelle(proje.id, geri)),
      });
    } catch (err) {
      setHata(err instanceof Error ? err.message : 'İşlem tamamlanamadı. Tekrar dene.');
    } finally {
      setCalisiyor(false);
    }
  }

  const satir = (simge: ProjeIkonAdi, metin: string, tikla: () => void, secenek: { tehlike?: boolean; yazma?: boolean } = {}) => (
    <button
      type="button"
      className={`pj-eylem${secenek.tehlike ? ' pj-eylem--tehlike' : ''}`}
      disabled={secenek.yazma ? yazmaKapali : false}
      onClick={tikla}
    >
      <ProjeIkonu ad={simge} />
      <span>{metin}</span>
      <ProjeIkonu ad="chevron-right" className="pj-eylem__ok" />
    </button>
  );

  return (
    <>
      <button
        type="button"
        className={`pj-kare ${dugmeSinifi}`}
        aria-label="Proje işlemleri"
        aria-haspopup="dialog"
        title="Proje işlemleri"
        onClick={(e) => {
          e.stopPropagation();
          setAcik(true);
        }}
      >
        <ProjeIkonu ad="ellipsis" />
      </button>

      {acik ? (
        <dialog
          ref={pencere}
          aria-labelledby={baslikId}
          className="pj-katman pj-pencere"
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) kapat();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!calisiyor) kapat();
          }}
        >
          <div className="pj-pencere__bas">
            <h2 id={baslikId}>{proje.ad}</h2>
            <button type="button" className="pj-kare" aria-label="Kapat" onClick={kapat}>
              <ProjeIkonu ad="x" />
            </button>
          </div>
          <div className="pj-pencere__eylemler">
            {onAc ? satir('folder-open', 'Projeyi aç', () => sec(onAc)) : null}
            {onYeniSohbet && !proje.arsivli ? satir('message-circle-plus', 'Yeni sohbet', () => sec(onYeniSohbet), { yazma: true }) : null}
            {onGorevEkle && !proje.arsivli ? satir('calendar-plus', 'Görev ekle', () => sec(onGorevEkle), { yazma: true }) : null}
            {satir('pin', proje.sabit ? 'Sabitlemeyi kaldır' : 'Sabitle', () => void degistir(
              { sabit: !proje.sabit },
              proje.sabit ? 'Sabitleme kaldırıldı' : 'Sabitlenenlere eklendi',
              { sabit: Boolean(proje.sabit) },
            ), { yazma: true })}
            {satir('pencil', 'Yeniden adlandır', () => sec(() => setIslem('adlandir')), { yazma: true })}
            {satir(proje.arsivli ? 'archive-restore' : 'archive', proje.arsivli ? 'Arşivden çıkar' : 'Arşivle', () => void degistir(
              { arsivli: !proje.arsivli },
              proje.arsivli ? 'Arşivden çıkarıldı' : 'Arşive taşındı',
              { arsivli: proje.arsivli },
            ), { yazma: true })}
            {satir('trash-2', 'Projeyi sil', () => sec(() => setIslem('sil')), { tehlike: true, yazma: true })}
          </div>
          {cevrimdisi ? <p className="pj-pencere__not">Bağlantı yokken proje değiştirilemez.</p> : null}
          {hata ? <p role="alert" className="pj-pencere__hata">{hata}</p> : null}
        </dialog>
      ) : null}

      {islem === 'adlandir' ? (
        <OnayDiyalogu
          key="adlandir"
          baslik="Projeyi yeniden adlandır"
          aciklama={<p className="m-0">Proje adresi değişmez; bağlantılar çalışmaya devam eder.</p>}
          girdi={{ etiket: 'Proje adı', ilkDeger: proje.ad }}
          onayMetni="Kaydet"
          onKapat={() => setIslem(null)}
          onOnay={async (ad) => onGuncellendi(await projeyiGuncelle(proje.id, { ad }), { mesaj: 'Proje adı değiştirildi' })}
        />
      ) : null}
      {islem === 'sil' ? (
        <OnayDiyalogu
          key="sil"
          baslik="Projeyi sil"
          aciklama={
            <>
              <p className="m-0 break-words">“{proje.ad}” projesini silmek için adını olduğu gibi yaz.</p>
              <ul className="my-2 list-disc pl-5">
                <li>Proje klasörü, notlar ve bu klasördeki diğer dosyalar silinir.</li>
                <li>Projeye bağlı sohbetler ve mesajları silinir.</li>
                <li>Bağlı kaynaklar projeden ayrılır ve Kütüphane’de kalır.</li>
                <li>Takvimdeki işler Takvim’de kalır, yalnızca proje bağı kalkar. Bu projenin kelime hedefleri silinir.</li>
              </ul>
              <p className="m-0 font-semibold">Bu işlemin geri alma düğmesi yoktur.</p>
            </>
          }
          girdi={{ etiket: 'Silmek için proje adı', beklenen: proje.ad }}
          onayMetni="Projeyi sil"
          onKapat={() => setIslem(null)}
          onOnay={async (ad) => {
            await projeyiSil(proje.id, ad);
            onSilindi();
          }}
        />
      ) : null}
    </>
  );
}
