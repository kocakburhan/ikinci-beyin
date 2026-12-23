import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest

from beyin.baglam import BUTCE
from beyin.harita.bicim import kok_dugumu, yaz
from beyin.http import Hata
from beyin.kaynak.indeks import Indeks
from beyin.sohbet.servis import CanliTur

PROJE = "/api/projeler/osmanli"
HARITALAR = PROJE + "/haritalar"


@pytest.fixture
def proje(oturumlu):
    cevap = oturumlu.post("/api/projeler", json={"id": "osmanli", "ad": "Osmanlı", "tur": "genel"})
    assert cevap.status_code == 201, cevap.json()
    return oturumlu


def olustur(istemci, baslik="Meşrutiyet"):
    cevap = istemci.post(HARITALAR, json={"baslik": baslik})
    assert cevap.status_code == 201, cevap.text
    return cevap.json()


def yol(harita):
    return f"{HARITALAR}/{harita['id']}"


def girdi(harita):
    return {"surum": harita["surum"], **{
        alan: [{k: v for k, v in oge.items() if k != "yazan"} for oge in harita[alan]]
        for alan in ("dugumler", "oklar")
    }}


def dugum(id, ust="kok", **alanlar):
    return dict(kok_dugumu("Yeni kutu"), id=id, ust=ust) | alanlar


def ok(id, kaynak="kok", hedef="aaaaaa", **alanlar):
    return dict(id=id, kaynak=kaynak, hedef=hedef, etiket="", oneri=False, yazan="kullanici") | alanlar


def test_haritalar_oturum_ister(istemci):
    assert istemci.get(HARITALAR).status_code == 401


def test_olustur_id_ve_liste(app, proje):
    assert proje.get(HARITALAR).json() == []
    assert proje.get(HARITALAR + "/yok").json()["hata"] == "harita_bulunamadi"
    assert proje.get(HARITALAR + "/yok").status_code == 404
    cevap = proje.post(HARITALAR, json={"baslik": "\n\t "})
    assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_harita"
    ilk, ikinci, ucuncu = [olustur(proje, "  ÇĞIİÖŞÜ\nçıöğüş  ") for _ in range(3)]
    assert [h["id"] for h in (ilk, ikinci, ucuncu)] == ["cgiiosu-ciogus", "cgiiosu-ciogus-2", "cgiiosu-ciogus-3"]
    assert ilk["baslik"] == "ÇĞIİÖŞÜ çıöğüş"
    assert ilk["dugumler"] == [kok_dugumu(ilk["baslik"])] and ilk["oklar"] == []
    assert ilk["sohbet_id"] is None and ilk["uyarilar"] == []
    assert set(ilk) == {"id", "proje_id", "baslik", "surum", "dugumler", "oklar", "uyarilar", "sohbet_id", "guncellendi"}
    assert proje.get(yol(ilk)).json() == ilk
    assert olustur(proje, "?! K 🙂")["id"] == "harita"
    uzun = olustur(proje, "a" * 1000)
    assert len(uzun["baslik"]) == 1000 and uzun["id"] == "a" * 80
    assert olustur(proje, uzun["baslik"])["id"] == "a" * 78 + "-2"

    vault = app.state.vault
    dosya = f"projeler/osmanli/haritalar/{ilk['id']}.md"
    git = vault._git
    assert git(vault.dizin, "rev-parse", f"HEAD:{dosya}").stdout.decode().strip() == ilk["surum"]
    assert vault.gecmis(dosya)[0]["yazar"] == "kullanici"
    assert vault.gecmis(dosya)[0]["mesaj"] == f"Zihin haritası oluşturuldu ({ilk['id']})"
    ozetler = proje.get(HARITALAR).json()
    assert [s["guncellendi"] for s in ozetler] == sorted((s["guncellendi"] for s in ozetler), reverse=True)
    assert next(s for s in ozetler if s["id"] == ilk["id"]) == {
        "id": ilk["id"], "baslik": ilk["baslik"], "guncellendi": ilk["guncellendi"],
        "dugum_sayisi": 1, "oneri_sayisi": 0,
    }


@pytest.mark.parametrize(("alan", "sira", "degisiklik"), [
    ("dugumler", 0, {"id": "bbbbbb"}),
    ("dugumler", 0, {"ust": "aaaaaa"}),
    ("dugumler", 1, {"ust": None}),
    ("dugumler", 1, {"ust": "ffffffff"}),
    ("dugumler", 1, {"ust": "aaaaaa"}),
    ("dugumler", 1, {"ust": "bbbbbb"}),
    ("dugumler", 1, {"id": "AAAAAA"}),
    ("dugumler", 1, {"id": "kok"}),
    ("dugumler", 1, {"renk": "#aaaaaa"}),
    ("dugumler", 1, {"renk": "mavi"}),
    ("dugumler", 1, {"ansiklopedi": ["a|b"]}),
    ("dugumler", 1, {"ansiklopedi": ["a]"]}),
    ("dugumler", 1, {"ansiklopedi": ["a\nb"]}),
    ("dugumler", 1, {"kaynaklar": ["[@]"]}),
    ("dugumler", 1, {"kaynaklar": ["[@a\nb]"]}),
    ("dugumler", 1, {"kaynaklar": ["a"]}),
    ("dugumler", 1, {"oneri": "true"}),
    ("dugumler", 1, {"yazan": "ai"}),
    ("oklar", 0, {"kaynak": "000000"}),
    ("oklar", 0, {"hedef": "kok"}),
    ("oklar", 0, {"id": "1"}),
    ("oklar", 0, {"id": "aaaaaa"}),
    ("oklar", 1, {"id": "123456"}),
])
def test_put_gecersiz_harita(proje, alan, sira, degisiklik):
    harita = olustur(proje)
    harita["dugumler"] += [dugum("aaaaaa"), dugum("bbbbbb", "aaaaaa")]
    harita["oklar"] = [ok("123456"), ok("234567", hedef="bbbbbb")]
    veri = girdi(harita)
    veri[alan][sira].update(degisiklik)
    cevap = proje.put(yol(harita), json=veri)
    assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_harita", cevap.text
    assert proje.get(yol(harita)).json()["surum"] == harita["surum"]


def test_put_tam_govde_siniri_ve_gecersiz_json(proje):
    harita = olustur(proje)
    veri = json.dumps(girdi(harita)).encode()
    sinirdaki_veri = veri + b" " * (2_000_000 - len(veri))
    baslik = {"Content-Type": "application/json"}
    assert proje.put(yol(harita), content=sinirdaki_veri, headers=baslik).json() == harita
    for ham in (sinirdaki_veri + b" ", b'{"surum":'):
        cevap = proje.put(yol(harita), content=ham, headers=baslik)
        assert cevap.status_code == 422 and cevap.json()["hata"] == "gecersiz_harita"
    assert proje.put(yol(harita), json={"surum": harita["surum"]}).json()["hata"] == "gecersiz_harita"


def test_koken_onay_oneri_ve_degismeyen_kayit(app, proje):
    ilk = olustur(proje)
    vault = app.state.vault
    dosya = f"projeler/osmanli/haritalar/{ilk['id']}.md"
    dugumler = [
        *ilk["dugumler"], dugum("aaaaaa", yazan="ai", oneri=True, aciklama="Açıklama"),
        dugum("bbbbbb", yazan="ai", oneri=True), dugum("cccccc", yazan="karma"),
    ]
    oklar = [ok("123456", yazan="ai", oneri=True), ok("234567", hedef="bbbbbb", yazan="ai", oneri=True)]
    vault.yol(dosya).write_text(yaz(ilk["id"], "osmanli", "2026-12-01", "2026-12-02", dugumler, oklar))
    vault.commit("Ajan önerisi", "ajan")
    eski = proje.get(yol(ilk)).json()
    assert proje.get(HARITALAR).json()[0]["oneri_sayisi"] == 4

    veri = girdi(eski)
    veri["dugumler"][0].update(baslik="Bir\nikİ", oneri=True)
    veri["dugumler"][1].update(aciklama="Başka açıklama\n\nÇok satırlı.", oneri=False)
    veri["dugumler"][2].update(renk="#AABBCC", ust="cccccc", ansiklopedi=["ittihat"], kaynaklar=["[@a, s. 2]"])
    veri["dugumler"][3].update(baslik="Başka başlık")
    yeni = dugum("dddddd", oneri=True)
    del yeni["yazan"]
    veri["dugumler"].append(yeni)
    veri["oklar"][0].update(etiket="Sonuç\r\nilişkisi", oneri=False)
    veri["oklar"][1].update(hedef="cccccc")
    veri["oklar"].append(dict(id="345678", kaynak="aaaaaa", hedef="dddddd", etiket="", oneri=True))
    cevap = proje.put(yol(ilk), json=veri)
    assert cevap.status_code == 200, cevap.text
    sonuc = cevap.json()
    assert sonuc["baslik"] == "Bir ikİ"
    assert [(d["yazan"], d["oneri"]) for d in sonuc["dugumler"]] == [
        ("kullanici", False), ("karma", False), ("ai", True), ("karma", False), ("kullanici", False),
    ]
    assert [(o["yazan"], o["oneri"]) for o in sonuc["oklar"]] == [
        ("karma", False), ("ai", True), ("kullanici", False),
    ]
    assert sonuc["oklar"][0]["etiket"] == "Sonuç ilişkisi"
    assert sonuc["dugumler"][2]["ansiklopedi"] == ["ittihat"]
    assert sonuc["dugumler"][2]["kaynaklar"] == ["[@a, s. 2]"]
    assert f"olusturuldu: 2026-12-01\nguncellendi: {date.today().isoformat()}" in vault.yol(dosya).read_text()
    head = vault.gecmis(dosya)[0]
    assert head["yazar"] == "kullanici" and head["mesaj"] == "Zihin haritası düzenlendi (mesrutiyet)"

    degismeyen = girdi(sonuc)
    degismeyen["dugumler"][1]["oneri"] = True
    degismeyen["oklar"][0]["oneri"] = True
    assert proje.put(yol(ilk), json=degismeyen).json() == sonuc
    assert vault.gecmis(dosya)[0] == head
    for cevap in (proje.put(yol(ilk), json=veri), proje.delete(yol(ilk), params={"surum": eski["surum"]})):
        assert cevap.status_code == 409
        assert cevap.json() == {"hata": "harita_degismis", "mesaj": "Harita bu sırada değişti. Son hâli yüklendi."}


def test_sohbet_yarista_tekil_ve_json_alanlari_ve_silme(app, proje):
    harita = olustur(proje, "A" * 200)
    url = f"{yol(harita)}/sohbet"
    with ThreadPoolExecutor(max_workers=6) as calisanlar:
        cevaplar = list(calisanlar.map(lambda _: proje.post(url), range(6)))
    assert [c.status_code for c in cevaplar] == [200] * 6
    sohbet = cevaplar[0].json()
    assert all(c.json() == sohbet for c in cevaplar)
    assert sohbet["harita"] == harita["id"] and sohbet["ad"] == "Harita: " + harita["baslik"]
    siradan = proje.post(PROJE + "/sohbetler", json={"ad": "Proje sohbeti"}).json()
    genel = proje.post("/api/sohbetler", json={"ad": "Genel sohbet"}).json()
    for kayit in (siradan, genel):
        assert kayit["harita"] is None
        assert [kayit[k] for k in ("harness", "model", "effort")] == [sohbet[k] for k in ("harness", "model", "effort")]
    assert proje.get(PROJE + "/sohbetler").json() == [siradan, sohbet]
    assert proje.get("/api/sohbetler").json() == [genel]
    sohbet_yolu = f"/api/sohbetler/{sohbet['id']}"
    assert proje.get(sohbet_yolu).json() == sohbet
    assert proje.patch(sohbet_yolu, json={"ad": "Yeni ad"}).json()["harita"] == harita["id"]
    assert proje.get(yol(harita)).json()["sohbet_id"] == sohbet["id"]

    cevap = proje.delete(yol(harita), params={"surum": harita["surum"]})
    assert cevap.status_code == 204 and not cevap.content
    assert proje.get(yol(harita)).status_code == 404
    assert proje.post(url).status_code == 404
    assert proje.get(HARITALAR).json() == []
    assert proje.get(sohbet_yolu).json()["harita"] == harita["id"]
    vault = app.state.vault
    silme = vault.gecmis()[0]
    assert silme["yazar"] == "kullanici" and silme["mesaj"] == f"Zihin haritası silindi ({harita['id']})"
    vault.geri_al(silme["commit"])
    assert proje.get(yol(harita)).json()["sohbet_id"] == sohbet["id"]


def test_silme_commit_hatasinda_dosya_ve_indeks_geri_doner(app, proje, monkeypatch):
    harita = olustur(proje)
    vault = app.state.vault
    asil_git = vault._git

    def git(dizin, *args, **kwargs):
        if args[0] == "commit":
            raise Hata(503, "vault_islemi", "Deneme hatası.")
        return asil_git(dizin, *args, **kwargs)

    monkeypatch.setattr(vault, "_git", git)
    assert proje.delete(yol(harita), params={"surum": harita["surum"]}).status_code == 503
    assert proje.get(yol(harita)).json() == harita
    assert not asil_git(vault.dizin, "status", "--porcelain").stdout


def test_proje_arsivliyken_okuma_ve_yazma(proje):
    harita = olustur(proje)
    assert proje.post(yol(harita) + "/sohbet").status_code == 200
    assert proje.patch(PROJE, json={"arsivli": True}).json()["arsivli"]
    assert proje.get(HARITALAR).status_code == 200
    assert proje.get(yol(harita)).status_code == 200
    for cevap in (
        proje.post(HARITALAR, json={"baslik": "Yeni harita"}),
        proje.put(yol(harita), json=girdi(harita)),
        proje.delete(yol(harita), params={"surum": harita["surum"]}),
        proje.post(yol(harita) + "/sohbet"),
    ):
        assert cevap.status_code == 409 and cevap.json()["hata"] == "proje_arsivli"


def test_harita_baglam_paketi_ve_aramada_not_olarak_acilabilmesi(app, proje):
    harita = olustur(proje, "Amasya Genelgesi")
    veri = girdi(harita)
    veri["dugumler"][0]["aciklama"] = "Milli egemenlik açıklaması.\n" + "uzun metin " * 3000
    durum = proje.put(yol(harita), json=veri).json()
    assert durum["uyarilar"] == []
    sohbet = proje.post(yol(harita) + "/sohbet").json()
    proje_sohbeti = proje.post(PROJE + "/sohbetler", json={"ad": "Proje"}).json()
    vault = app.state.vault
    tam_yol = "projeler/osmanli/haritalar/amasya-genelgesi.md"
    for i in range(21):
        vault.yol(f"projeler/osmanli/haritalar/z-{i:02}.md").write_text(
            yaz(f"z-{i:02}", "osmanli", "2026-12-01", "2026-12-01", [kok_dugumu(f"Başlık {i}")], [])
        )
    servis = app.state.sohbetler
    for kayit in (sohbet, proje_sohbeti):
        servis.kopya.hazirla(0)
        paket = servis._paket(CanliTur(0, kayit["id"], 0), servis._sohbet(kayit["id"]), "")
        assert len(paket) <= BUTCE
        assert f'{tam_yol} · "Amasya Genelgesi"' in paket
        assert 'haritalar/z-18.md · "Başlık 18"' in paket and "haritalar/z-19.md" not in paket
        assert ("Bu sohbet şu zihin haritası için açıldı" in paket) == (kayit == sohbet)
        assert ("Milli egemenlik açıklaması." in paket) == (kayit == sohbet)
        if kayit == sohbet:
            assert "`.agents/skills/zihin-haritasi/SKILL.md`" in paket
            assert "tip: zihin-haritasi\nid: amasya-genelgesi" in paket
            assert "[… devamı dosyada veya sohbet geçmişinde]" in paket

    assert all(not d["yol"].startswith("haritalar/") for d in proje.get(PROJE + "/dosyalar").json()["dosyalar"])
    indeks = Indeks(app.state.vt, vault)
    indeks.wiki_indeksle(lambda *args: None)
    sonuc = indeks.ara("egemenlik", "not", "osmanli")
    assert [n["yol"] for n in sonuc] == [tam_yol]
    cevap = proje.get(PROJE + "/dosya", params={"yol": "haritalar/amasya-genelgesi.md"})
    assert cevap.status_code == 200 and "Milli egemenlik açıklaması." in cevap.json()["metin"]
