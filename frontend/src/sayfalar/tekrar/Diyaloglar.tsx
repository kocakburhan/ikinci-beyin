import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { MarkdownGoster } from '../../okuyucu';
import { atifAdresiniOlustur } from '../ansiklopedi/yardimcilar';
import { TekrarIkonu } from './tekrarIkonlari';
import { DERECE_ADLARI, buyukHarfle, gunAdi, istanbulGunu, saatMetni, sonKartGerekcesi } from './tarihler';
import { konuAdresi } from './tekrarYardimcilari';
import type { Flashcard, GunYaniti, SonDegerlendirme } from './tipler';

export function Diyalog({
  baslik,
  onKapat,
  children,
}: {
  baslik: string;
  onKapat: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const kapat = useRef(onKapat);
  kapat.current = onKapat;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // Eski Android WebView'larda showModal yoksa diyalog yine açık gösterilir.
    if (!d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    // Kapanış üst bileşenin kararıdır; buradaki close() bir "kapat" isteği değildir.
    return () => {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="tekrar-diyalog"
      aria-labelledby="tekrar-diyalog-baslik"
      onCancel={(olay) => {
        olay.preventDefault();
        kapat.current();
      }}
    >
      <div className="tekrar-diyalog-ust">
        <h2 id="tekrar-diyalog-baslik">{baslik}</h2>
        <button type="button" className="tekrar-ikon-dugme" aria-label="Kapat" onClick={() => kapat.current()}>
          <TekrarIkonu ad="x" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function KisayollarDiyalogu({ onKapat }: { onKapat: () => void }) {
  return (
    <Diyalog baslik="Kısayollar" onKapat={onKapat}>
      <dl className="tekrar-kisayollar">
        <dt><kbd>Boşluk</kbd></dt>
        <dd>Cevabı göster</dd>
        <dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></dt>
        <dd>Unuttum · Zor · İyi · Kolay</dd>
        <dt><kbd>F</kbd></dt>
        <dd>Odak modu</dd>
        <dt><kbd>Esc</kbd></dt>
        <dd>Odaktan çık</dd>
        <dt><kbd>Ctrl</kbd> + <kbd>Z</kbd></dt>
        <dd>Son değerlendirmeyi geri al</dd>
      </dl>
      <p className="tekrar-diyalog-metin">
        Tablette kartı yukarı kaydırarak ya da karta dokunarak cevabı açabilirsin. Derece vermek için bir düğmeye
        dokun; kaydırma derece vermez.
      </p>
    </Diyalog>
  );
}

export function SonKartDiyalogu({
  son,
  onKapat,
  onEgri,
  onAlistir,
}: {
  son: SonDegerlendirme;
  onKapat: () => void;
  onEgri: () => void;
  onAlistir: (() => void) | null;
}) {
  const satirlar = sonKartGerekcesi(son);
  return (
    <Diyalog baslik="Son kart" onKapat={onKapat}>
      <p className="tekrar-diyalog-metin">
        <span className="tekrar-soluk">{son.ders}</span>
        <br />
        {son.soru ?? 'Bu kart artık derste yok.'}
      </p>
      <h3 className="tekrar-diyalog-alt-baslik">
        {DERECE_ADLARI[son.derece - 1]} · {buyukHarfle(gunAdi(son.sonraki_gun))}
      </h3>
      <p className="tekrar-diyalog-metin">
        {buyukHarfle(gunAdi(istanbulGunu(son.zaman * 1000)))} {saatMetni(son.zaman)} değerlendirdin.
      </p>
      {satirlar.map((s) => (
        <p key={s} className="tekrar-diyalog-metin">{s}</p>
      ))}
      <p className="tekrar-diyalog-metin tekrar-soluk">
        Tarih, bu kartın geçmişine göre hesaplanan bir tahmindir. Uygulama bu tarih için ayrıca hatırlatma kurmaz.
      </p>
      <div className="tekrar-diyalog-eylemler">
        {onAlistir ? (
          <button type="button" className="tekrar-dugme-birincil" onClick={onAlistir}>
            Bu kartı şimdi çalış
          </button>
        ) : null}
        <button type="button" className="tekrar-dugme-cizgili" onClick={onEgri}>
          Öğrenme eğrisini gör
        </button>
      </div>
    </Diyalog>
  );
}

export function GunDiyalogu({
  gun,
  yanit,
  hata,
  onKapat,
}: {
  gun: string;
  yanit: GunYaniti | null;
  hata: string | null;
  onKapat: () => void;
}) {
  return (
    <Diyalog baslik={buyukHarfle(gunAdi(gun))} onKapat={onKapat}>
      {hata ? (
        <p role="alert" className="tekrar-diyalog-metin">{hata}</p>
      ) : !yanit ? (
        <p role="status" className="tekrar-diyalog-metin">Yükleniyor…</p>
      ) : yanit.kayitlar.length === 0 ? (
        <p className="tekrar-diyalog-metin">Bu gün planlı bir değerlendirme yok.</p>
      ) : (
        <>
          <p className="tekrar-diyalog-metin">{yanit.kayitlar.length} değerlendirme.</p>
          <ul className="tekrar-liste">
            {yanit.kayitlar.map((k) => (
              <li key={k.kayit_id} className="tekrar-liste-satir">
                <span>
                  <small className="tekrar-soluk">
                    {k.ders} · {saatMetni(k.zaman)}
                  </small>
                  <br />
                  {k.soru ?? 'Bu kart artık derste yok.'}
                </span>
                <b className={`tekrar-derece-etiketi tekrar-derece-${k.derece}`}>{DERECE_ADLARI[k.derece - 1]}</b>
              </li>
            ))}
          </ul>
        </>
      )}
    </Diyalog>
  );
}

export function KartIncelemeDiyalogu({
  kart,
  ders,
  onKapat,
  onCalis,
  onKaydetDegistir,
  kayitMesgul,
}: {
  kart: Flashcard;
  ders: string;
  onKapat: () => void;
  onCalis: () => void;
  onKaydetDegistir: () => void;
  kayitMesgul: boolean;
}) {
  const navigate = useNavigate();
  const adres = kart.konu ? konuAdresi(kart.konu) : null;
  return (
    <Diyalog baslik={ders} onKapat={onKapat}>
      <div className="tekrar-diyalog-metin tekrar-okuma">
        <MarkdownGoster gomulu metin={kart.soru} />
      </div>
      <div className="tekrar-diyalog-cevap tekrar-okuma">
        <MarkdownGoster gomulu metin={kart.cevap} />
      </div>
      {kart.konu ? (
        <p className="tekrar-diyalog-metin">
          Konu:{' '}
          {adres && kart.konu.baslik ? (
            <Link to={adres}>{kart.konu.baslik}</Link>
          ) : (
            <span>{kart.konu.baslik ?? kart.konu.id}</span>
          )}
        </p>
      ) : null}
      {kart.kaynak ? (
        <div className="tekrar-diyalog-metin">
          <MarkdownGoster
            gomulu
            metin={`Kaynak: ${kart.kaynak}`}
            onAtif={(atif) => navigate(atifAdresiniOlustur(atif))}
          />
        </div>
      ) : null}
      <div className="tekrar-diyalog-eylemler">
        <button type="button" className="tekrar-dugme-birincil" onClick={onCalis}>
          Bu kartı çalış
        </button>
        <button
          type="button"
          className="tekrar-dugme-cizgili"
          aria-pressed={kart.kayitli}
          disabled={kayitMesgul}
          onClick={onKaydetDegistir}
        >
          <TekrarIkonu ad={kart.kayitli ? 'bookmark-minus' : 'bookmark'} />
          {kart.kayitli ? 'Kaydı kaldır' : 'Kaydet'}
        </button>
      </div>
      <p className="tekrar-diyalog-metin tekrar-soluk">Buradaki çalışma tekrar tarihini değiştirmez.</p>
    </Diyalog>
  );
}

export interface KartDuzenlemeDiyaloguOzellikleri {
  soru: string;
  cevap: string;
  onSoruDegistir: (deger: string) => void;
  onCevapDegistir: (deger: string) => void;
  hata: string | null;
  guncelKart: Flashcard | null;
  onGunceliKullan: () => void;
  mesgul: boolean;
  onKapat: () => void;
  onKaydet: () => void;
}

export function KartDuzenlemeDiyalogu({
  soru,
  cevap,
  onSoruDegistir,
  onCevapDegistir,
  hata,
  guncelKart,
  onGunceliKullan,
  mesgul,
  onKapat,
  onKaydet,
}: KartDuzenlemeDiyaloguOzellikleri) {
  const bos = !soru.trim() || !cevap.trim();
  return (
    <Diyalog baslik="Kartı düzelt" onKapat={onKapat}>
      {guncelKart ? (
        <div className="tekrar-form-guncel" role="alert">
          <p className="tekrar-diyalog-metin">
            Bu kart başka bir yerde değişmiş. Kaydedersen seninki geçerli olur. Güncel hâli:
          </p>
          <div className="tekrar-diyalog-cevap tekrar-okuma">
            <MarkdownGoster gomulu metin={guncelKart.soru} />
          </div>
          <div className="tekrar-diyalog-cevap tekrar-okuma">
            <MarkdownGoster gomulu metin={guncelKart.cevap} />
          </div>
          <button type="button" className="tekrar-dugme-cizgili" onClick={onGunceliKullan}>
            Güncel hâli kullan
          </button>
        </div>
      ) : null}
      <form
        className="tekrar-form"
        onSubmit={(olay) => {
          olay.preventDefault();
          onKaydet();
        }}
      >
        <label className="tekrar-form-alan" htmlFor="tekrar-duzenle-soru">
          <span>Soru</span>
          <textarea
            id="tekrar-duzenle-soru"
            rows={4}
            value={soru}
            disabled={mesgul}
            onChange={(olay) => onSoruDegistir(olay.target.value)}
          />
        </label>
        <label className="tekrar-form-alan" htmlFor="tekrar-duzenle-cevap">
          <span>Cevap</span>
          <textarea
            id="tekrar-duzenle-cevap"
            rows={4}
            value={cevap}
            disabled={mesgul}
            onChange={(olay) => onCevapDegistir(olay.target.value)}
          />
        </label>
        {hata && !guncelKart ? (
          <p role="alert" className="tekrar-diyalog-metin tekrar-form-hata">
            {hata}
          </p>
        ) : null}
        {bos ? <p className="tekrar-diyalog-metin tekrar-soluk">Soru ve cevap boş olamaz.</p> : null}
        <div className="tekrar-diyalog-eylemler">
          <button type="submit" className="tekrar-dugme-birincil" disabled={mesgul || bos}>
            Kaydet
          </button>
          <button type="button" className="tekrar-dugme-cizgili" disabled={mesgul} onClick={onKapat}>
            Vazgeç
          </button>
        </div>
      </form>
    </Diyalog>
  );
}

export interface KartEklemeDiyaloguOzellikleri {
  dersler: { proje_id: string; baslik: string }[];
  projeId: string;
  onProjeIdDegistir: (deger: string) => void;
  soru: string;
  cevap: string;
  onSoruDegistir: (deger: string) => void;
  onCevapDegistir: (deger: string) => void;
  konular: { id: string; baslik: string }[];
  konuId: string;
  onKonuIdDegistir: (deger: string) => void;
  kaynak: string;
  onKaynakDegistir: (deger: string) => void;
  hata: string | null;
  mesgul: boolean;
  onKapat: () => void;
  onEkle: () => void;
}

export function KartEklemeDiyalogu({
  dersler,
  projeId,
  onProjeIdDegistir,
  soru,
  cevap,
  onSoruDegistir,
  onCevapDegistir,
  konular,
  konuId,
  onKonuIdDegistir,
  kaynak,
  onKaynakDegistir,
  hata,
  mesgul,
  onKapat,
  onEkle,
}: KartEklemeDiyaloguOzellikleri) {
  const bos = !soru.trim() || !cevap.trim() || !projeId;
  return (
    <Diyalog baslik="Kart ekle" onKapat={onKapat}>
      <form
        className="tekrar-form"
        onSubmit={(olay) => {
          olay.preventDefault();
          onEkle();
        }}
      >
        {dersler.length > 0 ? (
          <label className="tekrar-form-alan" htmlFor="tekrar-ekle-ders">
            <span>Ders</span>
            <select
              id="tekrar-ekle-ders"
              value={projeId}
              disabled={mesgul}
              onChange={(olay) => onProjeIdDegistir(olay.target.value)}
            >
              <option value="" disabled>
                Ders seç
              </option>
              {dersler.map((ders) => (
                <option key={ders.proje_id} value={ders.proje_id}>
                  {ders.baslik}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="tekrar-form-alan" htmlFor="tekrar-ekle-soru">
          <span>Soru</span>
          <textarea
            id="tekrar-ekle-soru"
            rows={4}
            value={soru}
            disabled={mesgul}
            onChange={(olay) => onSoruDegistir(olay.target.value)}
          />
        </label>
        <label className="tekrar-form-alan" htmlFor="tekrar-ekle-cevap">
          <span>Cevap</span>
          <textarea
            id="tekrar-ekle-cevap"
            rows={4}
            value={cevap}
            disabled={mesgul}
            onChange={(olay) => onCevapDegistir(olay.target.value)}
          />
        </label>
        <label className="tekrar-form-alan" htmlFor="tekrar-ekle-konu">
          <span>Konu (isteğe bağlı)</span>
          <select
            id="tekrar-ekle-konu"
            value={konuId}
            disabled={mesgul}
            onChange={(olay) => onKonuIdDegistir(olay.target.value)}
          >
            <option value="">Konusuz</option>
            {konuId && !konular.some((k) => k.id === konuId) ? <option value={konuId}>{konuId}</option> : null}
            {konular.map((k) => (
              <option key={k.id} value={k.id}>
                {k.baslik}
              </option>
            ))}
          </select>
        </label>
        <label className="tekrar-form-alan" htmlFor="tekrar-ekle-kaynak">
          <span>Kaynak (isteğe bağlı)</span>
          <input
            id="tekrar-ekle-kaynak"
            type="text"
            value={kaynak}
            disabled={mesgul}
            onChange={(olay) => onKaynakDegistir(olay.target.value)}
          />
        </label>
        {hata ? (
          <p role="alert" className="tekrar-diyalog-metin tekrar-form-hata">
            {hata}
          </p>
        ) : null}
        {bos ? (
          <p className="tekrar-diyalog-metin tekrar-soluk">
            {!projeId ? 'Önce ders seç.' : 'Soru ve cevap boş olamaz.'}
          </p>
        ) : null}
        <div className="tekrar-diyalog-eylemler">
          <button type="submit" className="tekrar-dugme-birincil" disabled={mesgul || bos}>
            Kartı ekle
          </button>
          <button type="button" className="tekrar-dugme-cizgili" disabled={mesgul} onClick={onKapat}>
            Vazgeç
          </button>
        </div>
      </form>
    </Diyalog>
  );
}

export function KartSilmeDiyalogu({
  kart,
  hata,
  mesgul,
  onKapat,
  onSil,
}: {
  kart: Flashcard;
  hata: string | null;
  mesgul: boolean;
  onKapat: () => void;
  onSil: () => void;
}) {
  return (
    <Diyalog baslik="Kart silinsin mi?" onKapat={onKapat}>
      <div className="tekrar-diyalog-metin tekrar-okuma">
        <MarkdownGoster gomulu metin={kart.soru} />
      </div>
      <p className="tekrar-diyalog-metin">
        Bu kart dersten kaldırılacak. Çalışma geçmişin korunur; dilersen sonra yeniden
        ekleyebilirsin.
      </p>
      {hata ? (
        <p role="alert" className="tekrar-diyalog-metin tekrar-form-hata">
          {hata}
        </p>
      ) : null}
      <div className="tekrar-diyalog-eylemler">
        <button
          type="button"
          className="tekrar-dugme-birincil tekrar-dugme-tehlike"
          disabled={mesgul}
          onClick={onSil}
        >
          Kartı sil
        </button>
        <button type="button" className="tekrar-dugme-cizgili" disabled={mesgul} onClick={onKapat}>
          Vazgeç
        </button>
      </div>
    </Diyalog>
  );
}
