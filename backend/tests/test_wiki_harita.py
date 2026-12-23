import json
from contextlib import contextmanager

from beyin.kaynak.depo import markdown
from beyin.kaynak.indeks import Indeks

KLASORLER = {
    "kavram": "kavramlar",
    "olay": "olaylar",
    "kisi": "kisiler",
    "kurum": "kurumlar",
    "donem": "donemler",
    "yer": "yerler",
    "tartisma": "tartismalar",
}

BEKLENEN_ALANLAR = {
    "id",
    "tip",
    "yol",
    "baslik",
    "ozet",
    "durum",
    "guncellendi",
    "esanlamlar",
    "kaynak_sayisi",
    "harf",
    "baglantilar",
    "donemler",
}


def _sayfa(vault, id, baslik, tip="kavram", govde="\n## Özet\n\nBir tarih metni.\n", **alanlar):
    yol = f"wiki/{KLASORLER[tip]}/{id}.md"
    hedef = vault.yol(yol)
    hedef.parent.mkdir(parents=True, exist_ok=True)
    ust = {"id": id, "tip": tip, "baslik": baslik, "durum": "taslak", "guncellendi": "2026-12-06"}
    hedef.write_text(markdown(ust | alanlar, govde), encoding="utf-8")
    return yol


def _indeksle(app):
    Indeks(app.state.vt, app.state.vault).wiki_indeksle(lambda *_: None)


def _kaynak(app, citekey, **kunye):
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO kaynak (citekey, tur, durum, kunye) VALUES (?, 'kitap', 'hazir', ?)",
            (citekey, json.dumps(kunye)),
        )


def test_harita_oturum_ister(istemci):
    assert istemci.get("/api/wiki/harita").status_code == 401


def test_harita_bos_doner(oturumlu):
    cevap = oturumlu.get("/api/wiki/harita")
    assert cevap.status_code == 200
    assert cevap.json() == {"sayfalar": [], "donem_listesi": []}


def test_harita_alanlar_baglantilar_ve_yon(app, oturumlu):
    vault = app.state.vault
    _sayfa(
        vault,
        "timar",
        "Tımar",
        "kavram",
        esanlamlar=["Dirlik"],
        durum="onayli",
        govde=(
            "\n## Özet\n\n"
            "[[sipahi]] ve [[timar]] ile [[kanuni]] üzerine not. [@inalcik1973]\n\n"
            "İkinci paragrafta yine [[sipahi|atlı asker]] ve [[eksik-sayfa]].\n"
        ),
    )
    _sayfa(
        vault,
        "sipahi",
        "Sipahi",
        "kavram",
        govde="\n## Özet\n\nAtlı asker sınıfı.\n",
    )
    _sayfa(
        vault,
        "kanuni",
        "Kanunî Sultan Süleyman",
        "kisi",
        govde="\n## Özet\n\n[[timar|Tımar]] düzenini korudu.\n",
    )
    vault.commit("Harita bağlantı testi", "ajan")
    _indeksle(app)
    _kaynak(app, "inalcik1973", baslik="Klasik Çağ", alanlar=["alan-osmanli"])

    # Önbellek JSON'unda yinelenen, kırık ve öz bağlantı bulunsa bile temizlenmeli.
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(
            "UPDATE wiki_sayfa SET baglantilar = ? WHERE id = ?",
            (json.dumps(["sipahi", "timar", "eksik-sayfa", "sipahi", "kanuni"]), "timar"),
        )

    cevap = oturumlu.get("/api/wiki/harita")
    assert cevap.status_code == 200, cevap.json()
    veri = cevap.json()
    assert set(veri.keys()) == {"sayfalar", "donem_listesi"}

    sayfalar = {s["id"]: s for s in veri["sayfalar"]}
    assert [s["id"] for s in veri["sayfalar"]] == ["kanuni", "sipahi", "timar"]

    for sayfa in veri["sayfalar"]:
        assert set(sayfa.keys()) == BEKLENEN_ALANLAR
        assert "govde" not in sayfa
        assert "frontmatter" not in sayfa

    timar = sayfalar["timar"]
    assert timar["harf"] == "t"
    assert timar["esanlamlar"] == ["Dirlik"]
    assert timar["kaynak_sayisi"] == 1
    assert timar["ozet"] == "Sipahi ve Tımar ile Kanunî Sultan Süleyman üzerine not."
    assert timar["baglantilar"] == ["sipahi", "kanuni"]

    # Tekil yön korunur: timar -> sipahi var ama sipahi -> timar yok.
    assert sayfalar["sipahi"]["baglantilar"] == []
    assert sayfalar["kanuni"]["baglantilar"] == ["timar"]


def test_harita_suzme_turkce_sira_ve_filtre_disi_gecerli_baglantilar(app, oturumlu):
    vault = app.state.vault
    for id, baslik in [
        ("savas", "Şavaş"),
        ("iznik", "İznik"),
        ("cagdas", "Çağdaş"),
        ("saray", "Saray"),
        ("cami", "Cami"),
        ("irmak", "Irmak"),
    ]:
        _sayfa(vault, id, baslik, govde="\n## Özet\n\n[[mohac]] ile ilgili.\n")
    _sayfa(
        vault,
        "mohac",
        "Mohaç",
        "olay",
        esanlamlar=["Macar seferi"],
        durum="onayli",
        govde="\n## Özet\n\nBir savaş. [[iznik]] ve [[yok]]. [@inalcik1973]\n",
    )
    vault.commit("Türkçe sıra ve süzme", "ajan")
    _indeksle(app)
    _kaynak(app, "inalcik1973", baslik="Osmanlı", alanlar=["alan-ders"])

    def harita(**params):
        cevap = oturumlu.get("/api/wiki/harita", params=params)
        assert cevap.status_code == 200, cevap.json()
        return cevap.json()["sayfalar"]

    kavramlar = harita(tip="kavram")
    assert [s["id"] for s in kavramlar] == ["cami", "cagdas", "irmak", "iznik", "saray", "savas"]
    # Filtre dışında kalan geçerli hedef (mohac) bağlantılarda korunur.
    assert all(s["baglantilar"] == ["mohac"] for s in kavramlar)

    assert [s["id"] for s in harita(harf="Ç")] == ["cagdas"]
    assert harita(harf="Ç")[0]["harf"] == "ç"
    assert [s["id"] for s in harita(harf="İ")] == ["iznik"]
    assert harita(harf="İ")[0]["harf"] == "i"
    assert [s["id"] for s in harita(harf="I")] == ["irmak"]
    assert harita(harf="I")[0]["harf"] == "ı"
    assert [s["id"] for s in harita(harf="Ş")] == ["savas"]
    assert harita(harf="Ş")[0]["harf"] == "ş"
    assert [s["id"] for s in harita(q="CAG")] == ["cagdas"]

    mohac = harita(q="MACAR SEF", durum="onayli", proje_id="alan-ders")
    assert [s["id"] for s in mohac] == ["mohac"]
    assert mohac[0]["baglantilar"] == ["iznik"]

    assert harita(q="seferi") == []
    assert harita(q="Bir savaş") == []
    assert harita(proje_id="diger-alan") == []

    gecersiz_harf = oturumlu.get("/api/wiki/harita", params={"harf": "x"})
    assert gecersiz_harf.status_code == 422
    assert gecersiz_harf.json()["hata"] == "gecersiz_harf"
    assert oturumlu.get("/api/wiki/harita", params={"harf": "ab"}).status_code == 422
    assert oturumlu.get("/api/wiki/harita", params={"tip": "bilinmeyen"}).status_code == 422
    assert oturumlu.get("/api/wiki/harita", params={"durum": "bilinmeyen"}).status_code == 422


def test_harita_donemler_ve_donem_listesi_suzgec_bagimsiz(app, oturumlu):
    vault = app.state.vault
    _sayfa(vault, "gec-donem", "Geç dönem", "donem", baslangic="1900", bitis="1950")
    _sayfa(vault, "erken", "Erken dönem", "donem", baslangic="1450", bitis="1600",
           ust_donem="osmanli-kurulus-klasik")
    _sayfa(vault, "tarihsiz", "Tarihsiz dönem", "donem")
    _sayfa(vault, "kanuni", "Kanunî", "kisi", donemler=["erken", "yok", "gec-donem", "erken"],
           tarih="1526-08-29")
    _sayfa(vault, "bos", "Boş sayfa", "kavram", donemler=[])
    vault.commit("Dönem harita testi", "ajan")
    _indeksle(app)

    cevap = oturumlu.get("/api/wiki/harita")
    assert cevap.status_code == 200, cevap.json()
    veri = cevap.json()
    assert [d["id"] for d in veri["donem_listesi"]] == ["erken", "gec-donem", "tarihsiz"]
    assert veri["donem_listesi"] == [
        {"id": "erken", "baslik": "Erken dönem", "baslangic": 1450, "bitis": 1600,
         "ust_donem": "osmanli-kurulus-klasik"},
        {"id": "gec-donem", "baslik": "Geç dönem", "baslangic": 1900, "bitis": 1950,
         "ust_donem": None},
        {"id": "tarihsiz", "baslik": "Tarihsiz dönem", "baslangic": None, "bitis": None,
         "ust_donem": None},
    ]
    sayfalar = {s["id"]: s for s in veri["sayfalar"]}
    assert sayfalar["kanuni"]["donemler"] == ["erken", "gec-donem"]
    assert sayfalar["bos"]["donemler"] == []
    assert sayfalar["erken"]["donemler"] == []

    suzulmus = oturumlu.get("/api/wiki/harita", params={"tip": "kisi"}).json()
    assert [s["id"] for s in suzulmus["sayfalar"]] == ["kanuni"]
    assert suzulmus["sayfalar"][0]["donemler"] == ["erken", "gec-donem"]
    assert suzulmus["donem_listesi"] == veri["donem_listesi"]


def test_harita_sayfalama_yok_onbellek_ve_sabit_sorgu_sayisi(app, oturumlu, monkeypatch):
    vault = app.state.vault
    for i in range(55):
        hedef = f"madde-{(i + 1) % 55:02d}"
        _sayfa(
            vault,
            f"madde-{i:02d}",
            f"Madde {i:02d}",
            govde=f"\n## Özet\n\n[[{hedef}]] bağlantısı.\n",
        )
    vault.commit("Çoklu harita maddeleri", "ajan")
    _indeksle(app)

    # Harita ucu yalnızca SQLite önbelleğini kullanır, Git blob okumaz.
    def yasak_blob(*_args, **_kwargs):
        raise AssertionError("Harita ucu disk/git okumamalı.")

    monkeypatch.setattr(Indeks, "_wiki_blob", yasak_blob)

    sorgular = []
    ozgun_baglan = app.state.vt.baglan

    @contextmanager
    def izlenen_baglan(*args, **kwargs):
        with ozgun_baglan(*args, **kwargs) as db:
            db.set_trace_callback(sorgular.append)
            try:
                yield db
            finally:
                db.set_trace_callback(None)

    monkeypatch.setattr(app.state.vt, "baglan", izlenen_baglan)

    cevap = oturumlu.get("/api/wiki/harita")
    assert cevap.status_code == 200, cevap.json()
    veri = cevap.json()
    assert len(veri["sayfalar"]) == 55
    assert "sonraki_once" not in veri
    assert veri["sayfalar"][0]["baglantilar"] == ["madde-01"]
    assert veri["sayfalar"][54]["baglantilar"] == ["madde-00"]

    select_sorgulari = [s for s in sorgular if s.lstrip().upper().startswith("SELECT")]
    assert len(select_sorgulari) <= 3
