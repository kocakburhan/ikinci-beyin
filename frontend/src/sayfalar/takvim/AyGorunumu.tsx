import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link } from 'react-router';
import type { KendiligindenOge, TakvimEtkinligi, TakvimGorevi } from '../../api';
import { kendiligindenTonu, projeTonu, tonStili } from './takvimRenk';
import {
  ayIzgarasi,
  GUN_ADLARI,
  haftaninGunu,
  KISA_GUN_ADLARI,
  kisaTarih,
  uzunTarih,
  kendiligindenKisaEtiket,
} from './tarih';
import type { TakvimGorunumOzellikleri } from './tipler';
import './takvim-belirtec.css';
import './izgara.css';

const EN_COK_SATIR = 3;
const SURUKLEME_ESIGI = 6;

type HucreOgesi =
  | { tur: 'kendiliginden'; anahtar: string; oge: KendiligindenOge }
  | { tur: 'etkinlik'; anahtar: string; oge: TakvimEtkinligi }
  | { tur: 'gorev'; anahtar: string; oge: TakvimGorevi }
  | { tur: 'tasima'; anahtar: string; oge: TakvimGorevi };

interface AySurukleme {
  gorev: TakvimGorevi;
  baslangicX: number;
  baslangicY: number;
  x: number;
  y: number;
  aktif: boolean;
  hedefGun: string;
}

function tasimaMetni(gorev: TakvimGorevi): string {
  const hedefGun = gorev.oneri_gun ?? gorev.gun;
  const hedefSaat = gorev.oneri_saat ?? gorev.saat;
  if (hedefGun && hedefSaat) {
    return `${GUN_ADLARI[haftaninGunu(hedefGun)]} ${hedefSaat}'e taşı?`;
  }
  if (hedefGun) {
    return `${GUN_ADLARI[haftaninGunu(hedefGun)]} gününe taşı?`;
  }
  return 'Taşı?';
}

export function AyGorunumu({
  veri,
  eylemler,
  projeler,
  tarih,
}: TakvimGorunumOzellikleri) {
  const gunler = useMemo(() => ayIzgarasi(tarih), [tarih]);
  const aktifAy = tarih.slice(0, 7);

  const [seciliGun, setSeciliGun] = useState<string | null>(null);
  const [surukleme, setSurukleme] = useState<AySurukleme | null>(null);
  const suruklemeRef = useRef<AySurukleme | null>(null);
  suruklemeRef.current = surukleme;
  const hucreRefleri = useRef<Map<string, HTMLDivElement>>(new Map());
  const suruklemeSonrasiTiklamaYoksay = useRef(false);

  // Ay değişince seçili günü temizle
  useEffect(() => {
    setSeciliGun(null);
  }, [aktifAy]);

  // Görev sürükle-bırak (günler arası)
  useEffect(() => {
    if (!surukleme) return;

    const hedefGunBul = (clientX: number, clientY: number, varsayilan: string): string => {
      for (const [gun, el] of hucreRefleri.current.entries()) {
        const r = el.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return gun;
        }
      }
      return varsayilan;
    };

    const hareket = (olay: PointerEvent) => {
      const onceki = suruklemeRef.current;
      if (!onceki) return;
      const mesafe = Math.hypot(olay.clientX - onceki.baslangicX, olay.clientY - onceki.baslangicY);
      const aktif = onceki.aktif || mesafe >= SURUKLEME_ESIGI;
      if (!aktif) return;
      const guncel: AySurukleme = {
        ...onceki,
        aktif: true,
        x: olay.clientX,
        y: olay.clientY,
        hedefGun: hedefGunBul(olay.clientX, olay.clientY, onceki.hedefGun),
      };
      suruklemeRef.current = guncel;
      setSurukleme(guncel);
    };

    const birak = () => {
      const son = suruklemeRef.current;
      suruklemeRef.current = null;
      setSurukleme(null);
      if (son && son.aktif) {
        suruklemeSonrasiTiklamaYoksay.current = true;
        window.setTimeout(() => {
          suruklemeSonrasiTiklamaYoksay.current = false;
        }, 0);
        if (son.hedefGun !== son.gorev.gun) {
          void eylemler.gorevTasi(son.gorev.id, { gun: son.hedefGun, saat: son.gorev.saat });
        }
      }
    };

    window.addEventListener('pointermove', hareket);
    window.addEventListener('pointerup', birak);
    window.addEventListener('pointercancel', birak);
    return () => {
      window.removeEventListener('pointermove', hareket);
      window.removeEventListener('pointerup', birak);
      window.removeEventListener('pointercancel', birak);
    };
  }, [surukleme !== null, eylemler]); // eslint-disable-line react-hooks/exhaustive-deps

  const gunOgeHaritasi = useMemo(() => {
    const harita = new Map<string, HucreOgesi[]>();
    for (const gun of gunler) {
      harita.set(gun, []);
    }

    // 1. Kendiliğinden çipler önce
    for (const k of veri.kendiliginden) {
      const liste = harita.get(k.tarih);
      if (liste) {
        liste.push({
          tur: 'kendiliginden',
          anahtar: `k:${k.tur}:${k.tarih}:${k.baslik}`,
          oge: k,
        });
      }
    }

    // 2. Etkinlikler
    for (const e of veri.etkinlikler) {
      const liste = harita.get(e.tekrar_gunu);
      if (liste) {
        liste.push({
          tur: 'etkinlik',
          anahtar: `e:${e.id}:${e.tekrar_gunu}`,
          oge: e,
        });
      }
    }

    // 3. Görevler ve taşıma önerileri
    for (const g of veri.gorevler) {
      if (g.durum === 'iptal') continue;
      if (g.gun) {
        const liste = harita.get(g.gun);
        if (liste) {
          liste.push({
            tur: 'gorev',
            anahtar: `g:${g.id}`,
            oge: g,
          });
        }
      }
      if (g.oneri_gun || g.oneri_saat) {
        const hedefGun = g.oneri_gun ?? g.gun;
        if (hedefGun) {
          const liste = harita.get(hedefGun);
          if (liste) {
            liste.push({
              tur: 'tasima',
              anahtar: `t:${g.id}`,
              oge: g,
            });
          }
        }
      }
    }

    return harita;
  }, [gunler, veri.kendiliginden, veri.etkinlikler, veri.gorevler]);

  const surukleBaslat = (
    gorev: TakvimGorevi,
    gun: string,
    olay: ReactPointerEvent<HTMLElement>,
  ) => {
    if (olay.button !== 0 && olay.pointerType === 'mouse') return;
    olay.stopPropagation();
    setSurukleme({
      gorev,
      baslangicX: olay.clientX,
      baslangicY: olay.clientY,
      x: olay.clientX,
      y: olay.clientY,
      aktif: false,
      hedefGun: gun,
    });
  };

  const seciliOgeler = seciliGun ? (gunOgeHaritasi.get(seciliGun) ?? []) : [];

  const oneriDugmeleri = (tur: 'etkinlik' | 'gorev', id: string) => (
    <span
      className="takvim-oneri-dugmeler"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="takvim-oneri-dugme takvim-oneri-dugme--onayla"
        aria-label="Öneriyi onayla"
        onClick={() => void eylemler.oneriOnayla([{ tur, id }])}
      >
        ✓
      </button>
      <button
        type="button"
        className="takvim-oneri-dugme takvim-oneri-dugme--reddet"
        aria-label="Öneriyi reddet"
        onClick={() => void eylemler.oneriReddet([{ tur, id }])}
      >
        ✕
      </button>
    </span>
  );

  return (
    <div className="tk takvim-ay" data-gorunum="ay">
      <div className="takvim-ay__kutu">
        <div className="takvim-ay__hafta-baslik">
          {KISA_GUN_ADLARI.map((ad) => (
            <div key={ad} className="takvim-ay__gun-adi">
              {ad}
            </div>
          ))}
        </div>

        <div className="takvim-ay__izgara">
          {gunler.map((gun) => {
            const ayDisi = gun.slice(0, 7) !== aktifAy;
            const bugunMu = gun === veri.bugun;
            const seciliMi = gun === seciliGun;
            const hedefMi = surukleme?.aktif && surukleme.hedefGun === gun;
            const ogeler = gunOgeHaritasi.get(gun) ?? [];
            const gorunenler = ogeler.slice(0, EN_COK_SATIR);
            const fazla = Math.max(0, ogeler.length - EN_COK_SATIR);
            const gunNo = Number(gun.slice(8, 10));

            return (
              <div
                key={gun}
                ref={(el) => {
                  if (el) hucreRefleri.current.set(gun, el);
                  else hucreRefleri.current.delete(gun);
                }}
                role="button"
                tabIndex={0}
                className={[
                  'takvim-ay__hucre',
                  ayDisi ? 'takvim-ay__hucre--dis' : '',
                  bugunMu ? 'takvim-ay__hucre--bugun' : '',
                  seciliMi ? 'takvim-ay__hucre--secili' : '',
                  hedefMi ? 'takvim-ay__hucre--hedef' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-takvim-gun={gun}
                data-ay-gun={gun}
                data-ay-disi={ayDisi ? 'true' : undefined}
                data-bugun={bugunMu ? 'true' : undefined}
                onClick={() => {
                  if (suruklemeSonrasiTiklamaYoksay.current) return;
                  setSeciliGun(gun);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSeciliGun(gun);
                  }
                }}
              >
                <div className="takvim-ay__hucre-ust">
                  <button
                    type="button"
                    className="takvim-ay__gun-no"
                    aria-label={`${uzunTarih(gun, veri.bugun)} gün görünümünü aç`}
                    onClick={(e) => {
                      e.stopPropagation();
                      eylemler.tarihSec(gun, 'bugun');
                    }}
                  >
                    {gunNo}
                  </button>
                </div>

                {/* Geniş ekran satırları (en çok 3 satır + "+N") */}
                <div className="takvim-ay__satirlar">
                  {gorunenler.map((satir) => {
                    if (satir.tur === 'kendiliginden') {
                      return (
                        <span
                          key={satir.anahtar}
                          className={`takvim-ay__oge takvim-ay__oge--kendiliginden takvim-kendiliginden takvim-kendiliginden--${satir.oge.tur}`}
                          style={tonStili(kendiligindenTonu(satir.oge.tur))}
                          aria-label={satir.oge.baslik}
                          title={satir.oge.baslik}
                        >
                          {kendiligindenKisaEtiket(satir.oge.tur, satir.oge.baslik)}
                        </span>
                      );
                    }
                    if (satir.tur === 'etkinlik') {
                      return (
                        <button
                          key={satir.anahtar}
                          type="button"
                          className={`takvim-ay__oge takvim-ay__oge--etkinlik${satir.oge.oneri ? ' takvim-oneri' : ''}`}
                          style={tonStili(projeTonu(satir.oge.proje, projeler))}
                          data-oneri={satir.oge.oneri ? 'true' : undefined}
                          onClick={(e) => {
                            e.stopPropagation();
                            eylemler.ogeAc({
                              tur: 'etkinlik',
                              id: satir.oge.id,
                              tekrarGunu: satir.oge.tekrar_gunu,
                            });
                          }}
                        >
                          {satir.oge.baslangic ? (
                            <span className="takvim-ay__oge-saat">{satir.oge.baslangic} </span>
                          ) : null}
                          {satir.oge.baslik}
                        </button>
                      );
                    }
                    if (satir.tur === 'tasima') {
                      return (
                        <span
                          key={satir.anahtar}
                          className="takvim-ay__oge takvim-tasima-hayalet"
                          data-tasima-onerisi={satir.oge.id}
                        >
                          {satir.oge.oneri_saat ? (
                            <span className="takvim-ay__oge-saat">{satir.oge.oneri_saat} </span>
                          ) : null}
                          {satir.oge.baslik}
                        </span>
                      );
                    }
                    const gorev = satir.oge;
                    const tamam = gorev.durum === 'tamam';
                    const tasimaVar = Boolean(gorev.oneri_gun || gorev.oneri_saat);
                    return (
                      <button
                        key={satir.anahtar}
                        type="button"
                        className={[
                          'takvim-ay__oge',
                          'takvim-ay__oge--gorev',
                          tamam ? 'takvim-tamam' : '',
                          gorev.oneri ? 'takvim-oneri' : '',
                          tasimaVar ? 'takvim-tasima-eski' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={tonStili(projeTonu(gorev.proje, projeler))}
                        data-ay-gorev={gorev.id}
                        data-takvim-surukle="gorev"
                        data-gorev-id={gorev.id}
                        data-oneri={gorev.oneri ? 'true' : undefined}
                        onPointerDown={(e) => surukleBaslat(gorev, gun, e)}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (suruklemeSonrasiTiklamaYoksay.current) return;
                          eylemler.ogeAc({ tur: 'gorev', id: gorev.id });
                        }}
                      >
                        {gorev.saat ? (
                          <span className="takvim-ay__oge-saat">{gorev.saat} </span>
                        ) : null}
                        {gorev.baslik}
                      </button>
                    );
                  })}
                  {fazla > 0 ? (
                    <button
                      type="button"
                      className="takvim-ay__fazla"
                      data-ay-fazla="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        eylemler.tarihSec(gun, 'bugun');
                      }}
                    >
                      +{fazla}
                    </button>
                  ) : null}
                </div>

                {/* Telefon (≤ 600px) renkli noktalar + sayı */}
                {ogeler.length > 0 ? (
                  <div className="takvim-ay__noktalar" aria-hidden="true">
                    {ogeler.slice(0, 4).map((satir) => {
                      let noktaSinifi = 'takvim-ay__nokta--gorev';
                      let noktaStil = undefined;
                      if (satir.tur === 'kendiliginden') {
                        noktaSinifi = `takvim-ay__nokta--${satir.oge.tur}`;
                      } else if (satir.tur === 'tasima') {
                        noktaSinifi = 'takvim-ay__nokta--oneri';
                      } else if (satir.oge.oneri) {
                        noktaSinifi = 'takvim-ay__nokta--oneri';
                      } else if (satir.tur === 'etkinlik') {
                        noktaSinifi = 'takvim-ay__nokta--etkinlik';
                        noktaStil = tonStili(projeTonu(satir.oge.proje, projeler));
                      } else {
                        noktaStil = tonStili(projeTonu(satir.oge.proje, projeler));
                      }
                      return (
                        <span
                          key={`n:${satir.anahtar}`}
                          className={`takvim-ay__nokta ${noktaSinifi}`}
                          style={noktaStil}
                        />
                      );
                    })}
                    <span className="takvim-ay__nokta-sayi">{ogeler.length}</span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Seçili günün detay listesi */}
      {seciliGun ? (
        <section
          className="takvim-ay__panel"
          data-ay-panel={seciliGun}
          aria-label={uzunTarih(seciliGun, veri.bugun)}
        >
          <div className="takvim-ay__panel-baslik">
            <h3 className="takvim-ay__panel-tarih">{uzunTarih(seciliGun, veri.bugun)}</h3>
            <div className="takvim-ay__panel-eylemler">
              <button
                type="button"
                className="takvim-ay__panel-dugme takvim-ay__panel-dugme--ekle"
                onClick={() => eylemler.yeniOge({ gun: seciliGun })}
              >
                Bu güne ekle
              </button>
              <button
                type="button"
                className="takvim-ay__panel-dugme"
                onClick={() => setSeciliGun(null)}
              >
                Kapat
              </button>
            </div>
          </div>

          {seciliOgeler.length === 0 ? (
            <p className="takvim-ay__panel-bos">Bu gün için planlanmış öğe yok.</p>
          ) : (
            <div className="takvim-ay__panel-liste">
              {seciliOgeler.map((satir) => {
                if (satir.tur === 'kendiliginden') {
                  return (
                    <div key={satir.anahtar} className="takvim-ay__panel-satir">
                      <Link
                        to={satir.oge.adres}
                        className={`takvim-kendiliginden takvim-kendiliginden--${satir.oge.tur}`}
                    aria-label={satir.oge.baslik}
                    title={satir.oge.baslik}
                      >
                        {kendiligindenKisaEtiket(satir.oge.tur, satir.oge.baslik)}
                      </Link>
                    </div>
                  );
                }

                if (satir.tur === 'etkinlik') {
                  const etk = satir.oge;
                  return (
                    <div
                      key={satir.anahtar}
                      className={`takvim-ay__panel-satir${etk.oneri ? ' takvim-oneri' : ''}`}
                    >
                      <button
                        type="button"
                        className="takvim-ay__panel-oge-dugme"
                        onClick={() =>
                          eylemler.ogeAc({
                            tur: 'etkinlik',
                            id: etk.id,
                            tekrarGunu: etk.tekrar_gunu,
                          })
                        }
                      >
                        <span className="takvim-ay__panel-saat">
                          {etk.baslangic ?? 'Tüm gün'}
                        </span>
                        <span>{etk.baslik}</span>
                      </button>
                      {etk.oneri ? oneriDugmeleri('etkinlik', etk.id) : null}
                    </div>
                  );
                }

                if (satir.tur === 'tasima') {
                  const gorev = satir.oge;
                  return (
                    <div
                      key={satir.anahtar}
                      className="takvim-ay__panel-satir takvim-tasima-hayalet"
                    >
                      <span className="takvim-ay__panel-oge-dugme">
                        {gorev.baslik} · {tasimaMetni(gorev)}
                      </span>
                      {oneriDugmeleri('gorev', gorev.id)}
                    </div>
                  );
                }

                const gorev = satir.oge;
                const tamam = gorev.durum === 'tamam';
                const tasimaVar = Boolean(gorev.oneri_gun || gorev.oneri_saat);
                return (
                  <div
                    key={satir.anahtar}
                    className={[
                      'takvim-ay__panel-satir',
                      gorev.oneri ? 'takvim-oneri' : '',
                      tasimaVar ? 'takvim-tasima-eski' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <input
                      type="checkbox"
                      className="takvim-ay__panel-kutu"
                      checked={tamam}
                      aria-label={`${gorev.baslik} tamamlandı`}
                      onChange={() => void eylemler.gorevTamamla(gorev.id, !tamam)}
                    />
                    <button
                      type="button"
                      className={`takvim-ay__panel-oge-dugme${tamam ? ' takvim-tamam' : ''}`}
                      onClick={() => eylemler.ogeAc({ tur: 'gorev', id: gorev.id })}
                    >
                      {gorev.saat ? (
                        <span className="takvim-ay__panel-saat">{gorev.saat}</span>
                      ) : null}
                      <span>{gorev.baslik}</span>
                    </button>
                    {gorev.oneri ? oneriDugmeleri('gorev', gorev.id) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Sürükleme hayaleti */}
      {surukleme?.aktif ? (
        <div
          className="takvim-surukle-hayalet"
          data-surukle-hayalet="true"
          style={{ left: `${surukleme.x}px`, top: `${surukleme.y}px` }}
        >
          <span>{surukleme.gorev.baslik}</span>
          <span className="takvim-surukle-etiket">
            {kisaTarih(surukleme.hedefGun, veri.bugun)}
          </span>
        </div>
      ) : null}
    </div>
  );
}
