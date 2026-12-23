import { BAGLANTI_GEREKLI } from '../../cevrimdisi/useCevrimdisi';
import { ProjeIkonu } from '../projeler/projeIkonlari';

interface ProjeIlkAdimlarOzellikleri {
  cevrimdisi: boolean;
  onYeniSohbet: () => void;
  onNotEkle: () => void;
  onGorevEkle: () => void;
}

export function ProjeIlkAdimlar({
  cevrimdisi,
  onYeniSohbet,
  onNotEkle,
  onGorevEkle,
}: ProjeIlkAdimlarOzellikleri) {
  return (
    <section className="pj-bolum pj-ilk-adimlar" aria-labelledby="ilk-adimlar-baslik">
      <div className="pj-bolum__bas">
        <h2 id="ilk-adimlar-baslik" className="pj-bolum__baslik">
          Projeye başla
        </h2>
      </div>
      <div className="pj-ilk-adimlar__izgara">
        <button
          type="button"
          className="pj-ilk-adimlar__kart"
          disabled={cevrimdisi}
          title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
          onClick={onYeniSohbet}
        >
          <ProjeIkonu ad="message-circle-plus" className="pj-ilk-adimlar__simge" />
          <span className="pj-ilk-adimlar__govde">
            <span className="pj-ilk-adimlar__baslik">İlk sohbeti başlat</span>
            <span className="pj-ilk-adimlar__aciklama">Proje bağlamıyla yeni bir sohbet aç</span>
          </span>
        </button>

        <button
          type="button"
          className="pj-ilk-adimlar__kart"
          onClick={onNotEkle}
        >
          <ProjeIkonu ad="notebook-pen" className="pj-ilk-adimlar__simge" />
          <span className="pj-ilk-adimlar__govde">
            <span className="pj-ilk-adimlar__baslik">Dosya ekle</span>
            <span className="pj-ilk-adimlar__aciklama">Ders notu, PDF ya da belge yükle</span>
          </span>
        </button>

        <button
          type="button"
          className="pj-ilk-adimlar__kart"
          disabled={cevrimdisi}
          title={cevrimdisi ? BAGLANTI_GEREKLI : undefined}
          onClick={onGorevEkle}
        >
          <ProjeIkonu ad="calendar-plus" className="pj-ilk-adimlar__simge" />
          <span className="pj-ilk-adimlar__govde">
            <span className="pj-ilk-adimlar__baslik">Görev planla</span>
            <span className="pj-ilk-adimlar__aciklama">Takvime bu proje için iş ekle</span>
          </span>
        </button>
      </div>
    </section>
  );
}
