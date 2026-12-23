import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { KullaniciAdiSaglayici, MaskotAdiSaglayici } from './bilesenler';
import { YuklemeSaglayici } from './bilesenler/yukleme';
import { useOturumOnbellegi } from './cevrimdisi/useOturumOnbellegi';
import { UygulamaKabugu } from './kabuk/UygulamaKabugu';
import { GirisEkrani, OturumSaglayici, useOturum } from './oturum';
import { zamanYonlendirmeHedefi } from './sayfalar/atlas/yardimcilar';

const AnaSayfa = lazy(() => import('./sayfalar/AnaSayfa'));
const ProjelerSayfasi = lazy(() => import('./sayfalar/ProjelerSayfasi'));
const IcerikSayfasi = lazy(() => import('./sayfalar/IcerikSayfasi'));
const ProjeDetaySayfasi = lazy(() => import('./sayfalar/ProjeDetaySayfasi'));
const ProjeNotSayfasi = lazy(() => import('./sayfalar/proje/ProjeNotSayfasi'));
const DersHaftalariSayfasi = lazy(() => import('./sayfalar/ders/DersHaftalariSayfasi'));
const HaritaSayfasi = lazy(() => import('./sayfalar/harita/HaritaSayfasi'));
const TakvimSayfasi = lazy(() => import('./sayfalar/takvim/TakvimSayfasi'));
const GenelSohbetlerSayfasi = lazy(() => import('./sayfalar/GenelSohbetlerSayfasi'));
const SohbetSayfasi = lazy(() => import('./sayfalar/SohbetSayfasi'));
const SohbetDuzeni = lazy(() => import('./sayfalar/sohbet/duzen/SohbetDuzeni'));
const KutuphaneSayfasi = lazy(() => import('./sayfalar/KutuphaneSayfasi'));
const AnsiklopediSayfasi = lazy(() => import('./sayfalar/AnsiklopediSayfasi'));
const WikiSagligiSayfasi = lazy(() => import('./sayfalar/ansiklopedi/saglik/WikiSagligiSayfasi'));
const AnsiklopediDetaySayfasi = lazy(() => import('./sayfalar/AnsiklopediDetaySayfasi'));
const AtlasSayfasi = lazy(() => import('./sayfalar/atlas/AtlasSayfasi'));
const DegisikliklerSayfasi = lazy(() => import('./sayfalar/DegisikliklerSayfasi'));
const GelenSayfasi = lazy(() => import('./sayfalar/GelenSayfasi'));
const SitemSayfasi = lazy(() => import('./sayfalar/SitemSayfasi'));
const AyarlarSayfasi = lazy(() => import('./sayfalar/AyarlarSayfasi'));
const ArkaPlanIsleriSayfasi = lazy(() => import('./sayfalar/ArkaPlanIsleriSayfasi'));
const TekrarSayfasi = lazy(() => import('./sayfalar/TekrarSayfasi'));
const SinavListesiSayfasi = lazy(() => import('./sayfalar/SinavListesiSayfasi'));
const SinavSayfasi = lazy(() => import('./sayfalar/SinavSayfasi'));
const YazimSayfasi = lazy(() => import('./sayfalar/YazimSayfasi'));
const OkuyucuSayfasi = lazy(() => import('./sayfalar/OkuyucuSayfasi'));
const PaylasSayfasi = lazy(() => import('./sayfalar/paylas/PaylasSayfasi'));
const EslestirSayfasi = lazy(() => import('./sayfalar/EslestirSayfasi'));
const BulunamadiSayfasi = lazy(() => import('./sayfalar/BulunamadiSayfasi'));

function ZamanYonlendir() {
  const { search } = useLocation();
  return <Navigate to={zamanYonlendirmeHedefi(search)} replace />;
}

function OturumKapisi() {
  const { durum, oturumuYenile } = useOturum();
  useOturumOnbellegi(durum, oturumuYenile);

  if (durum === 'kapali') {
    return <GirisEkrani />;
  }

  return (
    <YuklemeSaglayici>
    <MaskotAdiSaglayici etkin={durum === 'acik'}>
    <KullaniciAdiSaglayici etkin={durum === 'acik'}>
      <Routes>
      <Route path="yazim/:id" element={<YazimSayfasi />} />
      <Route path="projeler/:id/yazim" element={<YazimSayfasi />} />
      <Route element={<UygulamaKabugu />}>
        <Route index element={<AnaSayfa />} />
        <Route path="projeler" element={<ProjelerSayfasi />} />
        <Route path="projeler/:id" element={<ProjeDetaySayfasi />} />
        <Route path="projeler/:id/not" element={<ProjeNotSayfasi />} />
        <Route path="projeler/:id/haftalar" element={<DersHaftalariSayfasi />} />
        <Route path="projeler/:projeId/sinav" element={<SinavListesiSayfasi />} />
        <Route path="projeler/:projeId/sinav/:dosya" element={<SinavSayfasi />} />
        <Route path="projeler/:id/icerik" element={<IcerikSayfasi />} />
        <Route path="projeler/:id/harita/:harita" element={<HaritaSayfasi />} />
        <Route path="projeler/:id/atlas" element={<AtlasSayfasi />} />
        <Route path="takvim" element={<TakvimSayfasi />} />
        <Route element={<SohbetDuzeni />}>
          <Route path="sohbetler" element={<GenelSohbetlerSayfasi />} />
          <Route path="sohbet/:id" element={<SohbetSayfasi />} />
        </Route>
        <Route path="kutuphane" element={<KutuphaneSayfasi />} />
        <Route path="ansiklopedi" element={<AnsiklopediSayfasi />} />
        <Route path="ansiklopedi/saglik" element={<WikiSagligiSayfasi />} />
        <Route path="ansiklopedi/:tur/:sayfa" element={<AnsiklopediDetaySayfasi />} />
        <Route path="atlas" element={<AtlasSayfasi />} />
        <Route path="zaman" element={<ZamanYonlendir />} />
        <Route path="degisiklikler" element={<DegisikliklerSayfasi />} />
        <Route path="gelen" element={<GelenSayfasi />} />
        <Route path="sitem" element={<SitemSayfasi />} />
        <Route path="ayarlar" element={<AyarlarSayfasi />} />
        <Route path="arka-plan" element={<ArkaPlanIsleriSayfasi />} />
        <Route path="tekrar" element={<TekrarSayfasi />} />
        <Route path="okuyucu/*" element={<OkuyucuSayfasi />} />
        <Route path="paylas" element={<PaylasSayfasi />} />
        <Route path="*" element={<BulunamadiSayfasi />} />
      </Route>
    </Routes>
    </KullaniciAdiSaglayici>
    </MaskotAdiSaglayici>
    </YuklemeSaglayici>
  );
}

export function UygulamaYollari() {
  return (
    <OturumSaglayici>
      <Routes>
        <Route
          path="/eslestir"
          element={
            <Suspense
              fallback={
                <div role="status" aria-live="polite" className="p-8 text-[15px] text-ikincil">
                  Yükleniyor…
                </div>
              }
            >
              <EslestirSayfasi />
            </Suspense>
          }
        />
        <Route path="/*" element={<OturumKapisi />} />
      </Routes>
    </OturumSaglayici>
  );
}
