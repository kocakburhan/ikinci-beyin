import { useEffect, useMemo, useState } from 'react';
import type {
  Koken,
  OneriOgesi,
  Proje,
  TakvimEtkinligi,
  TakvimGorevi,
  TakvimGorunumu,
  TakvimHedefi,
} from '../../api';
import { Cip, Dugme } from '../../bilesenler';
import { goreliGun, gunEkle, gunFarki, kisaTarih, sureMetni } from './tarih';

export interface OneriPaneliOzellikleri {
  acik: boolean;
  veri: TakvimGorunumu;
  projeler: Proje[];
  onTekOnayla: (oge: OneriOgesi) => Promise<void>;
  onTekReddet: (oge: OneriOgesi) => Promise<void>;
  onHepsiniOnayla: () => Promise<void>;
  onHepsiniReddet: () => Promise<void>;
  onGuneGit: (gun: string) => void;
  onKapat: () => void;
}

interface ListelenenOneri {
  anahtar: string;
  oge: OneriOgesi;
  turEtiketi: string;
  baslik: string;
  detay: string;
  tasimaMi: boolean;
  projeId: string | null;
  yazan: Koken;
  gun: string | null;
}

const KOKEN_ETIKETI: Record<Koken, string> = {
  kullanici: 'Sen',
  ai: 'YZ',
  karma: 'Karma',
};

function etkinlikDetayi(e: TakvimEtkinligi, bugun: string): string {
  const gun = goreliGun(e.tarih, bugun);
  if (!e.baslangic) return `${gun} · Tüm gün`;
  return e.bitis ? `${gun} · ${e.baslangic}–${e.bitis}` : `${gun} · ${e.baslangic}`;
}

function gorevDetayi(g: TakvimGorevi, bugun: string): string {
  const parcalar: string[] = [];
  if (g.gun) parcalar.push(goreliGun(g.gun, bugun));
  else parcalar.push('Tarihsiz');
  if (g.saat) parcalar.push(g.saat);
  if (g.sure) parcalar.push(sureMetni(g.sure));
  return parcalar.join(' · ');
}

function tasimaDetayi(g: TakvimGorevi, bugun: string): string {
  const hedefGun = g.oneri_gun ?? g.gun;
  const hedefSaat = g.oneri_saat ?? g.saat;
  const hedefParcalar: string[] = [];
  if (hedefGun) hedefParcalar.push(goreliGun(hedefGun, bugun));
  if (hedefSaat) hedefParcalar.push(hedefSaat);
  const hedefMetin = hedefParcalar.join(' ') || 'yeni zaman';

  const eskiParcalar: string[] = [];
  if (g.gun) eskiParcalar.push(goreliGun(g.gun, bugun));
  if (g.saat) eskiParcalar.push(g.saat);
  const eskiMetin = eskiParcalar.length > 0 ? `${eskiParcalar.join(' ')} → ` : '';

  return `${eskiMetin}${hedefMetin} tarihine taşı?`;
}

function hedefDetayi(h: TakvimHedefi, bugun: string): string {
  return `${kisaTarih(h.baslangic, bugun)} – ${kisaTarih(h.bitis, bugun)}`;
}

/** Veri içindeki bekleyen tüm önerileri (yeni öğe + taşıma önerisi) tekilleştirerek toplar. */
export function onerileriTopla(veri: TakvimGorunumu): ListelenenOneri[] {
  const sonuc: ListelenenOneri[] = [];
  const gorulenEtkinlikler = new Set<string>();

  for (const e of veri.etkinlikler) {
    if (!e.oneri || gorulenEtkinlikler.has(e.id)) continue;
    gorulenEtkinlikler.add(e.id);
    sonuc.push({
      anahtar: `etkinlik:${e.id}`,
      oge: { tur: 'etkinlik', id: e.id },
      turEtiketi: 'Etkinlik',
      baslik: e.baslik,
      detay: etkinlikDetayi(e, veri.bugun),
      tasimaMi: false,
      projeId: e.proje,
      yazan: e.yazan,
      gun: e.tarih,
    });
  }

  for (const g of veri.gorevler) {
    if (g.oneri) {
      sonuc.push({
        anahtar: `gorev:${g.id}`,
        oge: { tur: 'gorev', id: g.id },
        turEtiketi: 'Görev',
        baslik: g.baslik,
        detay: gorevDetayi(g, veri.bugun),
        tasimaMi: false,
        projeId: g.proje,
        yazan: g.yazan,
        gun: g.gun,
      });
    } else if (g.oneri_gun !== null || g.oneri_saat !== null) {
      sonuc.push({
        anahtar: `tasima:${g.id}`,
        oge: { tur: 'gorev', id: g.id },
        turEtiketi: 'Taşıma önerisi',
        baslik: g.baslik,
        detay: tasimaDetayi(g, veri.bugun),
        tasimaMi: true,
        projeId: g.proje,
        yazan: g.yazan,
        gun: g.oneri_gun ?? g.gun,
      });
    }
  }

  for (const h of veri.hedefler) {
    if (!h.oneri) continue;
    sonuc.push({
      anahtar: `hedef:${h.id}`,
      oge: { tur: 'hedef', id: h.id },
      turEtiketi: 'Hedef',
      baslik: h.baslik,
      detay: hedefDetayi(h, veri.bugun),
      tasimaMi: false,
      projeId: h.proje,
      yazan: h.yazan,
      gun: h.baslangic,
    });
  }

  return sonuc;
}

/** Aralık dışındaki öneriler için gidilecek en yakın öneri gününü hesaplar. */
function enYakinOneriGunuBul(veri: TakvimGorunumu, listelenen: ListelenenOneri[]): string {
  const aralikDisiGunler = listelenen
    .map((o) => o.gun)
    .filter((gun): gun is string => Boolean(gun) && (gun! < veri.baslangic || gun! > veri.bitis));

  if (aralikDisiGunler.length > 0) {
    aralikDisiGunler.sort(
      (a, b) => Math.abs(gunFarki(veri.bugun, a)) - Math.abs(gunFarki(veri.bugun, b)),
    );
    return aralikDisiGunler[0];
  }

  // Aralık dışındaki öneri tarihleri henüz bu pencerede yoksa bir sonraki güne geç.
  return gunEkle(veri.bitis, 1);
}

export function OneriPaneli({
  acik,
  veri,
  projeler,
  onTekOnayla,
  onTekReddet,
  onHepsiniOnayla,
  onHepsiniReddet,
  onGuneGit,
  onKapat,
}: OneriPaneliOzellikleri) {
  const [islemSuruyor, setIslemSuruyor] = useState(false);

  const projeAdlari = useMemo(() => {
    const harita = new Map<string, string>();
    for (const p of projeler) harita.set(p.id, p.ad);
    return harita;
  }, [projeler]);

  const listelenen = useMemo(() => onerileriTopla(veri), [veri]);
  const digerOneriSayisi = Math.max(0, veri.oneri_sayisi - listelenen.length);
  const enYakinGun = useMemo(() => enYakinOneriGunuBul(veri, listelenen), [veri, listelenen]);

  useEffect(() => {
    if (!acik) return;
    function tusBasildi(e: KeyboardEvent) {
      if (e.key === 'Escape') onKapat();
    }
    document.addEventListener('keydown', tusBasildi);
    return () => document.removeEventListener('keydown', tusBasildi);
  }, [acik, onKapat]);

  if (!acik) return null;

  async function calistir(fn: () => Promise<void>) {
    if (islemSuruyor) return;
    setIslemSuruyor(true);
    try {
      await fn();
    } finally {
      setIslemSuruyor(false);
    }
  }

  const toplamOneri = Math.max(veri.oneri_sayisi, listelenen.length);

  return (
    <div
      className="takvim-katman-arka"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onKapat();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bekleyen öneriler"
        className="takvim-oneri-paneli"
      >
        <div className="takvim-oneri-ust">
          <div>
            <h2 className="takvim-oneri-baslik">Bekleyen öneriler</h2>
            <p className="takvim-oneri-alt">
              {toplamOneri > 0
                ? `${toplamOneri} öneri onayını bekliyor.`
                : 'Bekleyen öneri kalmadı.'}
            </p>
          </div>
          <button
            type="button"
            className="takvim-arac-dugme"
            onClick={onKapat}
            aria-label="Öneri panelini kapat"
          >
            Kapat
          </button>
        </div>

        <div className="takvim-oneri-liste">
          {listelenen.length === 0 && digerOneriSayisi === 0 ? (
            <p className="takvim-oneri-bos">Şu an bekleyen öneri yok.</p>
          ) : null}

          {listelenen.map((o) => {
            const projeAdi = o.projeId ? projeAdlari.get(o.projeId) : null;
            return (
              <article key={o.anahtar} className="takvim-oneri-kart">
                <div className="takvim-oneri-kart-ust">
                  <div className="takvim-oneri-etiketler">
                    <Cip ton={o.tasimaMi ? 'seftali' : 'pembe'}>{o.turEtiketi}</Cip>
                    <span className="takvim-koken" data-koken={o.yazan}>
                      {KOKEN_ETIKETI[o.yazan]}
                    </span>
                    {projeAdi ? <Cip ton="sade">{projeAdi}</Cip> : null}
                  </div>
                </div>

                <h3 className="takvim-oneri-kart-baslik">{o.baslik}</h3>
                <p className="takvim-oneri-kart-detay">{o.detay}</p>

                <div className="takvim-oneri-kart-eylemler">
                  <button
                    type="button"
                    className="takvim-oneri-dugme takvim-oneri-dugme--ekle"
                    disabled={islemSuruyor}
                    onClick={() => void calistir(() => onTekOnayla(o.oge))}
                  >
                    {o.tasimaMi ? '✓ Taşı' : '✓ Ekle'}
                  </button>
                  <button
                    type="button"
                    className="takvim-oneri-dugme takvim-oneri-dugme--reddet"
                    disabled={islemSuruyor}
                    onClick={() => void calistir(() => onTekReddet(o.oge))}
                  >
                    ✕ İstemiyorum
                  </button>
                </div>
              </article>
            );
          })}

          {digerOneriSayisi > 0 ? (
            <div className="takvim-oneri-disi">
              <p className="m-0 text-[14px] font-semibold text-metin">
                Diğer öneriler başka günlerde ({digerOneriSayisi})
              </p>
              <Dugme
                tur="sade"
                onClick={() => {
                  onGuneGit(enYakinGun);
                  onKapat();
                }}
              >
                En yakın öneri gününe git
              </Dugme>
            </div>
          ) : null}
        </div>

        {toplamOneri > 0 ? (
          <div className="takvim-oneri-alt-cubuk">
            <Dugme
              tur="onay"
              disabled={islemSuruyor}
              onClick={() => void calistir(onHepsiniOnayla)}
            >
              Hepsini ekle
            </Dugme>
            <Dugme
              tur="sade"
              disabled={islemSuruyor}
              onClick={() => void calistir(onHepsiniReddet)}
            >
              Hepsini reddet
            </Dugme>
          </div>
        ) : null}
      </div>
    </div>
  );
}
