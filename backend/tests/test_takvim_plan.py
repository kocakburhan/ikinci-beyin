from datetime import datetime
import subprocess

import pytest

from beyin.kartlar import zamanlama
from beyin.takvim import zaman

KOK = "/api/takvim"


def istek(client, yontem, yol, kod, **ayarlar):
    cevap = client.request(yontem, KOK + yol, **ayarlar)
    assert cevap.status_code == kod, cevap.text
    return cevap.json() if cevap.content else None


def ekle(client, tur, **alanlar):
    return istek(client, "POST", f"/{tur}", 201, json={"baslik": "Takvim öğesi", **alanlar})


def dosya_yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit("Deneme verisi", "ajan")


def proje_ekle(client, pid, tur, ad):
    cevap = client.post("/api/projeler", json={"id": pid, "tur": tur, "ad": ad})
    assert cevap.status_code == 201, cevap.text


@pytest.fixture
def saat(monkeypatch):
    def ayarla(deger):
        an = datetime.fromisoformat(deger).replace(tzinfo=zaman.ISTANBUL)
        monkeypatch.setattr(zaman, "simdi", lambda: an)
        monkeypatch.setattr(zamanlama, "simdi_utc", lambda: an)
        return an

    ayarla("2026-12-16T10:07")
    return ayarla


def test_plan_calisma_saati_bugun_gecmis_dolu_ve_yazmaz(oturumlu, app, saat):
    vault = app.state.vault
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, calisma_baslangic="09:00", calisma_bitis="18:00"))

    # Bugün 10:07 → ilk 15 dk sınırı 10:15.
    # 10:15–11:15 arası saatli etkinlik var, 11:15–12:00 arası saatli görev var, öneri etkinlik boş sayılır.
    ekle(oturumlu, "etkinlikler", baslik="Ders", tarih="2026-12-16", baslangic="10:15", bitis="11:15")
    ekle(oturumlu, "gorevler", baslik="Mevcut iş", gun="2026-12-16", saat="11:15", sure=45)
    dosya = vault.yol("takvim/etkinlikler.md")
    dosya_yaz(
        vault, "takvim/etkinlikler.md", dosya.read_text(encoding="utf-8") + "\n"
        "<!-- etkinlik:aa11bb tarih:2026-12-16 baslangic:12:00 bitis:13:00 yazan:ai oneri -->\n## Öneri etkinlik\n",
    )

    g1 = ekle(oturumlu, "gorevler", baslik="Tarihsiz 1", sure=60)
    g2 = ekle(oturumlu, "gorevler", baslik="Tarihsiz 2")  # varsayılan 60 dk

    onceki_head = subprocess.check_output(["git", "-C", str(vault.dizin), "rev-parse", "HEAD"], text=True).strip()
    onceki_metin = vault.yol("takvim/gorevler.md").read_text(encoding="utf-8")

    sonuc = istek(oturumlu, "POST", "/oneriler/plan", 200, json={"gun_sayisi": 3})

    # Hiçbir şey yazmaz.
    assert subprocess.check_output(["git", "-C", str(vault.dizin), "rev-parse", "HEAD"], text=True).strip() == onceki_head
    assert vault.yol("takvim/gorevler.md").read_text(encoding="utf-8") == onceki_metin

    # Son günü olmayan tarihsiz görevler takvimdeki görev sırasıyla (kimliğe göre) yerleşir.
    ilk, ikinci = sorted([g1["id"], g2["id"]])
    assert [(o["id"], o["gun"], o["saat"], o["sure"]) for o in sonuc["oneriler"]] == [
        (ilk, "2026-12-16", "12:00", 60),
        (ikinci, "2026-12-16", "13:00", 60),
    ]
    assert sonuc["yerlesmeyen"] == []
    # gun_ozetleri: Ders (60) + öneri etkinlik (60) + Mevcut iş (45) + g1 (60) + g2 (60) = 285
    assert sonuc["gunler"][0] == {"gun": "2026-12-16", "planlanan_dk": 285, "sinir_dk": 360}


def test_plan_sessiz_saat_gunluk_sinir_sureler_ve_kendi_eski_yeri(oturumlu, saat):
    saat("2026-12-16T08:00")
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    # Çalışma 09:00–15:00, sessiz 10:00–12:00, günlük sınır 120 dk.
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(
        ayar, calisma_baslangic="09:00", calisma_bitis="15:00",
        sessiz_baslangic="10:00", sessiz_bitis="12:00", gunluk_sinir_dk=120,
    ))

    # Taşınacak görev bugün 09:00'da 60 dk. Kendi eski yeri ve süresi düşülmeli.
    g_tasi = ekle(oturumlu, "gorevler", baslik="Taşınacak", gun="2026-12-16", saat="09:00", sure=60)
    g_diger = ekle(oturumlu, "gorevler", baslik="İkinci", sure=60)

    # sureler override: g_tasi için 90 dk → 09:00–10:30 sessize (10:00–12:00) çarpar, 12:00'ye yerleşir.
    # g_diger 60 dk → bugün 90 + 60 = 150 > 120 sınırını aşar, yarına (2026-12-17 09:00) yerleşir.
    sonuc = istek(oturumlu, "POST", "/oneriler/plan", 200, json={
        "gorevler": [g_tasi["id"], g_diger["id"]],
        "gun_sayisi": 3,
        "sureler": {g_tasi["id"]: 90},
    })
    assert [(o["id"], o["gun"], o["saat"], o["sure"]) for o in sonuc["oneriler"]] == [
        (g_tasi["id"], "2026-12-16", "12:00", 90),
        (g_diger["id"], "2026-12-17", "09:00", 60),
    ]
    assert sonuc["gunler"][0] == {"gun": "2026-12-16", "planlanan_dk": 90, "sinir_dk": 120}
    assert sonuc["gunler"][1] == {"gun": "2026-12-17", "planlanan_dk": 60, "sinir_dk": 120}


def test_plan_son_gun_sinav_oncesi_sira_ve_yerlesmeyen(oturumlu, app, saat):
    vault = app.state.vault
    saat("2026-12-16T08:00")
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, calisma_baslangic="09:00", calisma_bitis="11:00", gunluk_sinir_dk=120))

    proje_ekle(oturumlu, "osmanli", "ders", "Osmanlı Tarihi")
    dosya_yaz(vault, "dersler/osmanli/ders.md", """---
tip: ders
sinavlar:
  - {tur: vize, tarih: 2026-12-18}
---
""")

    # İki görev: g_gec önce isteniyor ama g_erken'in son_gun'ü daha erken → g_erken önce yerleşir.
    g_gec = ekle(oturumlu, "gorevler", baslik="Geç", sure=120, son_gun="2026-12-20")
    g_erken = ekle(oturumlu, "gorevler", baslik="Erken", sure=120, son_gun="2026-12-16")
    # Sınav 18'inde → en geç 17'sine yerleşebilir. 16'sı g_erken ile dolu, 17'si g_sinav ile dolar.
    g_sinav = ekle(oturumlu, "gorevler", baslik="Sınav çalışması", sure=120, proje="osmanli")
    # İkinci sınav görevi 17'sine sığmaz → "Sınavdan önce boşluk yok"
    g_sinav2 = ekle(oturumlu, "gorevler", baslik="Sınav tekrarı", sure=120, proje="osmanli")
    # Son günü bugün olan başka bir görev → "Son günden önce boşluk yok"
    g_son_gun = ekle(oturumlu, "gorevler", baslik="Bugün bitmeli", sure=120, son_gun="2026-12-16")
    # Tamamlanmış görev ve var olmayan id → "bulunamadı"
    g_tamam = ekle(oturumlu, "gorevler", baslik="Biten", sure=60)
    istek(oturumlu, "PATCH", f"/gorevler/{g_tamam['id']}", 200, json={"durum": "tamam"})

    sonuc = istek(oturumlu, "POST", "/oneriler/plan", 200, json={
        "gorevler": [g_gec["id"], g_erken["id"], g_son_gun["id"], g_sinav["id"], g_sinav2["id"], g_tamam["id"], "ffffff"],
        "baslangic": "2026-12-10",  # geçmiş tarih bugüne (2026-12-16) çekilir
        "gun_sayisi": 4,
    })

    # Sıra: son_gun 16 olanlar (g_erken, g_son_gun), sonra son_gun 20 olan (g_gec), sonra son_gun olmayanlar (g_sinav, g_sinav2).
    yerlesen = {o["id"]: (o["gun"], o["saat"]) for o in sonuc["oneriler"]}
    assert yerlesen[g_erken["id"]] == ("2026-12-16", "09:00")
    assert yerlesen[g_gec["id"]] == ("2026-12-17", "09:00")
    # g_gec 17'yi doldurduğu için g_sinav ve g_sinav2 17'sine sığmaz!
    yerlesmeyen = {y["id"]: y["neden"] for y in sonuc["yerlesmeyen"]}
    assert yerlesmeyen[g_son_gun["id"]] == "Son günden önce boşluk yok"
    assert yerlesmeyen[g_sinav["id"]] == "Sınavdan önce boşluk yok"
    assert yerlesmeyen[g_sinav2["id"]] == "Sınavdan önce boşluk yok"
    assert yerlesmeyen[g_tamam["id"]] == "bulunamadı"
    assert yerlesmeyen["ffffff"] == "bulunamadı"

    # Yalnız g_sinav ve g_sinav2 istendiğinde g_sinav 16'ya, g_sinav2 17'ye yerleşir.
    sonuc2 = istek(oturumlu, "POST", "/oneriler/plan", 200, json={
        "gorevler": [g_sinav["id"], g_sinav2["id"]],
        "gun_sayisi": 5,
    })
    assert [(o["id"], o["gun"]) for o in sonuc2["oneriler"]] == [
        (g_sinav["id"], "2026-12-16"),
        (g_sinav2["id"], "2026-12-17"),
    ]
    assert sonuc2["yerlesmeyen"] == []

    # Aralıkta hiç yer yoksa genel neden döner.
    g_uzun = ekle(oturumlu, "gorevler", baslik="Çok uzun", sure=180)
    sonuc3 = istek(oturumlu, "POST", "/oneriler/plan", 200, json={"gorevler": [g_uzun["id"]], "gun_sayisi": 14})
    assert sonuc3["yerlesmeyen"] == [{"id": g_uzun["id"], "baslik": "Çok uzun", "neden": "14 gün içinde uygun boşluk yok"}]
