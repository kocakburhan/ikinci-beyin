import json
from pathlib import Path

import pytest

from beyin.icerik import isler
from beyin.isler.calistirici import calistir

from test_sohbet_cekirdegi import duzenek, istekler

KOK = "/api/projeler/tarih-serisi/icerik"
AD = "2026-12-10-tımar.md"
TASLAK = f"{KOK}/taslaklar/{AD}"
DOSYA = f"icerik/tarih-serisi/taslaklar/{AD}"
YAYIN = f"icerik/tarih-serisi/yayinlananlar/{AD}"
HAM = """---
id: timar
tip: icerik
seri: tarih-serisi
baslik: Tımar düzeni
platform: instagram # Seri biçimi
bicim: karusel
dogrulama: bekliyor
yayin_durumu: taslak
yayin_tarihi: 2026-12-10
---
## İlk slayt

Tımar düzeni [@arsiv, s. 3]

```md
## Doğrulama notları
```

---

İkinci slayt.

## Kaynaklar

- [@arsiv, s. 3]

## Doğrulama notları

- Önceki not.
"""


@pytest.fixture
def seri(duzenek, monkeypatch):
    app, client, iz, _ = duzenek
    for kimlik, ad in [("tarih-serisi", "Tarih Serisi"), ("baska-seri", "Başka Seri")]:
        assert client.post("/api/projeler", json={"id": kimlik, "ad": ad, "tur": "icerik"}).status_code == 201

    vault = app.state.vault
    vault.yol(DOSYA).write_text(HAM)
    vault.yol("icerik/tarih-serisi/uslup.md").write_text("---\ntip: uslup\n---\n\nSade anlatım.")
    vault.yol("icerik/tarih-serisi/kararlar.md").write_text("## Uzunluk\n\nTek fikir.")
    kaynak = vault.yol("kaynaklar/arsiv/kaynak.md")
    kaynak.parent.mkdir()
    kaynak.write_text("---\ntip: kaynak\nbaslik: Arşiv defteri\nalanlar: [tarih-serisi]\n---\n")
    vault.commit("Örnek seri", "sistem")
    monkeypatch.setattr(isler, "servis", lambda: (app.state.ayarlar, app.state.vt, vault))
    return app, client, iz


def test_seri_ve_taslaklar_yalnizca_headden_okunur(seri):
    app, client, _ = seri
    vault = app.state.vault
    vault.yol(DOSYA).write_text(HAM.replace("Tımar düzeni", "Kaydedilmemiş başlık"))
    vault.yol("icerik/tarih-serisi/taslaklar/yeni.md").write_text(HAM)
    vault.yol("icerik/tarih-serisi/taslaklar/baglanti.md").symlink_to(vault.yol(DOSYA))
    baglanti = "icerik/tarih-serisi/taslaklar/baglanti.md"
    vault._git(vault.dizin, "add", "--", baglanti)
    vault._git(vault.dizin, "commit", "--only", "-m", "Örnek bağlantı", "--", baglanti)
    assert client.get(KOK).json() == {
        "ad": "Tarih Serisi",
        "alan": "## Şu anki durum\n\n## Açık sorular\n\n## Bu alanın kuralları\n\n## Son oturum",
        "uslup": "Sade anlatım.",
        "kararlar": "## Uzunluk\n\nTek fikir.",
    }
    liste = client.get(KOK + "/taslaklar?platform=instagram&durum=taslak").json()
    taslak, = liste["taslaklar"]
    assert taslak["baslik"] == "Tımar düzeni" and taslak["id"] == AD
    assert client.get(KOK + "/taslaklar?platform=x").json()["taslaklar"] == []
    assert client.get(KOK + "/taslaklar?durum=hazir").json()["taslaklar"] == []
    assert client.get(KOK + "/takvim").json() == [taslak]
    ayrinti = client.get(TASLAK).json()
    assert "## Doğrulama notları" in ayrinti["govde"]
    assert "İkinci slayt." in ayrinti["govde"]
    assert ayrinti["kaynaklar"] == "- [@arsiv, s. 3]"
    assert ayrinti["dogrulama_notlari"] == "- Önceki not."
    assert client.get(TASLAK.replace("tarih-serisi", "baska-seri")).status_code == 404
    assert client.get(KOK.replace("tarih-serisi", "osmanli")).status_code == 404
    assert client.get(KOK + "/taslaklar/baglanti.md").status_code == 404
    assert client.patch(TASLAK, json={"yayin_tarihi": "2026-12-11"}).status_code == 409
    assert "Kaydedilmemiş başlık" in vault.yol(DOSYA).read_text()
    client.cookies.clear()
    assert client.get(KOK).status_code == 401
    assert client.post(TASLAK + "/dogrula").status_code == 401


def test_yayin_gecidi_ve_takvim(seri):
    app, client, _ = seri
    vault = app.state.vault
    ilk_head = vault.gecmis(limit=1)[0]["commit"]
    cevap = client.patch(TASLAK, json={"yayin_durumu": "yayinlandi", "yayin_tarihi": "2026-12-12"})
    assert cevap.status_code == 409
    assert cevap.json()["mesaj"].startswith("Yayınlandı olarak işaretlemek")
    assert vault.gecmis(limit=1)[0]["commit"] == ilk_head
    assert client.patch(TASLAK, json={"yayin_durumu": "taslak"}).status_code == 200
    assert vault.gecmis(limit=1)[0]["commit"] == ilk_head
    for yuk in ({}, {"dogrulama": "tamam"}, {"yayin_tarihi": "2026-02-30"}, {"yayin_durumu": None}):
        assert client.patch(TASLAK, json=yuk).status_code == 422

    alakasiz = vault.yol("icerik/tarih-serisi/uslup.md")
    alakasiz.write_text("Kaydedilmemiş üslup.")
    vault._git(vault.dizin, "add", "--", "icerik/tarih-serisi/uslup.md")
    cevap = client.patch(TASLAK, json={"yayin_durumu": "hazir", "yayin_tarihi": None})
    assert cevap.status_code == 200
    assert cevap.json()["yayin_durumu"] == "hazir"
    assert "platform: instagram # Seri biçimi" in vault.yol(DOSYA).read_text()
    assert client.get(KOK + "/takvim").json() == []
    once, sonra = vault.gecmis(limit=2)
    assert once["yazar"] == "kullanici" and sonra["commit"] == ilk_head
    assert [d["yol"] for d in vault.degisiklik_ozeti(once["commit"])["dosyalar"]] == [DOSYA]
    assert vault._git(vault.dizin, "diff", "--cached", "--name-only").stdout.endswith(b"uslup.md\n")

    vault.yol(DOSYA).write_text(vault.yol(DOSYA).read_text().replace("dogrulama: bekliyor", "dogrulama: tamam"))
    dogrulama = vault._commit("Örnek doğrulama", "ajan", (DOSYA,))
    cevap = client.patch(TASLAK, json={"yayin_durumu": "yayinlandi", "yayin_tarihi": "2026-12-12"})
    assert cevap.status_code == 200 and cevap.json()["id"] == AD
    assert not vault.yol(DOSYA).exists() and vault.yol(YAYIN).exists()
    assert client.get(KOK + "/takvim").json()[0]["yayin_tarihi"] == "2026-12-12"
    kayit, ebeveyn = vault.gecmis(limit=2)
    assert kayit["yazar"] == "kullanici" and ebeveyn["commit"] == dogrulama
    assert {d["yol"] for d in vault.degisiklik_ozeti(kayit["commit"])["dosyalar"]} == {DOSYA, YAYIN}
    assert client.patch(TASLAK, json={"yayin_durumu": "hazir"}).status_code == 200
    assert vault.yol(DOSYA).exists() and not vault.yol(YAYIN).exists()


def _ajan_raporu(ayarlar, durum, not_):
    # Sohbet ve kaynak testlerindeki sahte RPC sunucusunu bu işin sonucu için ayarla.
    betik = Path(ayarlar.codex_ikili)
    sahte = betik.read_text().replace('assert p["sandbox"] == "danger-full-access"', 'assert p["sandbox"] == "read-only"')
    rapor = "DOGRULAMA_SONUCU " + json.dumps({
        "olgusal_iddia_yok": False, "iddialar": [{"durum": durum, "not": not_}],
    })
    sahte = sahte.replace(
        '        if icerik == "çök":',
        f'        if "DOGRULAMA_SONUCU" in icerik:\n            kaynak_raporu = {rapor!r}\n        if icerik == "çök":',
    )
    betik.write_text(sahte)


@pytest.mark.parametrize(("etiket", "not_", "durum"), [
    ("kaynakli", "Haslar [@arsiv, s. 3]", "tamam"),
    ("kaynakli", "Hayalî belge [@olmayan]", "eksik"),
    ("yanlis", "Yanlış tarih.", "eksik"),
])
def test_dogrulama_isi_sadece_taslak_notlarini_kaydeder(seri, etiket, not_, durum):
    app, client, iz = seri
    vault, kuyruk = app.state.vault, app.state.kuyruk
    _ajan_raporu(app.state.ayarlar, etiket, not_)
    girdi = client.get(TASLAK).json()
    cevap = client.post(TASLAK + "/dogrula")
    assert cevap.status_code == 202
    is_id = cevap.json()["is_id"]
    assert client.post(TASLAK + "/dogrula").json()["is_id"] == is_id
    assert client.get(TASLAK).json()["is"]["durum"] == "bekliyor"
    is_ = kuyruk.al()
    assert is_["id"] == is_id and is_["tur"] == "ajan_icerik_dogrula"
    calistir(kuyruk, is_)
    assert client.get(f"/api/isler/{is_id}").json()["ilerleme"] == 100
    cikti = client.get(TASLAK).json()
    for alan in ("govde", "kaynaklar", "yayin_durumu", "yayin_tarihi"):
        assert cikti[alan] == girdi[alan]
    assert cikti["is"]["durum"] == "bitti"
    assert cikti["dogrulama"] == durum and not_ in cikti["dogrulama_notlari"]
    assert "Önceki not" not in cikti["dogrulama_notlari"]
    kayit = vault.gecmis(limit=1)[0]
    assert kayit["yazar"] == "ajan"
    assert [d["yol"] for d in vault.degisiklik_ozeti(kayit["commit"])["dosyalar"]] == [DOSYA]
    thread, = istekler(iz, "thread/start")
    assert thread["params"]["sandbox"] == "read-only"
    tur, = istekler(iz, "turn/start")
    assert "icerik-uret/SKILL.md" in tur["params"]["input"][0]["text"]
    assert client.patch(TASLAK, json={"yayin_durumu": "yayinlandi"}).status_code == (200 if durum == "tamam" else 409)


def test_degisen_taslak_icin_is_sonucu_yazilmaz(seri):
    app, client, iz = seri
    vault, kuyruk = app.state.vault, app.state.kuyruk
    is_id = client.post(TASLAK + "/dogrula").json()["is_id"]
    vault.yol(DOSYA).write_text(HAM.replace("İkinci slayt.", "Yeni ikinci slayt."))
    commit = vault.commit("Taslak değişti", "ajan")
    calistir(kuyruk, kuyruk.al())
    is_ = client.get(f"/api/isler/{is_id}").json()
    assert is_["durum"] == "hata" and "Taslak değişti" in is_["hata_mesaji"]
    assert vault.gecmis(limit=1)[0]["commit"] == commit
    assert istekler(iz, "turn/start") == []
    assert client.post(TASLAK + "/dogrula").json()["is_id"] != is_id
