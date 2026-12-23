import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime
from time import monotonic, sleep

from beyin.giris import oturum_kontrol
from beyin.http import Hata
from beyin.isler import simdi
from beyin.kaynak.depo import is_ekle, vault_yaz

from .depo import ders_bul, git_bas, git_metin, sinav_bul, sinav_yolu, sinavlari_oku, wiki_konulari, wiki_konusu

HAZIRLA = "ajan_sinav_hazirla"
DEGERLENDIR = "ajan_sinav_degerlendir"
KARTLAR = "ajan_sinav_kartlar"


def _iso(zaman):
    return datetime.fromtimestamp(zaman, UTC).isoformat()


def _isler(db, proje_id):
    return db.execute("""
        SELECT s.dosya, i.id, i.tur FROM sinav_isi s JOIN is_kuyrugu i ON i.id = s.is_id
        WHERE s.proje_id = ? AND i.durum IN ('bekliyor', 'calisiyor') ORDER BY i.id
    """, (proje_id,)).fetchall()


def _is_baslat(db, tur, proje_id, dosya=None, **parametreler):
    yuk = dict(proje_id=proje_id, dosya=dosya, **parametreler)
    is_id = is_ekle(db, tur, yuk)
    db.execute("INSERT INTO sinav_isi VALUES (?, ?, ?)", (is_id, proje_id, dosya))
    # Worker aynı dosyanın eski bir kuyruğa ait kaydı üzerinden işlem yapmaz.
    db.execute("UPDATE is_kuyrugu SET yuk = json_set(yuk, '$.is_id', ?) WHERE id = ?", (is_id, is_id))
    return {"is_id": is_id}


def _oturum(db, proje_id, dosya, sure):
    satir = db.execute("""
        SELECT baslangic FROM sinav_oturumu WHERE proje_id = ? AND dosya = ?
    """, (proje_id, dosya)).fetchone()
    if satir is None:
        return dict(baslangic=None, kalan_saniye=None)
    baslangic = satir[0]
    kalan = max(0, baslangic + sure * 60 - simdi()) if sure is not None else None
    return dict(baslangic=_iso(baslangic), kalan_saniye=kalan)


def _taslaklar(db, proje_id, dosya):
    return dict(db.execute("""
        SELECT no, metin FROM sinav_taslak WHERE proje_id = ? AND dosya = ?
    """, (proje_id, dosya)).fetchall())


def _ozet(sinav, proje_id, dosya, isler, oturum, taslaklar):
    degerlendirme = next((is_ for is_ in isler if is_["tur"] == DEGERLENDIR), None)
    if sinav.ust["sinav_turu"] == "cikmis":
        durum = "cikmis"
    elif degerlendirme:
        durum = "degerlendiriliyor"
    elif sinav.degerlendirildi:
        durum = "degerlendirildi"
    elif oturum["baslangic"] or taslaklar or sinav.dosyada_cevap_var:
        durum = "cevaplaniyor"
    else:
        durum = "hazir"
    etkin_is = degerlendirme or next(iter(isler), None)
    return dict(sinav.ust, proje_id=proje_id, dosya=dosya, durum=durum, soru_sayisi=len(sinav.sorular),
                is_id=etkin_is["id"] if etkin_is else None)


def _yazilabilir(sinav, isler):
    if sinav.ust["sinav_turu"] == "cikmis" or sinav.degerlendirildi or isler:
        raise Hata(409, "sinav_kilitli", "Bu sınavda artık değişiklik yapılamaz.")


@contextmanager
def _vault_ve_yazma(vt, vault):
    # Proje ve değişiklik kartı işlemleri DB'yi kasadan önce alabilir.
    # Kasa bizdeyken DB yazma sırasına girme; ikisini bırakıp yeniden dene.
    son = monotonic() + 15
    while True:
        with vault.kilit(), vt.baglan() as db:
            db.execute("PRAGMA busy_timeout = 0")
            try:
                db.execute("BEGIN IMMEDIATE")
            except sqlite3.OperationalError as hata:
                if hata.sqlite_errorcode != sqlite3.SQLITE_BUSY or monotonic() >= son:
                    raise
            else:
                yield db
                return
        sleep(0.05)


class Sinavlar:
    def __init__(self, vt, vault):
        self.vt = vt
        self.vault = vault

    def _gorunum(self, db, sinav, proje_id, dosya, isler, detay=False):
        oturum = _oturum(db, proje_id, dosya, sinav.ust["sure_dakika"])
        taslaklar = _taslaklar(db, proje_id, dosya)
        ozet = _ozet(sinav, proje_id, dosya, isler, oturum, taslaklar)
        if detay:
            konular = wiki_konulari(db)
            ozet["sorular"] = [
                dict(soru, konular=[wiki_konusu(konular, konu) for konu in soru["konular"]],
                     cevap=soru["cevap"] if soru["cevap"] is not None else taslaklar.get(soru["no"]))
                for soru in sinav.sorular
            ]
            ozet["konu_sonuclari"] = [
                dict(konu=konu, oran=oran, baslik=wiki["baslik"], yol=wiki["yol"])
                for konu, oran in sinav.konu_sonuclari.items() for wiki in [wiki_konusu(konular, konu)]
            ]
            ozet["oturum"] = oturum
        return ozet

    def listele(self, proje_id):
        with self.vt.baglan() as db:
            db.execute("BEGIN")
            ders_bul(db, proje_id)
            bas = git_bas(self.vault)
            isler = _isler(db, proje_id)
            sinavlar = [self._gorunum(db, sinav, proje_id, dosya, [i for i in isler if i["dosya"] == dosya])
                        for _, dosya, sinav in sinavlari_oku(self.vault, bas, proje_id)]
        sonuc = {"sinavlar": sorted(sinavlar, key=lambda s: (s["tarih"] or "", s["dosya"]), reverse=True)}
        if hazirlanan := [dict(is_id=i["id"]) for i in isler if i["tur"] == HAZIRLA]:
            sonuc["hazirlaniyor"] = hazirlanan
        return sonuc

    def detay(self, proje_id, dosya):
        with self.vt.baglan() as db:
            db.execute("BEGIN")
            ders_bul(db, proje_id)
            sinav = sinav_bul(self.vault, git_bas(self.vault), proje_id, dosya)
            return self._gorunum(db, sinav, proje_id, dosya,
                                 [i for i in _isler(db, proje_id) if i["dosya"] == dosya], detay=True)

    def hazirla(self, proje_id, oturum, **parametreler):
        if not parametreler.get("konular"):
            parametreler.pop("konular", None)
        with self.vt.baglan(yaz=True) as db:
            oturum_kontrol(db, oturum)
            ders_bul(db, proje_id)
            if any(is_["tur"] == HAZIRLA for is_ in _isler(db, proje_id)):
                raise Hata(409, "sinav_hazirlaniyor", "Bu ders için bir deneme hazırlanıyor.")
            return _is_baslat(db, HAZIRLA, proje_id, **parametreler)

    def _degisiklik(self, db, proje_id, dosya, oturum):
        oturum_kontrol(db, oturum)
        ders_bul(db, proje_id)
        bas = git_bas(self.vault)
        sinav = sinav_bul(self.vault, bas, proje_id, dosya)
        return bas, sinav, [is_ for is_ in _isler(db, proje_id) if is_["dosya"] == dosya]

    def baslat(self, proje_id, dosya, oturum):
        with self.vt.baglan(yaz=True) as db:
            _, sinav, isler = self._degisiklik(db, proje_id, dosya, oturum)
            _yazilabilir(sinav, isler)
            db.execute("INSERT OR IGNORE INTO sinav_oturumu VALUES (?, ?, ?)", (proje_id, dosya, simdi()))
            return {"oturum": _oturum(db, proje_id, dosya, sinav.ust["sure_dakika"])}

    def cevapla(self, proje_id, dosya, no, metin, oturum):
        with self.vt.baglan(yaz=True) as db:
            _, sinav, isler = self._degisiklik(db, proje_id, dosya, oturum)
            _yazilabilir(sinav, isler)
            if not any(soru["no"] == no for soru in sinav.sorular):
                raise Hata(404, "soru_bulunamadi", "Soru bulunamadı.")
            if no not in sinav.cevap_konumlari:
                raise Hata(409, "sinav_kilitli", "Bu cevap sınav dosyasına kaydedilmiş.")
            zaman = simdi()
            db.execute("""
                INSERT INTO sinav_taslak VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(proje_id, dosya, no) DO UPDATE SET metin = excluded.metin,
                    kaydedildi = excluded.kaydedildi
            """, (proje_id, dosya, no, metin, zaman))
            return {"kaydedildi": _iso(zaman)}

    def gonder(self, proje_id, dosya, oturum):
        vault = self.vault
        with _vault_ve_yazma(self.vt, vault) as db:
            bas, sinav, isler = self._degisiklik(db, proje_id, dosya, oturum)
            _yazilabilir(sinav, isler)
            if sinav.cevap_konumlari:
                yol = sinav_yolu(proje_id, dosya)
                hedef = vault.yol(yol)
                if (not hedef.is_file()
                        or hedef.read_bytes() != git_metin(vault, bas, yol).encode("utf-8")
                        or vault._git(vault.dizin, "status", "--porcelain", "--", yol).stdout):
                    raise Hata(409, "sinav_dosyasi_degismis", "Sınav dosyasını kaydettikten sonra tekrar deneyin.")
                metin = sinav.cevaplari_yaz(_taslaklar(db, proje_id, dosya))
                try:
                    vault_yaz(vault, yol, metin)
                    vault._commit(f"Sınav cevapları kaydedildi ({proje_id}/{dosya})", "sistem", (yol,))
                except Exception:
                    vault._git(vault.dizin, "restore", "--source=HEAD", "--staged", "--worktree", "--", yol)
                    raise
            return _is_baslat(db, DEGERLENDIR, proje_id, dosya)

    def kartlara_cevir(self, proje_id, dosya, oturum):
        with self.vt.baglan(yaz=True) as db:
            _, sinav, isler = self._degisiklik(db, proje_id, dosya, oturum)
            if sinav.ust["sinav_turu"] == "cikmis" or not sinav.degerlendirildi:
                raise Hata(409, "sinav_degerlendirilmedi", "Kart eklemek için deneme değerlendirilmiş olmalı.")
            if isler:
                raise Hata(409, "sinav_kilitli", "Bu sınav için bir işlem sürüyor.")
            return _is_baslat(db, KARTLAR, proje_id, dosya)
