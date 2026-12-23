import json

import pytest
import yaml

from beyin.atlas import donem
from beyin.atlas.donem import yogun_donem
from beyin.kaynak.depo import markdown, oku, vault_yaz
from beyin.kaynak.indeks import Indeks

API = "/api/atlas"


def _indeksle(app):
    app.state.vault.commit("Atlas verisi", "ajan")
    Indeks(app.state.vt, app.state.vault).wiki_indeksle(lambda *_: None)


def test_proje_kapsami_onem_anlati_ve_kadraj(app, oturumlu):
    with app.state.vt.baglan(yaz=True) as db:
        for atif, alanlar in (("a", ["bir"]), ("b", ["iki"]), ("ortak", ["bir", "iki"])):
            db.execute("INSERT INTO kaynak (citekey,tur,durum,kunye) VALUES (?, 'kitap', 'hazir', ?)",
                       (atif, json.dumps({"alanlar": alanlar})))
    vault = app.state.vault

    def yaz(klasor, tip, id, metin, **ek):
        ust = {"tip": tip, "id": id, "baslik": id.title(), **ek}
        vault_yaz(vault, f"wiki/{klasor}/{id}.md", markdown(ust, metin))

    yaz("yerler", "yer", "sehir", "Kent [@ortak]", koordinat=[40, 35])
    yaz("donemler", "donem", "devir", "Dönem [@a]", baslangic=1100, bitis=1130, devletler=["Q12", 3])
    yaz("kavramlar", "kavram", "vergi", "Vergi [@ortak]")
    for id, atif, yil, enlem in (("ilk", "a", 1110, 10), ("son", "b", 1600, 20)):
        yaz("olaylar", "olay", id, f"[[sehir]] [[vergi]] [[devir]] [@{atif}]", tarih=yil,
            konumlar=[{"ad": "Yer", "koordinat": [enlem, 5], "tarih": yil,
                       "tur": "diger", "kesinlik": "kesin", "dayanak": ["[@a]"]}])
    vault_yaz(vault, "atlas/anlatilar/gezi.md", markdown({
        "tip": "anlati", "id": "gezi", "baslik": "Gezi", "grup": "g-1", "uyeler": ["ilk", "sehir"],
        "duraklar": [{"metin": "[[ilk]]", "kayit": "ilk", "yil": 1110,
                      "odak": {"koordinat": [10, 5], "yakinlik": 4}}],
    }, ""))
    _indeksle(app)

    def liste(proje):
        veri = oturumlu.get(API + "/kayitlar", params={"proje_id": proje}).json()
        return {r["id"]: r for r in veri["kayitlar"]}

    bir, iki = liste("bir"), liste("iki")
    assert set(bir) == {"sehir", "ilk", "devir"} and set(iki) == {"sehir", "son"}
    assert bir["sehir"]["projeler"] == ["bir", "iki"]
    assert bir["sehir"]["koordinat"] == [40, 35]
    assert bir["devir"]["devletler"] == ["Q12"]
    assert bir["sehir"]["baglantilar"] == ["ilk"] and bir["sehir"]["onem"] == 0.5
    assert bir["ilk"]["onem"] == 1
    assert iki["son"]["baglantilar"] == ["sehir"] and iki["sehir"]["onem"] == 1
    tek = oturumlu.get(API + "/kayitlar/sehir").json()
    assert tek["id"] == "sehir" and tek["koordinat"] == [40, 35]
    assert oturumlu.get(API + "/kayitlar/vergi").status_code == 404
    assert "Devir" not in iki["son"]["ozet"]
    assert oturumlu.get(API + "/anlatilar?proje_id=iki").json()[0]["projeler"] == ["bir", "iki"]
    assert oturumlu.get(API + "/anlatilar?proje_id=uc").json() == []
    assert oturumlu.get(API + "/yogun-donem").json() == {
        "yil": 1110, "aralik": {"baslangic": 1100, "bitis": 1150},
        "kadraj": {"kuzey": 10, "guney": 10, "dogu": 5, "bati": 5},
    }


def _soru(app, id, anahtar, hedef):
    yol = f"atlas/sorular/{id}.md"
    vault_yaz(app.state.vault, yol, markdown({
        "id": id, "tip": "atlas-soru", "hedef": hedef, "hedef_anahtari": anahtar,
        "durum": "acik", "olusturuldu": "2026-12-01",
    }, "## Soru\nNerede?\n\n## Denenen kaynaklar\n- Kitap\n\n## Cevap\n"))
    return yol


def test_soru_cevabi_kasada_ve_hedefte(app, oturumlu):
    vault = app.state.vault
    anahtar = "sinir:39.65,66.96:1200"
    hedef = {"koordinat": [39.65, 66.96], "yil": 1200}
    yol = _soru(app, "s-1", anahtar, hedef)
    _soru(app, "s-2", "yer:tarih", {"sayfa": "yer", "alan": "tarih"})
    _indeksle(app)
    url = API + "/sorular/s-1"
    assert oturumlu.post(url, json={"cevap": " "}).status_code == 422
    assert oturumlu.post(url, json={"cevap": "Evet", "onemsiz": True}).status_code == 422
    cevap = oturumlu.post(url, json={"cevap": "Semerkant"}).json()
    assert cevap["durum"] == "cevaplandi" and cevap["denenen_kaynaklar"] == ["Kitap"]
    assert len(vault.gecmis(yol)) == 2
    assert "Semerkant" in oku(vault.yol(yol))
    assert oturumlu.post(url, json={"onemsiz": True}).status_code == 409
    Indeks(app.state.vt, vault).wiki_indeksle(lambda *_: None)
    acik, kapali = oturumlu.get(API + "/sorular").json()
    assert acik["id"] == "s-2" and kapali == cevap
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT cevaplandi FROM atlas_soru WHERE id='s-1'").fetchone()[0]
        r = db.execute("SELECT * FROM atlas_arastirma WHERE sayfa_id=?", (anahtar,)).fetchone()
        assert r["durum"] == "bekliyor" and json.loads(r["degisen_alanlar"])[0]["cevap"] == "Semerkant"
        assert db.execute("SELECT * FROM is_kuyrugu WHERE tur='atlas_arastir'").fetchone()


def test_sinir_onemsiz_ve_bildirim(app, oturumlu):
    hedef = {"koordinat": [39.65, 66.96], "yil": 1200}
    url = API + "/sinir-bildir"
    assert oturumlu.post(url, json={**hedef, "koordinat": [91, 1]}).status_code == 422
    yanit = oturumlu.post(url, json={**hedef, "not": "Bak"})
    assert yanit.status_code == 202 and yanit.json() == {"kabul": True}
    with app.state.vt.baglan() as db:
        r = db.execute("SELECT * FROM atlas_arastirma").fetchone()
        assert r["sayfa_id"] == "sinir:39.65,66.96:1200"
        assert json.loads(r["degisen_alanlar"])[0]["not"] == "Bak"
    _soru(app, "s-3", "d-1", hedef)
    yol = "atlas/sinir-duzeltmeleri.yaml"
    vault_yaz(app.state.vault, yol, "duzeltmeler:\n- {id: d-1, durum: soruldu}\n- {id: d-2, durum: soruldu}\n")
    _indeksle(app)
    cevap = oturumlu.post(API + "/sorular/s-3", json={"onemsiz": True}).json()
    assert cevap["durum"] == "onemsiz" and cevap["cevap"] is None
    liste = yaml.safe_load(oku(app.state.vault.yol(yol)))["duzeltmeler"]
    assert [d["durum"] for d in liste] == ["onemsiz", "soruldu"]


@pytest.mark.parametrize("yol", ["kayitlar", "yogun-donem", "anlatilar", "anlatilar/a", "sorular",
                                "sorular/a", "sinir-bildir"])
def test_oturum_sart(istemci, yol):
    if yol in ("sorular/a", "sinir-bildir"):
        yanit = istemci.post(f"{API}/{yol}", json={})
    else:
        yanit = istemci.get(f"{API}/{yol}")
    assert yanit.status_code == 401


def test_taban_hedefle_ezilemez_ve_bozuk_soru_listeyi_bozmaz(app, oturumlu):
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO atlas_arastirma (sayfa_id,durum,guncellendi) VALUES ('eski','taban',0)")
    hedef = {"koordinat": [1, 2], "yil": 0}
    _soru(app, "s-1", "eski", hedef)
    yol = _soru(app, "s-2", "sinir:1,2:0", hedef)
    _indeksle(app)
    url = API + "/sorular"
    assert oturumlu.post(url + "/s-1", json={"cevap": "Yanıt"}).status_code == 409
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT durum FROM atlas_arastirma").fetchone()[0] == "taban"
    vault_yaz(app.state.vault, yol, "Geçersiz")
    assert [s["id"] for s in oturumlu.get(url).json()] == ["s-1"]
    assert oturumlu.post(url + "/s-2", json={"cevap": "Yanıt"}).status_code == 409


def test_yogun_pencere_uzun_donemin_sonunda_baslayabilir():
    # İki başlangıcın arası 120 yıl olsa da ilk dönemin sonu ikinciye yakın.
    kayitlar = [
        {"tarih": {"baslangic": bas, "bitis": son}, "koordinat": [enlem, 5],
         "konumlar": [], "guzergah": []}
        for bas, son, enlem in [(1000, 1100, 10), (1120, 1121, 20)]
    ]
    assert yogun_donem(kayitlar)["kadraj"] == {"kuzey": 20, "guney": 10, "dogu": 5, "bati": 5}


def _olay(konumlar):
    return {"tip": "olay", "tarih": None, "koordinat": None, "guzergah": [],
            "konumlar": [{"koordinat": [10, 5], "tarih": {"baslangic": b, "bitis": s}}
                         for b, s in konumlar]}


def test_acilis_yili_haritada_en_cok_kaydin_gorundugu_yildir():
    # Pencerenin ortası (1125) olaysız; açılış yılı olay yılına denk gelir.
    assert yogun_donem([_olay([(1101, 1101)]), _olay([(1102, 1102)])])["yil"] == 1102
    # Solan olaylar da sayılır: 1141 ve 1160 ikisi birden 1160'ta görünür.
    assert yogun_donem([_olay([(1141, 1141)]), _olay([(1160, 1160)])])["yil"] == 1160
    # Konum yoksa pencerenin ortası.
    sade = {"tarih": {"baslangic": 1200, "bitis": 1200}, "koordinat": None,
            "konumlar": [], "guzergah": []}
    assert yogun_donem([sade])["yil"] == 1225


def test_tek_kayit_ucu(oturumlu):
    assert oturumlu.get("/api/atlas/kayitlar/olmayan-kayit").status_code == 404


def test_acilis_bolgesi_uzak_kayitla_dunyaya_yayilmaz():
    def kayit(ad, enlem, boylam):
        return {"id": ad, "tip": "olay", "tarih": {"baslangic": 1920, "bitis": 1921},
                "koordinat": [enlem, boylam], "konumlar": [], "guzergah": []}

    yakin = [kayit("ankara", 39.9, 32.8), kayit("izmir", 38.4, 27.1), kayit("erzurum", 39.9, 41.3)]
    uzak = [kayit("japonya", 35.0, 136.0), kayit("abd", 38.9, -77.0), kayit("guney-afrika", -25.9, 23.1)]
    beklenen = {"kuzey": 39.9, "guney": 38.4, "dogu": 41.3, "bati": 27.1}
    assert donem.yogun_donem(yakin)["kadraj"] == beklenen
    assert donem.yogun_donem(uzak + yakin)["kadraj"] == beklenen
