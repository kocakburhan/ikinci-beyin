import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { istek } from '../../api/istemci';
import { MarkdownGoster, isle } from '../../okuyucu';

interface Not {
  ad: string;
  metin: string;
}

const SINAV_TURLERI: Record<string, string> = {
  vize: 'Vize',
  final: 'Final',
  butunleme: 'Bütünleme',
  'bütünleme': 'Bütünleme',
  mazeret: 'Mazeret',
  'ara-sinav': 'Ara sınav',
  'kisa-sinav': 'Kısa sınav',
};

const TARIH_BICIMLENDIRICI = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  weekday: 'long',
  timeZone: 'UTC',
});

function sinavTuruYaz(ham: unknown): string {
  if (typeof ham !== 'string') return '';
  const temiz = ham.trim();
  if (!temiz) return '';
  const kucuk = temiz.toLocaleLowerCase('tr-TR');
  return SINAV_TURLERI[kucuk] ?? temiz.charAt(0).toLocaleUpperCase('tr-TR') + temiz.slice(1);
}

function sinavTarihiYaz(ham: unknown): string {
  if (ham instanceof Date && !Number.isNaN(ham.getTime())) {
    const utc = new Date(Date.UTC(ham.getUTCFullYear(), ham.getUTCMonth(), ham.getUTCDate()));
    return TARIH_BICIMLENDIRICI.format(utc);
  }
  if (typeof ham !== 'string') return '';
  const temiz = ham.trim();
  const eslesme = /^(\d{4})-(\d{2})-(\d{2})$/.exec(temiz);
  if (!eslesme) return temiz;
  const [, yil, ay, gun] = eslesme;
  const tarih = new Date(Date.UTC(Number(yil), Number(ay) - 1, Number(gun)));
  return Number.isNaN(tarih.getTime()) ? temiz : TARIH_BICIMLENDIRICI.format(tarih);
}

function metinAlani(ham: unknown): string {
  return typeof ham === 'string' ? ham.trim() : '';
}

function dersSinavlariniCikar(metin: string, yol: string): string[] {
  const { frontmatter } = isle(metin);
  if (!frontmatter) return [];
  const dersMi = frontmatter.tip === 'ders' || yol.split('/').pop()?.toLowerCase() === 'ders.md';
  if (!dersMi || !Array.isArray(frontmatter.sinavlar)) return [];

  const satirlar: string[] = [];
  for (const oge of frontmatter.sinavlar) {
    if (!oge || typeof oge !== 'object') continue;
    const kayit = oge as Record<string, unknown>;
    const tur = sinavTuruYaz(kayit.tur);
    const tarih = sinavTarihiYaz(kayit.tarih);
    if (!tur && !tarih) continue;
    const parcalar = [tur, tarih, metinAlani(kayit.saat), metinAlani(kayit.yer)].filter(Boolean);
    if (parcalar.length > 0) satirlar.push(parcalar.join(' · '));
  }
  return satirlar;
}

function ProjeNotu({ id, yol }: { id: string; yol: string }) {
  const [not, setNot] = useState<Not | null>(null);
  const [hata, setHata] = useState(false);
  const navigate = useNavigate();
  const adres = `/projeler/${encodeURIComponent(id)}`;

  useEffect(() => {
    const denetleyici = new AbortController();
    if (!yol.toLowerCase().endsWith('.md')) {
      setHata(true);
      return;
    }
    void istek<Not>(`/api${adres}/dosya?${new URLSearchParams({ yol })}`, { signal: denetleyici.signal })
      .then((veri) => {
        if (!denetleyici.signal.aborted) setNot(veri);
      })
      .catch(() => {
        if (!denetleyici.signal.aborted) setHata(true);
      });
    return () => denetleyici.abort();
  }, [adres, yol]);

  const sinavlar = useMemo(
    () => (not ? dersSinavlariniCikar(not.metin, yol) : []),
    [not, yol],
  );

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-4" aria-labelledby="proje-notu-baslik">
      <Link to={adres} className="inline-flex min-h-11 items-center self-start font-semibold">
        ← Projeye dön
      </Link>
      <h1 id="proje-notu-baslik" className="m-0 break-words text-2xl font-bold text-metin">
        {not?.ad ?? 'Proje notu'}
      </h1>
      {sinavlar.length > 0 ? (
        <section
          aria-label="Sınav tarihleri"
          className="rounded-[14px] border border-cizgi bg-yuzey px-4 py-3 text-[15px] text-metin"
        >
          <h2 className="m-0 mb-1.5 text-[13px] font-bold uppercase tracking-wide text-ikincil">
            Sınavlar
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {sinavlar.map((satir, i) => (
              <li key={i} className="font-medium">
                {satir}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {hata ? (
        <p role="alert" className="m-0 text-hata">Proje notu açılamadı.</p>
      ) : not ? (
        <article className="overflow-hidden rounded-[16px] border border-cizgi">
          <MarkdownGoster
            metin={not.metin}
            onAtif={({ citekey }) => { void navigate(`/kutuphane?kaynak=${encodeURIComponent(citekey)}`); }}
            className="px-5 py-6 md:px-9"
          />
        </article>
      ) : (
        <p role="status" className="m-0 text-ikincil">Not yükleniyor…</p>
      )}
    </section>
  );
}

export default function ProjeNotSayfasi() {
  const { id } = useParams();
  const [sorgu] = useSearchParams();
  const yol = sorgu.get('yol') ?? '';
  return id ? <ProjeNotu key={`${id}:${yol}`} id={id} yol={yol} /> : null;
}
