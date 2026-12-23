"""Arka plan işleri ekranı: süren, sıradaki ve biten işler, kimin yaptığıyla."""
import json

from beyin.db import Veritabani
from beyin.harness.yonetim import BAGLANTI_ADLARI, arka_plan_secimi
from beyin.isler import KOTA_YENILENMESI, simdi

IS_ADLARI = {
    "donustur": "Dosyayı metne çevirme",
    "kunye": "Künye çıkarma",
    "kaydet": "Kütüphaneye kaydetme",
    "indeksle": "Arama dizinine ekleme",
    "anlam_indeksle": "Anlam dizinine ekleme",
    "wiki_indeksle": "Ansiklopedi dizinini güncelleme",
    "gelen_kutusu_kaydet": "Gelen kutusundan kaydetme",
    "ajan_kaynak_isle": "Kaynak işleme",
    "ajan_oturum_ozeti": "Sohbet özeti",
    "kaynak_yeniden_oku": "Kaynağı yeniden okuma",
    "atlas_arastir": "Atlas araştırması",
    "atlas_sinir_derle": "Atlas sınırlarını hazırlama",
    "ajan_wiki_bakim": "Ansiklopedi bakımı",
    "ajan_sinav_hazirla": "Sınav hazırlama",
    "ajan_sinav_degerlendir": "Sınav değerlendirme",
    "ajan_sinav_kartlar": "Tekrar kartları üretme",
    "ajan_icerik_dogrula": "İçerik doğrulama",
    "site_derle": "Siteyi hazırlama",
    "yazim_cikti": "Yazı çıktısı hazırlama",
    "kart_modeli_egit": "Tekrar zamanlarını kişiselleştirme",
    "ajan_kart_cesidi": "Kart sorularını çeşitlendirme",
}
# Yapay zekâ kullanan işler; diğerlerini uygulama kendisi yapar.
AJAN_ISLERI = frozenset({
    "ajan_oturum_ozeti",
    "ajan_kaynak_isle", "kaynak_yeniden_oku", "atlas_arastir", "ajan_wiki_bakim",
    "ajan_sinav_hazirla", "ajan_sinav_degerlendir", "ajan_sinav_kartlar", "ajan_icerik_dogrula",
    "ajan_kart_cesidi",
})
SIRADAKI_SINIRI = 200
BITEN_SINIRI = 100


def _konu(db, tur: str, yuk: dict, onbellek: dict) -> str | None:
    if citekey := yuk.get("citekey"):
        anahtar = ("kaynak", citekey)
        if anahtar not in onbellek:
            satir = db.execute("SELECT json_extract(kunye, '$.baslik') FROM kaynak WHERE citekey = ?",
                               (citekey,)).fetchone()
            onbellek[anahtar] = (satir[0] if satir else None) or citekey
        return onbellek[anahtar]
    if (alim_id := yuk.get("alim_id")) is not None:
        satir = db.execute("SELECT ad FROM kaynak_alim WHERE id = ?", (alim_id,)).fetchone()
        return satir[0] if satir else None
    if proje_id := yuk.get("proje_id"):
        satir = db.execute("SELECT ad FROM proje WHERE id = ?", (proje_id,)).fetchone()
        return satir[0] if satir else proje_id
    return None


def _ayrinti(tur: str, yuk: dict) -> str | None:
    if tur == "ajan_kaynak_isle":
        if yuk.get("yeniden_okuma"):
            return "Yeniden okunan metinle"
        if yuk.get("yeniden_isleme"):
            return "Baştan işleme"
    if tur == "kaynak_yeniden_oku" and yuk.get("zorla"):
        return "Baştan okuma"
    return None


def _kart(db, satir, zaman: int, onbellek: dict) -> dict:
    yuk = json.loads(satir["yuk"])
    tur = satir["tur"]
    bekliyor = satir["durum"] == "bekliyor"
    return {
        "id": satir["id"],
        "tur": tur,
        "ad": IS_ADLARI.get(tur, "Diğer iş"),
        "konu": _konu(db, tur, yuk, onbellek),
        "ayrinti": _ayrinti(tur, yuk),
        "durum": satir["durum"],
        "yapay_zeka": tur in AJAN_ISLERI,
        "ilerleme": satir["ilerleme"],
        "ilerleme_metni": satir["ilerleme_metni"],
        "hata_mesaji": satir["hata_mesaji"],
        "deneme": satir["deneme"],
        "en_fazla_deneme": satir["en_fazla_deneme"],
        "olusturuldu": satir["olusturuldu"],
        "basladi": satir["basladi"],
        "bitti": satir["bitti"],
        "sonraki_deneme": satir["sonraki_deneme"],
        "kota_bekliyor": bekliyor and satir["ilerleme_metni"] == KOTA_YENILENMESI,
        "ertelendi": bekliyor and (satir["sonraki_deneme"] or 0) > zaman,
        "calistiran": json.loads(satir["calistiran"]) if satir["calistiran"] else None,
    }


def arka_plan_isleri(vt: Veritabani, ayarlar) -> dict:
    zaman = simdi()
    onbellek: dict = {}
    with vt.baglan() as db:
        suren = db.execute("SELECT * FROM is_kuyrugu WHERE durum = 'calisiyor' ORDER BY basladi, id").fetchall()
        siradaki = db.execute("""
            SELECT * FROM is_kuyrugu WHERE durum = 'bekliyor'
            ORDER BY sonraki_deneme > ?, oncelik DESC, sonraki_deneme, id LIMIT ?
        """, (zaman, SIRADAKI_SINIRI)).fetchall()
        biten = db.execute("""
            SELECT * FROM is_kuyrugu WHERE durum IN ('bitti', 'hata')
            ORDER BY bitti DESC, id DESC LIMIT ?
        """, (BITEN_SINIRI,)).fetchall()
        sayilar = dict(db.execute("SELECT durum, count(*) FROM is_kuyrugu GROUP BY durum").fetchall())
        bugun = db.execute("""
            SELECT count(*) FILTER (WHERE durum = 'bitti'), count(*) FILTER (WHERE durum = 'hata')
            FROM is_kuyrugu WHERE bitti >= ?
        """, (zaman - 86400,)).fetchone()
        secim = arka_plan_secimi(vt)
        return {
            "simdi": zaman,
            "arka_plan": _arka_plan_baglantisi(secim, ayarlar),
            "sayilar": {
                "suren": sayilar.get("calisiyor", 0),
                "siradaki": sayilar.get("bekliyor", 0),
                "son_24_saat_biten": bugun[0],
                "son_24_saat_hata": bugun[1],
            },
            "suren": [_kart(db, s, zaman, onbellek) for s in suren],
            "siradaki": [_kart(db, s, zaman, onbellek) for s in siradaki],
            "biten": [_kart(db, s, zaman, onbellek) for s in biten],
        }


def _arka_plan_baglantisi(secim: str, ayarlar) -> dict:
    from beyin.harness.yonetim import model_adi

    if secim == "opencode" and ayarlar.opencode_arka_plan_modeli:
        model, effort = ayarlar.opencode_arka_plan_modeli, ayarlar.opencode_arka_plan_effort or None
        adi = model_adi(model)
    elif secim == "codex":
        # Owner kararı (2026-12-14): Codex'te arka plan işleri Luna'nın en yüksek düzeyinde.
        model, effort = ayarlar.codex_luna_yedek_modeli, "max"
        adi = model_adi(model)
    else:
        model, effort, adi = None, None, None
    return {"baglanti": secim, "baglanti_adi": BAGLANTI_ADLARI.get(secim, secim),
            "model": model, "model_adi": adi, "effort": effort}
