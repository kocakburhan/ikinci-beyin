import { useState } from 'react';
import { Link } from 'react-router';
import { ApiHatasi } from '../../../api/istemci';
import { Cip, Dugme, Kart, Maskot, type MaskotHali } from '../../../bilesenler';
import { BAGLANTI_GEREKLI, useCevrimdisi } from '../../../cevrimdisi/useCevrimdisi';
import { bakimSuruyor, bakimZamani, bakimiBaslat, bulguSayisi, useBakim } from './bakim';

const BULGU_TURLERI: Record<string, string> = {
  kirik_baglanti: 'Kırık bağlantılar',
  gecersiz_atif: 'Kaynağı bulunamayan atıflar',
  atifsiz_paragraf: 'Atıfsız paragraflar',
  eksik_alan: 'Eksik sayfa bilgileri',
  yetim_sayfa: 'Bağlantı almayan sayfalar',
  olasi_mukerrer: 'Olası tekrarlar',
  bayat_taslak: 'Uzun süredir bekleyen taslaklar',
};

export default function WikiSagligiSayfasi() {
  const cevrimdisi = useCevrimdisi();
  const { veri, hata, yenile } = useBakim();
  const [baslatiliyor, setBaslatiliyor] = useState(false);
  const [beklenenIs, setBeklenenIs] = useState<number>();
  const [istekHatasi, setIstekHatasi] = useState('');
  const rapor = veri?.rapor;
  const is_ = veri?.is;
  const yeniIsBekleniyor = !hata && beklenenIs !== undefined && (is_?.id ?? 0) < beklenenIs;
  const suruyor = bakimSuruyor(is_) || yeniIsBekleniyor;
  const adet = rapor ? bulguSayisi(rapor) : 0;
  const maskotHali: MaskotHali =
    hata || is_?.durum === 'hata'
      ? 'sasirmis'
      : suruyor
        ? 'okuyor'
        : rapor
          ? adet === 0
            ? 'mutlu'
            : 'dusunceli'
          : veri
            ? 'uyuyor'
            : 'standart';

  async function kontrolEt() {
    setBaslatiliyor(true);
    setIstekHatasi('');
    try {
      const { is_id } = await bakimiBaslat();
      setBeklenenIs(is_id);
      yenile();
    } catch (err) {
      if (err instanceof ApiHatasi && err.durum === 409) {
        setIstekHatasi('Bir kontrol zaten sırada veya sürüyor.');
        yenile();
      } else {
        setIstekHatasi('Kontrol başlatılamadı. Tekrar deneyebilirsiniz.');
      }
    } finally {
      setBaslatiliyor(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-2">
        <Link to="/ansiklopedi" className="flex min-h-[44px] w-fit items-center font-bold text-baglanti">
          ← Ansiklopedi
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Maskot hal={maskotHali} boyut={48} dekoratif />
            <h1 className="m-0 text-[28px] font-extrabold tracking-tight text-metin">Ansiklopedi sağlığı</h1>
          </div>
          <Dugme
            disabled={cevrimdisi || suruyor || baslatiliyor}
            aria-describedby={cevrimdisi ? 'cevrimdisi-aciklama' : undefined}
            title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
            onClick={kontrolEt}
          >
            Şimdi kontrol et
          </Dugme>
        </div>
        <p className="m-0 text-sm text-ikincil">
          {rapor ? `Son kontrol · ${bakimZamani(rapor.tarandi)}`
            : veri ? 'Henüz kontrol yapılmadı.' : !hata ? 'Son kontrol yükleniyor…' : null}
        </p>
        <div role="status" className="text-sm font-semibold text-ikincil">
          {yeniIsBekleniyor ? 'Kontrol sıraya alındı.'
            : is_?.ertelendi === 1 ? (
            is_.sonraki_deneme !== null
              ? `Kontrol, kullanım hakkı yenilenince devam edecek · ${bakimZamani(is_.sonraki_deneme)}`
              : 'Kontrol, kullanım hakkı yenilenince devam edecek.'
          ) : is_?.durum === 'calisiyor' ? 'Kontrol sürüyor.'
            : is_?.durum === 'bekliyor' ? 'Kontrol sırada.'
            : is_?.durum === 'hata' && !baslatiliyor ? 'Son kontrol tamamlanamadı.'
            : is_?.durum === 'bitti' && !baslatiliyor ? 'Kontrol tamamlandı.'
            : null}
        </div>
        {istekHatasi && <p role="alert" className="m-0 text-sm text-hata">{istekHatasi}</p>}
      </header>

      {hata && (
        <Kart className="flex flex-wrap items-center justify-between gap-3">
          <span role="alert">Kontrol bilgisi yüklenemedi.</span>
          <Dugme tur="sade" onClick={yenile}>Tekrar dene</Dugme>
        </Kart>
      )}

      {rapor && (
        <>
          <Kart className="flex flex-wrap items-center gap-3">
            <span className="font-bold">{rapor.sayfa_sayisi} sayfa kontrol edildi</span>
            <Cip ton={adet ? 'seftali' : 'yesil'}>
              {adet ? `${adet} bulgu` : 'Bulgu yok'}
            </Cip>
          </Kart>
          {Object.entries(rapor.bulgular ?? {}).map(([tur, bulgular]) => (
            <Kart key={tur} className="min-w-0">
              <h2 className="m-0 flex flex-wrap items-center gap-3 text-lg font-extrabold">
                {BULGU_TURLERI[tur] ?? 'Diğer bulgular'} <Cip ton="pembe">{bulgular.length}</Cip>
              </h2>
              <ul className="m-0 mt-2 list-none divide-y divide-ince-cizgi p-0">
                {bulgular.map((bulgu, i) => (
                  <li key={i} className="py-2">
                    <p className="m-0 wrap-anywhere text-sm text-ikincil">{bulgu.mesaj}</p>
                    <div className="flex flex-wrap gap-x-4">
                      {bulgu.sayfalar.map((sayfa) => sayfa.baglanti ? (
                        <Link key={sayfa.yol} to={sayfa.baglanti} className="flex min-h-[44px] items-center wrap-anywhere font-bold text-baglanti">
                          {sayfa.baslik}
                        </Link>
                      ) : (
                        <span key={sayfa.yol} className="py-2 wrap-anywhere font-semibold">{sayfa.baslik}</span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Kart>
          ))}
          {(rapor.ajan_raporu || rapor.degisiklik_commit) && (
            <Kart>
              <h2 className="m-0 text-lg font-extrabold">Bakım değerlendirmesi</h2>
              {rapor.ajan_raporu && <p className="my-2 wrap-anywhere whitespace-pre-wrap text-sm">{rapor.ajan_raporu}</p>}
              {rapor.degisiklik_commit && (
                <Link to="/degisiklikler" className="flex min-h-[44px] w-fit items-center font-bold text-baglanti">
                  Değişiklikleri gör
                </Link>
              )}
            </Kart>
          )}
        </>
      )}
    </div>
  );
}
