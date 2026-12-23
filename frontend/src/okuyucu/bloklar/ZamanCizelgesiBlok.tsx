import { useMemo, type KeyboardEvent } from 'react';
import { SatirIciMetin } from '../SatirIciOgeler';
import type { ZamanCizelgesiBlokProps, ZamanCizelgesiOlay } from '../tipler';
import './ZamanCizelgesiBlok.css';

export interface CozulmusEdtfTarih {
  baslangicYil: number;
  bitisYil: number;
  aralikMi: boolean;
  yaklasikMi: boolean;
  belirsizMi: boolean;
  miladiKisa: string;
  gosterimTarihi: string;
}

interface TekTarihSonuc {
  deger: number;
  yil: number;
  yaklasik: boolean;
  belirsiz: boolean;
}

function tekEdtfCoz(ham: string): TekTarihSonuc | null {
  const temiz = ham.trim();
  if (!temiz || temiz === '..') return null;

  const yaklasik = temiz.includes('~') || temiz.includes('%');
  const belirsiz = temiz.includes('?') || temiz.includes('%') || /X/i.test(temiz);

  // İşaretleri temizleyip yıl[-ay[-gün]] ayrıştır
  const saf = temiz.replace(/[~?%]/g, '');
  const eslesme = saf.match(/^(-?\d{1,4}|-?\d{1,3}X+)(?:-(\d{2}|XX)(?:-(\d{2}|XX))?)?$/i);
  if (!eslesme) return null;

  const yilHam = eslesme[1].replace(/X/gi, '0');
  const yil = Number.parseInt(yilHam, 10);
  if (!Number.isFinite(yil)) return null;

  const ayHam = eslesme[2];
  const gunHam = eslesme[3];
  const ay = ayHam && !/X/i.test(ayHam) ? Math.min(12, Math.max(1, Number.parseInt(ayHam, 10))) : 1;
  const gun =
    gunHam && !/X/i.test(gunHam) ? Math.min(31, Math.max(1, Number.parseInt(gunHam, 10))) : 1;

  const deger = yil + (ay - 1) / 12 + (gun - 1) / 365.25;
  return { deger, yil, yaklasik, belirsiz };
}

function yilBicimle(yil: number): string {
  return yil < 0 ? `MÖ ${Math.abs(yil)}` : String(yil);
}

export function edtfTarihCoz(tarih: string, tarihOzgun?: string): CozulmusEdtfTarih {
  const parcalar = tarih.split('/');
  const aralikMi = parcalar.length === 2;

  let baslangic: TekTarihSonuc | null = null;
  let bitis: TekTarihSonuc | null = null;

  if (aralikMi) {
    baslangic = tekEdtfCoz(parcalar[0]);
    bitis = tekEdtfCoz(parcalar[1]);
    if (baslangic && !bitis) bitis = { ...baslangic, deger: baslangic.deger + 1 };
    if (!baslangic && bitis) baslangic = { ...bitis, deger: bitis.deger - 1 };
  } else {
    baslangic = tekEdtfCoz(tarih);
    bitis = baslangic;
  }

  if (!baslangic || !bitis) {
    const yaklasikMi = tarih.includes('~') || tarih.includes('%');
    const belirsizMi = tarih.includes('?') || tarih.includes('%');
    const gosterim = tarihOzgun ? `${tarihOzgun} (M. ${tarih})` : tarih;
    return {
      baslangicYil: 0,
      bitisYil: 0,
      aralikMi,
      yaklasikMi,
      belirsizMi,
      miladiKisa: tarih,
      gosterimTarihi: gosterim,
    };
  }

  const yaklasikMi = baslangic.yaklasik || bitis.yaklasik;
  const belirsizMi = baslangic.belirsiz || bitis.belirsiz;
  const isaret = yaklasikMi ? '~' : belirsizMi ? '?' : '';

  const basYilMetin = yilBicimle(baslangic.yil);
  const bitYilMetin = yilBicimle(bitis.yil);

  const miladiKisa =
    aralikMi && baslangic.yil !== bitis.yil
      ? `${isaret}${basYilMetin}–${bitYilMetin}`
      : `${isaret}${basYilMetin}`;

  const gosterimTarihi = tarihOzgun ? `${tarihOzgun} (M. ${miladiKisa})` : miladiKisa;

  return {
    baslangicYil: Math.min(baslangic.deger, bitis.deger),
    bitisYil: Math.max(baslangic.deger, bitis.deger),
    aralikMi,
    yaklasikMi,
    belirsizMi,
    miladiKisa,
    gosterimTarihi,
  };
}

interface YerlesmisOlay {
  olay: ZamanCizelgesiOlay;
  cozulmus: CozulmusEdtfTarih;
  x1: number;
  x2: number;
  merkezX: number;
  etiketY: number;
  ustteMi: boolean;
  etiketGenislik: number;
}

const SOL_BOSLUK = 64;
const SAG_BOSLUK = 64;
const EKSEN_Y = 128;
const YUKSEKLIK = 256;

const SERIT_Y = [
  { y: 54, ustteMi: true },
  { y: 200, ustteMi: false },
  { y: 22, ustteMi: true },
  { y: 232, ustteMi: false },
];

function eksenAdimiHesapla(aralik: number): number {
  if (aralik <= 10) return 2;
  if (aralik <= 25) return 5;
  if (aralik <= 60) return 10;
  if (aralik <= 150) return 20;
  if (aralik <= 350) return 50;
  if (aralik <= 800) return 100;
  return 200;
}

export function ZamanCizelgesiBlok({ veri, ...geriCagrilar }: ZamanCizelgesiBlokProps) {
  const hesap = useMemo(() => {
    const cozulmusler = veri.olaylar.map((olay) => ({
      olay,
      cozulmus: edtfTarihCoz(olay.tarih, olay.tarih_ozgun),
    }));

    // Kronolojik sırala
    const sirali = [...cozulmusler].sort(
      (a, b) => a.cozulmus.baslangicYil - b.cozulmus.baslangicYil,
    );

    const enKucukHam = Math.min(...sirali.map((o) => o.cozulmus.baslangicYil));
    const enBuyukHam = Math.max(...sirali.map((o) => o.cozulmus.bitisYil));
    const hamAralik = enBuyukHam - enKucukHam;

    // Tek olay veya çok dar aralık için kenar payı ekle
    const kenarPayi = hamAralik < 1 ? 5 : Math.max(1, hamAralik * 0.12);
    const minYil = enKucukHam - kenarPayi;
    const maxYil = enBuyukHam + kenarPayi;
    const toplamAralik = Math.max(1, maxYil - minYil);

    const genislik = Math.max(660, sirali.length * 145 + SOL_BOSLUK + SAG_BOSLUK);
    const cizimGenisligi = genislik - SOL_BOSLUK - SAG_BOSLUK;

    const yilToX = (yil: number) => SOL_BOSLUK + ((yil - minYil) / toplamAralik) * cizimGenisligi;

    // Çakışmayı önleyen üst/alt sıra yerleşimi
    const seritSonX = SERIT_Y.map(() => -Infinity);
    const yerlesmisler: YerlesmisOlay[] = sirali.map(({ olay, cozulmus }) => {
      const x1 = yilToX(cozulmus.baslangicYil);
      const x2 = cozulmus.aralikMi ? Math.max(x1 + 18, yilToX(cozulmus.bitisYil)) : x1;
      const merkezX = (x1 + x2) / 2;

      const etiketMetni = `${olay.ad} · ${cozulmus.gosterimTarihi}`;
      const etiketGenislik = Math.min(230, Math.max(96, etiketMetni.length * 6.8 + 16));
      const solKenar = merkezX - etiketGenislik / 2;

      let secilenSerit = 0;
      let yerlesti = false;
      for (let s = 0; s < SERIT_Y.length; s += 1) {
        if (solKenar >= seritSonX[s] + 10) {
          secilenSerit = s;
          yerlesti = true;
          break;
        }
      }
      if (!yerlesti) {
        // En erken biten şeridi seç
        let enKucukSon = seritSonX[0];
        for (let s = 1; s < seritSonX.length; s += 1) {
          if (seritSonX[s] < enKucukSon) {
            enKucukSon = seritSonX[s];
            secilenSerit = s;
          }
        }
      }

      seritSonX[secilenSerit] = merkezX + etiketGenislik / 2;

      return {
        olay,
        cozulmus,
        x1,
        x2,
        merkezX,
        etiketY: SERIT_Y[secilenSerit].y,
        ustteMi: SERIT_Y[secilenSerit].ustteMi,
        etiketGenislik,
      };
    });

    // Eksen işaretleri
    const adim = eksenAdimiHesapla(toplamAralik);
    const ilkIsaret = Math.ceil(minYil / adim) * adim;
    const isaretler: Array<{ yil: number; x: number; etiket: string }> = [];
    for (let y = ilkIsaret; y <= maxYil; y += adim) {
      isaretler.push({ yil: y, x: yilToX(y), etiket: yilBicimle(Math.round(y)) });
    }

    const yaklasikVarMi = yerlesmisler.some(
      (o) => o.cozulmus.yaklasikMi || o.cozulmus.belirsizMi,
    );

    return { genislik, yerlesmisler, isaretler, yaklasikVarMi };
  }, [veri.olaylar]);

  const olayTikla = (sayfa?: string) => {
    if (sayfa) {
      geriCagrilar.onWikiBaglanti?.(sayfa);
    }
  };

  const olayKlavye = (e: KeyboardEvent<SVGGElement>, sayfa?: string) => {
    if (!sayfa) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      geriCagrilar.onWikiBaglanti?.(sayfa);
    }
  };

  const olaySayisiEtiket = `${veri.olaylar.length} olay`;
  const ariaEtiketi = veri.baslik
    ? `Zaman çizelgesi: ${veri.baslik}, ${olaySayisiEtiket}`
    : `Zaman çizelgesi, ${olaySayisiEtiket}`;

  return (
    <section
      className="ib-blok-kart ib-zaman"
      data-blok-tur="zaman-cizelgesi"
      aria-label={veri.baslik ?? 'Zaman çizelgesi'}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          {veri.baslik && (
            <h3 className="ib-blok-baslik" style={{ margin: 0 }}>
              {veri.baslik}
            </h3>
          )}
          <span className="text-xs font-semibold" style={{ color: 'var(--oku-ikincil)' }}>
            {olaySayisiEtiket}
          </span>
        </div>

        {hesap.yaklasikVarMi && (
          <span
            className="inline-flex items-center gap-1.5 text-xs"
            style={{ color: 'var(--oku-ikincil)' }}
          >
            <svg width="24" height="10" aria-hidden="true">
              <rect
                x="1"
                y="1"
                width="22"
                height="8"
                rx="4"
                fill="none"
                stroke="var(--zaman-bar-kenar)"
                strokeDasharray="4 3"
              />
            </svg>
            Kesik çizgi: yaklaşık/belirsiz tarih
          </span>
        )}
      </div>

      <div className="ib-zaman-kaydir">
        <svg
          className="ib-zaman-svg"
          width={hesap.genislik}
          height={YUKSEKLIK}
          viewBox={`0 0 ${hesap.genislik} ${YUKSEKLIK}`}
          role="img"
          aria-label={ariaEtiketi}
        >
          {/* Arka plan şeridi */}
          <rect
            x={16}
            y={EKSEN_Y - 26}
            width={hesap.genislik - 32}
            height={52}
            rx={12}
            fill="var(--zaman-serit)"
          />

          {/* Ana eksen çizgisi */}
          <line
            x1={SOL_BOSLUK - 16}
            y1={EKSEN_Y}
            x2={hesap.genislik - SAG_BOSLUK + 16}
            y2={EKSEN_Y}
            stroke="var(--zaman-eksen)"
            strokeWidth={2}
          />

          {/* Yıl işaretleri */}
          {hesap.isaretler.map((isaret) => (
            <g key={isaret.yil} data-zaman-eksen-isaret="true">
              <line
                x1={isaret.x}
                y1={EKSEN_Y - 5}
                x2={isaret.x}
                y2={EKSEN_Y + 5}
                stroke="var(--zaman-ikincil)"
                strokeWidth={1.2}
                opacity={0.55}
              />
              <text
                x={isaret.x}
                y={EKSEN_Y + 21}
                textAnchor="middle"
                fontSize={11}
                fill="var(--zaman-ikincil)"
                fontFamily="var(--font-arayuz, 'Nunito', system-ui, sans-serif)"
              >
                {isaret.etiket}
              </text>
            </g>
          ))}

          {/* Olaylar */}
          {hesap.yerlesmisler.map((oge, i) => {
            const { olay, cozulmus, x1, x2, merkezX, etiketY, ustteMi } = oge;
            const tiklanabilir = Boolean(olay.sayfa);
            const yaklasikVeyaBelirsiz = cozulmus.yaklasikMi || cozulmus.belirsizMi;
            const vurgulu = Boolean(olay.vurgu);

            const baglantiY1 = ustteMi ? etiketY + 18 : etiketY - 18;
            const baglantiY2 = ustteMi ? EKSEN_Y - 8 : EKSEN_Y + 8;

            return (
              <g
                key={`${olay.ad}-${i}`}
                data-zaman-olay="true"
                data-olay-ad={olay.ad}
                data-olay-aralik={cozulmus.aralikMi ? 'true' : undefined}
                data-olay-yaklasik={yaklasikVeyaBelirsiz ? 'true' : undefined}
                data-vurgu={vurgulu ? 'true' : undefined}
                className={tiklanabilir ? 'ib-zaman-olay-buton' : undefined}
                role={tiklanabilir ? 'button' : undefined}
                tabIndex={tiklanabilir ? 0 : undefined}
                aria-label={
                  tiklanabilir
                    ? `${olay.ad} (${cozulmus.gosterimTarihi}) sayfasını aç`
                    : `${olay.ad} (${cozulmus.gosterimTarihi})`
                }
                onClick={tiklanabilir ? () => olayTikla(olay.sayfa) : undefined}
                onKeyDown={tiklanabilir ? (e) => olayKlavye(e, olay.sayfa) : undefined}
              >
                {/* Vurgu dikey kesik rehber çizgisi */}
                {vurgulu && (
                  <line
                    x1={merkezX}
                    y1={16}
                    x2={merkezX}
                    y2={YUKSEKLIK - 16}
                    stroke="var(--zaman-vurgu)"
                    strokeWidth={1.3}
                    strokeDasharray="3 3"
                    opacity={0.5}
                  />
                )}

                {/* Etiket bağlantı çizgisi */}
                <line
                  x1={merkezX}
                  y1={baglantiY1}
                  x2={merkezX}
                  y2={baglantiY2}
                  stroke={vurgulu ? 'var(--zaman-vurgu)' : 'var(--zaman-eksen)'}
                  strokeWidth={vurgulu ? 1.6 : 1.2}
                  strokeDasharray={yaklasikVeyaBelirsiz ? '4 3' : undefined}
                />

                {/* Aralık barı veya nokta */}
                {cozulmus.aralikMi ? (
                  <rect
                    data-zaman-bar="true"
                    x={x1}
                    y={EKSEN_Y - 7}
                    width={Math.max(18, x2 - x1)}
                    height={14}
                    rx={7}
                    fill={vurgulu ? 'var(--zaman-vurgu)' : 'var(--zaman-bar)'}
                    stroke={vurgulu ? 'var(--zaman-nokta-kenar)' : 'var(--zaman-bar-kenar)'}
                    strokeWidth={yaklasikVeyaBelirsiz ? 1.8 : 1.3}
                    strokeDasharray={yaklasikVeyaBelirsiz ? '5 3' : undefined}
                  />
                ) : (
                  <circle
                    data-zaman-nokta="true"
                    cx={merkezX}
                    cy={EKSEN_Y}
                    r={vurgulu ? 9 : 6.5}
                    fill={vurgulu ? 'var(--zaman-vurgu)' : 'var(--zaman-nokta)'}
                    stroke={
                      yaklasikVeyaBelirsiz ? 'var(--zaman-bar-kenar)' : 'var(--zaman-nokta-kenar)'
                    }
                    strokeWidth={vurgulu ? 2.5 : 2}
                    strokeDasharray={yaklasikVeyaBelirsiz ? '3 2' : undefined}
                  />
                )}

                {/* Olay adı ve tarih etiketi */}
                <text
                  x={merkezX}
                  y={etiketY}
                  textAnchor="middle"
                  fontSize={vurgulu ? 12.5 : 12}
                  fontWeight={vurgulu ? 800 : 700}
                  fill={vurgulu ? 'var(--zaman-vurgu)' : 'var(--zaman-metin)'}
                  textDecoration={tiklanabilir ? 'underline' : undefined}
                  fontFamily="var(--font-arayuz, 'Nunito', system-ui, sans-serif)"
                >
                  {olay.ad}
                </text>
                <text
                  x={merkezX}
                  y={etiketY + 14}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fill="var(--zaman-ikincil)"
                  fontFamily="var(--font-arayuz, 'Nunito', system-ui, sans-serif)"
                >
                  {cozulmus.gosterimTarihi}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Ekran okuyucu için gizli olay listesi */}
      <ol className="ib-zaman-sr" data-zaman-ozet="true">
        {hesap.yerlesmisler.map(({ olay, cozulmus }, i) => (
          <li key={i}>
            {cozulmus.gosterimTarihi}: {olay.ad}
            {olay.vurgu ? ' (vurgulu)' : ''}
            {cozulmus.yaklasikMi || cozulmus.belirsizMi ? ' (yaklaşık tarih)' : ''}
          </li>
        ))}
      </ol>

      {veri.kaynak && (
        <div className="ib-blok-kaynak">
          <SatirIciMetin metin={veri.kaynak} {...geriCagrilar} />
        </div>
      )}
    </section>
  );
}
