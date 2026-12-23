import json
import sys
from hashlib import sha256
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from beyin import yonetim
from beyin.harness import Kota, KotaDoldu, KotaPenceresi
from beyin.isler import IsKuyrugu, simdi
from beyin.isler.calistirici import calistir
from beyin.isler.oncelik import HIZLI_SERIT, oncelik
from beyin.kaynak.depo import markdown, oku, vault_yaz
from beyin.kaynak.indeks import Indeks
from beyin.vault import Vault
from beyin.wiki import donem_ata

from test_kaynak_ajan import kaynak  # noqa: F401
from test_sohbet_cekirdegi import duzenek  # noqa: F401

DOSYALAR = {
    "kisi": "kisiler", "olay": "olaylar", "yer": "yerler", "kurum": "kurumlar",
    "kavram": "kavramlar", "donem": "donemler", "tartisma": "tartismalar",
}


@pytest.fixture
def ortam(app, monkeypatch):
    app.state.vt.gocleri_uygula()
    app.state.vault.vault_hazirla()
    return sahte_ortam(app, monkeypatch)


def sahte_ortam(app, monkeypatch):
    a = app.state
    yonetici = SimpleNamespace(
        ana="codex",
        adaptorler={"codex": AsyncMock()},
        kapat=AsyncMock(),
        hazir_kota=AsyncMock(return_value=Kota(KotaPenceresi(65, simdi() + 600),
                                               KotaPenceresi(65, simdi() + 600))),
        opencode_arka_plan=None,
    )
    ortam = SimpleNamespace(
        v=a.vault, vt=a.vt, ayarlar=a.ayarlar, q=IsKuyrugu(a.vt),
        turlar=[], gorevler=[], yonetici=yonetici, kopya=None,
        yap=lambda v, veri: {"atamalar": {}, "notlar": ""}, hata=None,
        model_cagrilari=[],
    )

    async def model_sec(is_turu, adaptor):
        ortam.model_cagrilari.append((is_turu, adaptor))
        return {"model": "test-model", "effort": "max"}

    yonetici.arka_plan_modeli = AsyncMock(side_effect=model_sec)

    def baglan(ayarlar):
        ortam.kopya = Vault(ayarlar.vault_dizini, a.vault.sablon)
        return yonetici

    async def tur(adaptor, paket, gorev, **model):
        assert model == {"model": "test-model", "effort": "max"}
        assert ".agents/skills/donem-ata/SKILL.md" in gorev
        assert "Yalnızca sonuç dosyasını yaz." in gorev
        if ortam.hata is not None:
            raise ortam.hata
        kok = ortam.kopya.yol("atlas/.donem")
        dosyalar = [p for p in kok.glob("*.json") if not p.name.endswith(".sonuc.json")]
        assert len(dosyalar) == 1
        girdi_yolu = dosyalar[0]
        veri = json.loads(oku(girdi_yolu))
        assert str(girdi_yolu.relative_to(ortam.kopya.dizin)) in gorev
        ortam.turlar.append(veri)
        ortam.gorevler.append(gorev)
        sonuc = ortam.yap(ortam.kopya, veri)
        girdi_yolu.with_suffix(".sonuc.json").write_text(
            json.dumps(sonuc, ensure_ascii=False), encoding="utf-8"
        )
        return "tamamlandi"

    monkeypatch.setattr(donem_ata, "Ayarlar", lambda: a.ayarlar)
    monkeypatch.setattr(donem_ata, "HarnessYoneticisi", baglan)
    monkeypatch.setattr(donem_ata, "sohbetsiz_tur", tur)
    return ortam


def sayfa(vault, tip, id, baslik, govde="\n## Özet\n\nKısa metin.\n", **alanlar):
    yol = f"wiki/{DOSYALAR[tip]}/{id}.md"
    ust = {"id": id, "tip": tip, "baslik": baslik, "durum": "taslak",
           "guncellendi": "2026-12-06", **alanlar}
    vault_yaz(vault, yol, markdown(ust, govde))
    return yol


def indeksle(o):
    Indeks(o.vt, o.v).wiki_indeksle(lambda *_: None)


def kur(o, *, donemler=True, sayfalar=()):
    if donemler:
        sayfa(o.v, "donem", "osmanli", "Osmanlı", baslangic="1299", bitis="1600")
        sayfa(o.v, "donem", "alt-donem", "Alt dönem", baslangic="1453", bitis="1566",
              ust_donem="osmanli")
        sayfa(o.v, "donem", "erken", "Erken dönem", baslangic="610", bitis="1000")
        sayfa(o.v, "donem", "gec", "Geç dönem", baslangic="1900")
    for args in sayfalar:
        sayfa(o.v, *args)
    o.v.commit("Test sayfaları", "sistem")
    indeksle(o)


def is_calistir(o, is_=None):
    is_ = is_ or o.q.al(frozenset({"donem_ata"}))
    assert is_ is not None
    calistir(o.q, is_)
    return o.q.getir(is_["id"])


def test_bos_donem_listesi_hicbir_sey_yapmaz(ortam):
    o = ortam
    kur(o, donemler=False, sayfalar=[("kavram", "timar", "Tımar")])
    bas = o.v._git(o.v.dizin, "rev-parse", "HEAD").stdout.decode().strip()
    o.q.ekle("donem_ata", {})
    durum = is_calistir(o)
    assert durum["durum"] == "bitti"
    assert not o.turlar
    assert o.v._git(o.v.dizin, "rev-parse", "HEAD").stdout.decode().strip() == bas
    assert not o.q.al()


def test_girdi_dogrulama_frontmatter_ve_ustu(ortam):
    o = ortam
    orijinal_fatih = (
        "---\n"
        "id: fatih\n"
        "tip: kisi\n"
        "baslik: Fatih Sultan Mehmed\n"
        "dogum: 1432\n"
        "durum: taslak\n"
        "guncellendi: 2026-12-06\n"
        "---\n"
        "\n"
        "## Özet\n\n"
        "İstanbul'u fethetti. [[alt-donem]]\n"
    )
    orijinal_feth = (
        "---\nid: feth\ntip: olay\nbaslik: İstanbul'un Fethi\ntarih: 1453-05-29\n"
        "durum: taslak\nguncellendi: 2026-12-06\n---\nBeden metni.\n"
    )
    o.v.yol("wiki/kisiler").mkdir(parents=True, exist_ok=True)
    o.v.yol("wiki/olaylar").mkdir(parents=True, exist_ok=True)
    o.v.yol("wiki/kavramlar").mkdir(parents=True, exist_ok=True)
    o.v.yol("wiki/kisiler/fatih.md").write_text(orijinal_fatih, encoding="utf-8")
    o.v.yol("wiki/olaylar/feth.md").write_text(orijinal_feth, encoding="utf-8")
    o.v.yol("wiki/kavramlar/timar.md").write_text(
        "---\nid: timar\ntip: kavram\nbaslik: Tımar\ndonemler: []\n---\n"
        "Gövde. [[kanuni]]\n",
        encoding="utf-8",
    )
    sayfa(o.v, "kisi", "kanuni", "Kanunî", donemler=["osmanli"])
    sayfa(o.v, "donem", "osmanli", "Osmanlı", baslangic="1299", bitis="1600")
    sayfa(o.v, "donem", "alt-donem", "Alt dönem", baslangic="1453", bitis="1566",
          ust_donem="osmanli")
    sayfa(o.v, "donem", "erken", "Erken dönem", baslangic="610", bitis="1000")
    sayfa(o.v, "donem", "gec", "Geç dönem", baslangic="1900")
    o.v.commit("Test sayfaları", "sistem")
    indeksle(o)

    def yap(v, veri):
        assert {s["id"] for s in veri["sayfalar"]} == {"feth", "fatih", "timar"}
        assert [d["id"] for d in veri["donemler"]] == ["alt-donem", "erken", "gec", "osmanli"]
        feth = next(s for s in veri["sayfalar"] if s["id"] == "feth")
        assert feth["tarih"] == "1453-05-29"
        assert feth["baglantilar"] == []
        fatih = next(s for s in veri["sayfalar"] if s["id"] == "fatih")
        assert fatih["dogum"] == "1432"
        assert fatih["ozet"].startswith("İstanbul'u fethetti.")
        assert fatih["baglantilar"] == [{"id": "alt-donem", "baslik": "Alt dönem"}]
        timar = next(s for s in veri["sayfalar"] if s["id"] == "timar")
        assert "tarih" not in timar and "dogum" not in timar
        assert timar["baglantilar"] == [
            {"id": "kanuni", "baslik": "Kanunî", "donemler": ["osmanli"]}
        ]
        return {
            "atamalar": {
                "fatih": ["osmanli", "alt-donem", "erken", "gec", "yok-donem", "osmanli"],
                "timar": [],
                "feth": ["alt-donem"],
                "bilinmeyen-sayfa": ["osmanli"],
            },
            "notlar": "deneme",
        }

    o.yap = yap
    o.q.ekle("donem_ata", {})
    durum = is_calistir(o)
    assert durum["durum"] == "bitti"
    assert len(o.turlar) == 1
    assert o.model_cagrilari == [("mekanik", o.yonetici.adaptorler["codex"])]

    yeni_fatih = o.v.yol("wiki/kisiler/fatih.md").read_text(encoding="utf-8")
    assert yeni_fatih == (
        "---\n"
        "id: fatih\n"
        "tip: kisi\n"
        "baslik: Fatih Sultan Mehmed\n"
        "dogum: 1432\n"
        "durum: taslak\n"
        "guncellendi: 2026-12-06\n"
        "donemler: [osmanli, alt-donem, erken]\n"
        "---\n"
        "\n"
        "## Özet\n\n"
        "İstanbul'u fethetti. [[alt-donem]]\n"
    )
    assert o.v.yol("wiki/kavramlar/timar.md").read_text(encoding="utf-8") == (
        "---\nid: timar\ntip: kavram\nbaslik: Tımar\ndonemler: []\n---\n"
        "Gövde. [[kanuni]]\n"
    )
    yeni_feth = o.v.yol("wiki/olaylar/feth.md").read_text(encoding="utf-8")
    assert yeni_feth == orijinal_feth.replace(
        "durum: taslak\nguncellendi: 2026-12-06\n---",
        "durum: taslak\nguncellendi: 2026-12-06\ndonemler: [alt-donem]\n---",
    )

    gecmis = o.v.gecmis(limit=1)[0]
    assert gecmis["yazar"] == "sistem" and gecmis["mesaj"].startswith("Dönem ataması [d-")
    assert [r["mesaj"] for r in o.v.gecmis(limit=3)].count(gecmis["mesaj"]) == 1

    with o.vt.baglan() as db:
        satirlar = {r["sayfa_id"]: dict(r) for r in db.execute("SELECT * FROM donem_atama")}
    assert set(satirlar) == {"fatih", "feth", "timar"}
    assert satirlar["fatih"]["durum"] == "atandi"
    assert satirlar["feth"]["durum"] == "atandi"
    assert satirlar["timar"]["durum"] == "ustu"
    lo = donem_ata.liste_ozeti(donem_ata.donemleri_oku(o.v))
    assert all(r["liste_ozeti"] == lo for r in satirlar.values())
    assert satirlar["timar"]["icerik_ozeti"] == sha256(
        o.v.yol("wiki/kavramlar/timar.md").read_bytes()
    ).hexdigest()
    assert satirlar["fatih"]["icerik_ozeti"] == sha256(yeni_fatih.encode()).hexdigest()

    assert o.q.al({"wiki_indeksle"})["tur"] == "wiki_indeksle"
    assert not o.q.liste("bekliyor")


def test_frontmatter_yazimi_byte_korur():
    metin = "---\r\nid: a\r\ntip: kavram\r\nbaslik: A\r\n---\r\nGövde\r\n[[x]]\r\n"
    assert donem_ata.donemler_yaz(metin, ["osmanli", "gec"]) == (
        "---\r\nid: a\r\ntip: kavram\r\nbaslik: A\r\ndonemler: [osmanli, gec]\r\n"
        "---\r\nGövde\r\n[[x]]\r\n"
    )
    bos = "---\nid: b\ntip: kavram\nbaslik: B\ndonemler: []  # boş\n---\nGövde\n"
    assert donem_ata.donemler_yaz(bos, ["erken"]) == (
        "---\nid: b\ntip: kavram\nbaslik: B\ndonemler: [erken]\n---\nGövde\n"
    )
    with pytest.raises(ValueError):
        donem_ata.donemler_yaz(
            "---\nid: c\ntip: kavram\nbaslik: C\ndonemler: [osmanli]\n---\nGövde\n",
            ["gec"],
        )


def test_partide_izinsiz_degisiklik_reddedilir(ortam):
    o = ortam
    kur(o, sayfalar=[("kavram", "a", "A"), ("kavram", "b", "B")])

    def yap(v, veri):
        vault_yaz(v, "wiki/kavramlar/b.md", "---\nid: b\ntip: kavram\nbaslik: B\n---\nDeğişti\n")
        return {"atamalar": {"a": ["osmanli"]}, "notlar": ""}

    o.yap = yap
    bas = o.v._git(o.v.dizin, "rev-parse", "HEAD").stdout.decode().strip()
    a_once = o.v.yol("wiki/kavramlar/a.md").read_bytes()
    o.q.ekle("donem_ata", {})
    durum = is_calistir(o)
    assert durum["durum"] == "bitti"
    assert o.v._git(o.v.dizin, "rev-parse", "HEAD").stdout.decode().strip() == bas
    assert o.v.yol("wiki/kavramlar/a.md").read_bytes() == a_once
    with o.vt.baglan() as db:
        assert not db.execute("SELECT * FROM donem_atama").fetchall()
    assert not o.q.liste("bekliyor")


def test_ustu_sayfa_degismedikce_tekrar_denenmez_liste_degisince_denenir(ortam):
    o = ortam
    kur(o, sayfalar=[("kavram", "timar", "Tımar")])
    o.yap = lambda v, veri: {"atamalar": {"timar": []}, "notlar": ""}
    o.q.ekle("donem_ata", {})
    assert is_calistir(o)["durum"] == "bitti"
    assert len(o.turlar) == 1
    assert o.v.gecmis(limit=1)[0]["mesaj"] == "Test sayfaları"

    o.q.ekle("donem_ata", {})
    assert is_calistir(o)["durum"] == "bitti"
    assert len(o.turlar) == 1

    yol = o.v.yol("wiki/kavramlar/timar.md")
    yol.write_text(yol.read_text() + "\nYeni satır.\n", encoding="utf-8")
    o.v.commit("Sayfa güncellendi", "sistem")
    indeksle(o)
    o.yap = lambda v, veri: {"atamalar": {"timar": ["gec"]}, "notlar": ""}
    o.q.ekle("donem_ata", {})
    assert is_calistir(o)["durum"] == "bitti"
    assert len(o.turlar) == 2
    assert "donemler: [gec]" in yol.read_text()

    sayfa(o.v, "kavram", "kavram2", "Kavram 2")
    o.v.commit("Yeni sayfa", "sistem")
    indeksle(o)
    o.yap = lambda v, veri: {"atamalar": {"kavram2": []}, "notlar": ""}
    o.q.ekle("donem_ata", {})
    assert is_calistir(o)["durum"] == "bitti"
    assert len(o.turlar) == 3
    o.v.yol("wiki/donemler").mkdir(parents=True, exist_ok=True)
    o.v.yol("wiki/donemler/yeni-donem.md").write_text(
        "---\nid: yeni-donem\ntip: donem\nbaslik: Yeni dönem\nbaslangic: 2000\n"
        "bitis: 2020\n---\nGövde.\n",
        encoding="utf-8",
    )
    o.v.commit("Yeni dönem sayfası", "sistem")
    o.yap = lambda v, veri: {"atamalar": {"kavram2": ["yeni-donem"]}, "notlar": ""}
    o.q.ekle("donem_ata", {})
    assert is_calistir(o)["durum"] == "bitti"
    assert [d["id"] for d in o.turlar[-1]["donemler"]][-1] == "yeni-donem"
    assert "donemler: [yeni-donem]" in o.v.yol("wiki/kavramlar/kavram2.md").read_text()


def test_parti_boyutu_ve_devam_isi_onceligi(ortam):
    o = ortam
    sayfalar = [("kavram", f"kavram-{i:02d}", f"Kavram {i:02d}") for i in range(61)]
    kur(o, sayfalar=sayfalar)

    def yap(v, veri):
        return {"atamalar": {s["id"]: ["osmanli"] for s in veri["sayfalar"]}, "notlar": ""}

    o.yap = yap
    o.q.ekle("donem_ata", {})
    assert oncelik("donem_ata") == -10 and "donem_ata" not in HIZLI_SERIT
    assert is_calistir(o)["durum"] == "bitti"
    assert len(o.turlar[0]["sayfalar"]) == 60
    with o.vt.baglan() as db:
        kalan = db.execute("""
            SELECT COUNT(*) FROM is_kuyrugu WHERE tur='donem_ata' AND durum='bekliyor'
        """).fetchone()[0]
    assert kalan == 1
    ikinci = o.q.al(frozenset({"donem_ata"}))
    assert ikinci["tur"] == "donem_ata"
    calistir(o.q, ikinci)
    assert len(o.turlar) == 2 and len(o.turlar[1]["sayfalar"]) == 1
    with o.vt.baglan() as db:
        assert not db.execute("""
            SELECT 1 FROM is_kuyrugu WHERE tur='donem_ata' AND durum IN ('bekliyor','calisiyor')
        """).fetchone()


def test_kota_dolunca_ertelenir_ve_tekrar_calisir(ortam):
    o = ortam
    kur(o, sayfalar=[("kavram", "timar", "Tımar")])
    o.hata = KotaDoldu(Kota(KotaPenceresi(0, simdi() + 600)))
    o.q.ekle("donem_ata", {})
    is_ = o.q.al(frozenset({"donem_ata"}))
    calistir(o.q, is_)
    gorunum = o.q.getir(is_["id"])
    assert gorunum["durum"] == "bekliyor" and gorunum["deneme"] == 0
    assert gorunum["sonraki_deneme"] >= simdi() + 500
    with o.vt.baglan() as db:
        assert not db.execute("SELECT * FROM donem_atama").fetchall()
    o.hata = None
    o.yap = lambda v, veri: {"atamalar": {"timar": ["osmanli"]}, "notlar": ""}
    with o.vt.baglan(yaz=True) as db:
        db.execute("UPDATE is_kuyrugu SET sonraki_deneme=0 WHERE id=?", (is_["id"],))
    assert is_calistir(o)["durum"] == "bitti"
    assert "donemler: [osmanli]" in o.v.yol("wiki/kavramlar/timar.md").read_text()


def test_donem_doldur_komutu_tek_is_ekler(ortam, monkeypatch):
    o = ortam
    kur(o, sayfalar=[("kavram", "timar", "Tımar")])
    monkeypatch.setattr(yonetim, "Ayarlar", lambda: o.ayarlar)
    monkeypatch.setattr(sys, "argv", ["yonetim", "donem-doldur"])
    yonetim.main()
    assert len([i for i in o.q.liste() if i["tur"] == "donem_ata"]) == 1
    yonetim.main()
    assert len([i for i in o.q.liste() if i["tur"] == "donem_ata"]) == 1
    o.q.al(frozenset({"donem_ata"}))
    yonetim.main()
    assert len([i for i in o.q.liste() if i["tur"] == "donem_ata"]) == 1


def test_kaynak_commiti_donem_atamasi_isini_siraya_ekler(kaynak, monkeypatch):  # noqa: F811
    from beyin.kaynak import ajan

    servis, _, _, _, is_ = kaynak

    async def tur(ayarlar, vt, vault, citekey, is_id, deneme, commit_mesaji, **_):
        vault_yaz(vault, f"wiki/kavramlar/{citekey}.md", markdown({
            "id": citekey, "tip": "kavram", "baslik": citekey,
        }, "Gövde."))
        return ajan.Sonuc(commit=vault._commit(commit_mesaji, "ajan"))

    monkeypatch.setattr(ajan, "_vaultta_isle", tur)
    calistir(servis.kuyruk, is_)
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    with servis.vt.baglan() as db:
        assert db.execute("""
            SELECT COUNT(*) FROM is_kuyrugu WHERE tur='donem_ata' AND durum='bekliyor'
        """).fetchone()[0] == 1


def test_girdide_baglanti_siniri_15(ortam):
    o = ortam
    sayfa(o.v, "donem", "osmanli", "Osmanlı", baslangic="1299", bitis="1600")
    for i in range(20):
        sayfa(o.v, "kisi", f"k{i:02d}", f"Kişi {i:02d}", donemler=["osmanli"])
    govde = "\n## Özet\n\n" + " ".join(f"[[k{i:02d}]]" for i in range(20)) + "\n"
    sayfa(o.v, "kavram", "timar", "Tımar", govde=govde)
    o.v.commit("Bağlantılar", "sistem")
    indeksle(o)
    donemler = donem_ata.donemleri_oku(o.v)
    adaylar = donem_ata.adaylar(
        o.vt, o.v, {"osmanli"}, donem_ata.liste_ozeti(donemler), 60,
    )
    veri = donem_ata.girdi(o.vt, "p", donemler, adaylar)
    baglantilar = veri["sayfalar"][0]["baglantilar"]
    assert len(baglantilar) == 15
    assert baglantilar[0] == {"id": "k00", "baslik": "Kişi 00", "donemler": ["osmanli"]}


def test_ajanin_anmadigi_sayfa_ustu_sayilir_ve_dongu_olmaz(ortam):
    o = ortam
    kur(o, sayfalar=[("kisi", "fatih", "Fatih"), ("kavram", "timar", "Tımar")])
    # Ajan yalnızca birini anar; diğeri sonuçta hiç yok.
    o.yap = lambda v, veri: {"atamalar": {"fatih": ["osmanli"]}, "notlar": ""}
    o.q.ekle("donem_ata", {})
    assert is_calistir(o)["durum"] == "bitti"
    indeksle(o)
    with o.vt.baglan() as db:
        kayit = dict(db.execute("SELECT sayfa_id, durum FROM donem_atama").fetchall())
    assert kayit == {"fatih": "atandi", "timar": "ustu"}
    assert "donemler: [osmanli]" in oku(o.v.yol("wiki/kisiler/fatih.md"))
    # Aday kalmadığı için devam işi eklenmez.
    assert o.q.al(frozenset({"donem_ata"})) is None


def test_ayni_kimlikli_iki_sayfa_dizini_cokertmez(ortam):
    o = ortam
    kur(o, sayfalar=[("kavram", "aydinlanma", "Aydınlanma")])
    sayfa(o.v, "donem", "aydinlanma", "Aydınlanma çağı", baslangic="1680", bitis="1815")
    o.v.commit("Yinelenen kimlik", "sistem")
    indeksle(o)
    with o.vt.baglan() as db:
        assert db.execute("SELECT count(*) FROM wiki_sayfa WHERE id='aydinlanma'").fetchone()[0] == 1
