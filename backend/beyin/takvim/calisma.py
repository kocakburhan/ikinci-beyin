from collections import Counter
from datetime import date

from beyin.http import Hata

from .zaman import GUN, OTURUM_SINIRI, gunler, yerel_gun, zaman_damgasi


def zaman_asimini_kapat(db, simdi):
    db.execute("""
        UPDATE calisma_oturumu
        SET bitis = baslangic + ?,
            duraklama_saniye = duraklama_saniye + CASE
                WHEN duraklatildi_an IS NOT NULL THEN max(0, (baslangic + ?) - duraklatildi_an)
                ELSE 0
            END,
            duraklatildi_an = NULL
        WHERE bitis IS NULL AND baslangic <= ?
    """, (OTURUM_SINIRI, OTURUM_SINIRI, simdi - OTURUM_SINIRI))


def gorunum(satir, gorevler):
    if satir is None:
        return None
    sonuc = {
        ad: satir[ad]
        for ad in ("id", "baslangic", "bitis", "gorev_id", "proje_id", "duraklatildi_an", "duraklama_saniye")
    }
    gorev = gorevler.get(satir["gorev_id"])
    return dict(sonuc, gorev_basligi=gorev["baslik"] if gorev else None)


def aktif(db, simdi, gorevler):
    return gorunum(db.execute("""
        SELECT * FROM calisma_oturumu WHERE bitis IS NULL AND baslangic > ?
    """, (simdi - OTURUM_SINIRI,)).fetchone(), gorevler)


def baslat(db, simdi, gorev_id, proje_id, gorevler):
    zaman_asimini_kapat(db, simdi)
    db.execute("""
        UPDATE calisma_oturumu
        SET bitis = max(baslangic, ?),
            duraklama_saniye = duraklama_saniye + CASE
                WHEN duraklatildi_an IS NOT NULL THEN max(0, max(baslangic, ?) - duraklatildi_an)
                ELSE 0
            END,
            duraklatildi_an = NULL
        WHERE bitis IS NULL
    """, (simdi, simdi))
    satir = db.execute("""
        INSERT INTO calisma_oturumu (baslangic, gorev_id, proje_id) VALUES (?, ?, ?) RETURNING *
    """, (simdi, gorev_id, proje_id)).fetchone()
    return gorunum(satir, gorevler)


def duraklat(db, simdi, gorevler):
    satir = db.execute("""
        UPDATE calisma_oturumu
        SET duraklatildi_an = coalesce(duraklatildi_an, ?)
        WHERE bitis IS NULL AND baslangic > ?
        RETURNING *
    """, (simdi, simdi - OTURUM_SINIRI)).fetchone()
    if satir is None:
        raise Hata(409, "calisma_yok", "Süren çalışma oturumu yok.")
    return gorunum(satir, gorevler)


def devam(db, simdi, gorevler):
    satir = db.execute("""
        UPDATE calisma_oturumu
        SET duraklama_saniye = duraklama_saniye + CASE
                WHEN duraklatildi_an IS NOT NULL THEN max(0, ? - duraklatildi_an)
                ELSE 0
            END,
            duraklatildi_an = NULL
        WHERE bitis IS NULL AND baslangic > ?
        RETURNING *
    """, (simdi, simdi - OTURUM_SINIRI)).fetchone()
    if satir is None:
        raise Hata(409, "calisma_yok", "Süren çalışma oturumu yok.")
    return gorunum(satir, gorevler)


def bitir(db, simdi, not_, gorevler):
    satir = db.execute("""
        UPDATE calisma_oturumu
        SET bitis = min(max(baslangic, ?), baslangic + ?),
            duraklama_saniye = duraklama_saniye + CASE
                WHEN duraklatildi_an IS NOT NULL THEN max(0, min(max(baslangic, ?), baslangic + ?) - duraklatildi_an)
                ELSE 0
            END,
            duraklatildi_an = NULL,
            "not" = ?
        WHERE bitis IS NULL AND baslangic > ?
        RETURNING *
    """, (simdi, OTURUM_SINIRI, simdi, OTURUM_SINIRI, not_, simdi - OTURUM_SINIRI)).fetchone()
    if satir is None:
        raise Hata(409, "calisma_yok", "Süren çalışma oturumu yok.")
    return gorunum(satir, gorevler)


def _bitis(satir, simdi):
    bitis = satir["bitis"] if satir["bitis"] is not None else simdi
    return max(satir["baslangic"], min(bitis, satir["baslangic"] + OTURUM_SINIRI))


def _duraklama_suresi(satir, bitis_an):
    toplam = satir["duraklama_saniye"] or 0
    if satir["duraklatildi_an"] is not None:
        toplam += max(0, bitis_an - satir["duraklatildi_an"])
    return toplam


def _net_sure(satir, simdi):
    bitis_an = _bitis(satir, simdi)
    return max(0, (bitis_an - satir["baslangic"]) - _duraklama_suresi(satir, bitis_an))


def gorev_sureleri(db, simdi):
    sureler = Counter()
    for satir in db.execute("SELECT * FROM calisma_oturumu WHERE gorev_id IS NOT NULL"):
        sureler[satir["gorev_id"]] += _net_sure(satir, simdi)
    return {kimlik: saniye // 60 for kimlik, saniye in sureler.items()}


def gunluk_sureler(db, simdi, baslangic, bitis):
    ilk = zaman_damgasi(baslangic)
    son = zaman_damgasi(bitis + GUN) if bitis < date.max else zaman_damgasi(bitis) + 86400
    satirlar = db.execute("""
        SELECT * FROM calisma_oturumu WHERE baslangic >= ? AND baslangic < ?
        AND (bitis IS NULL OR bitis > ?)
    """, (ilk - OTURUM_SINIRI, son, ilk))
    sureler = Counter()
    for satir in satirlar:
        bitis_an = _bitis(satir, simdi)
        bas, bit = max(ilk, satir["baslangic"]), min(son, bitis_an)
        if bit <= bas:
            continue
        brut = bitis_an - satir["baslangic"]
        net = _net_sure(satir, simdi)
        oran = (net / brut) if brut > 0 else 0
        for gun in gunler(yerel_gun(bas), yerel_gun(bit - 1)):
            dilim = min(bit, zaman_damgasi(gun + GUN) if gun < date.max else son) - max(bas, zaman_damgasi(gun))
            sureler[gun, satir["proje_id"]] += round(dilim * oran) if oran < 1 else dilim
    return sureler
