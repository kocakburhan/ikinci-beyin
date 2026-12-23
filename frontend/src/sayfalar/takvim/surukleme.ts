import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { TakvimGorevi, TakvimGorunumu } from '../../api';
import { GUN_DAKIKA, gunSaatliBloklari, VARSAYILAN_GOREV_SURESI } from './haftaYerlesim';
import { dakikaSaat, goreliGun, haftaninGunu, KISA_GUN_ADLARI, saatDakika } from './tarih';
import type { TakvimEylemleri } from './tipler';

export const SURUKLEME_ESIGI = 6;
export const TIKLAMA_YUTMA_MS = 240;
export const OTOMATIK_KAYDIRMA_KENAR = 28;
export const OTOMATIK_KAYDIRMA_ADIM = 8;

export interface CakismaOgesi {
  tur: 'etkinlik' | 'gorev';
  id: string;
  baslik: string;
  baslangicDk: number;
  sureDk: number;
}

export interface CakismaIstegi {
  gorev: TakvimGorevi;
  gun: string;
  saatDk: number;
  sureDk: number;
  sureDegisti: boolean;
  cakisan: CakismaOgesi;
}

export type SuruklemeHedefi =
  | {
      tur: 'saat';
      gun: string;
      saatDk: number;
      sureDk: number;
      cakisma: CakismaOgesi | null;
    }
  | {
      tur: 'gun';
      gun: string;
    };

export interface AktifSurukleme {
  gorev: TakvimGorevi;
  mod: 'tasi' | 'sure';
  x: number;
  y: number;
  hedef: SuruklemeHedefi | null;
}

interface IcSurukleme {
  gorev: TakvimGorevi;
  mod: 'tasi' | 'sure';
  pointerId: number;
  basX: number;
  basY: number;
  offsetY: number;
  ilkBaslangicDk: number;
  ilkSureDk: number;
  kaynakSutun: HTMLElement | null;
  aktif: boolean;
  hedef: SuruklemeHedefi | null;
}

/** Dakikayı 15 dakikalık adımlara yuvarlar ve gün sınırları içinde tutar. */
export function yuvarla15(dakika: number): number {
  return Math.max(0, Math.min(GUN_DAKIKA - 15, Math.round(dakika / 15) * 15));
}

/**
 * Sütun içindeki Y konumunu 15 dk adımlı başlangıç dakikasına çevirir.
 * Görevin süresi gün sonunu (24:00) taşırmaz.
 */
export function dakikaHesapla(
  sutunRect: Pick<DOMRect, 'top' | 'height'>,
  clientY: number,
  sureDk: number,
): number {
  if (sutunRect.height <= 0) return 0;
  const sinirliSure = Math.max(15, Math.min(GUN_DAKIKA, Math.round(sureDk)));
  const ham = Math.round(((clientY - sutunRect.top) / sutunRect.height) * 96) * 15;
  return Math.min(GUN_DAKIKA - sinirliSure, Math.max(0, ham));
}

/**
 * Alt kenar sürüklemesinde yeni süreyi (15 dk adımlı) hesaplar.
 * En az 15 dk, gün sonunu taşırmaz.
 */
export function sureHesapla(
  ilkSureDk: number,
  ilkBaslangicDk: number,
  deltaY: number,
  sutunYuksekligi: number,
): number {
  const azami = Math.max(15, GUN_DAKIKA - ilkBaslangicDk);
  if (sutunYuksekligi <= 0) return Math.max(15, Math.min(azami, ilkSureDk));
  const deltaDk = Math.round((deltaY / sutunYuksekligi) * 96) * 15;
  return Math.min(azami, Math.max(15, ilkSureDk + deltaDk));
}

/**
 * Aynı gündeki saatli etkinlik örnekleri ve iptal olmayan saatli görevlerle
 * (kendisi hariç) kesişen ilk öğeyi döndürür.
 */
export function cakismaBul(
  veri: TakvimGorunumu,
  gorevId: string,
  gun: string,
  saatDk: number,
  sureDk: number,
): CakismaOgesi | null {
  const bitisDk = saatDk + sureDk;
  const bloklar = gunSaatliBloklari(gun, veri.etkinlikler, veri.gorevler);
  for (const blok of bloklar) {
    if (blok.tur === 'tasima-onerisi') continue;
    if (blok.tur === 'gorev' && blok.gorev.id === gorevId) continue;
    const blokBitis = blok.baslangicDk + blok.sureDk;
    if (saatDk < blokBitis && blok.baslangicDk < bitisDk) {
      return {
        tur: blok.tur,
        id: blok.tur === 'etkinlik' ? blok.etkinlik.id : blok.gorev.id,
        baslik: blok.tur === 'etkinlik' ? blok.etkinlik.baslik : blok.gorev.baslik,
        baslangicDk: blok.baslangicDk,
        sureDk: blok.sureDk,
      };
    }
  }
  return null;
}

/** Başarılı taşıma sonrası toast/geri al mesajı: "<Gün> · SS:DD – SS:DD". */
export function tasimaMesaji(
  gun: string,
  bugunGun: string,
  saatDk: number,
  sureDk: number,
): string {
  return `${goreliGun(gun, bugunGun)} · ${dakikaSaat(saatDk)} – ${dakikaSaat(saatDk + sureDk)}`;
}

/** Sürükleme sırasında parmağın üstünde gösterilen etiket metni. */
export function suruklemeEtiketi(hedef: SuruklemeHedefi | null, bugunGun: string): string {
  if (!hedef) return 'Takvime sürükle';
  if (hedef.tur === 'gun') return goreliGun(hedef.gun, bugunGun);
  const kisaGun = KISA_GUN_ADLARI[haftaninGunu(hedef.gun)];
  const aralik = `${kisaGun} ${dakikaSaat(hedef.saatDk)} – ${dakikaSaat(hedef.saatDk + hedef.sureDk)}`;
  return hedef.cakisma ? `Çakışıyor · ${aralik}` : aralik;
}

/** Başarılı bırakmada bloğa kısa yerleşme animasyonu uygular (hareket azaltmada çalışmaz). */
export function yerlesmeAnimasyonu(gorevId: string): void {
  if (typeof document === 'undefined') return;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }
  window.requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-gorev-id="${CSS.escape ? CSS.escape(gorevId) : gorevId}"]`);
    if (el && typeof el.animate === 'function') {
      el.animate(
        [
          { transform: 'scale(.90)', opacity: 0.65 },
          { transform: 'scale(1.05)', offset: 0.57 },
          { transform: 'scale(1)' },
        ],
        { duration: 340, easing: 'ease-out' },
      );
    }
  });
}

function hedefElemanBul(clientX: number, clientY: number): HTMLElement | null {
  if (typeof document.elementFromPoint === 'function') {
    const alt = document.elementFromPoint(clientX, clientY);
    const yakin = alt?.closest<HTMLElement>('[data-gun], [data-takvim-gun]');
    if (yakin) return yakin;
  }
  // jsdom veya elementFromPoint'in yakalayamadığı durumlarda rect taraması
  const adaylar = document.querySelectorAll<HTMLElement>('[data-gun], [data-takvim-gun]');
  for (const el of adaylar) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return el;
    }
  }
  return null;
}

export interface UseTakvimSuruklemeSecenekleri {
  veri: TakvimGorunumu;
  eylemler: TakvimEylemleri;
  kaydirRef: RefObject<HTMLDivElement | null>;
  onCakisma: (istek: CakismaIstegi) => void;
  onBildirim?: (mesaj: string) => void;
  onBasariliTasima?: (gorevId: string) => void;
  etkin?: boolean;
}

export interface UseTakvimSuruklemeSonucu {
  durum: AktifSurukleme | null;
  tiklamaYutulsunMu: () => boolean;
}

export function useTakvimSurukleme({
  veri,
  eylemler,
  kaydirRef,
  onCakisma,
  onBildirim,
  onBasariliTasima,
  etkin = true,
}: UseTakvimSuruklemeSecenekleri): UseTakvimSuruklemeSonucu {
  const [durum, setDurum] = useState<AktifSurukleme | null>(null);
  const icRef = useRef<IcSurukleme | null>(null);
  const tiklamaYutBitisRef = useRef(0);

  const veriRef = useRef(veri);
  const eylemlerRef = useRef(eylemler);
  const onCakismaRef = useRef(onCakisma);
  const onBildirimRef = useRef(onBildirim);
  const onBasariliRef = useRef(onBasariliTasima);

  veriRef.current = veri;
  eylemlerRef.current = eylemler;
  onCakismaRef.current = onCakisma;
  onBildirimRef.current = onBildirim;
  onBasariliRef.current = onBasariliTasima;

  const tiklamaYutulsunMu = useCallback(() => Date.now() < tiklamaYutBitisRef.current, []);

  const temizle = useCallback(() => {
    if (!icRef.current) return;
    icRef.current = null;
    document.body.classList.remove('tk-surukleniyor');
    setDurum(null);
  }, []);

  useEffect(() => {
    if (!etkin) {
      temizle();
      return;
    }

    const pointerDown = (olay: PointerEvent) => {
      if (icRef.current) return;
      if (olay.pointerType === 'mouse' && olay.button !== 0) return;
      if (document.querySelector('dialog[open]')) return;

      const hedefEl = olay.target as HTMLElement | null;
      if (!hedefEl) return;

      const sureTutamaci = hedefEl.closest<HTMLElement>('[data-tutamac="sure"]');
      const surukleTutamaci = sureTutamaci
        ? sureTutamaci.closest<HTMLElement>('[data-gorev-id]')
        : hedefEl.closest<HTMLElement>('[data-takvim-surukle="gorev"]');

      if (!surukleTutamaci) return;
      const gorevId = surukleTutamaci.dataset.gorevId;
      if (!gorevId) return;

      const gorev = veriRef.current.gorevler.find((g) => g.id === gorevId);
      if (!gorev || gorev.durum === 'tamam' || gorev.durum === 'iptal') return;

      const mod: 'tasi' | 'sure' = sureTutamaci ? 'sure' : 'tasi';
      const kaynakSutun = surukleTutamaci.closest<HTMLElement>('[data-gun]');
      const blokMu = surukleTutamaci.dataset.blokTur === 'gorev';
      const offsetY = blokMu && mod === 'tasi' ? olay.clientY - surukleTutamaci.getBoundingClientRect().top : 0;
      const ilkBaslangicDk = gorev.saat ? saatDakika(gorev.saat) : 9 * 60;
      const ilkSureDk = gorev.sure ?? VARSAYILAN_GOREV_SURESI;

      icRef.current = {
        gorev,
        mod,
        pointerId: olay.pointerId,
        basX: olay.clientX,
        basY: olay.clientY,
        offsetY,
        ilkBaslangicDk,
        ilkSureDk,
        kaynakSutun,
        aktif: false,
        hedef: null,
      };

      try {
        if (typeof surukleTutamaci.setPointerCapture === 'function') {
          surukleTutamaci.setPointerCapture(olay.pointerId);
        }
      } catch {
        // Sentetik olaylarda setPointerCapture desteklenmeyebilir.
      }
    };

    const pointerMove = (olay: PointerEvent) => {
      const t = icRef.current;
      if (!t || olay.pointerId !== t.pointerId) return;

      if (!t.aktif) {
        const mesafe = Math.hypot(olay.clientX - t.basX, olay.clientY - t.basY);
        if (mesafe < SURUKLEME_ESIGI) return;
        t.aktif = true;
        document.body.classList.add('tk-surukleniyor');
      }

      let yeniHedef: SuruklemeHedefi | null = null;
      const guncelVeri = veriRef.current;

      if (t.mod === 'sure' && t.kaynakSutun) {
        const gun = t.kaynakSutun.dataset.gun;
        if (gun) {
          const rect = t.kaynakSutun.getBoundingClientRect();
          const yeniSure = sureHesapla(t.ilkSureDk, t.ilkBaslangicDk, olay.clientY - t.basY, rect.height);
          const cakisma = cakismaBul(guncelVeri, t.gorev.id, gun, t.ilkBaslangicDk, yeniSure);
          yeniHedef = {
            tur: 'saat',
            gun,
            saatDk: t.ilkBaslangicDk,
            sureDk: yeniSure,
            cakisma,
          };
        }
      } else {
        const hedefEl = hedefElemanBul(olay.clientX, olay.clientY);
        if (hedefEl?.dataset.gun) {
          const gun = hedefEl.dataset.gun;
          const rect = hedefEl.getBoundingClientRect();
          const sureDk = t.ilkSureDk;
          const saatDk = dakikaHesapla(rect, olay.clientY - t.offsetY, sureDk);
          const cakisma = cakismaBul(guncelVeri, t.gorev.id, gun, saatDk, sureDk);
          yeniHedef = { tur: 'saat', gun, saatDk, sureDk, cakisma };
        } else if (hedefEl?.dataset.takvimGun) {
          yeniHedef = { tur: 'gun', gun: hedefEl.dataset.takvimGun };
        }
      }

      // Çizelge kenarına 28 px yaklaşınca otomatik kaydır
      const kaydirEl = kaydirRef.current;
      if (kaydirEl && yeniHedef?.tur === 'saat') {
        const r = kaydirEl.getBoundingClientRect();
        if (r.height > 0) {
          if (olay.clientY > r.bottom - OTOMATIK_KAYDIRMA_KENAR) {
            kaydirEl.scrollTop += OTOMATIK_KAYDIRMA_ADIM;
          } else if (olay.clientY < r.top + OTOMATIK_KAYDIRMA_KENAR) {
            kaydirEl.scrollTop -= OTOMATIK_KAYDIRMA_ADIM;
          }
        }
      }

      t.hedef = yeniHedef;
      setDurum({
        gorev: t.gorev,
        mod: t.mod,
        x: olay.clientX,
        y: olay.clientY,
        hedef: yeniHedef,
      });
    };

    const pointerUp = (olay: PointerEvent) => {
      const t = icRef.current;
      if (!t || olay.pointerId !== t.pointerId) return;
      const aktifMi = t.aktif;
      const hedef = t.hedef;
      const gorev = t.gorev;
      const mod = t.mod;
      const ilkSureDk = t.ilkSureDk;
      temizle();

      if (!aktifMi) return;
      tiklamaYutBitisRef.current = Date.now() + TIKLAMA_YUTMA_MS;

      if (!hedef) {
        onBildirimRef.current?.('Görev eski yerinde kaldı');
        return;
      }

      if (hedef.tur === 'gun') {
        if (hedef.gun === gorev.gun) return;
        const guncelVeri = veriRef.current;
        const mesaj = `${goreliGun(hedef.gun, guncelVeri.bugun)}${gorev.saat ? ` · ${gorev.saat}` : ''}`;
        void eylemlerRef.current
          .gorevTasi(gorev.id, { gun: hedef.gun, saat: gorev.saat }, mesaj)
          .then((tamam) => {
            if (tamam) {
              yerlesmeAnimasyonu(gorev.id);
              onBasariliRef.current?.(gorev.id);
            }
          });
        return;
      }

      // Saatli hedef
      const yeniSaat = dakikaSaat(hedef.saatDk);
      const sureDegisti = mod === 'sure' && hedef.sureDk !== ilkSureDk;
      const yerDegisti = hedef.gun !== gorev.gun || yeniSaat !== gorev.saat;
      if (!yerDegisti && !sureDegisti) return;

      if (hedef.cakisma) {
        onCakismaRef.current({
          gorev,
          gun: hedef.gun,
          saatDk: hedef.saatDk,
          sureDk: hedef.sureDk,
          sureDegisti,
          cakisan: hedef.cakisma,
        });
        return;
      }

      const mesaj = tasimaMesaji(hedef.gun, veriRef.current.bugun, hedef.saatDk, hedef.sureDk);
      void eylemlerRef.current
        .gorevTasi(
          gorev.id,
          {
            gun: hedef.gun,
            saat: yeniSaat,
            sure: hedef.sureDk,
          },
          mesaj,
        )
        .then((tamam) => {
          if (tamam) {
            yerlesmeAnimasyonu(gorev.id);
            onBasariliRef.current?.(gorev.id);
          }
        });
    };

    const iptalEt = () => {
      temizle();
    };

    const tusBasildi = (olay: KeyboardEvent) => {
      if (olay.key === 'Escape' && icRef.current) {
        olay.preventDefault();
        temizle();
      }
    };

    document.addEventListener('pointerdown', pointerDown);
    window.addEventListener('pointermove', pointerMove);
    window.addEventListener('pointerup', pointerUp);
    window.addEventListener('pointercancel', iptalEt);
    window.addEventListener('blur', iptalEt);
    window.addEventListener('keydown', tusBasildi);

    return () => {
      document.removeEventListener('pointerdown', pointerDown);
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('pointercancel', iptalEt);
      window.removeEventListener('blur', iptalEt);
      window.removeEventListener('keydown', tusBasildi);
      temizle();
    };
  }, [etkin, kaydirRef, temizle]);

  return { durum, tiklamaYutulsunMu };
}
