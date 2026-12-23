import json
from collections.abc import Callable
from contextvars import ContextVar
from time import time
from typing import Literal

from beyin.bildirim.olaylar import is_tamamlandi
from beyin.db import Veritabani
from beyin.isler.oncelik import oncelik

Durum = Literal["bekliyor", "calisiyor", "bitti", "hata"]
Isleyici = Callable[[dict, Callable[[int, str | None], None]], None]
ISLEYICILER: dict[str, Isleyici] = {}
KOTA_YENILENMESI = "Kota yenilenince devam edecek."
# Çalışan işin "bu işi kim yapıyor" kaydı; işçi her iş için ayarlar, harness yöneticisi çağırır.
CALISTIRAN_KAYDI: ContextVar[Callable[[dict], None] | None] = ContextVar("calistiran_kaydi", default=None)


def calistirani_bildir(bilgi: dict) -> None:
    kaydi = CALISTIRAN_KAYDI.get()
    if kaydi is not None:
        kaydi(bilgi)


class IsErtelendi(Exception):
    def __init__(self, sonraki_deneme: int | None = None, metin: str | None = None):
        self.sonraki_deneme = sonraki_deneme
        self.metin = metin


def isleyici(tur: str):
    def kaydet(fonksiyon: Isleyici) -> Isleyici:
        if not tur.strip() or tur in ISLEYICILER:
            raise ValueError("İş türü boş veya zaten kayıtlı.")
        ISLEYICILER[tur] = fonksiyon
        return fonksiyon

    return kaydet


def simdi() -> int:
    return int(time())


def isi_ertele(db, id, deneme, zaman, sonraki_deneme, metin) -> bool:
    return bool(db.execute("""
        UPDATE is_kuyrugu SET durum = 'bekliyor', sonraki_deneme = ?, kira_bitis = NULL,
            deneme = deneme - 1, basladi = NULL, ilerleme = 0, ilerleme_metni = ?, guncellendi = ?
        WHERE id = ? AND deneme = ? AND durum = 'calisiyor' AND kira_bitis > ?
    """, (sonraki_deneme, metin, zaman, id, deneme, zaman)).rowcount)


class IsKuyrugu:
    def __init__(self, vt: Veritabani, kira_suresi: int = 60):
        if kira_suresi <= 0:
            raise ValueError("İş süresi pozitif olmalı.")
        self.vt = vt
        self.kira_suresi = kira_suresi

    def ekle(self, tur: str, yuk: dict, en_fazla_deneme: int = 3) -> int:
        if not tur.strip() or not isinstance(yuk, dict):
            raise ValueError("İş türü ve yükü geçersiz.")
        if en_fazla_deneme < 1:
            raise ValueError("En az bir deneme gerekli.")
        veri = json.dumps(yuk, ensure_ascii=False, allow_nan=False)
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            return db.execute("""
                INSERT INTO is_kuyrugu (tur, yuk, en_fazla_deneme, sonraki_deneme, olusturuldu, guncellendi, oncelik)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (tur, veri, en_fazla_deneme, zaman, zaman, zaman, oncelik(tur))).lastrowid

    def al(self, turler: frozenset[str] | None = None) -> dict | None:
        tur_kosulu, tur_degerleri = "", ()
        if turler is not None:
            if not turler:
                return None
            tur_kosulu = f" AND tur IN ({','.join('?' * len(turler))})"
            tur_degerleri = tuple(sorted(turler))
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            for is_ in db.execute("""
                SELECT id, deneme FROM is_kuyrugu WHERE durum = 'calisiyor' AND kira_bitis <= ?
            """, (zaman,)).fetchall():
                self._hata(db, is_["id"], is_["deneme"], zaman, "İşin çalışma süresi doldu.")
            satir = db.execute("""
                UPDATE is_kuyrugu SET durum = 'calisiyor', deneme = deneme + 1,
                    sonraki_deneme = NULL, basladi = ?, guncellendi = ?, kira_bitis = ?,
                    ilerleme = 0, ilerleme_metni = NULL, hata_mesaji = NULL, calistiran = NULL
                WHERE id = (
                    SELECT id FROM is_kuyrugu WHERE durum = 'bekliyor' AND sonraki_deneme <= ?{tur_kosulu}
                    ORDER BY oncelik DESC, sonraki_deneme, id LIMIT 1
                )
                RETURNING *
            """.replace("{tur_kosulu}", tur_kosulu),
                (zaman, zaman, zaman + self.kira_suresi, zaman, *tur_degerleri)).fetchone()
        if satir is None:
            return None
        return dict(satir, yuk=json.loads(satir["yuk"]))

    def yenile(self, id: int, deneme: int) -> bool:
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            return bool(db.execute("""
                UPDATE is_kuyrugu SET kira_bitis = ?
                WHERE id = ? AND deneme = ? AND durum = 'calisiyor' AND kira_bitis > ?
            """, (zaman + self.kira_suresi, id, deneme, zaman)).rowcount)

    def ilerleme(self, id: int, deneme: int, yuzde: int, metin: str | None = None) -> bool:
        if not 0 <= yuzde <= 100:
            raise ValueError("İlerleme 0–100 arasında olmalı.")
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            return bool(db.execute("""
                UPDATE is_kuyrugu SET ilerleme = ?, ilerleme_metni = ?, guncellendi = ?
                WHERE id = ? AND deneme = ? AND durum = 'calisiyor' AND kira_bitis > ?
            """, (yuzde, metin, zaman, id, deneme, zaman)).rowcount)

    def bitir(self, id: int, deneme: int) -> bool:
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            is_ = db.execute("""
                UPDATE is_kuyrugu SET durum = 'bitti', ilerleme = 100, kira_bitis = NULL,
                    guncellendi = ?, bitti = ?
                WHERE id = ? AND deneme = ? AND durum = 'calisiyor' AND kira_bitis > ?
                RETURNING tur, yuk
            """, (zaman, zaman, id, deneme, zaman)).fetchone()
            if is_ is None:
                return False
            is_tamamlandi(db, is_["tur"], is_["yuk"], zaman)
            return True

    def hata(self, id: int, deneme: int, mesaj: str) -> bool:
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            return self._hata(db, id, deneme, zaman, mesaj, kira_gecerli=True)

    def calistiran(self, id: int, deneme: int, bilgi: dict) -> bool:
        with self.vt.baglan(yaz=True) as db:
            return bool(db.execute("""
                UPDATE is_kuyrugu SET calistiran = ?
                WHERE id = ? AND deneme = ? AND durum = 'calisiyor'
            """, (json.dumps(bilgi, ensure_ascii=False), id, deneme)).rowcount)

    def ertele(self, id: int, deneme: int, sonraki_deneme: int | None, metin: str | None = None) -> bool:
        with self.vt.baglan(yaz=True) as db:
            zaman = simdi()
            if sonraki_deneme is None or sonraki_deneme <= zaman:
                sonraki_deneme = zaman + 15 * 60
            return isi_ertele(db, id, deneme, zaman, sonraki_deneme, metin or KOTA_YENILENMESI)

    @staticmethod
    def _hata(db, id, deneme, zaman, mesaj, *, kira_gecerli=False) -> bool:
        bekleme = min(30 * (2 ** min(deneme - 1, 7)), 3600) if deneme >= 1 else 30
        return bool(db.execute("""
            UPDATE is_kuyrugu SET
                durum = CASE WHEN deneme < en_fazla_deneme THEN 'bekliyor' ELSE 'hata' END,
                sonraki_deneme = CASE WHEN deneme < en_fazla_deneme THEN ? END,
                bitti = CASE WHEN deneme >= en_fazla_deneme THEN ? END,
                kira_bitis = NULL, hata_mesaji = ?, guncellendi = ?
            WHERE id = ? AND deneme = ? AND durum = 'calisiyor' AND (NOT ? OR kira_bitis > ?)
        """, (zaman + bekleme, zaman, mesaj, zaman, id, deneme, kira_gecerli, zaman)).rowcount)

    @staticmethod
    def _gorunum(satir) -> dict:
        gorunum = {alan: satir[alan] for alan in satir.keys() if alan not in {"yuk", "kira_bitis"}}
        if gorunum.get("calistiran") is not None:
            gorunum["calistiran"] = json.loads(gorunum["calistiran"])
        return gorunum

    def liste(self, durum: Durum | None = None) -> list[dict]:
        with self.vt.baglan() as db:
            return [self._gorunum(satir) for satir in db.execute("""
                SELECT * FROM is_kuyrugu WHERE ? IS NULL OR durum = ? ORDER BY id DESC
            """, (durum, durum))]

    def getir(self, id: int) -> dict | None:
        with self.vt.baglan() as db:
            satir = db.execute("SELECT * FROM is_kuyrugu WHERE id = ?", (id,)).fetchone()
        return self._gorunum(satir) if satir is not None else None
