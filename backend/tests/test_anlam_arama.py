
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from starlette.websockets import WebSocketDisconnect

from beyin.arama import anlam
from beyin.ayarlar import Ayarlar
from beyin.isler.calistirici import calistir
from beyin.kaynak import api, indeks as indeks_modulu, isler
from beyin.kaynak.indeks import GOMME_GRUBU, Indeks
from beyin.kaynak.servis import Kaynaklar


class SahteGomucu:
    def __init__(self, ad="intfloat/multilingual-e5-small"):
        self.ad = ad
        self.girdiler = []

    def hazir_mi(self):
        return True

    def gom(self, metinler):
        self.girdiler.extend(metinler)
        return [self.vektor(metin) for metin in metinler]

    @staticmethod
    def vektor(metin):
        if "Land grants" in metin:
            return [10, 0]
        if metin.removeprefix("query: ").removeprefix("passage: ").startswith(("askerî hizmet", "Rütbe")):
            return [3, 1]
        return [0, 20]


@pytest.fixture
def servis(app, oturumlu, monkeypatch):
    kaynaklar = Kaynaklar(app.state.ayarlar, app.state.vt, app.state.vault)
    monkeypatch.setattr(isler, "servis", lambda: kaynaklar)
    return kaynaklar


def _grup_yurut(indeks, gomucu):
    # api sürecindeki döngünün bir adımı: bir grup eksik vektör üretilir.
    assert indeks.anlam_bekleyen_var(gomucu)
    assert indeks.anlam_indeksle(gomucu, lambda *_: None)


def _kaynak_indeksle(indeks, citekey, metin, proje="ders"):
    indeks.indeksle_dosya(f"kaynaklar/{citekey}/metin.md", metin=metin, alanlar=[proje])


def test_hibrit_arama_ceviri_rrf_filtreler_ve_alinti(oturumlu, servis, monkeypatch):
    gomucu = SahteGomucu()
    monkeypatch.setattr(api, "YerelGomucu", lambda _: gomucu)
    indeks = servis.indeks
    _kaynak_indeksle(indeks, "ingilizce", "<b>Land grants rewarded cavalrymen.</b> " + " " * 300 + "Son.")
    _kaynak_indeksle(indeks, "ortak", "Rütbe için askerî hizmet gerekliydi.")
    _kaynak_indeksle(indeks, "yalniz-sozcuk", "Askerî hizmet askerî hizmet askerî hizmet.")
    _kaynak_indeksle(indeks, "diger-proje", "Land grants rewarded cavalrymen.", "baska")
    indeks.indeksle_dosya("wiki/kavramlar/dirlik.md", metin="Land grants for cavalrymen.")
    assert not gomucu.girdiler

    _grup_yurut(indeks, gomucu)
    assert not indeks.anlam_bekleyen_var(gomucu)
    assert len(gomucu.girdiler) == 5 and all(m.startswith("passage: ") for m in gomucu.girdiler)
    assert indeks.ara("askerî hizmet", "kaynak", "ders")[0]["citekey"] == "yalniz-sozcuk"

    yanit = oturumlu.get("/api/ara", params={"q": " askerî hizmet ", "tur": "kaynak", "proje_id": "ders"})
    assert yanit.is_success
    sira = yanit.json()
    assert [s["citekey"] for s in sira] == ["ortak", "yalniz-sozcuk", "ingilizce"]
    assert set(sira[0]) == {"tur", "yol", "citekey", "baslik", "sayfa", "alinti", "proje_id"}
    assert all(s["proje_id"] is None for s in sira)
    assert "<mark>askerî</mark>" in sira[0]["alinti"]
    assert sira[-1]["alinti"].startswith("&lt;b&gt;Land grants")
    assert sira[-1]["alinti"].endswith("…")
    assert "<mark>" not in sira[-1]["alinti"]
    assert gomucu.girdiler[-1] == "query: askerî hizmet"
    assert [s["tur"] for s in indeks.ara("askerî hizmet", "wiki", "ders", gomucu=gomucu)] == ["wiki"]
    assert {s["citekey"] for s in indeks.ara("askerî hizmet", "hepsi", "baska", gomucu=gomucu)} == {
        "diger-proje", None,
    }


def test_model_degisiminde_tamamlama_ve_silinince_temizlik(servis, monkeypatch):
    indeks = servis.indeks
    yol = "wiki/kavramlar/dirlik.md"
    diger_yol = "wiki/kavramlar/timar.md"
    indeks.indeksle_dosya(yol, metin="Land grants rewarded cavalrymen.")
    indeks.indeksle_dosya(diger_yol, metin="Land grants financed cavalrymen.")
    onceki = SahteGomucu("eski")
    _grup_yurut(indeks, onceki)
    yeni = SahteGomucu("yeni")
    assert indeks.ara("askerî hizmet", "wiki", None, gomucu=yeni) == []
    monkeypatch.setattr(indeks_modulu, "GOMME_GRUBU", 1)
    _grup_yurut(indeks, yeni)
    assert indeks.ara("askerî hizmet", "wiki", None, gomucu=yeni)[0]["yol"] == yol
    assert indeks.ara("askerî hizmet", "wiki", None, gomucu=onceki) == []
    with indeks.vt.baglan() as db:
        assert [tuple(s) for s in db.execute("SELECT model, length(vektor) FROM kaynak_anlam")] == [("yeni", 8)]

    _grup_yurut(indeks, yeni)
    assert {s["yol"] for s in indeks.ara("askerî hizmet", "wiki", None, gomucu=yeni)} == {yol, diger_yol}
    indeks.indeksle_dosya(yol)
    indeks.indeksle_dosya(diger_yol)
    with indeks.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM kaynak_anlam").fetchone()[0] == 0
    assert not indeks.anlam_bekleyen_var(yeni)


def test_gomme_sirasinda_yeniden_indekslenen_parcaya_eski_vektor_yazilmaz(servis):
    indeks = servis.indeks
    _kaynak_indeksle(indeks, "degisen", "Land grants.")

    class DegisiklikYapanGomucu(SahteGomucu):
        def gom(self, metinler):
            _kaynak_indeksle(indeks, "degisen", "Bambaşka bir metin.")
            return super().gom(metinler)

    indeks.anlam_indeksle(DegisiklikYapanGomucu(), lambda *_: None)
    with indeks.vt.baglan() as db:
        assert db.execute("SELECT rowid, ozgun FROM kaynak_fts").fetchone()[:] == (1, "Bambaşka bir metin.")
        assert db.execute("SELECT count(*) FROM kaynak_anlam").fetchone()[0] == 0


def test_es_anlamlar_model_yokken_de_kaynak_ve_ansiklopedide_aranir(oturumlu, app, monkeypatch):
    def model_acilmasin(*args, **kwargs):
        pytest.fail("Testte gerçek model açılmamalı")

    monkeypatch.setattr(anlam, "_model_olustur", model_acilmasin)
    indeks = Indeks(app.state.vt, app.state.vault)
    yol = "wiki/kavramlar/timar.md"
    wiki = indeks.vault.yol(yol)
    wiki.parent.mkdir(parents=True, exist_ok=True)
    wiki.write_text(
        "---\nid: timar\ntip: kavram\nbaslik: Tımar\nesanlamlar: [Osmanlı dirliği, Timar System]\n---\n"
        "Atlı asker yetiştirilirdi.",
        encoding="utf-8",
    )
    indeks.vault.commit("Eşanlam testi", "ajan")
    indeks.wiki_indeksle(lambda *_: None)
    _kaynak_indeksle(indeks, "timar", "Tımar uygulamasının asker yetiştirmedeki payı.")

    yanit = oturumlu.get("/api/ara", params={"q": "Osmanlı dirliği asker"})
    assert yanit.is_success
    assert {s["tur"] for s in yanit.json()} == {"wiki", "kaynak"}
    assert all("<mark>Tımar</mark>" in s["alinti"] for s in yanit.json())
    assert oturumlu.get("/api/ara", params={"q": "timar system"}).json()
    assert oturumlu.get("/api/ara", params={"q": '"Osmanlı dirliği"'}).json() == []
    assert oturumlu.get("/api/ara", params={"q": "' * !"}).json() == []


def test_yerel_onbellek_yokken_indeks_isi_eklenmez_ve_fts_calisir(oturumlu, servis):
    gomucu = anlam.YerelGomucu(servis.ayarlar)
    _kaynak_indeksle(servis.indeks, "metin", "Sözcük eşleşmesi.")
    assert not gomucu.hazir_mi()
    assert not servis.indeks.anlam_bekleyen_var(gomucu)
    assert oturumlu.get("/api/ara", params={"q": "sözcük"}).json()[0]["citekey"] == "metin"


def test_model_ayarlari_ortamdan_okunur(monkeypatch, tmp_path):
    monkeypatch.setenv("BEYIN_ANLAM_MODELI", "sahte-e5")
    monkeypatch.setenv("BEYIN_ANLAM_ONBELLEGI", str(tmp_path))
    gomucu = anlam.YerelGomucu(Ayarlar())
    assert gomucu.ad == "sahte-e5" and gomucu.onbellek == tmp_path


def test_model_onbellegi_surec_basina_bir_kez_ve_cevrimdisi_acilir(monkeypatch, tmp_path):
    ayarlar = Ayarlar(anlam_onbellegi=tmp_path)
    gomucu = SahteGomucu()
    acilislar = []

    class SahteModel:
        def embed(self, metinler, *, batch_size):
            assert batch_size == 2
            yield from gomucu.gom(metinler)

    def model_olustur(ad, onbellek, *, sadece_yerel, tembel):
        acilislar.append((ad, onbellek, sadece_yerel, tembel))
        return SahteModel()

    monkeypatch.setattr(anlam, "_model_olustur", model_olustur)
    birinci = anlam.YerelGomucu(ayarlar)
    ikinci = anlam.YerelGomucu(ayarlar)
    assert birinci.hazir_mi()
    assert not gomucu.girdiler
    assert birinci.gom(["query: askerî hizmet"]) == [[3, 1]]
    assert ikinci.gom(["query: askerî hizmet"]) == [[3, 1]]
    assert acilislar == [(ayarlar.anlam_modeli, tmp_path, True, True)]


def test_bge_oneksiz_e5_onekli_ve_gomme_sinirli(servis):
    indeks = servis.indeks
    govde = "x" * (anlam.GOMME_METIN_SINIRI + 10)
    _kaynak_indeksle(indeks, "uzun", govde)
    for model, one_kaynak, one_sorgu in [
        ("intfloat/multilingual-e5-small", "passage: ", "query: "),
        ("BAAI/bge-m3", "", ""),
    ]:
        gomucu = SahteGomucu(model)
        indeks.anlam_indeksle(gomucu, lambda *_: None)
        indeks.ara("  sınır  ", "kaynak", None, gomucu=gomucu)
        assert gomucu.girdiler == [
            one_kaynak + govde[:anlam.GOMME_METIN_SINIRI - len(one_kaynak)],
            one_sorgu + "sınır",
        ]


def test_notlar_git_farkiyla_dizinlenir_degistirilir_ve_silinir(oturumlu, servis, monkeypatch):
    indeks, vault = servis.indeks, servis.vault
    sonuc = oturumlu.post("/api/projeler", json={"id": "donem", "ad": "Dönem", "tur": "ders"})
    assert sonuc.is_success

    def yaz(yol, metin):
        dosya = vault.yol(yol)
        dosya.parent.mkdir(parents=True, exist_ok=True)
        dosya.write_text(metin, encoding="utf-8")

    def dizinle():
        indeks.wiki_isi_gerekirse_ekle()
        is_ = servis.kuyruk.al()
        assert is_["tur"] == "wiki_indeksle"
        calistir(servis.kuyruk, is_)
        assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"

    def ara(q, **filtre):
        yanit = oturumlu.get("/api/ara", params={"q": q, "tur": "not", **filtre})
        assert yanit.is_success
        return yanit.json()

    dizinle()
    proje_notu = "dersler/donem/notlar/dirlik.md"
    proje_disi_not = "projeler/donem/notlar/uc.md"
    yollar = {
        proje_notu, proje_disi_not, "arastirmalar/konu/notlar/kayit.md", "yazim/eser/bolumler/giris.md",
        "icerik/seri/taslaklar/taslak.md", "gunluk/2026-12-09.md", "gelen-kutusu/hatirlatma.md",
    }
    for yol in yollar:
        yaz(yol, "Dirlik kaydı.")
    yaz(proje_notu, "---\nbaslik: Tımar notu\ngizli: bulunmazanahtar\n---\n# Düzen\nDirlik <b>& vergi</b>.")
    yaz(proje_disi_not, "```\n# Kod örneği\n```\n# Uç beyliği ###\nDirlik kaydı.")
    for yol in (
        "profil/not.md", "arsiv/not.md", "site/not.md", ".agents/not.md", ".claude/not.md",
        "dersler/donem/.gizli/not.md", "dersler/donem/arsiv/not.md", "gunluk/not.txt",
    ):
        yaz(yol, "Dirlik kaydı.")
    vault.commit("Test notları", "ajan")
    yaz("gunluk/kaydedilmedi.md", "Dirlik kaydı.")
    dizinle()

    sira = {s["yol"]: s for s in ara("dirlik")}
    assert set(sira) == yollar
    assert sira[proje_disi_not]["baslik"] == "Uç beyliği"
    assert sira["gelen-kutusu/hatirlatma.md"]["baslik"] == "hatirlatma"
    assert sira[proje_disi_not]["proje_id"] is None
    assert ara("bulunmazanahtar") == []
    assert ara("dirlik", proje_id="donem") == [{
        "tur": "not", "yol": proje_notu, "citekey": None, "baslik": "Tımar notu", "sayfa": None,
        "alinti": "Tımar notu\n# Düzen\n<mark>Dirlik</mark> &lt;b&gt;&amp; vergi&lt;/b&gt;.",
        "proje_id": "donem",
    }]
    assert ara("dirlik", proje_id="olmayan") == []

    gomucu = SahteGomucu("BAAI/bge-m3")
    indeks.anlam_indeksle(gomucu, lambda *_: None)
    assert all("bulunmazanahtar" not in metin for metin in gomucu.girdiler)
    assert {s["yol"] for s in indeks.ara("anlamsal", "not", "donem", gomucu=gomucu)} == {
        "dersler/donem/_alan.md", proje_notu,
    }
    okunanlar = []
    blob_oku = indeks._wiki_blob

    def blobu_kaydet(bas, yol):
        okunanlar.append(yol)
        return blob_oku(bas, yol)

    monkeypatch.setattr(indeks, "_wiki_blob", blobu_kaydet)
    vault.yol("gunluk/kaydedilmedi.md").unlink()
    vault.yol(proje_disi_not).unlink()
    yaz(proje_notu, "# Yeni başlık\nFerman değişikliği.")
    vault.commit("Test notları güncellendi", "ajan")
    dizinle()
    assert set(okunanlar) == {proje_notu, proje_disi_not}
    assert {s["yol"] for s in ara("dirlik")} == yollar - {proje_notu, proje_disi_not}
    assert ara("ferman", proje_id="donem")[0]["baslik"] == "Yeni başlık"
    with indeks.vt.baglan() as db:
        assert db.execute("""
            SELECT count(*) FROM kaynak_anlam a JOIN kaynak_fts f ON f.rowid = a.parca_id WHERE f.yol = ?
        """, (proje_notu,)).fetchone()[0] == 0


def test_ic_arama_anahtar_ip_ve_salt_okunur_islem(app):
    ayarlar = app.state.ayarlar
    ayarlar.http_api_ip = "172.30.240.3"
    ayarlar.ic_arama_api_ip = "172.30.240.18"
    ayarlar.ic_arama_ajan_ip = "172.30.240.19"
    ayarlar.ic_arama_icerik_ajan_ip = "172.30.240.20"
    basliklar = {"X-Beyin-Arama-Anahtari": "deneme-anahtari"}
    parametreler = {"q": "dirlik", "tur": "not", "sayi": 1}
    adres = "http://172.30.240.18:8000"
    yol = "/ic/ara"
    indeks = Indeks(app.state.vt, app.state.vault)

    def durum():
        with indeks.vt.baglan() as db:
            return tuple(db.iterdump()), indeks._git_bas()

    with TestClient(app, base_url=adres, client=("172.30.240.19", 42000)) as ajan:
        indeks.indeksle_dosya("gunluk/ilk.md", metin="Dirlik kaydı.")
        indeks.indeksle_dosya("gunluk/ikinci.md", metin="Başka dirlik kaydı.")
        onceki = durum()
        assert ajan.get(yol, headers=basliklar, params=parametreler).status_code == 403
        ayarlar.ic_arama_anahtari = SecretStr("deneme-anahtari")
        assert ajan.get(yol, params=parametreler).status_code == 403
        assert ajan.get(yol, headers={"X-Beyin-Arama-Anahtari": "yanlis"}).status_code == 403
        assert ajan.post(yol, headers=basliklar, json={"q": "dirlik"}).status_code == 405
        assert ajan.get("/api/saglik", headers=basliklar).status_code == 404
        with pytest.raises(WebSocketDisconnect) as kopma, ajan.websocket_connect("/api/sohbetler/1/akis"):
            pytest.fail("Arama arayüzü WebSocket bağlantısı kabul etti.")
        assert kopma.value.code == 1008
        yanit = ajan.get(yol, headers=basliklar, params=parametreler)
        assert yanit.is_success and yanit.headers["Cache-Control"] == "no-store"
        assert len(yanit.json()) == 1 and "<mark>Dirlik</mark>" in yanit.json()[0]["alinti"]
        assert durum() == onceki
        icerik_ajani = TestClient(app, base_url=adres, client=("172.30.240.20", 42000))
        assert icerik_ajani.get(yol, headers=basliklar, params=parametreler).is_success
        yabanci = TestClient(app, base_url=adres, client=("172.30.240.2", 42000))
        assert yabanci.get(yol, headers={**basliklar, "X-Forwarded-For": "172.30.240.19"}).status_code == 403
        assert ajan.get("http://172.30.240.3:8000/ic/ara", headers=basliklar).status_code == 403
        assert ajan.get("http://172.30.241.2:8000/api/saglik", headers=basliklar).status_code == 404


def test_uzun_notun_sonu_da_sozcuk_ve_anlam_dizinine_girer(servis):
    indeks = servis.indeks
    yol = "gunluk/uzun-not.md"
    govde = "Uzun bir not. " * 1000 + "Land grants rewarded cavalrymen. Nizamname."
    indeks.indeksle_dosya(yol, metin="---\nbaslik: Uzun tarih notu\n---\n" + govde)
    gomucu = SahteGomucu("BAAI/bge-m3")
    indeks.anlam_indeksle(gomucu, lambda *_: None)
    assert len(gomucu.girdiler) > 1
    assert all(len(p) <= anlam.GOMME_METIN_SINIRI for p in gomucu.girdiler)
    assert gomucu.girdiler[-1].endswith("Nizamname.")
    assert [s["yol"] for s in indeks.ara("nizamname", "not", None)] == [yol]
    assert [s["yol"] for s in indeks.ara("askerî hizmet", "not", None, gomucu=gomucu)] == [yol]
    assert [s["yol"] for s in indeks.ara("uzun tarih notu", "not", None)] == [yol]


def test_model_bosta_kalinca_bellekten_atilir_ve_yeniden_acilir(monkeypatch, tmp_path):
    ayarlar = Ayarlar(anlam_onbellegi=tmp_path)
    acilislar = []

    class SahteModel:
        def embed(self, metinler, *, batch_size):
            yield from ([1.0, 0.0] for _ in metinler)

    def model_olustur(ad, onbellek, *, sadece_yerel, tembel):
        acilislar.append(ad)
        return SahteModel()

    monkeypatch.setattr(anlam, "_model_olustur", model_olustur)
    monkeypatch.setitem(anlam._durum, "anahtar", None)
    gomucu = anlam.YerelGomucu(ayarlar)
    assert gomucu.gom(["a"]) == [[1.0, 0.0]]
    son = anlam._durum["son"]
    assert not anlam.bosta_birak(600, simdi=son + 599)
    assert anlam.bosta_birak(600, simdi=son + 601)
    assert anlam._durum["model"] is None
    assert not anlam.bosta_birak(600, simdi=son + 10_000)
    assert gomucu.gom(["b"]) == [[1.0, 0.0]]
    assert acilislar == [ayarlar.anlam_modeli, ayarlar.anlam_modeli]


def test_api_sureci_eksik_vektorleri_gruplar_halinde_uretir(servis):
    indeks = servis.indeks
    for i in range(GOMME_GRUBU + 3):
        _kaynak_indeksle(indeks, f"k{i}", f"Parça {i}.")
    gomucu = SahteGomucu()
    assert indeks.anlam_bekleyen_var(gomucu)
    assert indeks.anlam_indeksle(gomucu, lambda *_: None)
    assert indeks.anlam_bekleyen_var(gomucu)
    assert indeks.anlam_indeksle(gomucu, lambda *_: None)
    assert not indeks.anlam_bekleyen_var(gomucu)
    assert not indeks.anlam_indeksle(gomucu, lambda *_: None)
    assert servis.kuyruk.al() is None


def test_varsayilan_model_sikistirilmis_bge_m3(tmp_path):
    ayar = anlam._MODELLER[Ayarlar(anlam_onbellegi=tmp_path).anlam_modeli.lower()]
    assert ayar.kaynak == "BAAI/bge-m3" and ayar.boyut == 1024 and ayar.ek_dosyalar == ()
    assert anlam.gomulecek_metin(ayar.model, "metin", sorgu=True) == "metin"
    with pytest.raises(FileNotFoundError):
        anlam._model_olustur(ayar.model, tmp_path, sadece_yerel=True, tembel=True)


def test_model_dosyalari_beyin_paketine_bagli_degil(tmp_path):
    # İmaj derlenirken bu dosya tek başına çalışır; beyin içe aktarırsa model katmanı her ayar değişikliğinde bozulur.
    import ast
    from pathlib import Path
    import subprocess
    import sys

    from beyin.arama import model_dosyalari

    agac = ast.parse(Path(model_dosyalari.__file__).read_text())
    ice_aktarilanlar = [
        ad.name for dugum in ast.walk(agac) if isinstance(dugum, ast.Import) for ad in dugum.names
    ] + [dugum.module or "" for dugum in ast.walk(agac) if isinstance(dugum, ast.ImportFrom)]
    assert not [ad for ad in ice_aktarilanlar if ad.startswith("beyin") or ad == ""]
    betik = f"import runpy; runpy.run_path({model_dosyalari.__file__!r})"
    sonuc = subprocess.run([sys.executable, "-I", "-c", betik], capture_output=True, text=True,
                           env={"BEYIN_ANLAM_MODELI": "", "BEYIN_ANLAM_ONBELLEGI": str(tmp_path)})
    assert sonuc.returncode == 0, sonuc.stderr
