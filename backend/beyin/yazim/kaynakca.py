from beyin.http import Hata
from beyin.kaynak.depo import CITEKEY, json_yaz, markdown
from beyin.kaynak.servis import BOS_KAYNAK
from beyin.kunye import (
    MevcutKaynak, citekey_uret, crossref_doi_sorgula, frontmatter_olustur,
    googlebooks_isbn_sorgula, ilk_doi_cikar, ilk_isbn_cikar, mukerrer_kontrol,
    openlibrary_isbn_sorgula,
)
from beyin.kunye.ice_aktar import ice_aktar

from .depo import Goruntu, ust_oku


def kayitlari_hazirla(servis, bicim, metin):
    if bicim in {"bibtex", "ris"}:
        return ice_aktar(metin, bicim)
    if bicim == "doi":
        doi = ilk_doi_cikar(metin)
        if not doi:
            raise Hata(422, "gecersiz_doi", "Geçerli bir DOI girin.")
        kunye = crossref_doi_sorgula(doi, istemci=servis.kunye_ag)
    else:
        isbn = ilk_isbn_cikar(metin)
        if not isbn:
            raise Hata(422, "gecersiz_isbn", "Geçerli bir ISBN girin.")
        kunye = (openlibrary_isbn_sorgula(isbn, istemci=servis.kunye_ag)
                 or googlebooks_isbn_sorgula(isbn, istemci=servis.kunye_ag))
    if kunye is None:
        raise Hata(404, "kunye_bulunamadi", "Bu numara için künye bulunamadı.")
    return [kunye]


def kaynakcaya_ekle(servis, proje_id, kayitlar):
    eklenenler = []
    degisiklikler = {}
    with servis.vault.kilit(), servis.vt.baglan(yaz=True) as db:
        goruntu = Goruntu(servis.vault)
        adlar, kartlar, mevcut = servis._mevcutlar(db)
        dosyalar = dict(goruntu.dosyalar("kaynaklar"))
        ayni_kunyeler = {
            json_yaz(kart["csl"]): citekey
            for citekey, kart in kartlar.items()
            if isinstance(kart.get("csl"), dict) and kart["csl"].get("title")
        }
        for kunye in kayitlar:
            eslesme = mukerrer_kontrol(kunye, mevcut)
            anahtar = json_yaz(kunye.csl)
            ayni = ayni_kunyeler.get(anahtar) if kunye.csl.get("title") else None
            citekey = eslesme.citekey if eslesme.durum == "kesin" else ayni
            mukerrer = citekey is not None
            if mukerrer:
                kart = kartlar[citekey]
                kaynak_yolu = f"kaynaklar/{citekey}/kaynak.md"
                if db.execute("SELECT 1 FROM kaynak WHERE citekey = ? AND durum = 'kaydet'",
                              (citekey,)).fetchone():
                    raise Hata(409, "kunye_bekliyor", "Bu kaynak kütüphaneye ekleniyor. Biraz sonra tekrar deneyin.")
                onceki, govde = None, BOS_KAYNAK
                if kaynak_yolu in dosyalar:
                    onceki = goruntu.metin(dosyalar[kaynak_yolu])
                    kart, govde = ust_oku(onceki)
                elif kaynak_yolu not in degisiklikler:
                    raise Hata(409, "kunye_bekliyor", "Kaynak kaydedildikten sonra tekrar deneyin.")
                alanlar = kart.get("alanlar", [])
                if proje_id not in alanlar:
                    kart["alanlar"] = sorted(set(alanlar) | {proje_id})
                    degisiklikler[kaynak_yolu] = (onceki, markdown(kart, govde))
            else:
                citekey = citekey_uret(kunye, adlar)
                if not CITEKEY.fullmatch(citekey):
                    raise Hata(422, "gecersiz_kunye", "Kaynak künyesindeki ad çok uzun.")
                kart = frontmatter_olustur(kunye, citekey, alanlar=[proje_id])
                kart["birincil"] = None
                if eslesme.durum == "olasi":
                    kart["olasi_mukerrer"] = eslesme.citekey
                kok = f"kaynaklar/{citekey}"
                degisiklikler[f"{kok}/kaynak.md"] = (None, markdown(kart, BOS_KAYNAK))
                degisiklikler[f"{kok}/metin.md"] = (None, markdown({
                    "id": f"{citekey}-metin", "tip": "kaynak-metin", "kaynak": citekey,
                    "uretim": "metin", "guvenilmez": True,
                }, "\n"))
                adlar.add(citekey)
                if kunye.csl.get("title"):
                    ayni_kunyeler[anahtar] = citekey
                mevcut.append(MevcutKaynak(citekey, kunye.baslik, kunye.yazarlar, kunye.yil,
                                            kunye.csl.get("DOI"), kunye.csl.get("ISBN")))
            kartlar[citekey] = kart
            db.execute("""
                INSERT INTO kaynak (citekey, tur, durum, kunye)
                VALUES (?, ?, 'hazir', ?)
                ON CONFLICT (citekey) DO UPDATE SET kunye = excluded.kunye
            """, (citekey, kart["tur"], json_yaz(kart)))
            db.execute("UPDATE kaynak_fts SET alanlar = ? WHERE citekey = ?",
                       (json_yaz(kart.get("alanlar", [])), citekey))
            eklenenler.append({"citekey": citekey, "baslik": kart["baslik"], "mukerrer": mukerrer})
        goruntu.degisiklikleri_kaydet(degisiklikler, "Proje kaynakçası güncellendi")
    return eklenenler
