import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { sohbetiGetir, sohbetiSil } from '../../api';
import { Dugme, OnayDiyalogu } from '../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../cevrimdisi/useCevrimdisi';

export interface UstCubukDugmesi {
  acik: boolean;
  onDegistir: () => void;
}

export interface SohbetUstCubukOzellikleri {
  sohbetAdi: string;
  projeId: string | null;
  projeAdi: string | null;
  onYenidenAdlandir: (yeniAd: string) => Promise<void>;
  /** Özel sohbet türü (ör. Takvim sohbeti); başlığın altında rozet olarak gösterilir. */
  ozel?: 'takvim' | null;
  /** Sohbet listesi sütununu/panelini açıp kapatır. `yanYana`: liste sütun olarak mı duruyor. */
  listeDugmesi?: UstCubukDugmesi & { yanYana: boolean };
  aramaDugmesi?: UstCubukDugmesi;
  calismaAlaniDugmesi?: UstCubukDugmesi;
}

function Simge({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const LISTE_SIMGESI = (
  <Simge>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M9 4v16" />
  </Simge>
);
const ARAMA_SIMGESI = (
  <Simge>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.2-4.2" />
  </Simge>
);
const ALAN_SIMGESI = (
  <Simge>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M15 4v16" />
  </Simge>
);

const SIMGE_DUGMESI =
  'inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[12px] px-2.5 text-[13px] font-semibold transition-colors';

function simgeDugmesiSinifi(acik: boolean) {
  return `${SIMGE_DUGMESI} ${
    acik ? 'bg-toz-pembe text-toz-pembe-metin' : 'text-ikincil hover:bg-zemin hover:text-metin'
  }`;
}

/** Telefonda yeni denetimler tek bir "Diğer" menüsünde toplanır; Sil yine görünür kalır. */
function DigerMenusu({
  ogeler,
}: {
  ogeler: Array<{ etiket: string; acik: boolean; onSec: () => void }>;
}) {
  const [acik, setAcik] = useState(false);
  const kapRef = useRef<HTMLDivElement | null>(null);
  const dugmeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!acik) return;
    function disTiklama(olay: PointerEvent) {
      if (!kapRef.current?.contains(olay.target as Node)) setAcik(false);
    }
    document.addEventListener('pointerdown', disTiklama);
    return () => document.removeEventListener('pointerdown', disTiklama);
  }, [acik]);

  useEffect(() => {
    if (acik) kapRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  }, [acik]);

  if (ogeler.length === 0) return null;
  return (
    <div ref={kapRef} className="relative sm:hidden">
      <button
        ref={dugmeRef}
        type="button"
        aria-label="Diğer sohbet araçları"
        aria-haspopup="menu"
        aria-expanded={acik}
        onClick={() => setAcik((a) => !a)}
        className={simgeDugmesiSinifi(acik)}
      >
        <Simge>
          <circle cx="5" cy="12" r="1.2" />
          <circle cx="12" cy="12" r="1.2" />
          <circle cx="19" cy="12" r="1.2" />
        </Simge>
      </button>
      {acik ? (
        <div
          role="menu"
          aria-label="Diğer sohbet araçları"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setAcik(false);
              dugmeRef.current?.focus();
            }
          }}
          className="absolute right-0 top-[calc(100%+6px)] z-30 flex min-w-[200px] flex-col gap-0.5 rounded-[14px] border border-cizgi bg-yuzey p-1.5 shadow-lg"
        >
          {ogeler.map((oge) => (
            <button
              key={oge.etiket}
              type="button"
              role="menuitem"
              onClick={() => {
                setAcik(false);
                oge.onSec();
              }}
              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 text-left text-[14px] font-semibold text-metin hover:bg-zemin"
            >
              <span>{oge.etiket}</span>
              {oge.acik ? <span className="text-[12px] font-medium text-ikincil">Açık</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SohbetUstCubuk({
  sohbetAdi,
  projeId,
  projeAdi,
  onYenidenAdlandir,
  ozel = null,
  listeDugmesi,
  aramaDugmesi,
  calismaAlaniDugmesi,
}: SohbetUstCubukOzellikleri) {
  const { id } = useParams<{ id: string }>();
  const sohbetId = Number(id);
  const navigate = useNavigate();
  const [silmeAcik, setSilmeAcik] = useState(false);
  const [silmeKontrolu, setSilmeKontrolu] = useState(false);
  const cevrimdisi = useCevrimdisi();
  const [duzenleniyor, setDuzenleniyor] = useState(false);
  const [taslakAd, setTaslakAd] = useState(sohbetAdi);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const girisRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTaslakAd(sohbetAdi);
  }, [sohbetAdi]);

  useEffect(() => {
    if (duzenleniyor) {
      girisRef.current?.focus();
      girisRef.current?.select();
    }
  }, [duzenleniyor]);

  function duzenlemeyiAc() {
    setTaslakAd(sohbetAdi);
    setHata(null);
    setDuzenleniyor(true);
  }

  function duzenlemeyiKapat() {
    setDuzenleniyor(false);
    setTaslakAd(sohbetAdi);
    setHata(null);
  }

  async function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (cevrimdisi) return;
    const temiz = taslakAd.trim();
    if (!temiz) {
      setHata('Sohbet adı boş olamaz.');
      return;
    }
    if (temiz === sohbetAdi) {
      setDuzenleniyor(false);
      return;
    }
    setKaydediliyor(true);
    setHata(null);
    try {
      await onYenidenAdlandir(temiz);
      setDuzenleniyor(false);
    } catch (err) {
      setHata(err instanceof Error ? err.message : 'Sohbet adı güncellenemedi.');
    } finally {
      setKaydediliyor(false);
    }
  }

  const geriHedefi = projeId ? `/projeler/${encodeURIComponent(projeId)}` : '/sohbetler';
  const geriMetni = projeId ? (projeAdi ?? 'Proje') : 'Genel sohbet';
  const geriEtiketi = projeId
    ? projeAdi
      ? `${projeAdi} projesine dön`
      : 'Projeye dön'
    : 'Sohbetlere dön';

  async function silmeyiAc() {
    setHata(null);
    setSilmeKontrolu(true);
    try {
      if (!projeId && (await sohbetiGetir(sohbetId)).ozel === 'takvim') {
        setHata('Takvim sohbeti silinemez.');
        return;
      }
      setSilmeAcik(true);
    } catch (err) {
      setHata(err instanceof Error ? err.message : 'Sohbet bilgileri alınamadı.');
    } finally {
      setSilmeKontrolu(false);
    }
  }

  return (
    <header className="shrink-0 border-b border-cizgi bg-yuzey px-3 py-2.5 md:px-6 md:py-3">
      <div className="flex flex-wrap items-center gap-2 md:gap-3">
        <Link
          to={geriHedefi}
          aria-label={geriEtiketi}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[12px] px-2 text-[14px] font-semibold text-ikincil transition-colors hover:bg-zemin hover:text-metin"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
          <span className="hidden max-w-[180px] truncate sm:inline">{geriMetni}</span>
        </Link>

        {listeDugmesi ? (
          <button
            type="button"
            onClick={listeDugmesi.onDegistir}
            aria-label={
              listeDugmesi.yanYana
                ? listeDugmesi.acik
                  ? 'Sohbet listesini gizle'
                  : 'Sohbet listesini göster'
                : 'Sohbet listesini aç'
            }
            aria-expanded={listeDugmesi.acik}
            title={listeDugmesi.yanYana && listeDugmesi.acik ? 'Listeyi gizle' : 'Sohbet listesi'}
            className={`${simgeDugmesiSinifi(false)} max-sm:hidden`}
          >
            {LISTE_SIMGESI}
          </button>
        ) : null}

        <div className="min-w-0 flex-1">
          {duzenleniyor ? (
            <form onSubmit={(e) => void kaydet(e)} className="flex flex-wrap items-center gap-2">
              <input
                ref={girisRef}
                type="text"
                aria-label="Sohbet adı"
                value={taslakAd}
                maxLength={160}
                disabled={kaydediliyor}
                onChange={(e) => setTaslakAd(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    duzenlemeyiKapat();
                  }
                }}
                className="min-h-[44px] min-w-[140px] flex-1 rounded-[12px] border border-cizgi bg-zemin px-3 py-1.5 text-[15px] font-semibold text-metin outline-none focus:border-baglanti"
              />
              <div className="flex items-center gap-1.5">
                <Dugme
                  type="submit"
                  tur="birincil"
                  disabled={cevrimdisi || kaydediliyor}
                  aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
                  title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
                  className="min-h-[44px] px-3.5 text-[13px]"
                >
                  {kaydediliyor ? 'Kaydediliyor…' : 'Kaydet'}
                </Dugme>
                <Dugme
                  type="button"
                  tur="sade"
                  disabled={kaydediliyor}
                  onClick={duzenlemeyiKapat}
                  className="min-h-[44px] px-3 text-[13px]"
                >
                  Vazgeç
                </Dugme>
              </div>
            </form>
          ) : (
            <div className="flex min-w-0 flex-col">
              <button
                type="button"
                onClick={duzenlemeyiAc}
                title="Yeniden adlandırmak için dokun"
                aria-label={`Sohbet adı: ${sohbetAdi}. Yeniden adlandır`}
                className="group inline-flex min-h-[44px] max-w-full cursor-pointer flex-col items-start gap-0 self-start rounded-[10px] px-1.5 py-0.5 text-left transition-colors hover:bg-zemin sm:flex-row sm:items-center sm:gap-1.5"
              >
                <h1 className="m-0 max-w-full truncate text-[17px] font-bold leading-snug text-metin md:text-[19px]">
                  {sohbetAdi}
                </h1>
                <span className="shrink-0 text-[12px] font-semibold text-ikincil">
                  Yeniden adlandır
                </span>
              </button>
              <div className="flex min-w-0 items-center gap-1.5 px-1.5">
                {projeId === null || projeAdi ? (
                  <Link
                    to={geriHedefi}
                    className="truncate text-[12px] font-medium text-ikincil hover:text-baglanti sm:hidden"
                  >
                    {geriMetni}
                  </Link>
                ) : null}
                {ozel === 'takvim' ? (
                  <span className="shrink-0 rounded-full bg-seftali px-2 py-0.5 text-[11px] font-semibold text-seftali-metin">
                    Takvim sohbeti
                  </span>
                ) : null}
              </div>
            </div>
          )}
        </div>
        {!duzenleniyor ? (
          <div className="flex shrink-0 items-center gap-1">
            {aramaDugmesi ? (
              <button
                type="button"
                onClick={aramaDugmesi.onDegistir}
                aria-label="Bu sohbette ara"
                aria-pressed={aramaDugmesi.acik}
                title="Bu sohbette ara"
                className={`${simgeDugmesiSinifi(aramaDugmesi.acik)} max-sm:hidden`}
              >
                {ARAMA_SIMGESI}
              </button>
            ) : null}
            {calismaAlaniDugmesi ? (
              <button
                type="button"
                onClick={calismaAlaniDugmesi.onDegistir}
                aria-label="Çalışma alanı"
                aria-expanded={calismaAlaniDugmesi.acik}
                title="Bu sohbetin kaynakları, ekleri ve değişiklikleri"
                className={`${simgeDugmesiSinifi(calismaAlaniDugmesi.acik)} max-sm:hidden`}
              >
                {ALAN_SIMGESI}
                {calismaAlaniDugmesi.acik ? null : (
                  <span className="hidden xl:inline">Çalışma alanı</span>
                )}
              </button>
            ) : null}
            <DigerMenusu
              ogeler={[
                ...(listeDugmesi
                  ? [{ etiket: 'Sohbet listesi', acik: listeDugmesi.acik, onSec: listeDugmesi.onDegistir }]
                  : []),
                ...(aramaDugmesi
                  ? [{ etiket: 'Bu sohbette ara', acik: aramaDugmesi.acik, onSec: aramaDugmesi.onDegistir }]
                  : []),
                ...(calismaAlaniDugmesi
                  ? [
                      {
                        etiket: 'Çalışma alanı',
                        acik: calismaAlaniDugmesi.acik,
                        onSec: calismaAlaniDugmesi.onDegistir,
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        ) : null}
        {Number.isSafeInteger(sohbetId) && sohbetId > 0 && !duzenleniyor ? (
          <Dugme
            tur="sade"
            disabled={cevrimdisi || silmeKontrolu}
            onClick={() => void silmeyiAc()}
            className="shrink-0 px-3 text-[13px]"
          >
            Sil
          </Dugme>
        ) : null}
      </div>

      {silmeAcik ? (
        <OnayDiyalogu
          key={sohbetId}
          baslik="Sohbeti sil"
          aciklama={<>“{sohbetAdi}” sohbeti ve tüm mesajları kalıcı olarak silinecek.</>}
          onayMetni="Sil"
          onKapat={() => setSilmeAcik(false)}
          onOnay={async () => {
            await sohbetiSil(sohbetId);
            navigate(geriHedefi, { replace: true });
          }}
        />
      ) : null}

      {hata ? (
        <p role="alert" className="mt-1.5 mb-0 text-[13px] font-medium text-hata">
          {hata}
        </p>
      ) : null}
    </header>
  );
}
