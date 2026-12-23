import { Link } from 'react-router';
import { OgrenmeEgrisi } from './OgrenmeEgrisi';
import { SonYediGun } from './SonYediGun';
import { TekrarIkonu } from './tekrarIkonlari';
import { konuAdresi } from './tekrarYardimcilari';
import type { Flashcard, InatciKart, Istatistik, ZorKart } from './tipler';
import './grafik.css';

export interface IstatistiklerProps {
  istatistik: Istatistik | null;
  yukleniyor: boolean;
  hata: string | null;
  onYeniden: () => void;
  dersler: { proje_id: string; baslik: string }[];
  projeId: string | null;
  konuId: string | null;
  onKapsam: (projeId: string | null, konuId: string | null) => void;
  onGun: (gun: string) => void;
  onZorCalis: (kartlar: ZorKart[]) => void;
  onKartIncele: (k: ZorKart) => void;
  onSohbet: (k: ZorKart) => void;
  inatciKartlar?: InatciKart[];
  inatciYukleniyor?: boolean;
  inatciHata?: string | null;
  onInatciCalis?: (kartlar: Flashcard[]) => void;
  onInatciIncele?: (k: InatciKart) => void;
  onInatciSohbet?: (k: InatciKart) => void;
}

const DERECE_ADLARI = ['Unuttum', 'Zor', 'İyi', 'Kolay'] as const;

const TARIH_BICIMI = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function tarihMetni(unixSaniye: number): string {
  return TARIH_BICIMI.format(new Date(unixSaniye * 1000));
}

export function Istatistikler({
  istatistik,
  yukleniyor,
  hata,
  onYeniden,
  dersler,
  projeId,
  konuId,
  onKapsam,
  onGun,
  onZorCalis,
  onKartIncele,
  onSohbet,
  inatciKartlar = [],
  inatciYukleniyor = false,
  inatciHata = null,
  onInatciCalis,
  onInatciIncele,
  onInatciSohbet,
}: IstatistiklerProps) {
  if (yukleniyor) {
    return (
      <section className="tekrar-istatistik" aria-label="İstatistikler">
        <p role="status" className="tekrar-istatistik-durum">
          İstatistikler yükleniyor…
        </p>
      </section>
    );
  }

  if (hata) {
    return (
      <section className="tekrar-istatistik" aria-label="İstatistikler">
        <div className="tekrar-kutu tekrar-istatistik-durum-kutusu">
          <p role="alert" className="tekrar-istatistik-hata">
            {hata}
          </p>
          <button type="button" className="tekrar-dugme-birincil" onClick={onYeniden}>
            Yeniden dene
          </button>
        </div>
      </section>
    );
  }

  if (!istatistik) {
    return (
      <section className="tekrar-istatistik" aria-label="İstatistikler">
        <div className="tekrar-kutu">
          <p className="tekrar-bos-metin">Henüz gösterilecek istatistik yok.</p>
        </div>
      </section>
    );
  }

  const dersAdi = projeId
    ? dersler.find((d) => d.proje_id === projeId)?.baslik ??
      istatistik.dersler.find((d) => d.proje_id === projeId)?.baslik ??
      projeId
    : null;
  const konuAdi =
    projeId && konuId
      ? (() => {
          const konu = istatistik.konular.find((k) => k.id === konuId);
          return konu ? (konu.baslik ?? konu.id) : konuId;
        })()
      : null;
  const kapsamAdi = dersAdi
    ? konuAdi
      ? `${dersAdi} · ${konuAdi}`
      : dersAdi
    : 'Tüm dersler';

  const dereceSayilari = [1, 2, 3, 4].map(
    (derece) => istatistik.bugun_dereceler[String(derece) as '1' | '2' | '3' | '4'],
  );
  const bugunToplam = dereceSayilari.reduce((toplam, sayi) => toplam + sayi, 0);
  const zorlanilan = istatistik.zorlanilan;
  const inatciDersAdi = (projeId: string) =>
    dersler.find((d) => d.proje_id === projeId)?.baslik ??
    istatistik.dersler.find((d) => d.proje_id === projeId)?.baslik ??
    projeId;
  const inatciyiZoraCevir = (k: InatciKart): ZorKart => ({
    proje_id: k.proje_id,
    kart_id: k.kart_id,
    ders: inatciDersAdi(k.proje_id),
    soru: k.soru,
    son_derece: k.son_derece,
    unutma_gunu: k.unutma_gunu,
    tekrarlanan: true,
    konu: k.konu,
    kaynak: k.kaynak,
  });

  return (
    <section className="tekrar-istatistik" aria-label="İstatistikler">
      <div className="tekrar-istatistik-duzen">
        <div className="tekrar-istatistik-sutun">
          <div className="tekrar-kapsam-secim" role="group" aria-label="İstatistik kapsamı">
            <label className="tekrar-kapsam-alan">
              <span>Ders</span>
              <select
                value={projeId ?? ''}
                onChange={(olay) => {
                  const yeni = olay.target.value || null;
                  onKapsam(yeni, null);
                }}
              >
                <option value="">Tüm dersler</option>
                {dersler.map((ders) => (
                  <option key={ders.proje_id} value={ders.proje_id}>
                    {ders.baslik}
                  </option>
                ))}
              </select>
            </label>
            {projeId ? (
              <label className="tekrar-kapsam-alan">
                <span>Konu</span>
                <select
                  value={konuId ?? ''}
                  onChange={(olay) => {
                    onKapsam(projeId, olay.target.value || null);
                  }}
                >
                  <option value="">Tüm konular</option>
                  {istatistik.konular.map((konu) => (
                    <option key={konu.id} value={konu.id}>
                      {konu.baslik ?? konu.id}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <OgrenmeEgrisi egri={istatistik.egri} kapsamAdi={kapsamAdi} />

          <section
            className="tekrar-kutu tekrar-ders-ilerleme"
            aria-labelledby="tekrar-ders-ilerleme-baslik"
          >
            <h3 id="tekrar-ders-ilerleme-baslik">Derslere göre ilerleme</h3>
            <p className="tekrar-kutu-aciklama">Bugün çalışılan / bugünkü toplam iş</p>
            {istatistik.dersler.length === 0 ? (
              <p className="tekrar-bos-metin">Henüz ders yok.</p>
            ) : (
              <ul className="tekrar-ilerleme-liste">
                {istatistik.dersler.map((ders) => (
                  <li key={ders.proje_id} className="tekrar-ilerleme-satir">
                    <span className="tekrar-ilerleme-ad">{ders.baslik}</span>
                    <b className="tekrar-ilerleme-oran">{`${ders.bugun} / ${ders.bugun + ders.kalan}`}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <SonYediGun
            gunler={istatistik.son7}
            seri={istatistik.seri}
            bugun={istatistik.bugun}
            onGun={onGun}
          />
        </div>

        <div className="tekrar-istatistik-sutun">
          <section
            className="tekrar-kutu tekrar-bugun-dagilim"
            aria-labelledby="tekrar-bugun-dagilim-baslik"
          >
            <h3 id="tekrar-bugun-dagilim-baslik">Bugünkü değerlendirmelerin</h3>
            {bugunToplam === 0 ? (
              <p className="tekrar-bos-metin">Bugün henüz değerlendirme yok.</p>
            ) : (
              <>
                <div className="tekrar-dagilim-cubuk" aria-hidden="true">
                  {dereceSayilari.map((sayi, indeks) =>
                    sayi > 0 ? (
                      <i
                        key={DERECE_ADLARI[indeks]}
                        className={`tekrar-g${indeks + 1}`}
                        style={{ flexGrow: sayi }}
                      />
                    ) : null,
                  )}
                </div>
                <ul className="tekrar-dagilim-liste">
                  {DERECE_ADLARI.map((ad, indeks) => (
                    <li key={ad}>
                      <span
                        className={`tekrar-dagilim-nokta tekrar-g${indeks + 1}`}
                        aria-hidden="true"
                      />
                      <span>{ad}</span>
                      <b>{dereceSayilari[indeks]}</b>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section
            className="tekrar-kutu tekrar-zorlar"
            aria-labelledby="tekrar-zorlar-baslik"
          >
            <h3 id="tekrar-zorlar-baslik">Zorlandığın kartlar · {zorlanilan.length}</h3>
            <p className="tekrar-kutu-aciklama">
              Bugün “Unuttum” veya “Zor” dediğin kartlar. Burada çalışman tekrar tarihini
              değiştirmez.
            </p>
            {zorlanilan.length === 0 ? (
              <p className="tekrar-bos-metin">Bugün zorlandığın kart yok.</p>
            ) : (
              <>
                <button
                  type="button"
                  className="tekrar-dugme-birincil"
                  onClick={() => onZorCalis(zorlanilan)}
                >
                  <TekrarIkonu ad="rotate-ccw" boyut={18} />
                  Yeniden çalış
                </button>
                <ul className="tekrar-zor-liste">
                  {zorlanilan.map((z) => {
                    const adres = z.konu ? konuAdresi(z.konu) : null;
                    return (
                      <li key={`${z.proje_id}/${z.kart_id}`} className="tekrar-zor-satir">
                        <button
                          type="button"
                          className="tekrar-satir-ana"
                          onClick={() => onKartIncele(z)}
                        >
                          <small className="tekrar-satir-ders">{z.ders}</small>
                          <span className="tekrar-satir-soru">{z.soru}</span>
                        </button>
                        <div className="tekrar-zor-etiketler">
                          {z.tekrarlanan ? (
                            <span className="tekrar-tekrarlanan-etiket">Birkaç kez unutuldu</span>
                          ) : null}
                          {adres ? (
                            <Link to={adres} className="tekrar-konu-baglanti">
                              Konuyu oku
                            </Link>
                          ) : null}
                          <button
                            type="button"
                            className="tekrar-dugme-cizgili tekrar-sohbet-dugme"
                            onClick={() => onSohbet(z)}
                          >
                            <TekrarIkonu ad="message-circle" boyut={17} />
                            Sohbette başka türlü anlat
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          <section
            className="tekrar-kutu tekrar-zorlar tekrar-inatcilar"
            aria-labelledby="tekrar-inatcilar-baslik"
          >
            <h3 id="tekrar-inatcilar-baslik">Haftalardır oturmayan kartlar · {inatciKartlar.length}</h3>
            <p className="tekrar-kutu-aciklama">
              Bütün geçmişte tekrar tekrar unuttuğun kartlar. Burada çalışman tekrar tarihini
              değiştirmez.
            </p>
            {inatciYukleniyor ? (
              <p role="status" className="tekrar-bos-metin">
                Yükleniyor…
              </p>
            ) : inatciHata ? (
              <p role="alert" className="tekrar-bos-metin">
                {inatciHata}
              </p>
            ) : inatciKartlar.length === 0 ? (
              <p className="tekrar-bos-metin">Haftalardır oturmayan kart görünmüyor.</p>
            ) : (
              <>
                <button
                  type="button"
                  className="tekrar-dugme-birincil"
                  onClick={() =>
                    onInatciCalis
                      ? onInatciCalis(inatciKartlar)
                      : onZorCalis(inatciKartlar.map(inatciyiZoraCevir))
                  }
                >
                  <TekrarIkonu ad="rotate-ccw" boyut={18} />
                  Bu kartları çalış
                </button>
                <ul className="tekrar-zor-liste">
                  {inatciKartlar.map((k) => {
                    const adres = k.konu ? konuAdresi(k.konu) : null;
                    return (
                      <li key={`${k.proje_id}/${k.kart_id}`} className="tekrar-zor-satir">
                        <button
                          type="button"
                          className="tekrar-satir-ana"
                          onClick={() =>
                            onInatciIncele ? onInatciIncele(k) : onKartIncele(inatciyiZoraCevir(k))
                          }
                        >
                          <small className="tekrar-satir-ders">{inatciDersAdi(k.proje_id)}</small>
                          <span className="tekrar-satir-soru">{k.soru}</span>
                        </button>
                        <div className="tekrar-zor-etiketler">
                          <span className="tekrar-tekrarlanan-etiket">
                            {k.unutma_gunu} farklı gün unutuldu
                          </span>
                          <span className="tekrar-inatci-etiket">
                            Son: {DERECE_ADLARI[k.son_derece - 1]}
                          </span>
                          {adres ? (
                            <Link to={adres} className="tekrar-konu-baglanti">
                              Konuyu oku
                            </Link>
                          ) : null}
                          <button
                            type="button"
                            className="tekrar-dugme-cizgili tekrar-sohbet-dugme"
                            onClick={() =>
                              onInatciSohbet ? onInatciSohbet(k) : onSohbet(inatciyiZoraCevir(k))
                            }
                          >
                            <TekrarIkonu ad="message-circle" boyut={17} />
                            Sohbette başka türlü anlat
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>
      </div>

      <p className="tekrar-model-notu">
        {istatistik.model.kisisel
          ? istatistik.model.etkinlesti !== null
            ? `Tekrar zamanların çalışma geçmişine göre kişiselleştirildi (${tarihMetni(istatistik.model.etkinlesti)}).`
            : 'Tekrar zamanların çalışma geçmişine göre kişiselleştirildi.'
          : 'Tekrar zamanları şimdilik genel ayarlarla hesaplanıyor. Yeterli geçmiş biriktiğinde kendiliğinden sana göre ayarlanır.'}
      </p>
    </section>
  );
}
