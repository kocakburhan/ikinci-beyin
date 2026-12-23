import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type TouchEvent } from 'react';
import { Link, useInRouterContext, useNavigate } from 'react-router';
import { MarkdownGoster } from '../../okuyucu';
import { atifAdresiniOlustur } from '../ansiklopedi/yardimcilar';
import { dersGorunumu } from './dersGorunumu';
import { Gravur } from './Gravur';
import { TekrarIkonu } from './tekrarIkonlari';
import { konuAdresi, sebepEtiketi } from './tekrarYardimcilari';
import type { Derece, Flashcard } from './tipler';

export interface CalismaKartiProps {
  kart: Flashcard;
  dersAdi: string;
  etiket: 'Yeni' | 'Tekrar' | 'Alıştırma';
  cevapAcik: boolean;
  onCevabiGoster: () => void;
  onDerece: (d: Derece) => void;
  alistirma: boolean;
  dereceDevreDisi: boolean;
  dereceAciklamaId?: string;
  kayitli: boolean;
  kayitMesgul: boolean;
  onKaydetDegistir: () => void;
  onDuzenle?: () => void;
  onSil?: () => void;
  onKartEkle?: () => void;
}

interface DereceSecenegi {
  derece: Derece;
  ad: string;
  planliAlt: string;
  alistirmaAlt: string;
  renkDegiskeni: string;
}

const DERECELER: DereceSecenegi[] = [
  {
    derece: 1,
    ad: 'Unuttum',
    planliAlt: 'Bilemedim',
    alistirmaAlt: 'Yine çalış',
    renkDegiskeni: 'var(--tk-d1)',
  },
  {
    derece: 2,
    ad: 'Zor',
    planliAlt: 'Zorlandım',
    alistirmaAlt: 'Yine çalış',
    renkDegiskeni: 'var(--tk-d2)',
  },
  {
    derece: 3,
    ad: 'İyi',
    planliAlt: 'Hatırladım',
    alistirmaAlt: 'Tamam',
    renkDegiskeni: 'var(--tk-d3)',
  },
  {
    derece: 4,
    ad: 'Kolay',
    planliAlt: 'Çok rahat',
    alistirmaAlt: 'Tamam',
    renkDegiskeni: 'var(--tk-d4)',
  },
];

const KAYDIRMA_DIKEY_ESIK = 60;
const KAYDIRMA_YATAY_SINIR = 75;
const UZUN_SORU_ESIK = 220;

function etkilesimliHedefMi(hedef: EventTarget | null): boolean {
  return hedef instanceof Element && Boolean(hedef.closest('button, a, input, textarea, select'));
}

function seciliMetinVarMi(): boolean {
  if (typeof window === 'undefined' || !window.getSelection) return false;
  const secim = window.getSelection()?.toString();
  return Boolean(secim && secim.trim().length > 0);
}

function KaynakAtfi({ kaynak }: { kaynak: string }) {
  const routerIcinde = useInRouterContext();
  if (routerIcinde) {
    return <KaynakAtfiRouterli kaynak={kaynak} />;
  }
  return <MarkdownGoster gomulu okumaTemasi="acik" metin={`Kaynak: ${kaynak}`} />;
}

function KaynakAtfiRouterli({ kaynak }: { kaynak: string }) {
  const navigate = useNavigate();
  return (
    <MarkdownGoster
      gomulu
      okumaTemasi="acik"
      metin={`Kaynak: ${kaynak}`}
      onAtif={(atif) => navigate(atifAdresiniOlustur(atif))}
    />
  );
}

function KonuVeKaynak({ kart }: { kart: Flashcard }) {
  const routerIcinde = useInRouterContext();
  if (!kart.konu && !kart.kaynak) return null;
  const adres = kart.konu ? konuAdresi(kart.konu) : null;

  return (
    <div className="tekrar-kart-kaynaklar">
      {kart.konu ? (
        <div className="tekrar-kart-konu">
          {adres && kart.konu.baslik && routerIcinde ? (
            <Link to={adres} className="tekrar-kart-kaynak-baglanti">
              <TekrarIkonu ad="book-open" boyut={17} />
              <span>{kart.konu.baslik}</span>
            </Link>
          ) : (
            <span className="tekrar-kart-konu-metin">
              <TekrarIkonu ad="book-open" boyut={17} />
              <span>{kart.konu.baslik ?? kart.konu.id}</span>
            </span>
          )}
        </div>
      ) : null}
      {kart.kaynak ? (
        <div className="tekrar-kart-atif">
          <KaynakAtfi kaynak={kart.kaynak} />
        </div>
      ) : null}
    </div>
  );
}

export function CalismaKarti({
  kart,
  dersAdi,
  etiket,
  cevapAcik,
  onCevabiGoster,
  onDerece,
  alistirma,
  dereceDevreDisi,
  dereceAciklamaId,
  kayitli,
  kayitMesgul,
  onKaydetDegistir,
  onDuzenle,
  onSil,
  onKartEkle,
}: CalismaKartiProps) {
  const { simge } = dersGorunumu(kart.proje_id);
  const govdeRef = useRef<HTMLDivElement | null>(null);
  const dokunusBasi = useRef<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [tasiyor, setTasiyor] = useState(false);
  const [menuAcik, setMenuAcik] = useState(false);
  const gosterilenSoru = kart.gosterilen_soru?.trim() ? kart.gosterilen_soru : kart.soru;
  const sebepHam = sebepEtiketi(kart.sebep);
  const sebep = sebepHam && sebepHam !== etiket ? sebepHam : null;
  const cesitAsilSoru =
    cevapAcik && kart.cesit != null && kart.cesit > 0 && kart.soru.trim() !== gosterilenSoru.trim()
      ? kart.soru
      : null;
  const menuOgelereiVar = Boolean(onDuzenle || onSil || onKartEkle);

  useEffect(() => {
    setMenuAcik(false);
  }, [kart.proje_id, kart.kart_id]);

  useEffect(() => {
    if (!menuAcik) return;
    const kapat = (olay: MouseEvent | TouchEvent | Event) => {
      const alan = menuRef.current;
      if (alan && olay.target instanceof Node && !alan.contains(olay.target)) setMenuAcik(false);
    };
    document.addEventListener('mousedown', kapat);
    document.addEventListener('touchstart', kapat);
    return () => {
      document.removeEventListener('mousedown', kapat);
      document.removeEventListener('touchstart', kapat);
    };
  }, [menuAcik]);

  useEffect(() => {
    const el = govdeRef.current;
    if (!el) {
      setTasiyor(false);
      return;
    }
    const olc = () => {
      setTasiyor(el.scrollHeight > el.clientHeight + 2);
    };
    olc();
    if (typeof ResizeObserver === 'undefined') return;
    const gozlemci = new ResizeObserver(olc);
    gozlemci.observe(el);
    return () => gozlemci.disconnect();
  }, [kart.proje_id, kart.kart_id, kart.soru, kart.gosterilen_soru, kart.cevap, cevapAcik]);

  const gravurSoluk = cevapAcik || tasiyor || gosterilenSoru.length > UZUN_SORU_ESIK;
  const ayracEtiketi = kayitli ? 'Kaydı kaldır' : 'Kaydet';

  const yuzTiklandi = (olay: MouseEvent<HTMLDivElement>) => {
    if (cevapAcik) return;
    if (etkilesimliHedefMi(olay.target)) return;
    if (seciliMetinVarMi()) return;
    onCevabiGoster();
  };

  const dokunusBasladi = (olay: TouchEvent<HTMLDivElement>) => {
    if (cevapAcik || olay.touches.length !== 1) {
      dokunusBasi.current = null;
      return;
    }
    if (etkilesimliHedefMi(olay.target)) {
      dokunusBasi.current = null;
      return;
    }
    const el = govdeRef.current;
    if (el && el.scrollHeight > el.clientHeight + 2) {
      dokunusBasi.current = null;
      return;
    }
    const nokta = olay.touches[0];
    dokunusBasi.current = { x: nokta.clientX, y: nokta.clientY };
  };

  const dokunusBitti = (olay: TouchEvent<HTMLDivElement>) => {
    const bas = dokunusBasi.current;
    dokunusBasi.current = null;
    if (!bas || cevapAcik || olay.changedTouches.length === 0) return;
    const bitis = olay.changedTouches[0];
    const dikey = bas.y - bitis.clientY;
    const yatay = Math.abs(bas.x - bitis.clientX);
    if (dikey >= KAYDIRMA_DIKEY_ESIK && yatay < KAYDIRMA_YATAY_SINIR) {
      onCevabiGoster();
    }
  };

  const dokunusIptal = () => {
    dokunusBasi.current = null;
  };

  return (
    <div className="tekrar-kagit">
      <div
        key={`${kart.proje_id}/${kart.kart_id}`}
        className={`tekrar-kart-yuz ${cevapAcik ? 'tekrar-kart-yuz--cevap' : 'tekrar-kart-yuz--soru'}${
          gosterilenSoru.length > UZUN_SORU_ESIK ? ' tekrar-kart-yuz--uzun' : ''
        }`}
        onClick={yuzTiklandi}
        onTouchStart={dokunusBasladi}
        onTouchEnd={dokunusBitti}
        onTouchCancel={dokunusIptal}
        data-testid="kart-yuzu"
      >
        <Gravur soluk={gravurSoluk} />

        <div className="tekrar-kart-ust">
          <span className="tekrar-kart-ders">
            <TekrarIkonu ad={simge} boyut={19} />
            <span>{dersAdi}</span>
          </span>
          <span className="tekrar-kart-etiket">{etiket}</span>
          {sebep ? <span className="tekrar-kart-sebep">{sebep}</span> : null}
          <div className="tekrar-kart-ust-sag">
            {menuOgelereiVar ? (
              <div className="tekrar-kart-menu-sarici" ref={menuRef}>
                <button
                  type="button"
                  className="tekrar-ikon-dugme tekrar-kart-menu-dugme"
                  aria-label="Kart menüsü"
                  aria-haspopup="menu"
                  aria-expanded={menuAcik}
                  onClick={(olay) => {
                    olay.stopPropagation();
                    setMenuAcik((a) => !a);
                  }}
                  onKeyDown={(olay) => {
                    if (olay.key === 'Escape') setMenuAcik(false);
                  }}
                >
                  <span aria-hidden="true">⋯</span>
                </button>
                {menuAcik ? (
                  <div
                    role="menu"
                    aria-label="Kart menüsü"
                    className="tekrar-kart-menusu"
                    onKeyDown={(olay) => {
                      if (olay.key === 'Escape') setMenuAcik(false);
                    }}
                  >
                    {onDuzenle ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="tekrar-kart-menu-oge"
                        onClick={(olay) => {
                          olay.stopPropagation();
                          setMenuAcik(false);
                          onDuzenle();
                        }}
                      >
                        Düzelt
                      </button>
                    ) : null}
                    {onSil ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="tekrar-kart-menu-oge"
                        onClick={(olay) => {
                          olay.stopPropagation();
                          setMenuAcik(false);
                          onSil();
                        }}
                      >
                        Sil
                      </button>
                    ) : null}
                    {onKartEkle ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="tekrar-kart-menu-oge"
                        onClick={(olay) => {
                          olay.stopPropagation();
                          setMenuAcik(false);
                          onKartEkle();
                        }}
                      >
                        Kart ekle
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <button
              type="button"
              className={`tekrar-ikon-dugme tekrar-kart-ayrac${kayitli ? ' tekrar-kart-ayrac--kayitli' : ''}`}
              aria-label={ayracEtiketi}
              title={ayracEtiketi}
              aria-pressed={kayitli}
              disabled={kayitMesgul}
              onClick={(olay) => {
                olay.stopPropagation();
                onKaydetDegistir();
              }}
            >
              <TekrarIkonu ad="bookmark" boyut={20} />
            </button>
          </div>
        </div>

        <div ref={govdeRef} className="tekrar-kart-govde">
          <div className="tekrar-kart-orta">
            {!cevapAcik ? <div className="tekrar-kart-ust-yazi">SORU</div> : null}

            <div
              className="tekrar-kart-soru"
              tabIndex={-1}
              data-kart-baslik=""
              role="heading"
              aria-level={2}
            >
              <MarkdownGoster gomulu okumaTemasi="acik" metin={gosterilenSoru} />
            </div>

            {cevapAcik ? (
              <>
                <div className="tekrar-kart-ust-yazi">CEVAP</div>
                <div className="tekrar-kart-cevap">
                  <MarkdownGoster gomulu okumaTemasi="acik" metin={kart.cevap} />
                </div>
                {cesitAsilSoru ? (
                  <div className="tekrar-kart-asilsoru">
                    <span className="tekrar-kart-asilsoru-etiket">Asıl soru:</span>{' '}
                    <MarkdownGoster gomulu okumaTemasi="acik" metin={cesitAsilSoru} />
                  </div>
                ) : null}
                <KonuVeKaynak kart={kart} />
              </>
            ) : null}
          </div>
        </div>

        <div className="tekrar-kart-alt-serit">
          {cevapAcik ? (
            <div className="tekrar-dereceler" role="group" aria-label="Derece">
              {DERECELER.map(({ derece, ad, planliAlt, alistirmaAlt, renkDegiskeni }) => (
                <button
                  key={derece}
                  type="button"
                  className="tekrar-derece-dugme"
                  style={{ '--tk-derece-renk': renkDegiskeni } as CSSProperties}
                  disabled={dereceDevreDisi}
                  aria-describedby={dereceDevreDisi ? dereceAciklamaId : undefined}
                  onClick={(olay) => {
                    olay.stopPropagation();
                    onDerece(derece);
                  }}
                >
                  <span className="tekrar-derece-ad">{ad}</span>
                  <small className="tekrar-derece-alt">
                    {alistirma ? alistirmaAlt : planliAlt}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              className="tekrar-dugme-birincil tekrar-kart-ac"
              onClick={(olay) => {
                olay.stopPropagation();
                onCevabiGoster();
              }}
            >
              <TekrarIkonu ad="eye" boyut={20} />
              <span>Cevabı göster</span>
              <kbd className="tekrar-kbd" aria-hidden="true">
                Boşluk
              </kbd>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
