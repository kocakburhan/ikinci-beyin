import sys

import yaml
from test_atlas_api import API
from test_atlas_arastirma import durum, hazirla, olay, ortam, sahte_ortam, tamamla  # noqa: F401
from test_kaynak_ajan import kaynak  # noqa: F401
from test_sohbet_cekirdegi import duzenek  # noqa: F401

from beyin import yonetim
from beyin.atlas import arastirma, dogrula
from beyin.harness import Kota, KotaPenceresi
from beyin.isler import simdi
from beyin.isler.calistirici import calistir
from beyin.kaynak import ajan
from beyin.kaynak.depo import markdown, oku, vault_yaz


def test_kaynaktan_cevaba(kaynak, duzenek, monkeypatch):  # noqa: F811
    _, client, _, _, is_ = kaynak
    o = sahte_ortam(duzenek[0], monkeypatch)
    hazirla(o, 1, taban=True)
    taban = o.v.yol("wiki/olaylar/o0.md")
    eski = taban.read_bytes()

    async def yayin(ayarlar, vt, v, citekey, is_id, deneme, mesaj, **_):
        for id in ("a", "b", "c"):
            vault_yaz(v, f"wiki/olaylar/{id}.md", markdown(olay(id), f"[[b]] [@{citekey}]"))
        return ajan.Sonuc(commit=v._commit(mesaj, "ajan"))

    monkeypatch.setattr(ajan, "_vaultta_isle", yayin)
    monkeypatch.setattr(arastirma, "sinir_kontrolu", lambda _: [
        {"koordinat": [20, 30], "yil": 1200, "cliopatria": "A"}])
    calistir(o.q, is_)
    assert o.q.getir(is_["id"])["durum"] == "bitti"
    assert durum(o) == {"o0": "taban", **dict.fromkeys("abc", "bekliyor")}

    def calis(tur):
        is_ = o.q.al()
        assert is_["tur"] == tur
        calistir(o.q, is_)
        return o.q.getir(is_["id"])

    assert calis("wiki_indeksle")["durum"] == "bitti"
    sifir = simdi() + 600
    hafta = KotaPenceresi(1, sifir + 100)
    o.y.hazir_kota.return_value = Kota(KotaPenceresi(50, sifir), hafta)
    bekleyen = calis("atlas_arastir")
    assert bekleyen["sonraki_deneme"] == sifir and bekleyen["deneme"] == 0 and not o.turlar
    with o.vt.baglan(yaz=True) as db:
        assert not db.execute("SELECT 1 FROM atlas_parti").fetchone()
        db.execute("UPDATE is_kuyrugu SET sonraki_deneme=0 WHERE id=?", (bekleyen["id"],))
    o.y.hazir_kota.return_value = Kota(KotaPenceresi(51, sifir), hafta)

    def arastir(v, veri):
        tamamla(v, veri)
        if veri["adim"] == "anlati":
            return
        assert {s["yol"] for s in veri["sayfalar"]} == {f"wiki/olaylar/{i}.md" for i in "abc"}
        yol = "atlas/sorular/s.md"
        vault_yaz(v, yol, markdown({
            "id": "s", "tip": "atlas-soru", "hedef": {"sayfa": "a", "alan": "guzergah"},
            "hedef_anahtari": "sayfa:a:guzergah", "durum": "acik", "olusturuldu": "2026-12-01",
        }, "## Soru\nHangi yol?\n\n## Denenen kaynaklar\n- Kitap\n"))
        vault_yaz(v, dogrula.SINIR, yaml.safe_dump({"duzeltmeler": [{
            "id": "d", "kapsam": {"bolge": ["IRQ-1910"]}, "yillar": "1194/1258",
            "kaldir": ["A"], "ekle": "Q1", "dayanak": ["https://www.wikidata.org/wiki/Q1"],
            "durum": "dogrulandi",
        }]}))
        return ["s"]  # beceri sorunun kimliğini yazar

    o.yap = arastir
    assert calis("atlas_arastir")["durum"] == "bitti"
    assert [v["adim"] for v in o.turlar] == ["arastir", "anlati"]
    assert yaml.safe_load(oku(o.v.yol(dogrula.SINIR)))["duzeltmeler"][0]["ekle"] == "Q1"
    assert calis("wiki_indeksle")["durum"] == "bitti"
    kayitlar = client.get(API + "/kayitlar").json()["kayitlar"]
    assert {k["id"] for k in kayitlar if k["konumlar"]} == set("abc")
    assert client.get(API + "/anlatilar").json()[0]["durak_sayisi"] == 3
    assert client.get(API + "/sorular").json()[0]["soru"] == "Hangi yol?"
    assert client.post(API + "/sorular/s", json={"cevap": "Geçit"}).json()["durum"] == "cevaplandi"
    assert durum(o)["sayfa:a:guzergah"] == "bekliyor"
    o.yap = lambda *_: None
    # Doğrulanmış sınır düzeltmesi yayımlandı: sınır derlemesi sırada (derleyici bu testte yok).
    derle = o.q.al()
    assert derle["tur"] == "atlas_sinir_derle"
    with o.q.vt.baglan(yaz=True) as db:
        db.execute("DELETE FROM is_kuyrugu WHERE id = ?", (derle["id"],))
    assert calis("atlas_arastir")["durum"] == "bitti"
    assert o.turlar[-1]["cevaplar"] == [{"soru": "s", "cevap": "Geçit"}]
    assert o.turlar[-1]["sayfalar"][0]["alanlar"] == ["guzergah"]
    assert durum(o)["o0"] == "taban" and taban.read_bytes() == eski


def test_deneme_iki_kaynak_oncelikli(ortam, monkeypatch):  # noqa: F811
    o = ortam
    hazirla(o, 3, taban=True)
    o.q.ekle("ajan_kaynak_isle", {})
    monkeypatch.setattr(sys, "argv", ["yonetim", "atlas-doldur", "--deneme", "2"])
    yonetim.main()
    assert list(durum(o).values()).count("bekliyor") == 2
    assert o.q.al()["tur"] == "ajan_kaynak_isle"
    assert [is_["tur"] for is_ in o.q.liste("bekliyor")] == ["atlas_arastir"]
