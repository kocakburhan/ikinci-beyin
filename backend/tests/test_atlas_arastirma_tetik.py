from pathlib import Path

from test_bakim import _baslat, bakim_duzenegi  # noqa: F401
from test_kaynak_ajan import kaynak  # noqa: F401
from test_sohbet_cekirdegi import duzenek  # noqa: F401

from beyin.isler.calistirici import calistir
from beyin.kaynak import ajan
from beyin.kaynak.depo import markdown, vault_yaz


def _hazirla(vt):
    with vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO atlas_arastirma(sayfa_id,durum,guncellendi) VALUES ('eski','taban',0)")


def _yaz(vault):
    for id in ("eski", "yeni-olay"):
        vault_yaz(vault, f"wiki/olaylar/{id}.md", markdown({
            "id": id, "tip": "olay", "baslik": id, "tarih": 1210,
        }, "Gövde"))


def _kontrol(vt):
    with vt.baglan() as db:
        assert dict(db.execute("SELECT sayfa_id,durum FROM atlas_arastirma")) == {
            "eski": "taban", "yeni-olay": "bekliyor",
        }
        assert db.execute("SELECT COUNT(*) FROM is_kuyrugu WHERE tur='atlas_arastir'").fetchone()[0] == 1


def test_kaynak_yayimindan_sonra(kaynak, monkeypatch):  # noqa: F811
    servis, _, _, _, is_ = kaynak
    _hazirla(servis.vt)

    async def tur(ayarlar, vt, vault, citekey, is_id, deneme, commit_mesaji, **_):
        _yaz(vault)
        return ajan.Sonuc(commit=vault._commit(commit_mesaji, "ajan"))

    monkeypatch.setattr(ajan, "_vaultta_isle", tur)
    calistir(servis.kuyruk, is_)
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    _kontrol(servis.vt)


def test_bakim_yalnizca_siraya_ekler(bakim_duzenegi):  # noqa: F811
    app, client, _, kayip = bakim_duzenegi
    _hazirla(app.state.vt)
    _yaz(app.state.vault)
    app.state.vault.commit("Bakım örneği", "ajan")
    Path(str(kayip) + "-bakim").write_text("bos")
    kuyruk, is_ = _baslat(app, client)
    calistir(kuyruk, is_)
    assert kuyruk.getir(is_["id"])["durum"] == "bitti"
    _kontrol(app.state.vt)
