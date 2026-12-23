from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.harness import Kota, Olay
from beyin.harness.modeller import Model
from beyin.isler import IsKuyrugu
from beyin.sohbet import ozet
from beyin.sohbet.servis import sohbet_kayitlarini_sil
from beyin.vault import Vault
from beyin.zamanlayici import vadesi_gelenleri_ekle

SABLON = Path(__file__).resolve().parents[2] / "vault-sablonu"


def _ortam(tmp_path):
    ayarlar = Ayarlar(veri_dizini=tmp_path / "veri", vault_dizini=tmp_path / "vault")
    vt = Veritabani(ayarlar.db_yolu)
    vt.gocleri_uygula()
    vault = Vault(ayarlar.vault_dizini, SABLON)
    vault.vault_hazirla()
    (vault.dizin / "dersler/osmanli").mkdir(parents=True, exist_ok=True)
    (vault.dizin / "dersler/osmanli/_alan.md").write_text("# Osmanlı Tarihi\n\n## Son oturum\n", encoding="utf-8")
    vault._commit("Proje kartı", "kullanici")
    with vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO proje (id, ad, tur, arsivli, olusturuldu, guncellendi) VALUES (?, ?, ?, 0, 1, 1)",
            ("osmanli", "Osmanlı Tarihi", "ders"),
        )
    return ayarlar, vt, vault


def _sohbet_ve_turlar(vt, *, tur_sayisi=2, son_bitis=1000, proje_id="osmanli"):
    with vt.baglan(yaz=True) as db:
        sohbet_id = db.execute(
            "INSERT INTO sohbet (proje_id, ad, harness, son_etkinlik) VALUES (?, ?, 'codex', ?)",
            (proje_id, "Tımar sohbeti", son_bitis),
        ).lastrowid
        son_tur_id = None
        for i in range(tur_sayisi):
            zaman = son_bitis - (tur_sayisi - 1 - i) * 60
            k_id = db.execute(
                "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'kullanici', ?, ?)",
                (sohbet_id, f"Soru {i + 1}", zaman - 10),
            ).lastrowid
            a_id = db.execute(
                "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'asistan', ?, ?)",
                (sohbet_id, f"Cevap {i + 1}", zaman),
            ).lastrowid
            son_tur_id = db.execute("""
                INSERT INTO sohbet_turu
                    (sohbet_id, kullanici_mesaj_id, asistan_mesaj_id, durum, olusturuldu, baslangic, bitis)
                VALUES (?, ?, ?, 'tamamlandi', ?, ?, ?)
            """, (sohbet_id, k_id, a_id, zaman - 10, zaman - 9, zaman)).lastrowid
    return sohbet_id, son_tur_id


class _SahteTur:
    async def akisi_dinle(self):
        yield Olay("tur_bitti", durum="tamamlandi", metin="Özet tamamlandı.")

    async def kapat(self):
        pass


class _SahteAdaptor:
    def __init__(self, vault_dizini, eylem, kayit):
        self.vault_dizini = vault_dizini
        self.eylem = eylem
        self.kayit = kayit

    async def baslat(self):
        pass

    async def kapat(self):
        pass

    async def bagli_mi(self):
        return True

    async def kota_durumu(self):
        return Kota()

    async def oturum_ac(self, paket, **ayarlar):
        self.kayit.append(("oturum_ac", ayarlar))
        return "thr-ozet-1"

    async def mesaj_gonder(self, thread_id, gorev, **ayarlar):
        self.kayit.append(("mesaj_gonder", thread_id, ayarlar))
        self.eylem(self.vault_dizini)
        return _SahteTur()


class _SahteYonetici:
    def __init__(self, ayarlar, eylem, kayit):
        adaptor = _SahteAdaptor(ayarlar.vault_dizini, eylem, kayit)
        self.adaptorler = {"codex": adaptor, "opencode": adaptor}
        self.opencode = adaptor
        self.modeller = self

    async def liste(self):
        return {
            "luna": Model("gpt-6.1-luna", "Luna", "luna", ("low", "medium", "high", "max"), ""),
            "astra": Model("gpt-6.2-astra", "Astra", "astra", ("low", "medium", "high", "xhigh"), ""),
        }

    async def ayarlar(self, aile=None, model=None, effort=None):
        return {"model": model, "effort": effort}

    async def hazir_kota(self, secim):
        return Kota()

    async def calistirani_bildir(self, adaptor, ayarlar):
        pass

    async def kapat(self):
        pass


def test_89_90_dakika_siniri_ve_en_az_2_mesaj_ve_cift_is_yok(tmp_path):
    _, vt, _ = _ortam(tmp_path)
    son_bitis = 1_700_000_000
    sohbet_tek, _ = _sohbet_ve_turlar(vt, tur_sayisi=1, son_bitis=son_bitis)
    sohbet_iki, son_tur_iki = _sohbet_ve_turlar(vt, tur_sayisi=2, son_bitis=son_bitis)

    # 89 dakika sonra kuyruğa girmez.
    vadesi_gelenleri_ekle(vt, zaman=son_bitis + 89 * 60)
    assert IsKuyrugu(vt).liste() == []

    # 89 dk 59 sn sonra da girmez.
    vadesi_gelenleri_ekle(vt, zaman=son_bitis + 90 * 60 - 1)
    assert IsKuyrugu(vt).liste() == []

    # 90 dakika dolunca yalnızca en az 2 kullanıcı mesajı olan sohbet girer; tek mesajlı girmez.
    # Eşzamanlı çağrılarda çift iş oluşmaz.
    with ThreadPoolExecutor(max_workers=4) as havuz:
        sonuclar = [
            havuz.submit(ozet.ozet_islerini_ekle, vt, zaman=son_bitis + 90 * 60)
            for _ in range(4)
        ]
        assert sum(s.result() for s in sonuclar) == 1

    with vt.baglan() as db:
        isler = db.execute("SELECT tur, yuk, durum FROM is_kuyrugu").fetchall()
    assert len(isler) == 1
    assert isler[0]["tur"] == ozet.IS_TURU
    assert json.loads(isler[0]["yuk"]) == {"sohbet_id": sohbet_iki, "son_tur_id": son_tur_iki}

    # Aynı anahtar için tekrar çağrı çift iş eklemez.
    assert ozet.ozet_islerini_ekle(vt, zaman=son_bitis + 120 * 60) == 0
    assert sohbet_tek != sohbet_iki


def test_suren_tur_varken_kuyruga_girmez(tmp_path):
    _, vt, _ = _ortam(tmp_path)
    son_bitis = 1_700_000_000
    sohbet_id, _ = _sohbet_ve_turlar(vt, tur_sayisi=2, son_bitis=son_bitis)
    with vt.baglan(yaz=True) as db:
        k_id = db.execute(
            "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'kullanici', 'Devam', ?)",
            (sohbet_id, son_bitis + 10),
        ).lastrowid
        db.execute("""
            INSERT INTO sohbet_turu (sohbet_id, kullanici_mesaj_id, durum, olusturuldu)
            VALUES (?, ?, 'suruyor', ?)
        """, (sohbet_id, k_id, son_bitis + 10))

    assert ozet.ozet_islerini_ekle(vt, zaman=son_bitis + 90 * 60) == 0


def test_izinli_yazma_degisiklik_karti_ve_en_dusuk_model(tmp_path, monkeypatch):
    ayarlar, vt, vault = _ortam(tmp_path)
    son_bitis = 1_700_000_000
    sohbet_id, son_tur_id = _sohbet_ve_turlar(vt, tur_sayisi=2, son_bitis=son_bitis)
    assert ozet.ozet_islerini_ekle(vt, zaman=son_bitis + 90 * 60) == 1

    kayit = []

    def eylem(kopya_dizini: Path):
        (kopya_dizini / "gunluk").mkdir(parents=True, exist_ok=True)
        (kopya_dizini / "gunluk/2026-12-22.md").write_text("## 14:00 · Osmanlı Tarihi\n- Tımar çalışıldı.\n", encoding="utf-8")
        (kopya_dizini / "dersler/osmanli/_alan.md").write_text("# Osmanlı Tarihi\n\n## Son oturum\n- Tımar sohbeti\n", encoding="utf-8")
        (kopya_dizini / "profil/kurallar.md").write_text("- Örneklerle anlat.\n", encoding="utf-8")

    monkeypatch.setattr(ozet, "HarnessYoneticisi", lambda a: _SahteYonetici(a, eylem, kayit))

    kuyruk = IsKuyrugu(vt)
    is_ = kuyruk.al()
    assert is_ is not None
    ozet.calistir(ayarlar, vt, vault, is_["yuk"], lambda *_: None)
    assert kuyruk.bitir(is_["id"], is_["deneme"])

    # Mekanik olmayan varsayılan modelin (astra) en düşük düzeyi (low) kullanıldı.
    assert ("oturum_ac", {"model": "gpt-6.2-astra", "effort": "low"}) in kayit
    assert (vault.dizin / "gunluk/2026-12-22.md").is_file()
    assert "Tımar sohbeti" in (vault.dizin / "dersler/osmanli/_alan.md").read_text(encoding="utf-8")

    with vt.baglan() as db:
        kart = db.execute("SELECT * FROM degisiklik_karti WHERE is_id = ?", (is_["id"],)).fetchone()
    assert kart is not None
    assert kart["durum"] == "bekliyor"


def test_izinsiz_dosyaya_yazinca_reddedilir(tmp_path, monkeypatch):
    ayarlar, vt, vault = _ortam(tmp_path)
    son_bitis = 1_700_000_000
    _sohbet_ve_turlar(vt, tur_sayisi=2, son_bitis=son_bitis)
    assert ozet.ozet_islerini_ekle(vt, zaman=son_bitis + 90 * 60) == 1

    kayit = []

    def eylem(kopya_dizini: Path):
        (kopya_dizini / "gunluk").mkdir(parents=True, exist_ok=True)
        (kopya_dizini / "gunluk/2026-12-22.md").write_text("## 14:00 · Osmanlı Tarihi\n", encoding="utf-8")
        (kopya_dizini / "wiki/kavramlar").mkdir(parents=True, exist_ok=True)
        (kopya_dizini / "wiki/kavramlar/izinsiz.md").write_text("İzinsiz wiki yazımı", encoding="utf-8")

    monkeypatch.setattr(ozet, "HarnessYoneticisi", lambda a: _SahteYonetici(a, eylem, kayit))

    kuyruk = IsKuyrugu(vt)
    is_ = kuyruk.al()
    ozet.calistir(ayarlar, vt, vault, is_["yuk"], lambda *_: None)

    assert not (vault.dizin / "gunluk/2026-12-22.md").exists()
    assert not (vault.dizin / "wiki/kavramlar/izinsiz.md").exists()
    with vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM degisiklik_karti").fetchone()[0] == 0
        durum = db.execute("SELECT durum, hata_mesaji FROM is_kuyrugu WHERE id = ?", (is_["id"],)).fetchone()
    assert durum["durum"] == "hata"
    assert durum["hata_mesaji"] == ozet.IZINSIZ_DOSYA_HATASI


def test_yeni_mesaj_yarisinda_sonuc_atilir(tmp_path, monkeypatch):
    ayarlar, vt, vault = _ortam(tmp_path)
    son_bitis = 1_700_000_000
    sohbet_id, _ = _sohbet_ve_turlar(vt, tur_sayisi=2, son_bitis=son_bitis)
    assert ozet.ozet_islerini_ekle(vt, zaman=son_bitis + 90 * 60) == 1

    kayit = []

    def eylem(kopya_dizini: Path):
        (kopya_dizini / "gunluk").mkdir(parents=True, exist_ok=True)
        (kopya_dizini / "gunluk/2026-12-22.md").write_text("## 14:00 · Osmanlı Tarihi\n", encoding="utf-8")
        # Ajan çalışırken kullanıcı aynı sohbete yeni mesaj gönderir.
        with vt.baglan(yaz=True) as db:
            db.execute(
                "INSERT INTO mesaj (sohbet_id, rol, icerik, zaman) VALUES (?, 'kullanici', 'Bir soru daha', ?)",
                (sohbet_id, son_bitis + 91 * 60),
            )

    monkeypatch.setattr(ozet, "HarnessYoneticisi", lambda a: _SahteYonetici(a, eylem, kayit))

    kuyruk = IsKuyrugu(vt)
    is_ = kuyruk.al()
    ilerlemeler = []
    ozet.calistir(ayarlar, vt, vault, is_["yuk"], lambda y, m=None: ilerlemeler.append((y, m)))

    assert not (vault.dizin / "gunluk/2026-12-22.md").exists()
    with vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM degisiklik_karti").fetchone()[0] == 0
    assert (100, ozet.YENI_MESAJ_ATLANDI) in ilerlemeler


def test_silinen_sohbet_guvenle_atlanir(tmp_path, monkeypatch):
    ayarlar, vt, vault = _ortam(tmp_path)
    son_bitis = 1_700_000_000
    sohbet_id, _ = _sohbet_ve_turlar(vt, tur_sayisi=2, son_bitis=son_bitis)
    assert ozet.ozet_islerini_ekle(vt, zaman=son_bitis + 90 * 60) == 1

    with vt.baglan(yaz=True) as db:
        sohbet_kayitlarini_sil(db, sohbet_id)

    kayit = []
    monkeypatch.setattr(ozet, "HarnessYoneticisi", lambda a: _SahteYonetici(a, lambda _: None, kayit))

    kuyruk = IsKuyrugu(vt)
    is_ = kuyruk.al()
    ilerlemeler = []
    ozet.calistir(ayarlar, vt, vault, is_["yuk"], lambda y, m=None: ilerlemeler.append((y, m)))

    assert kayit == []
    assert (100, ozet.SILINEN_SOHBET_ATLANDI) in ilerlemeler
    with vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM degisiklik_karti").fetchone()[0] == 0


def test_eski_sohbet_topluca_ozetlenmez(tmp_path):
    _, vt, _ = _ortam(tmp_path)
    bitis = 1_700_000_000
    _sohbet_ve_turlar(vt, son_bitis=bitis)
    assert ozet.ozet_islerini_ekle(vt, zaman=bitis + ozet.GERIYE_BAKIS) == 0
    assert ozet.ozet_islerini_ekle(vt, zaman=bitis + ozet.GERIYE_BAKIS - 1) == 1


def test_uzun_sohbette_son_mesajlar_ve_sohbetin_gunu_korunur():
    mesajlar = [{"rol": "kullanici", "metin": "", "icerik": f"M{i:02d} " + "x" * 1500} for i in range(40)]
    an = ozet.datetime(2026, 12, 22, 23, 50, tzinfo=ozet.ISTANBUL)
    metin = ozet._gorev_metni({"proje_id": None, "ad": "Uzun"}, mesajlar, an)
    assert "M39 " in metin and "M00 " not in metin
    assert metin.index("M38 ") < metin.index("M39 ")
    assert "gunluk/2026-12-22.md" in metin


def test_olmayan_projeye_kart_acamaz(tmp_path, monkeypatch):
    ayarlar, vt, vault = _ortam(tmp_path)
    bas = vault._git(vault.dizin, "rev-parse", "HEAD").stdout.decode().strip()
    (vault.dizin / "dersler/uydurma").mkdir()
    (vault.dizin / "dersler/uydurma/_alan.md").write_text("# Uydurma\n", encoding="utf-8")
    try:
        ozet._degisiklikleri_dogrula(vault, bas)
    except ozet.IzinsizDegisiklik:
        return
    raise AssertionError("Olmayan projenin kartı kabul edildi.")
