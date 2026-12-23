import json
from sqlite3 import Connection
from typing import Literal
from urllib.parse import quote

KuyrukTuru = Literal["degisiklik", "kaynak", "tekrar", "sinav", "takvim", "bilgi"]
Tur = Literal[KuyrukTuru, "atlas"]
TERCIH_ALANI: dict[Tur, str] = {
    "degisiklik": "degisiklik", "kaynak": "kaynak", "tekrar": "tekrar", "sinav": "sinav", "takvim": "takvim",
    "atlas": "atlas", "bilgi": "bilgi",
}


def kuyruga_al(
    db: Connection, tur: KuyrukTuru, hedef: str, zaman: int, *, metin=None, bitis=None, veri: dict | None = None
) -> None:
    alan = TERCIH_ALANI[tur]
    if bitis is None:
        bitis = zaman + (3600 if tur == "tekrar" else 86400)
    ek = json.dumps(veri, ensure_ascii=False) if veri is not None else None
    db.execute(f"""
        INSERT INTO bildirim_gonderim (abonelik_id, tur, hedef, sonraki_deneme, bitis, metin, veri)
        SELECT a.id, ?, ?, ?, ?, ?, ? FROM bildirim_abonelik a
        JOIN oturum o ON o.cihaz_id = a.cihaz_id
        WHERE o.bitis > ? AND (a.bitis IS NULL OR a.bitis > ?)
          AND (SELECT {alan} FROM bildirim_tercih WHERE id = 1) = 1
    """, (tur, hedef, zaman, bitis, metin, ek, zaman, zaman))


def kaynak_islendi(db: Connection, citekey: str, is_id: int, zaman: int) -> None:
    kayit = db.execute("INSERT OR IGNORE INTO bildirim_kaynak_olayi (is_id) VALUES (?)", (is_id,))
    if kayit.rowcount:
        kuyruga_al(db, "kaynak", "/kutuphane?kaynak=" + quote(citekey, safe=""), zaman)


def is_tamamlandi(db: Connection, tur: str, yuk: str, zaman: int) -> None:
    if tur == "atlas_arastir":
        # Tekil indeks bu işlemde serbest kalır. Son anda gelen hedefi de kapsar.
        from beyin.atlas.arastirma import is_ekle

        is_ekle(db)
    if tur == "ajan_sinav_degerlendir":
        veri = json.loads(yuk)
        proje_id, dosya = veri.get("proje_id"), veri.get("dosya")
        if isinstance(proje_id, str) and proje_id:
            hedef = "/projeler/" + quote(proje_id, safe="") + "/sinav"
            if isinstance(dosya, str) and dosya:
                hedef += "/" + quote(dosya, safe="")
            kuyruga_al(db, "sinav", hedef, zaman)


def atlas_bildirimi(db, zaman):
    """Ekran açıldığında biriken sorular için tek bir genel bildirim."""
    aboneler = db.execute("""
        SELECT a.* FROM bildirim_abonelik a JOIN oturum o ON o.cihaz_id=a.cihaz_id
        WHERE o.bitis>? AND (a.bitis IS NULL OR a.bitis>?)
          AND (SELECT atlas FROM bildirim_tercih WHERE id=1)=1
    """, (zaman, zaman)).fetchall()
    if not aboneler:
        return
    sorular = db.execute("""
        UPDATE atlas_soru SET bildirildi=? WHERE durum='acik' AND bildirildi IS NULL RETURNING id
    """, (zaman,)).fetchall()
    if sorular:
        idler = [r[0] for r in sorular]
        return aboneler, "/atlas?soru=" + quote(min(idler), safe=""), idler
