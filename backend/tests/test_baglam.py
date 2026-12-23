from datetime import date, datetime
import json
from pathlib import Path

import numpy as np

from beyin import baglam
from beyin.db import Veritabani
from beyin.kaynak.indeks import Indeks
from beyin.vault import Vault
from beyin.zamanlayici import ISTANBUL

SABLON = Path(__file__).resolve().parents[2] / "vault-sablonu"


class SahteGomucu:
    ad = "sahte-anlam-v1"

    def hazir_mi(self):
        return True

    def gom(self, metinler):
        sonuc = []
        for metin in metinler:
            kucuk = metin.casefold()
            if any(k in kucuk for k in ("tımar", "timar", "dirlik")):
                sonuc.append(np.array([1.0, 0.0, 0.0], dtype=np.float32))
            elif any(k in kucuk for k in ("iltizam", "mültezim")):
                sonuc.append(np.array([0.0, 1.0, 0.0], dtype=np.float32))
            else:
                sonuc.append(np.array([0.0, 0.0, 1.0], dtype=np.float32))
        return sonuc


def _kasa_kur(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    vt.gocleri_uygula()
    vault = Vault(tmp_path / "vault", SABLON)
    vault.vault_hazirla()
    (vault.dizin / "dersler/osmanli").mkdir(parents=True, exist_ok=True)
    (vault.dizin / "dersler/osmanli/_alan.md").write_text("# Osmanlı Tarihi II\n", encoding="utf-8")
    (vault.dizin / "wiki/kavramlar").mkdir(parents=True, exist_ok=True)
    (vault.dizin / "wiki/kavramlar/timar.md").write_text(
        "---\n"
        "id: timar\n"
        "tip: kavram\n"
        "baslik: Tımar Sistemi\n"
        "esanlamlar: [Dirlik]\n"
        "etiketler: [osmanli]\n"
        "durum: onayli\n"
        "olusturan: kullanici\n"
        "guncellendi: '2026-12-20'\n"
        "tanim_kisa: Toprak gelirinin hizmet karşılığı tahsisi.\n"
        "---\n"
        "Tımarın bozulması 16. yüzyıl sonunda nakit ihtiyacı ve iltizamın yayılmasıyla hızlandı.\n",
        encoding="utf-8",
    )
    (vault.dizin / "wiki/kavramlar/matbaa.md").write_text(
        "---\n"
        "id: matbaa\n"
        "tip: kavram\n"
        "baslik: Müteferrika Matbaası\n"
        "esanlamlar: []\n"
        "etiketler: [osmanli]\n"
        "durum: onayli\n"
        "olusturan: kullanici\n"
        "guncellendi: '2026-12-20'\n"
        "tanim_kisa: Osmanlı'da ilk Türk matbaası.\n"
        "---\n"
        "İbrahim Müteferrika 1727'de ilk Türkçe matbaayı kurdu.\n",
        encoding="utf-8",
    )
    vault._commit("Örnek kasa kuruldu", "kullanici")
    with vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO proje (id, ad, tur, arsivli, olusturuldu, guncellendi) VALUES (?, ?, ?, 0, 1, 1)",
            ("osmanli", "Osmanlı Tarihi II", "ders"),
        )
    return vt, vault


def _proje():
    return {
        "proje_id": "osmanli",
        "proje_adi": "Osmanlı Tarihi II",
        "proje_turu": "ders",
        "proje_adi_tekil": True,
    }


def test_baglam_hibrit_arama_ve_fallback(tmp_path):
    vt, vault = _kasa_kur(tmp_path)
    indeks = Indeks(vt, vault)
    indeks.wiki_indeksle(lambda *_: None)
    gomucu = SahteGomucu()
    while indeks.anlam_indeksle(gomucu, lambda *_: None):
        pass

    # Anlam araması olmadan "Tımarın bozulmasını anlat" yine tımar sayfasını getirir.
    paket_fts = baglam.paket(vault, _proje(), "Tımarın bozulmasını anlat", [], vt=vt, gomucu=None)
    assert "wiki/kavramlar/timar.md" in paket_fts

    # Anlam araması varken üç soru da tımar sayfasını getirir.
    for soru in (
        "Tımarın bozulmasını anlat",
        "tımarlar neden bozuldu",
        "dirlik düzeni nasıl çöktü",
    ):
        paket = baglam.paket(vault, _proje(), soru, [], vt=vt, gomucu=gomucu)
        assert "wiki/kavramlar/timar.md" in paket, soru

    # Arama kullanılamadığında (vt=None) eski dosya taramasına düşer.
    paket_eski = baglam.paket(vault, _proje(), "Tımarın bozulmasını anlat", [], vt=None, gomucu=None)
    assert "wiki/kavramlar/timar.md" in paket_eski


def test_baglam_agents_md_eksiksiz_ve_profil_siniri(tmp_path):
    vt, vault = _kasa_kur(tmp_path)
    # Şablondaki AGENTS.md (>9600 karakter) kesilmeden girmeli.
    ozgun_kurallar = (vault.dizin / "AGENTS.md").read_text(encoding="utf-8").strip()
    assert len(ozgun_kurallar) > 9600
    paket = baglam.paket(vault, _proje(), "", [], vt=vt)
    assert ozgun_kurallar in paket
    assert ozgun_kurallar[-80:] in paket

    # AGENTS.md çok daha büyükse bile kesilmeden girer ve bütçe büyür.
    uzun_son = "SON-KURAL-SATIRI-99999"
    (vault.dizin / "AGENTS.md").write_text(ozgun_kurallar + "\n" + ("Kural metni. " * 600) + uzun_son, encoding="utf-8")
    uzun_paket = baglam.paket(vault, _proje(), "", [], vt=vt)
    assert uzun_son in uzun_paket

    # Profil dosyası 1600 karaktere kadar kesilmez, aşarsa kırpılır.
    (vault.dizin / "profil/kurallar.md").write_text("P" * 1550 + "SON1550", encoding="utf-8")
    (vault.dizin / "profil/calisma-tarzi.md").write_text("C" * 1800 + "KESILECEK", encoding="utf-8")
    profil_paketi = baglam.paket(vault, _proje(), "", [], vt=vt)
    assert "SON1550" in profil_paketi
    assert "KESILECEK" not in profil_paketi


def test_baglam_gecmis_son_4_mesaj_1200_oncekiler_270(tmp_path):
    vt, vault = _kasa_kur(tmp_path)
    # En yeniden eskiye 12 mesaj (0..3 son 4 mesaj, 4..11 önceki 8 mesaj).
    gecmis = []
    for sira in range(12):
        etiket = f"M{sira:02d}"
        icerik = f"{etiket}-" + ("a" * 500) + f"-{etiket}_ORTA-" + ("b" * 500) + f"-{etiket}_SON"
        gecmis.append({"rol": "kullanici" if sira % 2 == 0 else "asistan", "icerik": icerik})

    paket = baglam.paket(vault, _proje(), "", gecmis, vt=vt)
    bolum = paket.split("### Bu sohbetten önceki mesajlar (geçmiş veri)\n", 1)[1].split("\n\n### ", 1)[0]
    satirlar = [json.loads(satir) for satir in bolum.splitlines()]
    assert len(satirlar) == 12
    # Kronolojik sıra: ilk 8'i eski (<=270), son 4'ü yeni (<=1200 ve tam içerik).
    for eski in satirlar[:8]:
        assert len(eski["metin"]) <= 270
        assert "_SON" not in eski["metin"]
    for yeni in satirlar[8:]:
        assert len(yeni["metin"]) <= 1200
        assert "_SON" in yeni["metin"]


def test_baglam_yaklasan_sinav_ve_konu_durumu_en_zayif_8(tmp_path):
    vt, vault = _kasa_kur(tmp_path)
    (vault.dizin / "dersler/osmanli/ders.md").write_text(
        "---\n"
        "id: osmanli\n"
        "tip: ders\n"
        "sinavlar:\n"
        "  - tur: Vize\n"
        "    tarih: '2027-01-05'\n"
        "    bicim: klasik\n"
        "    kapsam: Hafta 1-6\n"
        "haftalar:\n"
        "  - hafta: 1\n"
        "    konu: Klasik Dönem\n"
        "    konular: [konu-0, konu-1]\n"
        "---\n",
        encoding="utf-8",
    )
    vault._commit("Ders sınavı eklendi", "kullanici")

    simdi_ts = int(datetime(2026, 12, 22, 12, 0, tzinfo=ISTANBUL).timestamp())
    with vt.baglan(yaz=True) as db:
        # 10 konu için kendini-test cevapları ekle: konu-0..konu-9 (artan başarı oranı).
        for i in range(10):
            dogru_sayisi = i  # 0..9 / 10
            for j in range(10):
                db.execute("""
                    INSERT INTO kendini_test (istek_id, proje_id, konu_id, soru_ozeti, dogru, zaman)
                    VALUES (?, 'osmanli', ?, ?, ?, ?)
                """, (f"istek-{i:02d}-{j:02d}-abcd", f"konu-{i}", f"soru-{j:02d}", 1 if j < dogru_sayisi else 0, simdi_ts))

    paket = baglam.paket(vault, _proje(), "", [], vt=vt, bugun=date(2026, 12, 22))
    assert "### Yaklaşan sınav\nVize (2027-01-05, 14 gün kaldı) · Kapsam: Hafta 1-6" in paket
    assert "### Konu durumu\n" in paket
    konu_bolumu = paket.split("### Konu durumu\n", 1)[1].split("\n\n### ", 1)[0]
    satirlar = konu_bolumu.splitlines()
    assert len(satirlar) == 8
    for i in range(8):
        assert f"(konu-{i})" in satirlar[i]
    assert "(konu-8)" not in konu_bolumu
    assert "(konu-9)" not in konu_bolumu
