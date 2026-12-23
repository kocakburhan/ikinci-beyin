"""Takvim bağlamının asistana verdiği davranış yönergesi ve ayar bilgileri (docs/TAKVIM.md §9.1)."""

from datetime import datetime

from beyin.kartlar import zamanlama
from beyin.takvim import zaman
from beyin.takvim.baglam import takvim_metni


def _saat(monkeypatch):
    an = datetime.fromisoformat("2026-12-16T10:00").replace(tzinfo=zaman.ISTANBUL)
    monkeypatch.setattr(zaman, "simdi", lambda: an)
    monkeypatch.setattr(zamanlama, "simdi_utc", lambda: an)


def test_takvim_sohbeti_dogrudan_yazar_genel_sohbet_sorar(istemci, app, monkeypatch):
    _saat(monkeypatch)
    vt, vault = app.state.vt, app.state.vault

    takvim = takvim_metni(vt, vault, genis=True)
    genel = takvim_metni(vt, vault, genis=False)

    assert "Bu sohbet takvim asistanıdır" in takvim
    assert "takvime doğrudan yaz" in takvim
    assert "ne zaman çalışmak istediğini sor" in genel
    assert "Bu sohbet takvim asistanıdır" not in genel
    # Yönerge genel sohbetin 1.500 karakterlik takvim bütçesinin başında kalmalı.
    assert genel.index("ne zaman çalışmak") < 600
    for metin in (takvim, genel):
        assert "çalışma saatleri 09:00–21:00" in metin
        assert "Saatli işler 30 dk önce hatırlatılır" in metin


def test_hatirlatma_kapaliysa_baglamda_belirtilir(istemci, app, monkeypatch):
    _saat(monkeypatch)
    vt, vault = app.state.vt, app.state.vault
    with vt.baglan(yaz=True) as db:
        db.execute("UPDATE takvim_ayari SET etkinlik_hatirlat_dk = NULL, calisma_baslangic = '08:00'")

    metin = takvim_metni(vt, vault)

    assert "Saatli işler hatırlatılmaz" in metin
    assert "çalışma saatleri 08:00–21:00" in metin
