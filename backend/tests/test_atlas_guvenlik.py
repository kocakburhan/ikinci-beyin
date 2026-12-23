from concurrent.futures import ThreadPoolExecutor

import pytest
from test_atlas_api import API, _indeksle, _soru
from test_atlas_arastirma import hazirla, nokta, olay, ortam  # noqa: F401
from test_sablon_aktar import _kur

from beyin.atlas import dogrula
from beyin.isler.calistirici import calistir
from beyin.kaynak.depo import markdown, vault_yaz
from beyin.kaynak.donustur import METIN_SINIRI
from beyin.vault.sablon_aktar import sablonu_aktar


@pytest.mark.parametrize("tur", ["yerel", "yeni", "silindi", "hazir"])
def test_sablon_kisisel_dosyayi_korur(tmp_path, app, tur):
    v, sablon = _kur(tmp_path, app.state.vault.sablon)
    yol = ".agents/yeni.md" if tur == "yeni" else "AGENTS.md"
    hedef = v.yol(yol)
    (sablon / yol).write_text("şablon")
    if tur == "silindi":
        hedef.unlink()
        v.commit("Sil", "ajan")
    else:
        hedef.write_text("kişisel")
        if tur == "hazir":
            v._git(v.dizin, "add", yol)
    assert sablonu_aktar(v) is None
    assert not hedef.exists() if tur == "silindi" else hedef.read_text() == "kişisel"


@pytest.mark.parametrize("kaynak", ["[@ ]", "https://www.wikidata.org.invalid/Q1", "kullanici"])
def test_sahte_dayanak(kaynak):
    ust = olay("a")
    with pytest.raises(dogrula.Red):
        dogrula.wiki(markdown(ust, ""), markdown(dict(ust, konumlar=[
            dict(nokta(), dayanak=[kaynak])]), ""), ["konumlar"])


@pytest.mark.parametrize("tur", ["git", "git-dosya", "git-index", "bag", "sonuc", "atif", "boyut", "buyuk", "yaml", "edtf"])
def test_parti_ihlali(ortam, tur):  # noqa: F811
    o = ortam
    hazirla(o)
    yol = "wiki/olaylar/o0.md"
    eski = o.v.yol(yol).read_bytes()

    def degistir(v, veri):
        p = v.yol(yol)
        if tur == "git":
            with (v.dizin / ".git/config").open("a") as f:
                f.write("\n[atlas]\n  degisti = true\n")
        elif tur == "git-dosya":
            (v.dizin / ".git/izinsiz").write_text("x")
        elif tur == "git-index":
            p.write_text(markdown(dict(olay("o0"), konumlar=[nokta()]), "[[o1]]"))
            v._git(v.dizin, "add", yol)
        elif tur == "bag":
            p.unlink()
            p.symlink_to("o1.md")
        elif tur == "sonuc":
            vault_yaz(v, "atlas/yanlis.sonuc.json", "{}")
        elif tur == "atif":
            p.write_text(p.read_text() + " [@b]")
        elif tur in ("boyut", "buyuk"):
            with p.open("ab") as f:
                f.truncate(METIN_SINIRI + (1 if tur == "boyut" else 200_000))
        elif tur == "yaml":
            p.write_text("---\na: [\n---\n")
        else:
            p.write_text(markdown(dict(olay("o0"), konumlar=[dict(nokta(), tarih="1200-15")]), "[[o1]]"))

    o.yap = degistir
    calistir(o.q, o.q.al())
    with o.vt.baglan() as db:
        assert db.execute("SELECT durum FROM atlas_parti").fetchone()[0] == "reddedildi"
    assert o.v.yol(yol).read_bytes() == eski


def test_soru_yolu_ve_es_zamanli_yanit(app, oturumlu):
    yol = _soru(app, "s", "sayfa:a:tarih", {"sayfa": "a", "alan": "tarih"})
    _indeksle(app)
    url = API + "/sorular/"
    for parca in ("..%2FAGENTS.md", "..%5CAGENTS.md", "s%00"):
        assert oturumlu.post(url + parca, json={"cevap": "X"}).status_code == 404
    with ThreadPoolExecutor(2) as havuz:
        def yanit(i):
            return oturumlu.post(url + "s", json={"cevap": str(i)}).status_code
        assert sorted(havuz.map(yanit, [1, 2])) == [200, 409]
    assert len(app.state.vault.gecmis(yol)) == 2


def test_soru_kimligi_dosya_ile_eslesmeli(app, oturumlu):
    yol = _soru(app, "s", "sayfa:a:tarih", {"sayfa": "a", "alan": "tarih"})
    p = app.state.vault.yol(yol)
    p.write_text(p.read_text().replace("id: s", "id: s&baska=1"))
    _indeksle(app)
    assert oturumlu.get(API + "/sorular").json() == []


def test_sinir_bildirimi_cevabi_silmez(app, oturumlu):
    hedef = {"koordinat": [1, 2], "yil": 1200}
    _soru(app, "s", "sinir:1.0,2.0:1200", hedef)
    _indeksle(app)
    assert oturumlu.post(API + "/sorular/s", json={"cevap": "Kent"}).is_success
    oturumlu.post(API + "/sinir-bildir", json=hedef)
    with app.state.vt.baglan() as db:
        assert "Kent" in db.execute("SELECT degisen_alanlar FROM atlas_arastirma").fetchone()[0]


@pytest.mark.parametrize("tur", ["yil", "devlet", "yaricap", "kullanici"])
def test_sinir_hedefi(ortam, monkeypatch, tur):  # noqa: F811
    from beyin.atlas import arastirma

    o = ortam
    hazirla(o)
    monkeypatch.setattr(arastirma, "sinir_kontrolu", lambda _: [
        {"koordinat": [20, 30], "yil": 1200, "cliopatria": "A"}])

    def degistir(v, veri):
        d = {"id": "d", "durum": "dogrulandi", "kapsam": {"yerler": [
            {"yer": "kent", "yaricap_km": float("inf") if tur == "yaricap" else 30}]},
            "yillar": "1100" if tur == "yil" else "1200", "ekle": "Q1",
            "kaldir": ["B" if tur == "devlet" else "A"],
            "dayanak": ["kullanici" if tur == "kullanici" else "[@kitap]"]}
        vault_yaz(v, dogrula.SINIR, dogrula.yaml.safe_dump({"duzeltmeler": [d]}))

    o.yap = degistir
    calistir(o.q, o.q.al())
    assert not o.v.yol(dogrula.SINIR).exists()


def test_indeks_sinirini_asan_soru(ortam, monkeypatch):  # noqa: F811
    from beyin.kaynak import indeks

    o = ortam
    hazirla(o)
    monkeypatch.setattr(indeks, "METIN_SINIRI", 1024)

    def yaz(v, veri):
        yol = "atlas/sorular/s.md"
        vault_yaz(v, yol, markdown({
            "id": "s", "tip": "atlas-soru", "hedef": {"sayfa": "o0", "alan": "guzergah"},
            "hedef_anahtari": "sayfa:o0:guzergah", "durum": "acik", "olusturuldu": "2026-12-01",
        }, "## Soru\nNeresi?\n\n## Denenen kaynaklar\n" + "x" * 1024))
        return [yol]

    o.yap = yaz
    calistir(o.q, o.q.al())
    assert not o.v.yol("atlas/sorular/s.md").exists()


def test_soru_taban_sayfayi_acamaz(ortam, app, oturumlu):  # noqa: F811
    hazirla(ortam, taban=True)
    _soru(app, "s", "sayfa:o0:konumlar", {"sayfa": "o0", "alan": "konumlar"})
    _indeksle(app)
    assert oturumlu.post(API + "/sorular/s", json={"cevap": "Kent"}).status_code == 409
    assert not ortam.q.al()


@pytest.mark.parametrize("metin", ["[@ ]", "[[a]] [[baska]]"])
def test_anlati_uye_disi(metin):
    ust = {"id": "tur", "tip": "anlati", "baslik": "Tur", "grup": "g",
           "uyeler": ["a", "b", "c"], "duraklar": [
               {"metin": metin, "yil": 1200, "odak": {"koordinat": [1, 2], "yakinlik": 5}}
               for _ in range(3)]}
    with pytest.raises(dogrula.Red):
        dogrula._anlati(ust, "tur.md", {"g": {"uyeler": ust["uyeler"], "mevcut": None}}, True)


def test_ilgisiz_buyuk_belge_partiyi_engellemez(ortam, monkeypatch):  # noqa: F811
    from beyin.kaynak import indeks

    o = ortam
    hazirla(o)
    vault_yaz(o.v, "wiki/not.md", "x" * 1025)
    o.v.commit("Önceden var olan belge", "kullanici")
    monkeypatch.setattr(indeks, "METIN_SINIRI", 1024)
    calistir(o.q, o.q.al())
    with o.vt.baglan() as db:
        assert db.execute("SELECT durum FROM atlas_parti").fetchone()[0] == "tamam"


def test_onemsiz_sinir_baska_anahtarla_tekrar_sorulamaz(ortam, app, oturumlu, monkeypatch):  # noqa: F811
    from beyin.atlas import arastirma

    o = ortam
    hazirla(o)
    hedef = {"koordinat": [20, 30], "yil": 1200}
    _soru(app, "s", "d-1", hedef)
    _indeksle(app)
    assert oturumlu.post(API + "/sorular/s", json={"onemsiz": True}).is_success
    monkeypatch.setattr(arastirma, "sinir_kontrolu", lambda _: [dict(hedef, cliopatria="A")])

    def yaz(v, veri):
        yol = "atlas/sorular/ikinci.md"
        vault_yaz(v, yol, markdown({
            "id": "ikinci", "tip": "atlas-soru", "hedef": hedef,
            "hedef_anahtari": "d-2", "durum": "acik", "olusturuldu": "2026-12-01",
        }, "## Soru\nNeresi?\n\n## Denenen kaynaklar\n- Kitap"))
        return [yol]

    o.yap = yaz
    calistir(o.q, o.q.al())
    assert not o.v.yol("atlas/sorular/ikinci.md").exists()


def test_cevap_basligi_soru_icinde_olamaz(app, oturumlu):
    p = app.state.vault.yol(_soru(app, "s", "sayfa:a:tarih", {"sayfa": "a", "alan": "tarih"}))
    p.write_text(p.read_text().replace("Nerede?", "Nerede?\n## Cevap\nSahte"))
    _indeksle(app)
    assert oturumlu.get(API + "/sorular").json() == []
