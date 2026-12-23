"""Sözleşme §3 arka uç API, kart düzenleme ve soru çeşitleri testleri."""

import asyncio
import json
from datetime import UTC, datetime, timedelta

import pytest

from beyin.harness import Kota, KotaPenceresi
from beyin.isler import ISLEYICILER, IsErtelendi
from beyin.kartlar import cesit, isler, zamanlama
from beyin.kartlar.ayristir import Kart, KartOnbellegi
from beyin.kaynak.depo import markdown


def _ders_olustur(oturumlu, proje_id="osmanli", ad="Osmanlı Tarihi"):
    cevap = oturumlu.post("/api/projeler", json={"id": proje_id, "ad": ad, "tur": "ders"})
    assert cevap.status_code == 201, cevap.json()


def _kartlar_yaz(app, proje_id, icerik):
    yol = app.state.vault.yol(f"dersler/{proje_id}/kartlar.md")
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(icerik, encoding="utf-8")
    app.state.vault.commit("Kartlar yazıldı", "ajan")


def _ders_md_yaz(app, proje_id, ust):
    yol = app.state.vault.yol(f"dersler/{proje_id}/ders.md")
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(markdown(ust, "\n## Notlar\n"), encoding="utf-8")
    app.state.vault.commit("Ders güncellendi", "ajan")


def test_kart_ekle_guncelle_sil_ve_dogrulama(app, oturumlu):
    _ders_olustur(oturumlu)

    # Geçersiz kart biçimleri 422 gecersiz_kart döner.
    for bozuk in (
        {"soru": "İlk satır\n---\nİkinci", "cevap": "Cevap"},
        {"soru": "**S:** Ön ekli", "cevap": "Cevap"},
        {"soru": "Soru?", "cevap": "Satır 1\n**C:** Satır 2"},
        {"soru": "Soru?", "cevap": "<!-- kart:123456 -->"},
        {"soru": "   ", "cevap": "Cevap"},
    ):
        yanit = oturumlu.post("/api/kartlar/osmanli", json=bozuk)
        assert yanit.status_code == 422
        assert yanit.json()["hata"] == "gecersiz_kart"

    # Kart ekleme -> 201 Flashcard, kullanici yazarıyla commit.
    eklenen = oturumlu.post(
        "/api/kartlar/osmanli",
        json={
            "soru": "Tımar sistemi nedir?",
            "cevap": "Hizmet karşılığı verilen dirlik.",
            "konu_id": "timar",
            "kaynak": "[@inalcik1973, s. 109]",
        },
    )
    assert eklenen.status_code == 201, eklenen.json()
    kart = eklenen.json()
    kart_id = kart["kart_id"]
    assert kart["soru"] == "Tımar sistemi nedir?"
    assert kart["konu"]["id"] == "timar"
    assert kart["kaynak"] == "[@inalcik1973, s. 109]"
    assert app.state.vault.gecmis("dersler/osmanli/kartlar.md", limit=1)[0]["yazar"] == "kullanici"

    # Bir değerlendirme yap ki geçmiş korunduğunu doğrulayalım.
    assert oturumlu.post(f"/api/kartlar/osmanli/{kart_id}/tekrar", json={"derece": 3}).status_code == 200

    # Yanlış beklenen metin -> 409 kart_degisti.
    cakisma = oturumlu.put(
        f"/api/kartlar/osmanli/{kart_id}",
        json={
            "soru": "Yeni soru?",
            "cevap": "Yeni cevap.",
            "beklenen_soru": "Eski yanlış soru",
            "beklenen_cevap": "Hizmet karşılığı verilen dirlik.",
        },
    )
    assert cakisma.status_code == 409
    assert cakisma.json()["hata"] == "kart_degisti"

    # Doğru beklenen metinle güncelle -> kimlik, konu, kaynak ve geçmiş korunur.
    guncel = oturumlu.put(
        f"/api/kartlar/osmanli/{kart_id}",
        json={
            "soru": "Tımar düzeni nasıl işler?",
            "cevap": "Askeri hizmet karşılığı vergi geliri tahsisidir.",
            "beklenen_soru": "Tımar sistemi nedir?",
            "beklenen_cevap": "Hizmet karşılığı verilen dirlik.",
        },
    )
    assert guncel.status_code == 200, guncel.json()
    g = guncel.json()
    assert g["kart_id"] == kart_id
    assert g["soru"] == "Tımar düzeni nasıl işler?"
    assert g["konu"]["id"] == "timar"
    assert g["kaynak"] == "[@inalcik1973, s. 109]"
    assert g["son_tekrar"] is not None

    # İkinci kart ekle, ilkini sil -> ikinci kart ve ilk kartın geçmişi kalır.
    ikinci = oturumlu.post(
        "/api/kartlar/osmanli",
        json={"soru": "İltizam nedir?", "cevap": "Vergi toplama hakkının ihalesi."},
    ).json()
    sil = oturumlu.delete(f"/api/kartlar/osmanli/{kart_id}")
    assert sil.status_code == 204
    assert oturumlu.get(f"/api/kartlar/osmanli/{kart_id}").status_code == 404
    assert oturumlu.get(f"/api/kartlar/osmanli/{ikinci['kart_id']}").status_code == 200
    with app.state.vt.baglan() as db:
        assert db.execute(
            "SELECT COUNT(*) FROM kart_tekrar_gunlugu WHERE proje_id = 'osmanli' AND kart_id = ?",
            (kart_id,),
        ).fetchone()[0] == 1


def test_gosterim_dinlenen_ozet_tutarliligi_ve_sira_alanlari(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    simdi_ts = int(simdi.timestamp())
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    _ders_olustur(oturumlu)
    _ders_md_yaz(
        app,
        "osmanli",
        {
            "id": "osmanli",
            "tip": "ders",
            "sinavlar": [{"tur": "Vize", "tarih": "2027-01-10", "kapsam": "Hafta 1"}],
            "haftalar": [
                {"hafta": 1, "konu": "Kuruluş", "kaynaklar": [], "konular": ["kurulus"]},
                {"hafta": 2, "konu": "Dirlik", "kaynaklar": [], "konular": ["dirlik"]},
            ],
        },
    )
    _kartlar_yaz(
        app,
        "osmanli",
        "---\n<!-- kart:aa0001 -->\n**S:** Kuruluş sorusu?\n**C:** Kuruluş cevabı.\nKonu: [[kurulus]]\n"
        "---\n<!-- kart:aa0002 -->\n**S:** Basit soru?\n**C:** Basit cevap.\nKonu: [[dirlik]]\n"
        "---\n<!-- kart:aa0003 -->\n**S:** Zayıf gelecek soru?\n**C:** Zayıf cevap.\nKonu: [[dirlik]]\n",
    )

    with app.state.vt.baglan(yaz=True) as db:
        # aa0001: vadeli, sınav kapsamında (hafta 1)
        db.execute(
            "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) VALUES (?, ?, ?, ?, ?, ?)",
            ("osmanli", "aa0001", zamanlama.yeni_fsrs_karti("aa0001", simdi).to_json(), simdi_ts - 3600, "tekrar", simdi_ts - 5 * 86400),
        )
        # aa0002: basit kart (2x4, aralık 30 gün, gecikme 2 gün) -> dinlenen, özette sayılmaz!
        aralik = 30 * 86400
        vade2 = simdi_ts - 2 * 86400
        son2 = vade2 - aralik
        db.execute(
            "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) VALUES (?, ?, ?, ?, ?, ?)",
            ("osmanli", "aa0002", zamanlama.yeni_fsrs_karti("aa0002", simdi).to_json(), vade2, "tekrar", son2),
        )
        db.execute(
            "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
            ("osmanli", "aa0002", son2 - 20 * 86400, 4, "2026-11-01"),
        )
        db.execute(
            "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
            ("osmanli", "aa0002", son2, 4, "2026-11-20"),
        )
        # aa0003: vadesi gelecekte ama son derecesi 1 -> hafta=2 süzgecinde alıştırma olarak gelir
        db.execute(
            "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) VALUES (?, ?, ?, ?, ?, ?)",
            ("osmanli", "aa0003", zamanlama.yeni_fsrs_karti("aa0003", simdi).to_json(), simdi_ts + 5 * 86400, "tekrar", simdi_ts - 86400),
        )
        db.execute(
            "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
            ("osmanli", "aa0003", simdi_ts - 86400, 1, "2026-12-21"),
        )

    # Özet: aa0002 dinlendiği için vade=1 (yalnızca aa0001).
    ozet = oturumlu.get("/api/kartlar/ozet").json()
    assert ozet["vade"] == 1
    assert ozet["dersler"][0]["vade"] == 1

    # Sıra: yaklasan_sinav, dinlenen=1, tahmini_dk>=1, sebep="sinav".
    sira = oturumlu.get("/api/kartlar/sira").json()
    assert [k["kart_id"] for k in sira["kartlar"]] == ["aa0001"]
    assert sira["dinlenen"] == 1
    assert sira["tahmini_dk"] == 1
    assert sira["yaklasan_sinav"] == {
        "proje_id": "osmanli",
        "ders": "Osmanlı Tarihi",
        "tur": "Vize",
        "tarih": "2027-01-10",
        "kalan_gun": 19,
    }
    assert sira["kartlar"][0]["sebep"] == "sinav"
    assert sira["kartlar"][0]["cesit"] == 0
    assert sira["kartlar"][0]["gosterilen_soru"] == "Kuruluş sorusu?"
    assert sira["kartlar"][0]["alistirma"] is False

    # hafta=2 süzgeci: aa0003 alıştırma olarak gelir; günlüğe kayıt eklenmez.
    hafta_sira = oturumlu.get("/api/kartlar/sira", params={"proje_id": "osmanli", "hafta": 2}).json()
    assert [k["kart_id"] for k in hafta_sira["kartlar"]] == ["aa0003"]
    assert hafta_sira["kartlar"][0]["alistirma"] is True

    # Gösterim kaydı -> 204.
    gost = oturumlu.post(
        "/api/kartlar/gosterim",
        json={"kartlar": [{"proje_id": "osmanli", "kart_id": "aa0001"}]},
    )
    assert gost.status_code == 204
    with app.state.vt.baglan() as db:
        assert db.execute(
            "SELECT zaman FROM kart_gosterim WHERE proje_id = 'osmanli' AND kart_id = 'aa0001'"
        ).fetchone()[0] == simdi_ts


def test_inatci_kartlar_sirali(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli",
        "---\n<!-- kart:111111 -->\n**S:** İnatçı 1?\n**C:** C1\n"
        "---\n<!-- kart:222222 -->\n**S:** İnatçı 2?\n**C:** C2\n"
        "---\n<!-- kart:333333 -->\n**S:** Normal?\n**C:** C3\n",
    )
    t0 = int(datetime(2026, 12, 10, 10, 0, tzinfo=UTC).timestamp())
    with app.state.vt.baglan(yaz=True) as db:
        # 111111: 2 farklı günde gecikmeli gözlemde derece 1
        for gun_fark, derece in ((0, 3), (1, 1), (3, 1), (5, 2)):
            z = t0 + gun_fark * 86400
            db.execute(
                "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
                ("osmanli", "111111", z, derece, zamanlama.yerel_gun(datetime.fromtimestamp(z, UTC))),
            )
        # 222222: 3 farklı günde gecikmeli gözlemde derece 1 -> daha üstte gelmeli
        for gun_fark, derece in ((0, 3), (1, 1), (2, 1), (4, 1)):
            z = t0 + gun_fark * 86400
            db.execute(
                "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
                ("osmanli", "222222", z, derece, zamanlama.yerel_gun(datetime.fromtimestamp(z, UTC))),
            )
        # 333333: yalnızca 1 kez derece 1 -> inatçı değil
        for gun_fark, derece in ((0, 3), (1, 1), (3, 3)):
            z = t0 + gun_fark * 86400
            db.execute(
                "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
                ("osmanli", "333333", z, derece, zamanlama.yerel_gun(datetime.fromtimestamp(z, UTC))),
            )

    yanit = oturumlu.get("/api/kartlar/inatci", params={"proje_id": "osmanli"}).json()
    assert [(k["kart_id"], k["unutma_gunu"], k["son_derece"]) for k in yanit["kartlar"]] == [
        ("222222", 3, 1),
        ("111111", 2, 2),
    ]


def test_kart_cesidi_ayristirma_gunluk_sinir_ve_kota_erteleme(app, oturumlu, monkeypatch):
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    simdi_ts = int(simdi.timestamp())
    monkeypatch.setattr("beyin.kartlar.zamanlama.simdi_utc", lambda: simdi)

    assert "ajan_kart_cesidi" in ISLEYICILER

    _ders_olustur(oturumlu)
    _kartlar_yaz(
        app,
        "osmanli",
        "---\n<!-- kart:abc123 -->\n**S:** Tımar sistemi nedir?\n**C:** Hizmet karşılığı verilen dirlik düzeni.\n",
    )
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
            ("osmanli", "abc123", simdi_ts - 5 * 86400, 3, "2026-12-17"),
        )
        db.execute(
            "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) VALUES (?, ?, ?, ?, ?)",
            ("osmanli", "abc123", simdi_ts - 2 * 86400, 4, "2026-12-20"),
        )
        db.execute(
            "INSERT INTO kart_zamanlama (proje_id, kart_id, fsrs, vade, durum, son_tekrar) VALUES (?, ?, ?, ?, ?, ?)",
            ("osmanli", "abc123", zamanlama.yeni_fsrs_karti("abc123", simdi).to_json(), simdi_ts - 3600, "tekrar", simdi_ts - 2 * 86400),
        )

    # Kuyruğa günde en çok bir kez eklenir.
    ilk_is = cesit.cesit_isi_gerekirse_kuyruga_ekle(
        app.state.vt, app.state.vault, app.state.kuyruk, simdi_dt=simdi
    )
    assert ilk_is is not None
    assert cesit.cesit_isi_gerekirse_kuyruga_ekle(
        app.state.vt, app.state.vault, app.state.kuyruk, simdi_dt=simdi
    ) is None

    # Hata veren iş aynı gün yeniden kuyruğa girmez.
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("UPDATE is_kuyrugu SET durum = 'hata', sonraki_deneme = NULL, olusturuldu = ? WHERE id = ?", (simdi_ts, ilk_is))
    assert cesit.cesit_isi_gerekirse_kuyruga_ekle(
        app.state.vt, app.state.vault, app.state.kuyruk, simdi_dt=simdi
    ) is None

    # Model çıktısından bozuk/tekrarlayan/cevabı ele veren satırlar atılır, geçerliler kaydedilir.
    sahte_yanit = json.dumps([
        {
            "proje_id": "osmanli",
            "kart_id": "abc123",
            "cesitler": [
                "Tımar sistemi nedir?",  # asıl soruyla aynı -> atılır
                "Hizmet karşılığı verilen dirlik düzeni hangisidir?",  # cevabı içeriyor -> atılır
                "Osmanlı'da dirlik geliri hangi sistemle tahsis edilirdi?",
                "Sipahilere maaş yerine toprak geliri veren düzenin adı nedir?",
            ],
        },
        {"proje_id": "osmanli", "kart_id": "ffffff", "cesitler": ["Olmayan kart"]},
    ], ensure_ascii=False)

    kaydedilen = cesit.cesit_uret(
        app.state.ayarlar,
        app.state.vt,
        app.state.vault,
        lambda *_: None,
        model_cagirici=lambda *_: sahte_yanit,
    )
    assert kaydedilen == 1

    # /kartlar/sira artık çeşidi gösterir (2 kayıt olduğu için 2 % 3 = 2 -> 2. çeşit).
    sira = oturumlu.get("/api/kartlar/sira").json()
    assert sira["kartlar"][0]["cesit"] in (1, 2)
    assert sira["kartlar"][0]["gosterilen_soru"] != "Tımar sistemi nedir?"

    # Kart metni güncellenirse eski çeşit geçersiz kalır ve asıl soru gösterilir.
    assert oturumlu.put(
        "/api/kartlar/osmanli/abc123",
        json={
            "soru": "Tımar sistemi nasıl tanımlanır?",
            "cevap": "Hizmet karşılığı verilen dirlik düzeni.",
            "beklenen_soru": "Tımar sistemi nedir?",
            "beklenen_cevap": "Hizmet karşılığı verilen dirlik düzeni.",
        },
    ).status_code == 200
    sira_sonra = oturumlu.get("/api/kartlar/sira").json()
    assert sira_sonra["kartlar"][0]["cesit"] == 0
    assert sira_sonra["kartlar"][0]["gosterilen_soru"] == "Tımar sistemi nasıl tanımlanır?"

    # Kota azsa (kalan < %10) IsErtelendi fırlatır.
    class SahteAdaptor:
        async def baslat(self): pass
        async def kapat(self): pass

    class SahteYonetici:
        opencode_arka_plan = None
        def __init__(self, _ayarlar):
            self.adaptorler = {"codex": SahteAdaptor(), "opencode": SahteAdaptor()}
        async def hazir_kota(self, _secim):
            return Kota(bes_saatlik=KotaPenceresi(kalan_yuzde=5, sifirlanma_zamani=simdi_ts + 3600))

    monkeypatch.setattr("beyin.harness.yonetim.HarnessYoneticisi", SahteYonetici)
    with pytest.raises(IsErtelendi):
        asyncio.run(
            cesit._modelden_uret(
                app.state.ayarlar,
                app.state.vt,
                [Kart("osmanli", "abc123", "Soru?", "Cevap.", None, None)],
            )
        )


def test_geri_okunamayacak_cevap_yazilmaz(app, oturumlu):
    _ders_olustur(oturumlu)
    yanit = oturumlu.post(
        "/api/kartlar/osmanli", json={"soru": "Tımar nedir?", "cevap": "Dirlik.\nKaynak: bilmiyorum"},
    )
    assert yanit.status_code == 422
    assert yanit.json()["hata"] == "gecersiz_kart"
