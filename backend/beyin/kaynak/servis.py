import ipaddress
import http.client
import json
import logging
import re
from datetime import datetime
from pathlib import Path
from time import monotonic
from uuid import uuid4
from zoneinfo import ZoneInfo

import yaml

from beyin.arama.normallestir import arama_bicimi
from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.isler import IsErtelendi, IsKuyrugu, simdi
from beyin.kunye import (
    Kunye, MevcutKaynak, citekey_uret, crossref_doi_sorgula, frontmatter_olustur,
    googlebooks_isbn_sorgula, ilk_doi_cikar, ilk_isbn_cikar, mukerrer_kontrol,
    openlibrary_isbn_sorgula,
)
from beyin.projeler import atomik_yaz, proje_bul, silme_dosyalari
from beyin.wiki.metin import atiflar

from .ag import Ag, KunyeAg, adres, genel_adres, ip_kontrol
from .bicim import BICIMLER
from .depo import (
    CITEKEY, YAKALAMA, Dosyalar, ayir, is_ekle, json_yaz, markdown, oku,
    vault_yaz,
)
from .donustur import Belge, bolumler, dosya_donustur, html_donustur, youtube_donustur, youtube_mu
from .gorsel import GORSEL_BICIMLERI, SayfaOkuyucu, gorsel_mu, gorselleri_oku
from .indeks import DIZIN_KOKLERI, Indeks, kaynak_indeksini_sil
from .kart_bilgisi import kart_bilgisi_ayristir, notlari_guncelle as kart_notlari_guncelle

# Dönüşümü model okumasıyla tamamlanan dosya biçimleri (taranmış PDF sayfası, slayt, gömülü resim).
OKUYUCULU_BICIMLER = frozenset({"pdf", "pptx", "docx", "epub"})
GORSELLI_BELGELER = frozenset({"pptx", "docx", "epub"})


def _yeniden_okunmali(bicim, ust):
    """Eski hatla (OCR ya da resimleri atlanarak) okunmuş metin mi?"""
    if bicim in GORSELLI_BELGELER:
        return not ust.get("gorseller_okundu")
    return ust.get("uretim") == "ocr"


BOS_KAYNAK = "\n## Özet\n\n## İçindekiler\n\n## Temel argümanlar\n\n## Kullanıcı notları\n"

_ICINDEKILER_BASLIK = re.compile(r"^##\s+[İiIı][çc]indekiler\s*$")
_BOLUM_BASLIK = re.compile(r"^#{1,2}\s+")
_MADDE = re.compile(r"^([ \t]*)(?:[-*+]|\d+[.)])\s+(.+?)\s*$")
_SAYFA_DEGERI = r"(?:(?:s\.|pdf|slayt)\s*[\w]+|\d{2,}:\d{2}:\d{2})"
_ARALIK_SONU = r"(?:\s*[-–—]\s*[\w:]+)?"
_SAYFA_DESENLERI = (
    re.compile(rf"\s*\[\s*@[^,\]]+,\s*({_SAYFA_DEGERI}){_ARALIK_SONU}\s*\]\s*$", re.IGNORECASE),
    re.compile(rf"\s*\(\s*({_SAYFA_DEGERI}){_ARALIK_SONU}\s*\)\s*$", re.IGNORECASE),
    re.compile(rf"\s*(?:[—–:,·|]|-\s+|\s+)\s*({_SAYFA_DEGERI}){_ARALIK_SONU}\s*$", re.IGNORECASE),
)


def _sayfa_normallestir(deger: str) -> str:
    temiz = " ".join(deger.strip().split())
    alt = temiz.lower()
    if alt.startswith("s."):
        return "s. " + temiz[2:].strip()
    if alt.startswith("pdf "):
        return "pdf " + temiz[4:].strip()
    if alt.startswith("slayt "):
        return "slayt " + temiz[6:].strip()
    return temiz


def icindekiler_ayristir(govde: str) -> list[dict[str, str | int | None]]:
    if not govde:
        return []
    bolumde = False
    ogeler: list[dict[str, str | int | None]] = []
    for satir in govde.splitlines():
        if not bolumde:
            if _ICINDEKILER_BASLIK.match(satir):
                bolumde = True
            continue
        if _BOLUM_BASLIK.match(satir):
            break
        eslesme = _MADDE.match(satir)
        if not eslesme:
            continue
        girinti, metin = eslesme.groups()
        duzey = min(len(girinti.replace("\t", "  ")) // 2, 3)
        baslik, sayfa = metin, None
        for desen in _SAYFA_DESENLERI:
            sayfa_eslesme = desen.search(metin)
            if sayfa_eslesme:
                kalan = metin[:sayfa_eslesme.start()].strip(" -–—:,·|")
                baslik = kalan or metin
                sayfa = _sayfa_normallestir(sayfa_eslesme.group(1))
                break
        ogeler.append({"baslik": baslik, "sayfa": sayfa, "duzey": duzey})
    return ogeler


def proje_kaynaklarini_ayir(db, vault, proje_id, degistir):
    db.execute("DELETE FROM kaynak_alim_proje WHERE proje_id = ?", (proje_id,))
    kimlikler = {proje_id}
    eski_kimlik = f"alan-{proje_id}"
    if not db.execute("SELECT 1 FROM proje WHERE id = ?", (eski_kimlik,)).fetchone():
        kimlikler.add(eski_kimlik)
    for kaynak in db.execute("SELECT citekey, kunye, durum FROM kaynak").fetchall():
        yol = f"kaynaklar/{kaynak['citekey']}/kaynak.md"
        kart, govde = json.loads(kaynak["kunye"]), None
        if kaynak["durum"] != "kaydet" and vault.yol(yol).is_file():
            kart, govde = ayir(oku(vault.yol(yol)))
        alanlar = kart.get("alanlar") or []
        kalanlar = [alan for alan in alanlar if alan not in kimlikler]
        if alanlar == kalanlar:
            continue
        kart["alanlar"] = kalanlar
        if govde is not None:
            degistir(yol, markdown(kart, govde))
        db.execute("UPDATE kaynak SET kunye = ? WHERE citekey = ?", (json_yaz(kart), kaynak["citekey"]))
        db.execute("UPDATE kaynak_fts SET alanlar = ? WHERE citekey = ?",
                   (json_yaz(kalanlar), kaynak["citekey"]))


class Kaynaklar:
    def __init__(self, ayarlar, vt, vault):
        self.ayarlar, self.vt, self.vault = ayarlar, vt, vault
        self.dosyalar = Dosyalar(ayarlar)
        self.indeks = Indeks(vt, vault)
        self.kuyruk = IsKuyrugu(vt)
        self.kunye_ag = KunyeAg(ayarlar.kaynak_ag_bayt)

    def _alim(self, db, id):
        satir = db.execute("""
            SELECT a.*, d.bicim FROM kaynak_alim a
            LEFT JOIN kaynak_dosya d ON d.sha256 = a.sha256 WHERE a.id = ?
        """, (id,)).fetchone()
        if satir is None:
            raise Hata(404, "alim_bulunamadi", "Kaynak alımı bulunamadı.")
        return satir

    def _kaynak(self, db, citekey):
        satir = db.execute("""
            SELECT k.*, d.bicim FROM kaynak k
            LEFT JOIN kaynak_dosya d ON d.sha256 = k.sha256 WHERE k.citekey = ?
        """, (citekey,)).fetchone()
        if satir is None:
            raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.")
        return satir

    def _yeni_adim(self, db, id, tur):
        is_id = is_ekle(db, tur, {"alim_id": id})
        db.execute("UPDATE kaynak_alim SET durum = ?, is_id = ?, hata = NULL WHERE id = ?", (tur, is_id, id))
        return is_id

    def _alima_ekle(self, db, *, ad, proje_id, ozet=None, url=None, metin=None):
        if proje_id is not None:
            proje_bul(db, proje_id)
        satir = db.execute("SELECT * FROM kaynak_alim WHERE sha256 = ? OR url = ?", (ozet, url)).fetchone()
        if satir is None:
            id = db.execute("""
                INSERT INTO kaynak_alim (ad, sha256, url, metin, durum)
                VALUES (?, ?, ?, ?, 'donustur')
            """, (ad, ozet, url, metin)).lastrowid
            self._yeni_adim(db, id, "donustur")
        else:
            id = satir["id"]
        if proje_id is not None:
            db.execute("INSERT OR IGNORE INTO kaynak_alim_proje VALUES (?, ?)", (id, proje_id))
            if satir and satir["citekey"]:
                kaynak = self._kaynak(db, satir["citekey"])
                if kaynak["durum"] != "kaydet":
                    self._projeyi_bagla(db, kaynak, proje_id)
        return id, satir is not None

    def _projeyi_bagla(self, db, kaynak, proje_id):
        kart, govde = self._kart(kaynak["citekey"])
        if proje_id not in kart.get("alanlar", []):
            kart["alanlar"] = sorted(set(kart.get("alanlar", [])) | {proje_id})
            self._kart_kaydet(db, kaynak["citekey"], kart, govde, yazar="sistem")

    def _kart(self, citekey):
        yol = self.vault.yol(f"kaynaklar/{citekey}/kaynak.md")
        try:
            return ayir(oku(yol))
        except FileNotFoundError as hata:
            raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.") from hata

    def _olmayan_kaynak(self, citekey):
        if not CITEKEY.fullmatch(citekey):
            raise Hata(404, "kaynak_bulunamadi", "Kaynak bulunamadı.")

    def _kart_kaydet(self, db, citekey, kart, govde, yazar, mesaj="Kaynak künyesi güncellendi"):
        yol = f"kaynaklar/{citekey}/kaynak.md"
        kunye = json_yaz(kart)
        vault_yaz(self.vault, yol, markdown(kart, govde))
        self.vault._commit(mesaj, yazar, (yol,))
        db.execute("UPDATE kaynak SET tur = ?, kunye = ? WHERE citekey = ?",
                   (kart["tur"], kunye, citekey))
        db.execute("UPDATE kaynak_fts SET alanlar = ? WHERE citekey = ?",
                   (json_yaz(kart.get("alanlar", [])), citekey))

    def yukle(self, dosyalar, proje_id):
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            alimlar = []
            for dosya in dosyalar:
                self.dosyalar.kaydet(db, dosya)
                alimlar.append(self._alima_ekle(db, ad=dosya[3], ozet=dosya[0], proje_id=proje_id))
        return [self.alim_gorunumu(id, mukerrer=mukerrer) for id, mukerrer in alimlar]

    def url_dogrula(self, url):
        # API konteynerinin dış DNS'e erişimi yoktur. Ad çözülebiliyorsa adresler burada denetlenir;
        # çözülemiyorsa bağlantı kabul edilir ve asıl denetimi bağlantıyı indiren worker yapar
        # (Ag.iste -> genel_adres). Doğrudan yazılmış yerel adresler her durumda reddedilir.
        _, host = adres(url)
        try:
            ip_kontrol(ipaddress.ip_address(host.strip("[]")))
            return
        except ValueError:
            pass
        if host == "localhost" or host.endswith((".localhost", ".local", ".internal")) or "." not in host:
            raise Hata(400, "yerel_adres", "Bu ağ adresine erişilemez.")
        try:
            genel_adres(url, monotonic() + min(self.ayarlar.kaynak_ag_saniye, 5))
        except (OSError, TimeoutError):
            return

    def baglanti(self, url, proje_id):
        self.url_dogrula(url)
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            id, mukerrer = self._alima_ekle(db, ad=url, url=url, proje_id=proje_id)
        return self.alim_gorunumu(id, mukerrer=mukerrer)

    def alim_gorunumu(self, id, *, mukerrer=None):
        with self.vt.baglan() as db:
            satir = self._alim(db, id)
            is_id, durum = satir["is_id"], satir["durum"]
            if satir["citekey"]:
                kaynak = self._kaynak(db, satir["citekey"])
                if mukerrer is None:
                    mukerrer = kaynak["alim_id"] != id
                if durum != "hata" and not (durum == "kaydet" and kaynak["durum"] != "kaydet"):
                    durum, is_id = kaynak["durum"], kaynak["is_id"]
        is_ = self.kuyruk.getir(is_id) if is_id else None
        if is_ and is_["durum"] == "hata" and durum != "hazir":
            durum = "hata"
        return {"alim_id": id, "citekey": satir["citekey"], "durum": durum, "mukerrer": bool(mukerrer),
                "is_id": is_id, "is": is_, "hata": satir["hata"]}

    def etkin_alimlar(self):
        """Henüz bitmemiş alımlar: ekran değişse de yükleme durumu yeniden gösterilebilsin."""
        with self.vt.baglan() as db:
            satirlar = db.execute("""
                SELECT a.id, a.ad FROM kaynak_alim a
                LEFT JOIN kaynak k ON k.citekey = a.citekey
                JOIN is_kuyrugu i ON i.id = CASE
                    WHEN k.citekey IS NOT NULL AND a.durum != 'hata' AND k.durum != 'kaydet'
                    THEN k.is_id ELSE a.is_id END
                WHERE a.durum NOT IN ('hazir', 'hata') AND i.durum IN ('bekliyor', 'calisiyor')
                ORDER BY a.id DESC LIMIT 50
            """).fetchall()
        sonuc = []
        for satir in satirlar:
            gorunum = self.alim_gorunumu(satir["id"])
            if gorunum["durum"] not in ("hazir", "hata"):
                sonuc.append({**gorunum, "ad": satir["ad"]})
        return sonuc

    def _gecici_yol(self, id):
        dizin = self.ayarlar.veri_dizini / "kaynak-calisma"
        dizin.mkdir(mode=0o700, exist_ok=True)
        yol = dizin / f"{int(id)}.md"
        if dizin.is_symlink() or yol.is_symlink():
            raise Hata(400, "gecersiz_yol", "Dosya yolu bir bağlantı içeriyor.")
        return yol

    def _dosyayi_donustur(self, ozet, bicim, ilerleme):
        """Görsel ve taranmış PDF sayfaları modele okutulur; okunan sayfalar önbellekte tutulur."""
        ayar = self.ayarlar
        yol = self.dosyalar.yol(ozet)
        if gorsel_mu(bicim):
            return gorselleri_oku(ayar, self.vt, self.vault, yol, ayar.kaynak_sayfa_siniri, ilerleme, ozet)
        okuyucu = SayfaOkuyucu(ayar, self.vt, self.vault, ozet) if bicim in OKUYUCULU_BICIMLER else None
        return dosya_donustur(yol, bicim, ayar.kaynak_sayfa_siniri, ilerleme, ayar.kaynak_ag_bayt, okuyucu)

    def _okuma_onbellegini_sil(self, ozet):
        if ozet:
            SayfaOkuyucu(self.ayarlar, self.vt, self.vault, ozet).temizle()

    def _donusum(self, alim, ilerleme):
        ayar = self.ayarlar
        if alim["sha256"]:
            return self._dosyayi_donustur(alim["sha256"], alim["bicim"], ilerleme)
        if not alim["url"]:
            return Belge([(None, alim["metin"])])
        ilerleme(20, "Bağlantı okunuyor")
        if youtube_mu(alim["url"]):
            return youtube_donustur(alim["url"], ayar.kaynak_ag_bayt, ayar.kaynak_ag_saniye,
                                   ayar.kaynak_sayfa_siniri,
                                   ayar.youtube_transkript_anahtari.get_secret_value())
        yanit = Ag(ayar.kaynak_ag_bayt, ayar.kaynak_ag_saniye).iste(alim["url"])
        if yanit.durum != 200 or yanit.basliklar.get_content_type() not in {"text/html", "application/xhtml+xml"}:
            raise Hata(422, "web_okunamadi", "Bağlantı okunabilir bir web sayfası döndürmedi.")
        return html_donustur(yanit.govde, yanit.basliklar.get_content_charset())

    def donustur(self, id, ilerleme):
        with self.vt.baglan() as db:
            alim = self._alim(db, id)
        if alim["durum"] != "donustur":
            return
        ilerleme(2, "Belge okumaya hazırlanıyor")
        try:
            belge = self._donusum(alim, ilerleme)
            govde = belge.govde()
        except Hata as hata:
            with self.vt.baglan(yaz=True) as db:
                db.execute("""
                    UPDATE kaynak_alim SET durum = ?, hata = ?
                    WHERE id = ? AND durum = 'donustur'
                """, ("donustur" if hata.durum >= 500 else "hata", hata.mesaj, id))
            if hata.durum >= 500:
                raise
            ilerleme(100, hata.mesaj)
            return
        except (OSError, http.client.HTTPException):
            ilerleme(10, "Belge veya bağlantı okunamadı")
            raise
        ilerleme(98, "Çıkarılan metin kaydediliyor")
        with self.vt.baglan(yaz=True) as db:
            if self._alim(db, id)["durum"] != "donustur":
                return
            yol = self._gecici_yol(id)
            atomik_yaz(yol, markdown({
                "uretim": belge.uretim, "baslik": belge.baslik,
                **({"gorseller_okundu": True} if belge.gorseller_okundu else {}),
                # PDF dönüştürücü boş sayfalar dahil her fiziksel sayfaya tek işaret yazar.
                "pdf_sirasi_biliniyor": alim["bicim"] == "pdf",
            }, govde), yol.parent)
            self._yeni_adim(db, id, "kunye")
        self._okuma_onbellegini_sil(alim["sha256"])

    def _kunye_bul(self, alim, baslik, govde):
        ilk = "\n".join(metin[:16_000] for _, metin in bolumler(govde)[:5])
        doi = ilk_doi_cikar(ilk) or ilk_doi_cikar(alim["url"] or "")
        isbn = ilk_isbn_cikar(ilk)
        bulundu = (
            (crossref_doi_sorgula(doi, istemci=self.kunye_ag) if doi else None)
            or (openlibrary_isbn_sorgula(isbn, istemci=self.kunye_ag) if isbn else None)
            or (googlebooks_isbn_sorgula(isbn, istemci=self.kunye_ag) if isbn else None)
        )
        if bulundu and bulundu.baslik:
            return bulundu, False
        csl = {alan: deger for alan, deger in (("DOI", doi), ("ISBN", isbn), ("URL", alim["url"]))
               if deger}
        if alim["bicim"]:
            tur = BICIMLER[alim["bicim"]][3]
        elif alim["url"]:
            tur = "video" if youtube_mu(alim["url"]) else "web"
        else:
            tur = "ders-notu"
        ad = alim["ad"] if alim["url"] else Path(alim["ad"]).stem
        return Kunye(baslik=(baslik or ad or "Kaynak")[:500], tur=tur, csl=csl), True

    def _mevcutlar(self, db):
        kayitlar = {satir["citekey"]: satir
                    for satir in db.execute("SELECT citekey, durum, kunye FROM kaynak")}
        veriler = {citekey: json.loads(satir["kunye"]) for citekey, satir in kayitlar.items()
                   if satir["durum"] == "kaydet"}
        kok = self.vault.yol("kaynaklar")
        adlar = set(kayitlar)
        if kok.is_dir():
            for yol in kok.iterdir():
                adlar.add(yol.name)
                if yol.name in veriler or not CITEKEY.fullmatch(yol.name) or yol.is_symlink():
                    continue
                try:
                    veriler[yol.name] = self._kart(yol.name)[0]
                except (Hata, ValueError, yaml.YAMLError, RecursionError):
                    kaydet(logging.WARNING, "kaynak_kunyesi_okunamadi")
        # Silinen bir kaynağın atıfları daha sonra yüklenen başka bir kaynağı açmamalı.
        silinenler = self.vault._git(
            self.vault.dizin, "log", "--no-renames", "--diff-filter=D", "--format=", "--name-only",
            "-z", "--", "kaynaklar",
        ).stdout.decode(errors="replace").split("\0")
        for yol in silinenler:
            if eslesme := re.fullmatch(r"kaynaklar/([^/]+)/kaynak\.md", yol.strip()):
                if CITEKEY.fullmatch(eslesme[1]):
                    adlar.add(eslesme[1])
        mevcut = []
        for citekey, kart in veriler.items():
            csl = kart.get("csl") or {}
            if isinstance(csl, dict) and isinstance(kart.get("baslik"), str) and kart.get("tur"):
                mevcut.append(MevcutKaynak(citekey, kart["baslik"], tuple(kart.get("yazarlar") or ()),
                                            kart.get("yil"), csl.get("DOI"), csl.get("ISBN")))
        return adlar, veriler, mevcut

    def kunye(self, id, ilerleme):
        with self.vt.baglan() as db:
            alim = self._alim(db, id)
        if alim["durum"] != "kunye":
            return
        ilerleme(20, "Künye aranıyor")
        ust, govde = ayir(oku(self._gecici_yol(id)))
        kunye, eksik = self._kunye_bul(alim, ust.get("baslik"), govde)
        ilerleme(80, "Kütüphanedeki kaynaklar karşılaştırılıyor")
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            alim = self._alim(db, id)
            if alim["durum"] != "kunye":
                return
            adlar, veriler, mevcut = self._mevcutlar(db)
            mukerrer = mukerrer_kontrol(kunye, mevcut)
            if mukerrer.durum == "kesin":
                citekey = mukerrer.citekey
                kart = veriler[citekey]
                db.execute("""
                    INSERT OR IGNORE INTO kaynak (citekey, tur, durum, kunye)
                    VALUES (?, ?, 'hazir', ?)
                """, (citekey, kart["tur"], json_yaz(kart)))
                db.execute("UPDATE kaynak_alim SET citekey = ? WHERE id = ?", (citekey, id))
                self._yeni_adim(db, id, "kaydet")
                return

            citekey = citekey_uret(kunye, adlar)
            if not CITEKEY.fullmatch(citekey):
                raise Hata(422, "gecersiz_kunye", "Kaynak künyesindeki ad çok uzun.")
            orijinal = "orijinal" + BICIMLER[alim["bicim"]][0] if alim["bicim"] else None
            kart = frontmatter_olustur(kunye, citekey, dosya=orijinal)
            kart["birincil"] = None
            kart["kunye_eksik"] = eksik
            if alim["url"]:
                kart["url"] = alim["url"]
            if mukerrer.durum == "olasi":
                kart["olasi_mukerrer"] = mukerrer.citekey
            db.execute("""
                INSERT INTO kaynak (citekey, alim_id, sha256, tur, durum, kunye)
                VALUES (?, ?, ?, ?, 'kaydet', ?)
            """, (citekey, id, alim["sha256"], kart["tur"], json_yaz(kart)))
            db.execute("UPDATE kaynak_alim SET citekey = ? WHERE id = ?", (citekey, id))
            is_id = self._yeni_adim(db, id, "kaydet")
            db.execute("UPDATE kaynak SET is_id = ? WHERE citekey = ?", (is_id, citekey))

    def kaydet(self, id, ilerleme):
        ilerleme(15, "Kaynak çalışma kasasına yazılıyor")
        with self.vault.kilit():
            with self.vt.baglan() as db:
                alim = self._alim(db, id)
                if alim["durum"] != "kaydet":
                    self._gecici_yol(id).unlink(missing_ok=True)
                    return
                citekey = alim["citekey"]
                kaynak = self._kaynak(db, citekey)
                alanlar = [satir[0] for satir in db.execute("""
                    SELECT DISTINCT p.proje_id FROM kaynak_alim_proje p
                    JOIN kaynak_alim a ON a.id = p.alim_id
                    WHERE a.citekey = ? AND a.durum = 'kaydet'
                """, (citekey,))]
            if kaynak["durum"] != "kaydet":
                kart, govde = self._kart(citekey)
                kart["alanlar"] = sorted(set(kart.get("alanlar", [])) | set(alanlar))
                with self.vt.baglan(yaz=True) as db:
                    self._kart_kaydet(db, citekey, kart, govde, yazar="sistem")
                    db.execute("UPDATE kaynak_alim SET durum = ? WHERE id = ?", (kaynak["durum"], id))
            else:
                kart, ust, govde = self._vault_kaynagi_olustur(kaynak, alanlar, ilerleme)
                with self.vt.baglan(yaz=True) as db:
                    yol = self.vault.yol(f"kaynaklar/{citekey}/metin.md")
                    self.indeks.sayfalari_yaz(
                        db, citekey, ust["uretim"], "\n" + govde, yol.stat().st_mtime_ns,
                        pdf=kaynak["bicim"] == "pdf",
                        pdf_sirasi_biliniyor=ust.get("pdf_sirasi_biliniyor", False),
                    )
                    is_id = self._yeni_adim(db, kaynak["alim_id"], "indeksle")
                    db.execute("UPDATE kaynak SET durum = 'indeksle', is_id = ?, kunye = ? WHERE citekey = ?",
                               (is_id, json_yaz(kart), citekey))
                    db.execute("UPDATE kaynak_alim SET durum = 'indeksle' WHERE citekey = ?", (citekey,))
        self._gecici_yol(id).unlink(missing_ok=True)
        if kaynak["alim_id"] and kaynak["alim_id"] != id:
            self._gecici_yol(kaynak["alim_id"]).unlink(missing_ok=True)

    def _vault_kaynagi_olustur(self, kaynak, alanlar, ilerleme):
        citekey = kaynak["citekey"]
        kok = f"kaynaklar/{citekey}"
        kart = json.loads(kaynak["kunye"])
        kart["alanlar"] = sorted(alanlar)
        ust, govde = ayir(oku(self._gecici_yol(kaynak["alim_id"])))
        kaynak_yolu, metin_yolu = f"{kok}/kaynak.md", f"{kok}/metin.md"
        vault_yaz(self.vault, kaynak_yolu, markdown(kart, BOS_KAYNAK))
        vault_yaz(self.vault, metin_yolu, markdown({
            "id": f"{citekey}-metin", "tip": "kaynak-metin", "kaynak": citekey,
            "uretim": ust["uretim"], "guvenilmez": True,
            **({"gorseller_okundu": True} if ust.get("gorseller_okundu") else {}),
        }, "\n" + govde))
        ilerleme(85, "Kaynak değişikliği kaydediliyor")
        self.vault._commit("Kaynak eklendi", "sistem", (kaynak_yolu, metin_yolu))
        return kart, ust, govde

    def indeksle(self, id, ilerleme):
        ilerleme(15, "Kaynak arama dizinine ekleniyor")
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            alim = self._alim(db, id)
            if alim["durum"] != "indeksle":
                return
            citekey = alim["citekey"]
            kaynak = self._kaynak(db, citekey)
            if kaynak["durum"] != "indeksle":
                return
            kok = f"kaynaklar/{citekey}"
            self.indeks.indeksle_dosya(f"{kok}/metin.md", db=db)
            self._isleme_kuyruga_al(db, citekey)
            db.execute("UPDATE kaynak SET durum = 'hazir' WHERE citekey = ?", (citekey,))
            db.execute("UPDATE kaynak_alim SET durum = 'hazir' WHERE citekey = ?", (citekey,))

    @staticmethod
    def _isleme_kuyruga_al(db, citekey, *, yeniden_okuma=False, yeniden_isleme=False):
        kok = f"kaynaklar/{citekey}"
        yuk = {"citekey": citekey, "kaynak_yolu": f"{kok}/kaynak.md", "metin_yolu": f"{kok}/metin.md"}
        if yeniden_okuma:
            yuk["yeniden_okuma"] = True
        if yeniden_isleme:
            yuk["yeniden_isleme"] = True
        is_id = is_ekle(db, "ajan_kaynak_isle", yuk)
        db.execute("UPDATE kaynak SET is_id = ? WHERE citekey = ?", (is_id, citekey))
        return is_id

    def yeniden_okunacak_kaynaklar(self):
        """Eski hatla okunmuş hazır kaynaklar: OCR'lı görsel/PDF'ler, resimleri okunmamış PPTX/DOCX/EPUB'lar."""
        bicimler = sorted(GORSEL_BICIMLERI | OKUYUCULU_BICIMLER)
        with self.vt.baglan() as db:
            adaylar = [(satir["citekey"], satir["bicim"]) for satir in db.execute("""
                SELECT k.citekey, d.bicim FROM kaynak k JOIN kaynak_dosya d ON d.sha256 = k.sha256
                WHERE k.durum = 'hazir' AND d.bicim IN ({})
                  AND NOT EXISTS (
                    SELECT 1 FROM is_kuyrugu i WHERE i.tur = 'kaynak_yeniden_oku'
                      AND i.durum IN ('bekliyor', 'calisiyor')
                      AND json_extract(i.yuk, '$.citekey') = k.citekey)
                ORDER BY k.citekey
            """.format(",".join("?" * len(bicimler))), bicimler)]
        sonuc = []
        for citekey, bicim in adaylar:
            try:
                ust, _ = self._metin_oku(self.vault.yol(f"kaynaklar/{citekey}/metin.md"))
            except Hata:
                continue
            if _yeniden_okunmali(bicim, ust):
                sonuc.append(citekey)
        return sonuc

    def ocrli_kaynaklari_yeniden_oku(self):
        citekeyler = self.yeniden_okunacak_kaynaklar()
        with self.vt.baglan(yaz=True) as db:
            for citekey in citekeyler:
                is_ekle(db, "kaynak_yeniden_oku", {"citekey": citekey})
        return citekeyler

    def _bekleyen_is_var(self, db, tur, citekey):
        return db.execute("""
            SELECT 1 FROM is_kuyrugu WHERE tur = ? AND durum IN ('bekliyor', 'calisiyor')
              AND json_extract(yuk, '$.citekey') = ?
        """, (tur, citekey)).fetchone() is not None

    def kaynaklari_zorla_yeniden_oku(self, citekeyler):
        """Önceki okumadan bağımsız olarak kaynakları modele baştan okutur (ör. daha yüksek düşünme düzeyiyle)."""
        alinan = []
        with self.vt.baglan(yaz=True) as db:
            for citekey in citekeyler:
                try:
                    kaynak = self._kaynak(db, citekey)
                except Hata:
                    continue
                if (kaynak["durum"] != "hazir" or not kaynak["sha256"]
                        or not (gorsel_mu(kaynak["bicim"]) or kaynak["bicim"] in OKUYUCULU_BICIMLER)
                        or self._bekleyen_is_var(db, "kaynak_yeniden_oku", citekey)):
                    continue
                # Önceki okumanın saklanan sayfaları kullanılmasın; iş içinde silinmez ki kesintide ilerleme korunsun.
                self._okuma_onbellegini_sil(kaynak["sha256"])
                is_ekle(db, "kaynak_yeniden_oku", {"citekey": citekey, "zorla": True})
                alinan.append(citekey)
        return alinan

    def kaynaklari_yeniden_isle(self, citekeyler):
        """Metni değiştirmeden kaynak işlemeyi (künye, özet, wiki) baştan yaptırır."""
        alinan = []
        with self.vt.baglan(yaz=True) as db:
            for citekey in citekeyler:
                try:
                    hazir = self._kaynak(db, citekey)["durum"] == "hazir"
                except Hata:
                    continue
                if not hazir or self._bekleyen_is_var(db, "ajan_kaynak_isle", citekey):
                    continue
                self._isleme_kuyruga_al(db, citekey, yeniden_isleme=True)
                alinan.append(citekey)
        return alinan

    def kaynagi_yeniden_oku(self, citekey, ilerleme, zorla=False):
        """OCR ile okunmuş kaynağı modele yeniden okutur, metni değiştirir ve yeniden işlemeye alır.

        PDF'de metin katmanı sağlam sayfalar aynen kalır; yalnızca taranmış sayfalar modele okutulur.
        """
        self._olmayan_kaynak(citekey)
        metin_yolu = f"kaynaklar/{citekey}/metin.md"
        with self.vt.baglan() as db:
            kaynak = self._kaynak(db, citekey)
            if (kaynak["durum"] != "hazir" or not kaynak["sha256"]
                    or not (gorsel_mu(kaynak["bicim"]) or kaynak["bicim"] in OKUYUCULU_BICIMLER)):
                return
            isler_ = db.execute("""
                SELECT durum, json_extract(yuk, '$.yeniden_okuma') AS yeniden FROM is_kuyrugu
                WHERE tur = 'ajan_kaynak_isle' AND json_extract(yuk, '$.citekey') = ?
            """, (citekey,)).fetchall()
        if not zorla and any(is_["yeniden"] for is_ in isler_):
            return  # Bu kaynak için yeniden okuma zaten tamamlanıp işlemeye alınmış.
        if any(is_["durum"] in {"bekliyor", "calisiyor"} for is_ in isler_):
            # Süren bir kaynak işleme bitmeden metni değiştirme.
            raise IsErtelendi(simdi() + 600)
        ust, _ = self._metin_oku(self.vault.yol(metin_yolu))
        if zorla or _yeniden_okunmali(kaynak["bicim"], ust):
            belge = self._dosyayi_donustur(kaynak["sha256"], kaynak["bicim"], ilerleme)
            if kaynak["bicim"] in GORSELLI_BELGELER and not belge.gorseller_okundu:
                # Slayt görüntüsü çıkarılamadı: eski metne dokunma, iş kuyruğu sonra yeniden denesin.
                raise Hata(503, "gorsel_okunamadi", "Belgenin görselleri okunamadı.")
            if not zorla and kaynak["bicim"] in GORSELLI_BELGELER and belge.uretim != "ajan":
                # Belgede okunacak resim çıkmadı: metin aynı kalır, yalnızca işaret konur; ajana gerek yok.
                with self.vault.kilit():
                    ust, govde_eski = self._metin_oku(self.vault.yol(metin_yolu))
                    vault_yaz(self.vault, metin_yolu, markdown(dict(ust, gorseller_okundu=True), "\n" + govde_eski))
                    self.vault._commit(f"Kaynak görselleri denetlendi [{citekey}]", "sistem", (metin_yolu,))
                self._okuma_onbellegini_sil(kaynak["sha256"])
                return
            govde = belge.govde()
            ilerleme(96, "Yeni okuma kaydediliyor")
            with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
                ust, _ = self._metin_oku(self.vault.yol(metin_yolu))
                yeni_ust = dict(ust, uretim=belge.uretim)
                if belge.gorseller_okundu:
                    yeni_ust["gorseller_okundu"] = True
                vault_yaz(self.vault, metin_yolu, markdown(yeni_ust, "\n" + govde))
                self.vault._commit(f"Kaynak metni modelle yeniden okundu [{citekey}]", "sistem", (metin_yolu,))
                self.indeks.indeksle_dosya(metin_yolu, db=db)
            self._okuma_onbellegini_sil(kaynak["sha256"])
        self._sayfa_indeksini_hazirla(citekey)
        with self.vt.baglan(yaz=True) as db:
            if self._kaynak(db, citekey)["durum"] == "hazir":
                self._isleme_kuyruga_al(db, citekey, yeniden_okuma=True)

    def isle(self, citekey):
        self._olmayan_kaynak(citekey)
        with self.vt.baglan(yaz=True) as db:
            kaynak = self._kaynak(db, citekey)
            if kaynak["durum"] != "hazir":
                raise Hata(409, "kaynak_bekliyor", "Kaynak henüz işlenmeye hazır değil.")
            if db.execute("""
                SELECT 1 FROM is_kuyrugu
                WHERE tur = 'ajan_kaynak_isle' AND durum IN ('bekliyor', 'calisiyor')
                  AND json_extract(yuk, '$.citekey') = ?
            """, (citekey,)).fetchone() is not None:
                raise Hata(409, "kaynak_isleniyor", "Bu kaynak için zaten bir iş var.")
            self._kart(citekey)
            return {"is_id": self._isleme_kuyruga_al(db, citekey)}

    def yakala(self, dosya, url, metin, proje_id):
        if url:
            self.url_dogrula(url)
        zaman = datetime.now(ZoneInfo("Europe/Istanbul"))
        id = "yakalama-" + zaman.strftime("%Y-%m-%d-%H%M") + "-" + uuid4().hex[:12]
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            if proje_id is not None:
                proje_bul(db, proje_id)
            if dosya:
                self.dosyalar.kaydet(db, dosya)
            is_id = is_ekle(db, "gelen_kutusu_kaydet", {"id": id})
            db.execute("""
                INSERT INTO gelen_kutusu (id, sha256, ad, url, metin, proje_id, yakalandi, is_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (id, dosya[0] if dosya else None, dosya[3] if dosya else None, url, metin,
                  proje_id, zaman.isoformat(timespec="minutes"), is_id))
        self.yakalama_yaz(id)
        return {"id": id, "durum": "bekliyor", "is_id": is_id}

    def _yakalama(self, db, id, *, silinmis_olabilir=False):
        hata = Hata(404, "yakalama_bulunamadi", "Gelen kutusu kaydı bulunamadı.")
        if not YAKALAMA.fullmatch(id):
            raise hata
        satir = db.execute("""
            SELECT g.*, d.bicim FROM gelen_kutusu g
            LEFT JOIN kaynak_dosya d ON d.sha256 = g.sha256 WHERE g.id = ?
        """, (id,)).fetchone()
        if satir is None and not silinmis_olabilir:
            raise hata
        return satir

    def yakalama_yaz(self, id):
        with self.vault.kilit(), self.vt.baglan() as db:
            satir = self._yakalama(db, id, silinmis_olabilir=True)
            if satir is None or satir["alim_id"] is not None:
                return
            yol = f"gelen-kutusu/{id}.md"
            if not self.vault.yol(yol).exists():
                bicim = satir["bicim"]
                tur = ("pdf" if bicim == "pdf" else BICIMLER[bicim][2]) if bicim else (
                    "link" if satir["url"] else "metin"
                )
                kart = {"id": id, "tip": "yakalama", "yakalama_turu": tur, "yakalandi": satir["yakalandi"],
                        "guvenilmez": True, "durum": "bekliyor"}
                for anahtar, deger in (("url", satir["url"]), ("alan", satir["proje_id"]),
                                      ("dosya_adi", satir["ad"])):
                    if deger:
                        kart[anahtar] = deger
                vault_yaz(self.vault, yol, markdown(kart, "\n" + (satir["metin"] or "") + "\n"))
            self.vault._commit("Gelen kutusuna yakalama eklendi", "sistem", (yol,))

    def yakalamayi_donustur(self, id, proje_id=None, *, proje_belirtildi=False):
        self.yakalama_yaz(id)
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            satir = self._yakalama(db, id)
            alim_id = satir["alim_id"]
            if alim_id is None:
                hedef_proje = proje_id if proje_belirtildi else (
                    proje_id if proje_id is not None else satir["proje_id"]
                )
                if hedef_proje is not None:
                    proje_bul(db, hedef_proje)
                yol = f"gelen-kutusu/{id}.md"
                kart, govde = ayir(oku(self.vault.yol(yol)))
                if kart["durum"] == "reddedildi":
                    raise Hata(409, "yakalama_reddedildi", "Bu gelen kutusu kaydı reddedilmiş.")
                url = satir["url"] if not satir["sha256"] else None
                alim_id, _ = self._alima_ekle(
                    db, ad=satir["ad"] or url or "Paylaşılan metin", ozet=satir["sha256"], url=url,
                    metin=satir["metin"] if not satir["sha256"] and not url else None,
                    proje_id=hedef_proje,
                )
                if proje_belirtildi or hedef_proje != satir["proje_id"]:
                    if hedef_proje is None:
                        kart.pop("alan", None)
                        db.execute("UPDATE gelen_kutusu SET proje_id = NULL WHERE id = ?", (id,))
                    else:
                        kart["alan"] = hedef_proje
                        db.execute("UPDATE gelen_kutusu SET proje_id = ? WHERE id = ?",
                                   (hedef_proje, id))
                kart["durum"] = "islendi"
                vault_yaz(self.vault, yol, markdown(kart, govde))
                self.vault._commit("Gelen kutusu kaynağa aktarıldı", "sistem", (yol,))
                db.execute("UPDATE gelen_kutusu SET alim_id = ? WHERE id = ?", (alim_id, id))
        return self.alim_gorunumu(alim_id)

    def _gorunum(self, satir):
        if satir["durum"] == "kaydet":
            kart, govde = json.loads(satir["kunye"]), ""
        else:
            kart, govde = self._kart(satir["citekey"])
        is_ = self.kuyruk.getir(satir["is_id"]) if satir["is_id"] else None
        return {"citekey": satir["citekey"], "durum": satir["durum"], "tur": kart["tur"],
                "kunye": kart, "isleme": kart.get("isleme"), "alanlar": kart.get("alanlar", []),
                "icindekiler": icindekiler_ayristir(govde), "is": is_}

    def getir(self, citekey):
        self._olmayan_kaynak(citekey)
        with self.vt.baglan() as db:
            return self._gorunum(self._kaynak(db, citekey))

    def liste(self, tur, proje_id, q):
        with self.vt.baglan() as db:
            kayitlar = db.execute("SELECT * FROM kaynak WHERE durum != 'kaydet' ORDER BY rowid DESC").fetchall()
        aranan = arama_bicimi(q or "")
        sonuc = []
        for kayit in kayitlar:
            try:
                kaynak = self._gorunum(kayit)
            except Hata as hata:
                if hata.durum == 404:
                    continue
                raise
            kart = kaynak["kunye"]
            if ((tur and kaynak["tur"] != tur) or (proje_id and proje_id not in kaynak["alanlar"])
                    or (aranan and aranan not in arama_bicimi(" ".join([
                        kaynak["citekey"], kart.get("baslik") or "", *(kart.get("yazarlar") or []),
                    ])))):
                continue
            sonuc.append(kaynak)
        return sonuc

    def atif_sayisi(self, citekey):
        self._olmayan_kaynak(citekey)
        with self.vt.baglan() as db:
            self._kaynak(db, citekey)
        sayi = 0
        for kok in DIZIN_KOKLERI:
            for dosya in self.vault.yol(kok).rglob("*.md"):
                try:
                    yol = self.vault.yol(dosya.relative_to(self.vault.dizin).as_posix())
                    if yol.is_file() and citekey in atiflar(oku(yol)):
                        sayi += 1
                except (Hata, OSError, UnicodeError):
                    continue
        return sayi

    @staticmethod
    def _silme_icin_isleri_kontrol_et(db, kaynak, *, bekleyenleri_iptal_et=False):
        citekey = kaynak["citekey"]
        isler = db.execute("""
            SELECT id, durum FROM is_kuyrugu i WHERE durum IN ('bekliyor', 'calisiyor') AND (
                json_extract(i.yuk, '$.citekey') = ? OR i.id = ? OR EXISTS (
                    SELECT 1 FROM kaynak_alim a WHERE (a.citekey = ? OR a.id = ?) AND
                    (a.is_id = i.id OR json_extract(i.yuk, '$.alim_id') = a.id)
                )
            )
        """, (citekey, kaynak["is_id"], citekey, kaynak["alim_id"])).fetchall()
        if any(is_["durum"] == "calisiyor" for is_ in isler):
            raise Hata(409, "kaynak_isleniyor", "İşlem sürerken kaynak silinemez. Bitince tekrar dene.")
        if bekleyenleri_iptal_et:
            zaman = simdi()
            db.executemany("""
                UPDATE is_kuyrugu SET durum = 'hata', sonraki_deneme = NULL, bitti = ?, guncellendi = ?,
                    hata_mesaji = 'Kaynak silindi.'
                WHERE id = ?
            """, [(zaman, zaman, is_["id"]) for is_ in isler])

    def sil(self, citekey):
        self._olmayan_kaynak(citekey)
        with self.vt.baglan() as db:
            self._silme_icin_isleri_kontrol_et(db, self._kaynak(db, citekey))
        with (self.vault.kilit(), silme_dosyalari(self.vault, f"Kaynak silindi ({citekey})") as dosyalar,
              self.vt.baglan(yaz=True) as db):
            kaynak = self._kaynak(db, citekey)
            self._silme_icin_isleri_kontrol_et(db, kaynak, bekleyenleri_iptal_et=True)
            alimlar = db.execute("""
                SELECT id, sha256 FROM kaynak_alim WHERE citekey = ? OR id = ?
            """, (citekey, kaynak["alim_id"])).fetchall()
            degistir, tasi, kaydet = dosyalar
            db.execute("UPDATE degisiklik_karti SET kaynak = NULL WHERE kaynak = ?", (citekey,))
            db.execute("UPDATE kaynak SET alim_id = NULL WHERE citekey = ?", (citekey,))
            ozetler = {kaynak["sha256"]}
            for alim in alimlar:
                db.execute("UPDATE gelen_kutusu SET alim_id = NULL WHERE alim_id = ?", (alim["id"],))
                db.execute("DELETE FROM kaynak_alim_proje WHERE alim_id = ?", (alim["id"],))
                db.execute("DELETE FROM kaynak_alim WHERE id = ?", (alim["id"],))
                tasi(self._gecici_yol(alim["id"]))
                ozetler.add(alim["sha256"])
            kaynak_indeksini_sil(db, citekey)
            db.execute("DELETE FROM okuma_konumu WHERE citekey = ?", (citekey,))
            db.execute("DELETE FROM kaynak WHERE citekey = ?", (citekey,))
            for ozet in ozetler - {None}:
                self.dosyalar.bosta_sil(db, ozet, tasi)
            degistir(f"kaynaklar/{citekey}")
            kaydet()

    def guncelle(self, citekey, degisiklik):
        self._olmayan_kaynak(citekey)
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            satir = self._kaynak(db, citekey)
            if satir["durum"] == "kaydet":
                raise Hata(409, "kaynak_bekliyor", "Kaynak çalışma kasasına yazılmayı bekliyor.")
            if "alanlar" in degisiklik:
                alanlar = sorted(set(degisiklik["alanlar"]))
                for proje_id in alanlar:
                    proje_bul(db, proje_id)
                degisiklik["alanlar"] = alanlar
            kart, govde = self._kart(citekey)
            kart.update(degisiklik)
            self._kart_kaydet(db, citekey, kart, govde, yazar="kullanici")
        return self.getir(citekey)

    def _katkilar(self, db, citekey):
        satirlar = db.execute("""
            SELECT s.id, s.baslik, s.yol FROM wiki_sayfa s
            WHERE EXISTS (SELECT 1 FROM json_each(s.citekeyler) WHERE value = ?)
            ORDER BY s.sira, s.id
        """, (citekey,)).fetchall()
        return [{"id": s["id"], "baslik": s["baslik"], "yol": s["yol"]} for s in satirlar]

    def bilgi(self, citekey):
        self._olmayan_kaynak(citekey)
        with self.vt.baglan() as db:
            satir = self._kaynak(db, citekey)
            govde = "" if satir["durum"] == "kaydet" else self._kart(citekey)[1]
            ozet, notlar = kart_bilgisi_ayristir(govde)
            return {"ozet": ozet, "notlar": notlar, "katkilar": self._katkilar(db, citekey)}

    def notlari_guncelle(self, citekey, notlar, onceki):
        self._olmayan_kaynak(citekey)
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            satir = self._kaynak(db, citekey)
            if satir["durum"] == "kaydet":
                raise Hata(409, "kaynak_bekliyor", "Kaynak çalışma kasasına yazılmayı bekliyor.")
            kart, govde = self._kart(citekey)
            yeni_govde = kart_notlari_guncelle(govde, notlar, onceki)
            if yeni_govde != govde:
                self._kart_kaydet(db, citekey, kart, yeni_govde, yazar="kullanici",
                                  mesaj="Kaynak notları güncellendi")
            ozet, guncel_notlar = kart_bilgisi_ayristir(yeni_govde)
            return {"ozet": ozet, "notlar": guncel_notlar, "katkilar": self._katkilar(db, citekey)}

    def dosya(self, citekey):
        self._olmayan_kaynak(citekey)
        with self.vt.baglan() as db:
            kaynak = self._kaynak(db, citekey)
            if kaynak["durum"] != "kaydet" and kaynak["sha256"]:
                return self.dosyalar.yol(kaynak["sha256"]), BICIMLER[kaynak["bicim"]]
        raise Hata(404, "dosya_bulunamadi", "Kaynağın özgün dosyası bulunamadı.")

    def _metin_oku(self, yol):
        try:
            return ayir(oku(yol))
        except FileNotFoundError as hata:
            raise Hata(404, "metin_bulunamadi", "Kaynak metni bulunamadı.") from hata

    def _sayfa_indeksini_hazirla(self, citekey):
        self._olmayan_kaynak(citekey)
        yol = self.vault.yol(f"kaynaklar/{citekey}/metin.md")

        def kontrol(db):
            kaynak = self._kaynak(db, citekey)
            if kaynak["durum"] == "kaydet":
                raise Hata(409, "kaynak_bekliyor", "Kaynak metni hazırlanıyor.")
            try:
                degisim_ns = yol.stat().st_mtime_ns
            except FileNotFoundError as hata:
                raise Hata(404, "metin_bulunamadi", "Kaynak metni bulunamadı.") from hata
            guncel = db.execute("""
                SELECT 1 FROM kaynak_metin_indeks WHERE citekey = ? AND degisim_ns = ?
            """, (citekey, degisim_ns)).fetchone() is not None
            return kaynak, degisim_ns, guncel

        with self.vt.baglan() as db:
            if kontrol(db)[2]:
                return
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            kaynak, degisim_ns, guncel = kontrol(db)
            if not guncel:
                ust, govde = self._metin_oku(yol)
                pdf = kaynak["bicim"] == "pdf"
                if kaynak["bicim"] is None:
                    kart, _ = self._kart(citekey)
                    ad = kart.get("dosya")
                    pdf = isinstance(ad, str) and Path(ad).suffix.lower() == ".pdf"
                self.indeks.sayfalari_yaz(db, citekey, ust["uretim"], govde, degisim_ns, pdf=pdf)

    def sayfalar(self, citekey):
        self._sayfa_indeksini_hazirla(citekey)
        with self.vt.baglan() as db:
            return [dict(satir) for satir in db.execute("""
                SELECT sira, tur, deger, pdf_sayfa FROM kaynak_sayfa WHERE citekey = ? ORDER BY sira
            """, (citekey,))]

    def _metin_araligi(self, citekey, bas, son):
        self._sayfa_indeksini_hazirla(citekey)
        with self.vt.baglan() as db:
            satirlar = db.execute("""
                SELECT i.uretim, s.metin FROM kaynak_sayfa s JOIN kaynak_metin_indeks i USING (citekey)
                WHERE s.citekey = ? AND s.sira BETWEEN ? AND ? ORDER BY s.sira
            """, (citekey, bas, son)).fetchall()
        if not satirlar:
            raise Hata(404, "sayfa_bulunamadi", "Kaynak sayfası bulunamadı.")
        return {"citekey": citekey, "uretim": satirlar[0]["uretim"],
                "metin": "".join(satir["metin"] for satir in satirlar)}

    def metin(self, citekey, sayfa, *, bas=None, son=None):
        if bas is not None or son is not None:
            if sayfa is not None or bas is None or son is None or not 1 <= bas <= son < bas + 50:
                raise Hata(422, "gecersiz_sayfa_araligi", "En fazla 50 sayfalık geçerli bir sıra aralığı girin.")
            return self._metin_araligi(citekey, bas, son)
        kaynak = self.getir(citekey)
        if kaynak["durum"] == "kaydet":
            raise Hata(409, "kaynak_bekliyor", "Kaynak metni hazırlanıyor.")
        ust, govde = self._metin_oku(self.vault.yol(f"kaynaklar/{citekey}/metin.md"))
        if sayfa is None:
            return {"citekey": citekey, "uretim": ust["uretim"], "metin": govde}
        for isaret, parca in bolumler(govde):
            if isaret == sayfa or (isaret and isaret.rsplit(" ", 1)[-1] == sayfa):
                return {"citekey": citekey, "uretim": ust["uretim"], "sayfa": isaret, "metin": parca}
        raise Hata(404, "sayfa_bulunamadi", "Kaynak sayfası bulunamadı.")
