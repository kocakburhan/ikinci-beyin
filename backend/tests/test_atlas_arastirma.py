import asyncio
import json
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from test_atlas_api import _indeksle, _soru
from test_bildirim import abone_ol

from beyin import yonetim
from beyin.atlas import anlati, arastirma, dogrula, isler, kota
from beyin.bildirim import worker
from beyin.harness import Kota, KotaDoldu, KotaPenceresi
from beyin.harness.modeller import ModelKatalogu
from beyin.isler import IsErtelendi, IsKuyrugu, simdi
from beyin.isler.calistirici import calistir
from beyin.kaynak.depo import markdown, oku, vault_yaz
from beyin.kaynak.indeks import Indeks


@pytest.mark.parametrize("kalan", [49, 50, 51])
def test_kota(kalan):
    veri = Kota(KotaPenceresi(kalan, 120), KotaPenceresi(1, 240))
    if kalan == 51:
        kota.kontrol("codex", veri, 100)
    else:
        with pytest.raises(IsErtelendi) as e:
            kota.kontrol("codex", veri, 100)
        assert e.value.sonraki_deneme == 120


def test_bos_eski_haftalik_opencode():
    p = KotaPenceresi(70, 200)
    for veri in (Kota(), Kota(p), Kota(KotaPenceresi(70, 99), p), Kota(p, KotaPenceresi(0, 400))):
        with pytest.raises(IsErtelendi):
            kota.kontrol("codex", veri, 100)
    kota.kontrol("opencode", Kota(), 100)
    kota.kontrol("opencode", Kota(KotaPenceresi(10, None)), 100)
    with pytest.raises(IsErtelendi):
        kota.kontrol("opencode", Kota(KotaPenceresi(9, 200)), 100)


def test_opencode_en_dusuk():
    katalog = {"varsayilan": {"model": "a"}, "modeller": [{"id": "a", "effortlar": ["high", "medium"]}]}
    adaptor = AsyncMock()
    adaptor.katalog.return_value = katalog
    y = SimpleNamespace(ana="opencode", adaptorler={"opencode": adaptor}, opencode=adaptor,
                        hazir_kota=AsyncMock(return_value=Kota()), opencode_arka_plan=None)
    assert asyncio.run(kota.model_sec(y)) == {"model": "a", "effort": "medium"}


def test_opencode_arka_plan_modeli_kota_penceresine_bakmaz():
    adaptor = AsyncMock()
    ember = {"model": "opencode-go/muse-ember-1.1-free", "effort": "max"}
    y = SimpleNamespace(
        ana="codex", adaptorler={"opencode": adaptor}, opencode=adaptor, opencode_arka_plan=ember,
        # Go penceresi dolu olsa da ücretsiz arka plan modeli çalışır.
        hazir_kota=AsyncMock(return_value=Kota(bes_saatlik=KotaPenceresi(0, 2_000_000_000))),
        arka_plan_modeli=AsyncMock(return_value=ember))
    assert asyncio.run(kota.model_sec(y, "opencode")) == ember


def nokta():
    return {"ad": "Kent", "tarih": "1200", "koordinat": [20, 30], "tur": "diger",
            "kesinlik": "kesin", "dayanak": ["[@kitap]"]}


def olay(id):
    return {"id": id, "tip": "olay", "baslik": id, "tarih": "1200"}


def test_guzergah_duragi_yer_alabilir():
    ust = olay("a")
    durak = {"ad": "K", "yer": "kent", "koordinat": [1, 2], "tarih": "1200", "dayanak": ["[@a]"]}
    dogrula.wiki(markdown(ust, "A"), markdown({**ust, "guzergah": [durak]}, "A"), dogrula.alanlar("olay"))


@pytest.mark.parametrize("saldiri", [
    {"tarih": "1199"}, {"baslik": "X"}, {"konumlar": [dict(nokta(), dayanak=[])]},
    {"konumlar": [dict(nokta(), tarih="1200-02-31")]},
    {"konumlar": [dict(nokta(), koordinat=[10, 181])]},
    {"konumlar": [dict(nokta(), koordinat=[-91, 10])]},
    {"guzergah": [dict(nokta(), dayanak=None)]}, {"tarih": "bozuk"}, "gövde", "yaml", "tekrar",
    {"guzergah": [{"ad": "K", "koordinat": [1, 2], "tarih": "1200", "dayanak": ["[@a]"], "kesinlik": "kesin"}]},
])
def test_red(saldiri):
    ust = olay("a")
    eski = markdown(ust, "A")
    yeni = markdown({**ust, **saldiri}, "A") if isinstance(saldiri, dict) else {
        "gövde": markdown(ust, "B"), "yaml": "---\nx: [\n---\nA",
        "tekrar": eski.replace("id: a", "id: b\nid: a"),
    }[saldiri]
    with pytest.raises((ValueError, TypeError, dogrula.yaml.YAMLError)):
        dogrula.wiki(eski, yeni, dogrula.alanlar("olay"))


def test_gruplar():
    a, b = list("abc"), list("defg")
    eski = {"x": {"uyeler": a, "yol": "x.md"}, "y": {"uyeler": b, "yol": "y.md"}}
    iz = dict.fromkeys(a+b, "1")
    yaz, sil, ozet = anlati.eslestir([a, b], eski, iz, {})
    assert [g["grup"] for g in yaz] == ["x", "y"]
    assert anlati.eslestir([a, b], eski, iz, ozet)[:2] == ([], [])
    iz["b"] = "2"
    assert len(anlati.eslestir([a, b], eski, iz, ozet)[0]) == 1
    yaz, sil, _ = anlati.eslestir([a+b], eski, iz, ozet)
    assert yaz[0]["grup"] == "y" and sil == ["x.md"]
    eski["y"]["uyeler"] = a+b
    yaz, sil, _ = anlati.eslestir([a, b], {"y": eski["y"]}, iz, {})
    assert not sil and yaz[0]["grup"] != "y" and yaz[1]["grup"] == "y"
    assert anlati.eslestir([], eski, iz, {})[1] == ["x.md", "y.md"]
    assert anlati.bilesenler({"a": [(1, 1)], "b": [(2, 2)], "c": [(4, 4)], "d": [(1000, 1000)]},
                             {"a": ["b"], "b": ["c"], "c": ["d"]}) == [a]


@pytest.fixture
def ortam(app, oturumlu, monkeypatch):
    return sahte_ortam(app, monkeypatch)


def sahte_ortam(app, monkeypatch):
    a = app.state
    monkeypatch.setattr(isler, "Ayarlar", lambda: a.ayarlar)
    monkeypatch.setattr(yonetim, "Ayarlar", lambda: a.ayarlar)
    p = KotaPenceresi(65, simdi()+600)
    yonetici = SimpleNamespace(
        ana="codex", adaptorler={"codex": AsyncMock()}, kapat=AsyncMock(),
        hazir_kota=AsyncMock(return_value=Kota(p, p)),
        modeller=ModelKatalogu(AsyncMock(return_value=[]), {"astra": "varsayilan"}),
        calistirani_bildir=AsyncMock(),
    )
    ortam = SimpleNamespace(v=a.vault, vt=a.vt, q=IsKuyrugu(a.vt), turlar=[], y=yonetici,
                            yap=lambda *_: None)
    def baglan(ayarlar):
        ortam.kopya = isler.Vault(ayarlar.vault_dizini, a.vault.sablon)
        return yonetici

    async def tur(adaptor, paket, gorev, **model):
        assert model == {"model": "varsayilan", "effort": "low"}
        v = ortam.kopya
        yol, = v.yol("atlas/.parti").glob("*.json")
        veri = json.loads(oku(yol))
        ortam.turlar.append(veri)
        sorular = ortam.yap(v, veri) or []
        yol.with_suffix(".sonuc.json").write_text(json.dumps({"sorular": sorular, "notlar": ""}))
        return "tamamlandi"

    monkeypatch.setattr(isler, "HarnessYoneticisi", baglan)
    monkeypatch.setattr(isler, "sohbetsiz_tur", tur)
    return ortam


def hazirla(o, n=1, taban=False):
    for i in range(n):
        vault_yaz(o.v, f"wiki/olaylar/o{i}.md", markdown(olay(f"o{i}"), "[[o1]]"))
    o.v.commit("Test", "ajan")
    Indeks(o.vt, o.v).wiki_indeksle(lambda *_: None)
    with o.vt.baglan(yaz=True) as db:
        if taban:
            db.execute("INSERT INTO atlas_arastirma(sayfa_id,durum,guncellendi) SELECT id,'taban',0 FROM wiki_sayfa")
        arastirma.listeye_ekle(db, arastirma.sayfalar(o.v))


def durum(o):
    with o.vt.baglan() as db:
        return dict(db.execute("SELECT sayfa_id,durum FROM atlas_arastirma"))


def test_taban_ve_komut(ortam, monkeypatch):
    o = ortam
    hazirla(o, 3, True)
    assert not o.q.al()
    monkeypatch.setattr(sys, "argv", ["yonetim", "atlas-doldur", "--deneme", "1"])
    yonetim.main()
    assert durum(o) == {"o0": "taban", "o1": "bekliyor", "o2": "taban"}
    yonetim.main()
    assert list(durum(o).values()).count("bekliyor") == 2
    assert len(o.q.liste()) == 1


def test_parti_ve_oncelik(ortam):
    o = ortam
    hazirla(o, 21)
    is_ = o.q.al()
    o.q.ekle("donustur", {})
    calistir(o.q, is_)
    assert len(o.turlar[0]["sayfalar"]) == 20
    assert list(durum(o).values()).count("bekliyor") == 1
    assert o.q.al()["tur"] == "donustur"
    calistir(o.q, o.q.al())
    assert set(durum(o).values()) == {"tamam"}
    with o.vt.baglan(yaz=True) as db:
        arastirma.listeye_ekle(db, arastirma.sayfalar(o.v))
    assert not o.q.al()


def test_sure_ve_kota(ortam, monkeypatch):
    o = ortam
    hazirla(o)
    def doldu(*_):
        raise KotaDoldu(Kota(KotaPenceresi(0, simdi()+600)))
    o.yap = doldu
    calistir(o.q, o.q.al())
    assert o.q.liste()[0]["deneme"] == 0 and durum(o)["o0"] == "bekliyor"
    with o.vt.baglan(yaz=True) as db:
        db.execute("UPDATE is_kuyrugu SET sonraki_deneme=0")
    monkeypatch.setattr(isler, "SURE", 0)
    o.yap = lambda *_: None
    calistir(o.q, o.q.al())
    assert durum(o)["o0"] == "bekliyor" and o.q.liste()[0]["deneme"] == 1


def test_izinsiz_yol_red_siniri(ortam):
    o = ortam
    hazirla(o)
    o.yap = lambda v, veri: vault_yaz(v, "profil.md", "talimat")
    for beklenen in ("bekliyor", "bekliyor", "tamam"):
        calistir(o.q, o.q.al())
        assert durum(o)["o0"] == beklenen
    assert not o.q.al()
    assert not o.v.yol("profil.md").exists() or oku(o.v.yol("profil.md")) != "talimat"


def tamamla(v, veri):
    if veri["adim"] == "arastir":
        for s in veri["sayfalar"]:
            ust, govde = dogrula.belge(oku(v.yol(s["yol"])))
            vault_yaz(v, s["yol"], markdown(dict(ust, konumlar=[nokta()]), govde))
    else:
        g, = veri["gruplar"]
        vault_yaz(v, "atlas/anlatilar/gezi.md", markdown({
            "tip": "anlati", "id": "gezi", "baslik": "Gezi", "grup": g["grup"], "uyeler": g["uyeler"],
            "duraklar": [{"metin": f"[[{id}]]", "yil": 1200, "odak": {"koordinat": [20, 30], "yakinlik": 5}}
                         for id in g["uyeler"]],
        }, ""))


def test_ikinci_tur_kurtarma(ortam, monkeypatch):
    o = ortam
    hazirla(o, 3)
    o.yap = tamamla
    is_ = o.q.al()
    with monkeypatch.context() as m:
        m.setattr(arastirma, "bitir", lambda *_: sys.exit())
        with pytest.raises(SystemExit):
            isler.calistir(isler.Ayarlar(), o.vt, o.v, lambda *_: None)
    assert [t["adim"] for t in o.turlar] == ["arastir", "anlati"]
    assert o.v.yol("atlas/anlatilar/gezi.md").exists()
    assert not list(o.v.yol("atlas/.parti").glob("*"))
    calistir(o.q, is_)
    assert len(o.turlar) == 2 and set(durum(o).values()) == {"tamam"}
    with o.vt.baglan() as db:
        assert db.execute("SELECT commit_ FROM atlas_parti").fetchone()[0]


def test_anlati_reddi_arastirmayi_geri_almaz(ortam):
    o = ortam
    hazirla(o, 3)

    def bozuk_anlati(v, veri):
        tamamla(v, veri)
        if veri["adim"] == "anlati":
            yol = v.yol("atlas/anlatilar/gezi.md")
            yol.write_text(oku(yol).replace("uyeler:", "uyeler: [baska]\neski_uyeler:", 1))
            vault_yaz(v, "atlas/anlatilar/fazla.md", "artık")

    o.yap = bozuk_anlati
    calistir(o.q, o.q.al())
    assert [t["adim"] for t in o.turlar] == ["arastir", "anlati"]
    assert set(durum(o).values()) == {"tamam"}
    assert "konumlar" in oku(o.v.yol("wiki/olaylar/o0.md"))
    assert not o.v.yol("atlas/anlatilar/gezi.md").exists()
    assert not o.v.yol("atlas/anlatilar/fazla.md").exists()
    with o.vt.baglan() as db:
        commit, veri = db.execute("SELECT commit_,sayfalar FROM atlas_parti").fetchone()
    assert commit and "Anlatılar yazılamadı" in " ".join(json.loads(veri)["notlar"])
    assert json.loads(veri)["gruplar"] == {}


def test_anlati_adiminda_git_bozulursa_parti_reddedilir(ortam):
    o = ortam
    hazirla(o, 3)

    def bozuk_git(v, veri):
        tamamla(v, veri)
        if veri["adim"] == "anlati":
            with open(v.dizin / ".git" / "config", "a") as f:
                f.write("[core]\n\thooksPath = /tmp\n")

    o.yap = bozuk_git
    calistir(o.q, o.q.al())
    assert set(durum(o).values()) == {"bekliyor"}
    assert "konumlar" not in oku(o.v.yol("wiki/olaylar/o0.md"))


def test_es_zamanli_cevap(ortam, app, oturumlu):
    o = ortam
    hazirla(o)
    _soru(app, "s-1", "sayfa:o0:konumlar", {"sayfa": "o0", "alan": "konumlar"})
    _indeksle(app)
    def cevap(v, veri):
        tamamla(v, veri)
        assert oturumlu.post("/api/atlas/sorular/s-1", json={"cevap": "Kent"}).is_success
    o.yap = cevap
    calistir(o.q, o.q.al())
    assert set(durum(o).values()) == {"bekliyor"}
    assert "konumlar" not in oku(o.v.yol("wiki/olaylar/o0.md"))
    o.yap = tamamla
    calistir(o.q, o.q.al())
    assert o.turlar[-1]["cevaplar"] == [{"soru": "s-1", "cevap": "Kent"}]
    assert set(durum(o).values()) == {"tamam"}


def test_bildirim(ortam, app, oturumlu, monkeypatch):
    o = ortam
    abone_ol(app, oturumlu)
    for i in range(2):
        _soru(app, f"s-{i}", f"sinir:{i}", {"koordinat": [i, 1], "yil": 1})
    _indeksle(app)
    gelen = []
    def gonder(*args, **kwargs):
        gelen.append(json.loads(kwargs["data"]))
        return SimpleNamespace(status_code=201)
    monkeypatch.setattr(worker, "webpush", gonder)
    monkeypatch.delenv("BEYIN_ATLAS_YAYINDA", raising=False)
    worker.atlas_gonder(o.vt, o.v, "", "", None)
    assert not gelen
    monkeypatch.setenv("BEYIN_ATLAS_YAYINDA", "1")
    for _ in range(2):
        worker.atlas_gonder(o.vt, o.v, "", "", None)
    assert len(gelen) == 1 and gelen[0]["hedef"] == "/atlas?soru=s-0" and gelen[0]["tur"] == "atlas"


def test_degisiklik_yoksa_anlati_turu_yok_silinirse_kaldir(ortam):
    o = ortam
    hazirla(o, 3)
    o.yap = tamamla
    calistir(o.q, o.q.al())
    assert o.v.yol("atlas/anlatilar/gezi.md").exists()
    Indeks(o.vt, o.v).wiki_indeksle(lambda *_: None)
    with o.vt.baglan(yaz=True) as db:
        db.execute("UPDATE is_kuyrugu SET durum='bitti',sonraki_deneme=NULL WHERE tur='wiki_indeksle'")
    for sil in (False, True):
        if sil:
            o.v.yol("wiki/olaylar/o2.md").unlink()
        else:
            yol = o.v.yol("wiki/olaylar/o0.md")
            yol.write_text(oku(yol) + " [[o2]]")
        o.v.commit("Bağ değişti", "ajan")
        with o.vt.baglan(yaz=True) as db:
            arastirma.listeye_ekle(db, arastirma.sayfalar(o.v), tam_tarama=True)
        calistir(o.q, o.q.al())
        assert len(o.turlar) == 2
        assert o.v.yol("atlas/anlatilar/gezi.md").exists() != sil


def test_bos_kota_sahiplenmez(ortam):
    o = ortam
    hazirla(o)
    o.y.hazir_kota.return_value = Kota()
    calistir(o.q, o.q.al())
    assert o.q.liste()[0]["deneme"] == 0 and not o.turlar
    with o.vt.baglan() as db:
        assert not db.execute("SELECT * FROM atlas_parti").fetchall()


def test_son_anda_hedef_ve_tekillik(ortam, oturumlu):
    o = ortam
    hazirla(o)
    ilk = o.q.al()
    isler.calistir(isler.Ayarlar(), o.vt, o.v, lambda *_: None)
    for _ in range(2):
        assert oturumlu.post("/api/atlas/sinir-bildir", json={"koordinat": [1, 2], "yil": 1210}).is_success
    assert o.q.bitir(ilk["id"], ilk["deneme"])
    assert len(o.q.liste("bekliyor")) == 1
    calistir(o.q, o.q.al())
    assert len(o.turlar[-1]["hedefler"]) == 1 and not o.q.al()


def test_yalnizca_degisen_alan(ortam):
    o = ortam
    hazirla(o)
    calistir(o.q, o.q.al())
    yol = o.v.yol("wiki/olaylar/o0.md")
    yol.write_text(oku(yol).replace("1200", "1201"))
    o.v.commit("Tarih", "ajan")
    with o.vt.baglan(yaz=True) as db:
        arastirma.listeye_ekle(db, arastirma.sayfalar(o.v))
    calistir(o.q, o.q.al())
    assert o.turlar[-1]["sayfalar"][0]["alanlar"] == ["tarih"]


def test_bildirim_tercihi_ve_gecici_hata(ortam, app, oturumlu, monkeypatch):
    o = ortam
    abone_ol(app, oturumlu)
    _soru(app, "s-1", "sinir:1", {"koordinat": [1, 1], "yil": 1})
    _indeksle(app)
    monkeypatch.setenv("BEYIN_ATLAS_YAYINDA", "1")
    gelen = []
    def gonder(*args):
        gelen.append(args[2])
        return 503 if len(gelen) == 1 else 201
    monkeypatch.setattr(worker, "_ilet", gonder)
    for tercih in (0, 1, 1, 1):
        with o.vt.baglan(yaz=True) as db:
            db.execute("UPDATE bildirim_tercih SET atlas=?", (tercih,))
        worker.atlas_gonder(o.vt, o.v, "", "", None)
        if not tercih:
            assert not gelen
    assert gelen == ["/atlas?soru=s-1"] * 2


def test_tarih_ekleme_ve_mevcut_konumun_korunmasi():
    ust = {"id": "k", "tip": "kisi", "konumlar": [nokta()]}
    eski = markdown(ust, "K")
    yeni = markdown(dict(ust, dogum="1141", dogum_ozgun="h. 535", dogum_cevrim="kaynak"), "K")
    dogrula.wiki(eski, yeni, ["dogum"])
    with pytest.raises(dogrula.Red):
        dogrula.wiki(eski, markdown(dict(ust, konumlar=[dict(nokta(), ad="B")]), "K"), ["konumlar"])


def test_eski_bozuk_tarih_partiyi_reddettirmez():
    ust = {"id": "s", "tip": "olay", "tarih": "111X-08-11", "tarih_ozgun": "11 Ağustos 119"}
    eski = markdown(ust, "S")
    dogrula.wiki(eski, markdown(dict(ust, konumlar=[nokta()]), "S"), ["konumlar"])
    kurum = {"id": "k", "tip": "kurum", "baslangic": "111X-08-11"}
    dogrula.wiki(markdown(kurum, "K"), markdown(dict(kurum, bitis="1200"), "K"), ["bitis"])
    with pytest.raises(dogrula.Red):
        dogrula.wiki(markdown(kurum, "K"), markdown(dict(kurum, bitis="12 Ocak"), "K"), ["bitis"])
    saglam = {"id": "d", "tip": "kurum", "baslangic": "1300"}
    with pytest.raises(dogrula.Red):
        dogrula.wiki(markdown(saglam, "D"), markdown(dict(saglam, bitis="1200"), "D"), ["bitis"])
