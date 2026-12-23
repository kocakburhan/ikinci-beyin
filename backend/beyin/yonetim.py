import argparse

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.giris import eslestirme_kodu_uret


def main():
    parser = argparse.ArgumentParser()
    komutlar = parser.add_subparsers(dest="komut", required=True)
    eslestirme = komutlar.add_parser("eslestirme-linki", help="Tek kullanımlık eşleştirme linki üretir.")
    eslestirme.add_argument("--cihaz-adi")
    komutlar.add_parser("vapid-anahtari", help="Bildirimler için VAPID anahtar çifti üretir.")
    sifirlama = komutlar.add_parser(
        "sifirla", help="Uygulamayı ilk kurulum hâline döndürür; ayarlar, girişler ve yedekler korunur.")
    sifirlama.add_argument("--onay", required=True, help="Onay için SIFIRLA yazın.")
    sifirlama.add_argument("--yedeksiz", action="store_true", help="Son yedek kontrolünü atlar.")
    atlas = komutlar.add_parser("atlas-doldur", help="Mevcut sayfaları atlas araştırmasına açar.")
    atlas.add_argument("--deneme", type=int, metavar="N")
    komutlar.add_parser("donem-doldur", help="Sayfalara dönem ataması işi ekler.")
    yeniden_oku = komutlar.add_parser(
        "kaynaklari-yeniden-oku",
        help="Eski hatla okunmuş kaynakları (OCR'lı görsel/PDF, resimleri atlanmış PPTX/DOCX/EPUB) "
             "modele yeniden okutur.")
    yeniden_oku.add_argument("--zorla", nargs="+", metavar="CITEKEY",
                             help="Yalnızca verilen kaynakları, önceki okumadan bağımsız olarak baştan okutur.")
    yeniden_isle = komutlar.add_parser(
        "kaynaklari-yeniden-isle", help="Verilen kaynakların künye, özet ve wiki işlemesini baştan yaptırır.")
    yeniden_isle.add_argument("citekeyler", nargs="+", metavar="CITEKEY")
    args = parser.parse_args()
    if args.komut == "kaynaklari-yeniden-oku":
        from beyin.kaynak.isler import servis

        kaynaklar = servis()
        kaynaklar.vt.gocleri_uygula()
        if args.zorla:
            citekeyler = kaynaklar.kaynaklari_zorla_yeniden_oku(args.zorla)
        else:
            citekeyler = kaynaklar.ocrli_kaynaklari_yeniden_oku()
        print(f"{len(citekeyler)} kaynak yeniden okumaya alındı.")
        for citekey in citekeyler:
            print(f"- {citekey}")
        return
    if args.komut == "kaynaklari-yeniden-isle":
        from beyin.kaynak.isler import servis

        kaynaklar = servis()
        kaynaklar.vt.gocleri_uygula()
        citekeyler = kaynaklar.kaynaklari_yeniden_isle(args.citekeyler)
        print(f"{len(citekeyler)} kaynak yeniden işlemeye alındı.")
        for citekey in citekeyler:
            print(f"- {citekey}")
        return
    if args.komut == "atlas-doldur":
        from beyin.atlas.arastirma import doldur

        if args.deneme is not None and args.deneme <= 0:
            parser.error("Deneme sayısı pozitif olmalı.")
        vt = Veritabani(Ayarlar().db_yolu)
        vt.gocleri_uygula()
        print(f"{doldur(vt, args.deneme)} sayfa atlas araştırmasına açıldı.")
        return
    if args.komut == "donem-doldur":
        from beyin.wiki.donem_ata import is_ekle

        vt = Veritabani(Ayarlar().db_yolu)
        vt.gocleri_uygula()
        with vt.baglan(yaz=True) as db:
            eklendi = is_ekle(db)
        if eklendi:
            print("Dönem ataması sıraya eklendi.")
        else:
            print("Sırada veya çalışmakta olan bir dönem ataması zaten var.")
        return
    if args.komut == "sifirla":
        from beyin.sifirla import SifirlamaHatasi, sifirla

        try:
            yapilanlar = sifirla(Ayarlar(), onay=args.onay, yedeksiz=args.yedeksiz)
        except SifirlamaHatasi as hata:
            parser.exit(2, f"{hata}\n")
        print("Sıfırlandı: " + ", ".join(yapilanlar))
        return
    if args.komut == "vapid-anahtari":
        from beyin.bildirim.vapid import anahtar_uret

        acik, ozel = anahtar_uret()
        print(f"BEYIN_VAPID_ACIK_ANAHTAR={acik}")
        print(f"BEYIN_VAPID_OZEL_ANAHTAR={ozel}")
        return
    cihaz_adi = args.cihaz_adi.strip() if args.cihaz_adi else None
    if args.cihaz_adi is not None and (not cihaz_adi or len(cihaz_adi) > 120):
        parser.error("Cihaz adı 1–120 karakter olmalı.")
    ayarlar = Ayarlar()
    vt = Veritabani(ayarlar.db_yolu)
    vt.gocleri_uygula()
    kod = eslestirme_kodu_uret(vt, cihaz_adi)
    print(f"{ayarlar.origin}/eslestir#{kod}")


if __name__ == "__main__":
    main()
