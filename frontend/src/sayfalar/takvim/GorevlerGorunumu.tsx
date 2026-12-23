import { useState } from 'react';
import { useInRouterContext, useSearchParams } from 'react-router';
import type { Proje, TakvimGorevi } from '../../api';
import { GorevSatiri } from './GorevSatiri';
import { gunEkle, haftaBasi } from './tarih';
import { TakvimIkonu } from './takvimIkonlari';
import { projeTonu, tonStili } from './takvimRenk';
import type { TakvimGorunumOzellikleri } from './tipler';
import './takvim-belirtec.css';
import './liste.css';

type GorevSuzgeci =
  | 'tumu'
  | 'bugun'
  | 'bu-hafta'
  | 'gecikenler'
  | 'tarihsiz'
  | 'tamamlananlar';

type Gruplama = 'tarih' | 'proje';

const SUZGECLER: Array<{ anahtar: GorevSuzgeci; etiket: string }> = [
  { anahtar: 'tumu', etiket: 'Tümü' },
  { anahtar: 'bugun', etiket: 'Bugün' },
  { anahtar: 'bu-hafta', etiket: 'Hafta' },
  { anahtar: 'gecikenler', etiket: 'Geciken' },
  { anahtar: 'tarihsiz', etiket: 'Tarihsiz' },
  { anahtar: 'tamamlananlar', etiket: 'Biten' },
];

const TARIH_GRUP_SIRASI = [
  'Gecikenler',
  'Bugün',
  'Yarın',
  'Bu hafta',
  'Daha sonra',
  'Tarihsiz',
] as const;

function gecikmisMi(gorev: TakvimGorevi, bugunGun: string): boolean {
  if (gorev.durum !== 'acik') return false;
  if (gorev.gun !== null && gorev.gun < bugunGun) return true;
  if (gorev.son_gun !== null && gorev.son_gun < bugunGun) return true;
  return false;
}

function gorevSirala(a: TakvimGorevi, b: TakvimGorevi): number {
  const gunA = a.gun ?? '\uffff';
  const gunB = b.gun ?? '\uffff';
  if (gunA !== gunB) return gunA.localeCompare(gunB);

  const saatA = a.saat ?? '\uffff';
  const saatB = b.saat ?? '\uffff';
  if (saatA !== saatB) return saatA.localeCompare(saatB);

  const sonA = a.son_gun ?? '\uffff';
  const sonB = b.son_gun ?? '\uffff';
  if (sonA !== sonB) return sonA.localeCompare(sonB);

  return a.baslik.localeCompare(b.baslik, 'tr');
}

function tarihGrubuAdi(
  gorev: TakvimGorevi,
  bugunGun: string,
): (typeof TARIH_GRUP_SIRASI)[number] {
  if (gecikmisMi(gorev, bugunGun)) return 'Gecikenler';
  if (gorev.gun === null) return 'Tarihsiz';
  if (gorev.gun === bugunGun) return 'Bugün';
  const yarin = gunEkle(bugunGun, 1);
  if (gorev.gun === yarin) return 'Yarın';
  const haftaSonu = gunEkle(haftaBasi(bugunGun), 6);
  if (gorev.gun <= haftaSonu) return 'Bu hafta';
  return 'Daha sonra';
}

function projeAdiBul(projeId: string | null, projeler: Proje[]): string {
  if (!projeId) return 'Projesiz';
  return projeler.find((p) => p.id === projeId)?.ad ?? projeId;
}

function baslangicProjeSuzgeci(): string {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('proje') ?? '';
  } catch {
    return '';
  }
}

interface GorevGrubu {
  baslik: string;
  projeId?: string | null;
  ogeler: TakvimGorevi[];
}

export function GorevlerGorunumu(ozellikler: TakvimGorunumOzellikleri) {
  const routerIcinde = useInRouterContext();
  if (routerIcinde) return <GorevlerRouterli {...ozellikler} />;
  return <GorevlerIcerik {...ozellikler} baslangicProje={baslangicProjeSuzgeci()} />;
}

function GorevlerRouterli(ozellikler: TakvimGorunumOzellikleri) {
  const [aramaParametreleri] = useSearchParams();
  return (
    <GorevlerIcerik
      {...ozellikler}
      baslangicProje={aramaParametreleri.get('proje') ?? ''}
    />
  );
}

function GorevlerIcerik({
  baslangicProje,
  veri,
  eylemler,
  projeler,
  ayarlar,
}: TakvimGorunumOzellikleri & { baslangicProje: string }) {
  const [suzgec, setSuzgec] = useState<GorevSuzgeci>('tumu');
  const [projeSuzgeci, setProjeSuzgeci] = useState<string>(baslangicProje);
  const [gruplama, setGruplama] = useState<Gruplama>('tarih');

  const bugunGun = veri.bugun;
  const haftaBas = haftaBasi(bugunGun);
  const haftaSon = gunEkle(haftaBas, 6);

  const suzulmus = veri.gorevler
    .filter((g) => {
      if (g.durum === 'iptal') return false;

      if (projeSuzgeci === '__yok__' && g.proje !== null) return false;
      if (projeSuzgeci !== '' && projeSuzgeci !== '__yok__' && g.proje !== projeSuzgeci) {
        return false;
      }

      switch (suzgec) {
        case 'tumu':
          return true;
        case 'bugun':
          return g.durum === 'acik' && g.gun === bugunGun;
        case 'bu-hafta':
          return (
            g.durum === 'acik' &&
            g.gun !== null &&
            g.gun >= haftaBas &&
            g.gun <= haftaSon
          );
        case 'gecikenler':
          return gecikmisMi(g, bugunGun);
        case 'tarihsiz':
          return g.durum === 'acik' && g.gun === null;
        case 'tamamlananlar':
          return g.durum === 'tamam';
      }
    })
    .sort(gorevSirala);

  const gruplar: GorevGrubu[] = [];
  if (gruplama === 'tarih') {
    const harita = new Map<string, TakvimGorevi[]>();
    for (const ad of TARIH_GRUP_SIRASI) harita.set(ad, []);
    for (const gorev of suzulmus) {
      const ad = tarihGrubuAdi(gorev, bugunGun);
      harita.get(ad)?.push(gorev);
    }
    for (const ad of TARIH_GRUP_SIRASI) {
      const ogeler = harita.get(ad) ?? [];
      if (ogeler.length > 0) gruplar.push({ baslik: ad, ogeler });
    }
  } else {
    const harita = new Map<string, TakvimGorevi[]>();
    for (const gorev of suzulmus) {
      const anahtar = gorev.proje ?? '__yok__';
      const liste = harita.get(anahtar) ?? [];
      liste.push(gorev);
      harita.set(anahtar, liste);
    }
    for (const [anahtar, ogeler] of harita.entries()) {
      const projeId = anahtar === '__yok__' ? null : anahtar;
      gruplar.push({
        baslik: projeAdiBul(projeId, projeler),
        projeId,
        ogeler,
      });
    }
    gruplar.sort((a, b) => {
      if (a.baslik === 'Projesiz') return 1;
      if (b.baslik === 'Projesiz') return -1;
      return a.baslik.localeCompare(b.baslik, 'tr');
    });
  }

  const bilinenProjeler = new Set(projeler.map((p) => p.id));
  const projeSuzgeciEkstra =
    projeSuzgeci !== '' &&
    projeSuzgeci !== '__yok__' &&
    !bilinenProjeler.has(projeSuzgeci);

  return (
    <div className="tk tk-liste-sayfa takvim-liste-sayfa">
      <div className="inside">
        <div className="row filters tk-filtreler takvim-suzgecler" role="tablist" aria-label="Görev süzgeçleri">
          {SUZGECLER.map((s) => (
            <button
              key={s.anahtar}
              type="button"
              role="tab"
              aria-selected={suzgec === s.anahtar}
              className={`tk-filtre-dugme takvim-suzgec-dugme ${
                suzgec === s.anahtar ? 'active takvim-suzgec-dugme--etkin' : ''
              }`}
              onClick={() => setSuzgec(s.anahtar)}
            >
              {s.etiket}
            </button>
          ))}

          <select
            className="tk-secim takvim-secim"
            aria-label="Proje süzgeci"
            value={projeSuzgeci}
            onChange={(e) => setProjeSuzgeci(e.target.value)}
          >
            <option value="">Tüm projeler</option>
            {projeler.map((p) => (
              <option key={p.id} value={p.id}>
                {p.ad}
              </option>
            ))}
            {projeSuzgeciEkstra && (
              <option value={projeSuzgeci}>{projeSuzgeci}</option>
            )}
            <option value="__yok__">Projesiz</option>
          </select>
        </div>

        <div className="row tk-gruplama" role="group" aria-label="Gruplama">
          <small className="muted">Gruplama</small>
          <button
            type="button"
            aria-pressed={gruplama === 'tarih'}
            className={`compact tk-gruplama-dugme takvim-suzgec-dugme ${
              gruplama === 'tarih' ? 'active takvim-suzgec-dugme--etkin' : ''
            }`}
            onClick={() => setGruplama('tarih')}
          >
            Tarihe göre
          </button>
          <button
            type="button"
            aria-pressed={gruplama === 'proje'}
            className={`compact tk-gruplama-dugme takvim-suzgec-dugme ${
              gruplama === 'proje' ? 'active takvim-suzgec-dugme--etkin' : ''
            }`}
            onClick={() => setGruplama('proje')}
          >
            Projeye göre
          </button>
        </div>

        {gruplar.length === 0 ? (
          <p className="empty">Burada henüz bir plan yok.</p>
        ) : (
          <div className="tk-gruplar">
            {gruplar.map((grup) => {
              const grupStili =
                grup.projeId !== undefined
                  ? tonStili(projeTonu(grup.projeId, projeler))
                  : undefined;
              return (
                <section key={grup.baslik} className="tk-bolum takvim-bolum">
                  <div className="row spread takvim-bolum__baslik-satiri">
                    <h2
                      className="takvim-bolum__baslik tk-grup-baslik"
                      style={grupStili}
                    >
                      {grup.projeId !== undefined && (
                        <span className="dot" aria-hidden="true" />
                      )}
                      {grup.baslik}
                    </h2>
                    <span className="badge takvim-bolum__sayi">{grup.ogeler.length}</span>
                  </div>
                  <div className="tk-liste takvim-liste">
                    {grup.ogeler.map((gorev) => (
                      <GorevSatiri
                        key={gorev.id}
                        gorev={gorev}
                        bugun={bugunGun}
                        projeler={projeler}
                        eylemler={eylemler}
                        ayarlar={ayarlar}
                        hedefler={veri.hedefler}
                        gecikmis={gecikmisMi(gorev, bugunGun)}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className="smart"
          onClick={() => eylemler.yeniOge({ tur: 'gorev' })}
        >
          <TakvimIkonu ad="plus" boyut={18} />
          Görev ekle
        </button>
      </div>
    </div>
  );
}
