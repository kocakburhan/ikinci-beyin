import json
from datetime import datetime

import pytest
from requests import Response

from beyin.bildirim import worker as push
from beyin.kartlar import zamanlama
from beyin.takvim import zaman
from beyin.takvim.worker import kontrol_et
from test_bildirim import abone_ol

KOK = "/api/takvim"


def istek(client, yontem, yol, kod, **ayarlar):
    cevap = client.request(yontem, KOK + yol, **ayarlar)
    assert cevap.status_code == kod, cevap.text
    return cevap.json() if cevap.content else None


def ekle(client, tur, **alanlar):
    return istek(client, "POST", f"/{tur}", 201, json={"baslik": "Takvim öğesi", **alanlar})


def dosya_yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit("Deneme verisi", "ajan")


@pytest.fixture
def saat(monkeypatch):
    def ayarla(deger):
        an = datetime.fromisoformat(deger).replace(tzinfo=zaman.ISTANBUL)
        monkeypatch.setattr(zaman, "simdi", lambda: an)
        monkeypatch.setattr(zamanlama, "simdi_utc", lambda: an)
        return an

    ayarla("2026-12-16T10:00")
    return ayarla


def _abone_hazirla(app, oturumlu):
    abone_ol(app, oturumlu)
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("UPDATE oturum SET bitis = 4102444800")


def _kuyruk(vt):
    with vt.baglan() as db:
        return [
            {
                "tur": r["tur"],
                "hedef": r["hedef"],
                "metin": r["metin"],
                "bitis": r["bitis"],
                "veri": json.loads(r["veri"]) if r["veri"] else None,
            }
            for r in db.execute("SELECT tur, hedef, metin, bitis, veri FROM bildirim_gonderim ORDER BY id")
        ]


def test_gorev_ve_etkinlik_hatirlatma_secenekleri_ve_yuk(oturumlu, app, saat, monkeypatch):
    vt, vault = app.state.vt, app.state.vault
    _abone_hazirla(app, oturumlu)
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sabah_ozeti=False, aksam_notu=False))

    g_vars = ekle(oturumlu, "gorevler", baslik="Tez girişini yaz", gun="2026-12-16", saat="14:00")
    g_ozel = ekle(oturumlu, "gorevler", baslik="Kaynak tara", gun="2026-12-16", saat="14:00", hatirlat=10)
    g_sifir = ekle(oturumlu, "gorevler", baslik="Ders başı", gun="2026-12-16", saat="14:00", hatirlat=0)
    ekle(oturumlu, "gorevler", baslik="Sessiz iş", gun="2026-12-16", saat="14:00", hatirlat="kapali")
    e_tekrar = ekle(oturumlu, "etkinlikler", baslik="Seminer", tarih="2026-12-16", baslangic="14:00", tekrar="haftalik")

    # Öneri öğesi gitmemeli, ama taşıma önerisi olan normal görev mevcut saatinde gitmeli.
    dosya = vault.yol("takvim/gorevler.md")
    dosya_yaz(
        vault, "takvim/gorevler.md", dosya.read_text(encoding="utf-8") + "\n"
        "<!-- gorev:aa11bb durum:acik gun:2026-12-16 saat:14:00 yazan:ai oneri -->\n## Öneri görevi\n\n"
        "<!-- gorev:cc22dd durum:acik gun:2026-12-16 saat:14:00 oneri_gun:2026-12-17 oneri_saat:15:00 yazan:kullanici -->\n"
        "## Taşıma önerili görev\n",
    )

    # 13:29'da henüz hiçbiri gitmez.
    kontrol_et(vt, vault, saat("2026-12-16T13:29"))
    assert _kuyruk(vt) == []

    # 13:30'da varsayılan (30 dk) görev, taşıma önerili görev ve tekrarlı etkinlik gider.
    t_1330 = saat("2026-12-16T13:30")
    kontrol_et(vt, vault, t_1330)
    # Tekrar çalıştırma tekilleşmeli.
    kontrol_et(vt, vault, t_1330)
    k = _kuyruk(vt)
    assert len(k) == 3

    by_key = {item["veri"]["anahtar"]: item for item in k}
    anahtar_g = f"gorev:{g_vars['id']}:2026-12-16T14:00"
    assert by_key[anahtar_g]["metin"] == "14:00'te başlıyor · 30 dk sonra"
    assert by_key[anahtar_g]["hedef"] == f"/takvim?gorunum=hafta&tarih=2026-12-16&ac=gorev:{g_vars['id']}"
    assert by_key[anahtar_g]["veri"] == {
        "baslik": "Tez girişini yaz",
        "etiket": f"takvim:{anahtar_g}",
        "anahtar": anahtar_g,
        "eylemler": ["ertele", "ac"],
        "zaman": int(t_1330.timestamp()),
    }
    assert by_key[anahtar_g]["bitis"] == int(saat("2026-12-16T14:00").timestamp())

    assert "gorev:cc22dd:2026-12-16T14:00" in by_key
    assert "gorev:aa11bb:2026-12-16T14:00" not in by_key

    anahtar_e = f"etkinlik:{e_tekrar['id']}:2026-12-16T14:00"
    assert by_key[anahtar_e]["hedef"] == f"/takvim?gorunum=hafta&tarih=2026-12-16&ac=etkinlik:{e_tekrar['id']}:2026-12-16"

    # 13:50'de özel (10 dk) görev gider.
    kontrol_et(vt, vault, saat("2026-12-16T13:50"))
    k = _kuyruk(vt)
    assert len(k) == 4
    assert k[-1]["veri"]["anahtar"] == f"gorev:{g_ozel['id']}:2026-12-16T14:00"
    assert k[-1]["metin"] == "14:00'te başlıyor · 10 dk sonra"

    # 14:00'te hatirlat:0 ("Şimdi başlıyor · 14:00") gider.
    kontrol_et(vt, vault, saat("2026-12-16T14:00"))
    k = _kuyruk(vt)
    assert len(k) == 5
    assert k[-1]["veri"]["anahtar"] == f"gorev:{g_sifir['id']}:2026-12-16T14:00"
    assert k[-1]["metin"] == "Şimdi başlıyor · 14:00"

    # Push gönderiminde ek veri alanları yükte yer alır.
    gonderilen = []

    def sahte_push(*args, **kwargs):
        gonderilen.append(json.loads(kwargs["data"]))
        cevap = Response()
        cevap.status_code = 201
        return cevap

    monkeypatch.setattr(push, "webpush", sahte_push)
    monkeypatch.setattr(push, "time", lambda: int(t_1330.timestamp()))
    assert push.siradakini_gonder(vt, "anahtar", "iletisim", None)
    assert gonderilen[0]["tur"] == "takvim"
    assert gonderilen[0]["eylemler"] == ["ertele", "ac"]
    assert "baslik" in gonderilen[0] and "etiket" in gonderilen[0]


def test_tamamlanan_silinen_tasinan_ve_telafi_penceresi(oturumlu, app, saat):
    vt, vault = app.state.vt, app.state.vault
    _abone_hazirla(app, oturumlu)
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sabah_ozeti=False, aksam_notu=False))

    g_tamam = ekle(oturumlu, "gorevler", baslik="Tamamlandı", gun="2026-12-16", saat="14:00")
    g_sil = ekle(oturumlu, "gorevler", baslik="Silindi", gun="2026-12-16", saat="14:00")
    g_tasi = ekle(oturumlu, "gorevler", baslik="Taşındı", gun="2026-12-16", saat="14:00")
    g_telafi = ekle(oturumlu, "gorevler", baslik="Telafi", gun="2026-12-16", saat="14:00")
    ekle(oturumlu, "gorevler", baslik="Başlamış", gun="2026-12-16", saat="13:34", hatirlat=5)

    istek(oturumlu, "PATCH", f"/gorevler/{g_tamam['id']}", 200, json={"durum": "tamam"})
    istek(oturumlu, "DELETE", f"/gorevler/{g_sil['id']}", 204)
    istek(oturumlu, "PATCH", f"/gorevler/{g_tasi['id']}", 200, json={"saat": "16:00"})

    # 13:35'te (hatırlatma 13:30, 5 dk gecikmeli telafi penceresi):
    # - tamamlanan/silinen/taşınan eski saatinde gitmez
    # - 13:34'te başlamış işin (hatırlatma 13:29) bildirimi gitmez
    # - Telafi görevi gider
    kontrol_et(vt, vault, saat("2026-12-16T13:35"))
    k = _kuyruk(vt)
    assert len(k) == 1
    assert k[0]["veri"]["anahtar"] == f"gorev:{g_telafi['id']}:2026-12-16T14:00"

    # 10 dk penceresinin dışında (13:40 -> 13:30 artık (13:30, 13:40] dışında) gitmez.
    ekle(oturumlu, "gorevler", baslik="Kaçan", gun="2026-12-16", saat="14:00")
    kontrol_et(vt, vault, saat("2026-12-16T13:40"))
    assert len(_kuyruk(vt)) == 1


def test_sessiz_saat_tercih_kapali_ve_gece_yarisi(oturumlu, app, saat):
    vt, vault = app.state.vt, app.state.vault
    _abone_hazirla(app, oturumlu)
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sabah_ozeti=False, aksam_notu=False))

    # 08:25'teki işin hatırlatması 07:55 (sessiz saatte). 07:55'te gitmez, 08:00'de pencere içinde gider.
    g_sabah = ekle(oturumlu, "gorevler", baslik="Sabah okuma", gun="2026-12-16", saat="08:25")
    kontrol_et(vt, vault, saat("2026-12-16T07:55"))
    assert _kuyruk(vt) == []
    kontrol_et(vt, vault, saat("2026-12-16T08:00"))
    k = _kuyruk(vt)
    assert len(k) == 1 and k[0]["veri"]["anahtar"] == f"gorev:{g_sabah['id']}:2026-12-16T08:25"

    # Gece yarısı geçişi: 17 Aralık 00:10'daki iş, sessiz saat 02:00'de başlıyorsa 16 Aralık 23:40'ta gider.
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sabah_ozeti=False, aksam_notu=False, sessiz_baslangic="02:00"))
    g_gece = ekle(oturumlu, "gorevler", baslik="Gece notu", gun="2026-12-17", saat="00:10")
    kontrol_et(vt, vault, saat("2026-12-16T23:39"))
    assert len(_kuyruk(vt)) == 1
    kontrol_et(vt, vault, saat("2026-12-16T23:40"))
    k = _kuyruk(vt)
    assert len(k) == 2 and k[-1]["veri"]["anahtar"] == f"gorev:{g_gece['id']}:2026-12-17T00:10"
    assert k[-1]["metin"] == "00:10'da başlıyor · 30 dk sonra"

    # Tercih kapalıysa hiçbir hatırlatma gitmez.
    with vt.baglan(yaz=True) as db:
        db.execute("UPDATE bildirim_tercih SET takvim = 0 WHERE id = 1")
    ekle(oturumlu, "gorevler", baslik="Kapalı tercih", gun="2026-12-17", saat="10:00")
    kontrol_et(vt, vault, saat("2026-12-17T09:30"))
    assert len(_kuyruk(vt)) == 2


def test_hatirlatma_api_erteleme_ve_kapatma(oturumlu, app, saat):
    vt, vault = app.state.vt, app.state.vault
    _abone_hazirla(app, oturumlu)
    ayar = istek(oturumlu, "GET", "/ayarlar", 200)
    istek(oturumlu, "PUT", "/ayarlar", 200, json=dict(ayar, sabah_ozeti=False, aksam_notu=False))

    saat("2026-12-16T13:35")
    g1 = ekle(oturumlu, "gorevler", baslik="İlk görev", gun="2026-12-16", saat="14:00")
    g2 = ekle(oturumlu, "gorevler", baslik="Akşam görevi", gun="2026-12-16", saat="23:45")
    e1 = ekle(oturumlu, "etkinlikler", baslik="Tekrarlı ders", tarih="2026-12-16", baslangic="15:00", tekrar="gunluk")

    # GET /hatirlatmalar: g1'in normal hatırlatması 13:30'da geçti; e1 (14:30) ve g2 (23:15, sessiz) listelenir.
    liste = istek(oturumlu, "GET", "/hatirlatmalar", 200, params={"gun_sayisi": 2})
    anahtarlar = [x["anahtar"] for x in liste]
    assert f"gorev:{g1['id']}:2026-12-16T14:00" not in anahtarlar
    assert f"etkinlik:{e1['id']}:2026-12-16T15:00" in anahtarlar
    assert f"etkinlik:{e1['id']}:2026-12-17T15:00" in anahtarlar
    g2_kayit = next(x for x in liste if x["id"] == g2["id"])
    assert g2_kayit["sessiz"] is True and g2_kayit["ertelendi"] is False

    # g1'i 10 dk ertele (13:45'e).
    g1_anahtar = f"gorev:{g1['id']}:2026-12-16T14:00"
    istek(oturumlu, "POST", "/hatirlatmalar/ertele", 204, json={"anahtar": g1_anahtar, "dk": 10})
    liste = istek(oturumlu, "GET", "/hatirlatmalar", 200, params={"gun_sayisi": 1})
    assert liste[0]["anahtar"] == g1_anahtar
    assert liste[0]["ertelendi"] is True
    assert liste[0]["dk"] == 15  # 14:00 - 13:45

    # Worker 13:45'te ertelenen bildirimi gönderir ve kaydı siler.
    t_1345 = saat("2026-12-16T13:45")
    kontrol_et(vt, vault, t_1345)
    k = _kuyruk(vt)
    assert len(k) == 1
    assert k[0]["metin"] == "14:00 · ertelenen hatırlatma"
    assert k[0]["bitis"] == int(t_1345.timestamp()) + 1800
    assert k[0]["veri"]["anahtar"] == g1_anahtar
    with vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM takvim_erteleme").fetchone()[0] == 0

    # Başlangıç geçmiş olsa da ertelenebilir; görev taşınırsa erteleme gönderilmez ve silinir.
    saat("2026-12-16T14:05")
    istek(oturumlu, "POST", "/hatirlatmalar/ertele", 204, json={"anahtar": g1_anahtar, "dk": 5})
    liste = istek(oturumlu, "GET", "/hatirlatmalar", 200, params={"gun_sayisi": 1})
    ert = next(x for x in liste if x["anahtar"] == g1_anahtar)
    assert ert["dk"] == 0 and ert["ertelendi"] is True

    istek(oturumlu, "PATCH", f"/gorevler/{g1['id']}", 200, json={"saat": "18:00"})
    kontrol_et(vt, vault, saat("2026-12-16T14:10"))
    assert len(_kuyruk(vt)) == 1  # Taşındığı için yeni bildirim gitmedi.
    with vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM takvim_erteleme").fetchone()[0] == 0

    # Var olmayan ya da eski saatteki anahtar 404 döner.
    assert istek(oturumlu, "POST", "/hatirlatmalar/ertele", 404,
                 json={"anahtar": g1_anahtar, "dk": 10})["hata"] == "takvim_ogesi_yok"
    assert istek(oturumlu, "POST", "/hatirlatmalar/ertele", 404,
                 json={"anahtar": "gorev:ffffff:2026-12-16T14:00", "dk": 10})["hata"] == "takvim_ogesi_yok"
    # Geçersiz dk 422 döner.
    assert istek(oturumlu, "POST", "/hatirlatmalar/ertele", 422,
                 json={"anahtar": g1_anahtar, "dk": 3})["hata"] == "gecersiz_takvim"

    # Kapat: erteleme varken siler, yokken de 204 döner.
    e1_anahtar = f"etkinlik:{e1['id']}:2026-12-16T15:00"
    istek(oturumlu, "POST", "/hatirlatmalar/ertele", 204, json={"anahtar": e1_anahtar, "dk": 15})
    istek(oturumlu, "POST", "/hatirlatmalar/kapat", 204, json={"anahtar": e1_anahtar})
    istek(oturumlu, "POST", "/hatirlatmalar/kapat", 204, json={"anahtar": e1_anahtar})
    with vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM takvim_erteleme").fetchone()[0] == 0
