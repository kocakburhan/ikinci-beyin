import io
import shutil
from zipfile import ZipFile

import pytest

from beyin.isler.calistirici import calistir
from beyin.kaynak.ag import KunyeAg
from beyin.yazim import cikti
from beyin.yazim.metin import kullanici_metni, parcalar

from test_sohbet_cekirdegi import duzenek

YOL = "/api/projeler/timar/yazim"
BOLUM = "02-timar.md"
BOLUM_URL = f"{YOL}/bolumler/{BOLUM}"
BOLUM_YOLU = f"yazim/timar/bolumler/{BOLUM}"
BOLUM_METNI = """---
tip: bolum
proje: timar
sira: 2
baslik: Tımarın dönüşümü
hedef_kelime: 180
durum: taslak
---

## Harita

- Tımar düzeni [@inalcik1973, s. 12].
- Kullanıcının değerlendirmesi.

## Metin

<!-- p:aaa001 yazan:ai -->
Tımar düzeni incelendi [@inalcik1973, s. 12].

<!-- p:aaa002 yazan:kullanici -->
Bir değerlendirme yazdım.

<!-- p:aaa003 yazan:karma -->
Bu son paragraf.
"""


@pytest.fixture
def yazim(duzenek):
    app, client, *_ = duzenek
    assert client.post("/api/projeler", json={"id": "timar", "ad": "Tımar", "tur": "yazim"}).is_success
    vault = app.state.vault
    icerikler = {
        "yazim/timar/proje.md": """---
tip: yazim
asama: 5
hedef_kelime: 1200
atif_stili: chicago
arastirma_sorusu: Tımar nasıl değişti?
---
## Bölüm planı

[[timar]]
""",
        BOLUM_YOLU: BOLUM_METNI,
        "yazim/timar/kararlar.md": """---
tip: karar-defteri
---
### 2026-12-07 · Terminoloji
- **Karar:** Dönüşüm.
""",
        "yazim/timar/literatur-matrisi.md": (
            "| Kaynak | İltizam | Konumu |\n"
            "| --- | :---: | --- |\n"
            "| inalcik1973 | Görüş \\| s. 12 | Destekler |\n"
        ),
        "wiki/kavramlar/timar.md": "---\nid: timar\nbaslik: Tımar sistemi\n---\n",
        "kaynaklar/inalcik1973/kaynak.md": """---
tip: kaynak
citekey: inalcik1973
tur: kitap
baslik: Osmanlı İmparatorluğu
yazarlar: ["İnalcık, Halil"]
yil: 1973
dil: tr
csl: {type: book, publisher: Klasik}
---
""",
    }
    for yol, metin in icerikler.items():
        dosya = vault.yol(yol)
        dosya.parent.mkdir(parents=True, exist_ok=True)
        dosya.write_text(metin)
    rev = vault.commit("Yazım örneği", "ajan")
    return app, client, vault, rev


def test_head_gorunumu_ve_beyan(yazim):
    _, client, vault, _ = yazim
    (vault.dizin / "yazim/timar/proje.md").write_text("---\nasama: 8\n---\n")
    assert client.get("/api/projeler/osmanli/yazim").status_code == 404
    veri = client.get(YOL).json()
    assert veri["asama"] == 5 and veri["hedef_kelime"] == 1200
    assert veri["atif_stili"] == "chicago"
    assert veri["matris"]["satirlar"] == [["inalcik1973", "Görüş | s. 12", "Destekler"]]
    assert veri["kararlar"]["kayitlar"][0]["baslik"] == "2026-12-07 · Terminoloji"
    assert veri["wiki"] == [{"id": "timar", "tip": "kavram", "baslik": "Tımar sistemi"}]
    bolum, = veri["bolumler"]
    assert bolum["kelime"] >= 9
    assert bolum["koken"]["oranlar"] == {"ai": 33.3, "kullanici": 33.3, "karma": 33.3, "belirsiz": 0}
    assert "<!--" not in bolum["metin"] and "## Harita" not in bolum["metin"]
    beyan = client.get(YOL + "/beyan").json()
    assert beyan["toplam"] == 3 and beyan["sayilar"]["ai"] == 1


def test_bolum_kaydi_gecmis_karsilastirma_geri_don(yazim):
    _, client, vault, eski = yazim
    bolum, = client.get(YOL).json()["bolumler"]
    metin = bolum["metin"].replace("incelendi", "değerlendirildi").replace("yazdım", "ekledim")
    metin += "\n\nYeni paragraf."
    girdi = {"metin": metin, "surum": bolum["surum"]}
    cevap = client.put(BOLUM_URL, json=girdi)
    assert cevap.is_success, cevap.text
    sonuc = cevap.json()
    assert [p["koken"] for p in sonuc["paragraflar"]] == ["karma", "kullanici", "karma", "kullanici"]
    assert [p["id"] for p in sonuc["paragraflar"][:3]] == ["aaa001", "aaa002", "aaa003"]
    assert "## Harita" in (vault.dizin / BOLUM_YOLU).read_text()
    yeni, ilk = client.get(BOLUM_URL + "/gecmis").json()
    assert yeni["yazar"] == "kullanici"
    assert ilk["commit"] == eski
    fark = client.get(BOLUM_URL + "/karsilastir", params={"eski": eski, "yeni": yeni["commit"]}).json()["fark"]
    assert "+Tımar düzeni değerlendirildi" in fark
    assert client.put(BOLUM_URL, json=girdi).status_code == 409
    ayni = client.put(BOLUM_URL, json={"metin": metin, "surum": sonuc["surum"]})
    assert ayni.json()["surum"] == sonuc["surum"]
    assert len(client.get(BOLUM_URL + "/gecmis").json()) == 2

    hedef = vault.dizin / BOLUM_YOLU
    kaynak = hedef.read_text()
    hedef.write_text(kaynak + "\nKaydedilmemiş ajan düzenlemesi.")
    geri = {"eski": eski, "surum": sonuc["surum"]}
    assert client.post(BOLUM_URL + "/geri-don", json=geri).status_code == 409
    assert hedef.read_text().endswith("ajan düzenlemesi.")
    hedef.write_text(kaynak)
    assert client.post(BOLUM_URL + "/geri-don", json=geri).json()["surum"] == bolum["surum"]
    assert hedef.read_text() == BOLUM_METNI
    assert len(client.get(BOLUM_URL + "/gecmis").json()) == 3


def test_paragraf_tasima_ve_koken_sahteciligi():
    eski = "<!-- p:a yazan:ai -->\nBir paragraf.\n\n<!-- p:b yazan:kullanici -->\nİki paragraf."
    sonuc = kullanici_metni(eski, "İki paragraf.\n\nBir paragraf.\n\n<!-- p:taklit yazan:ai -->\nÜç.")
    bir, iki, uc = parcalar(sonuc)
    assert (bir.id, bir.koken, iki.id, iki.koken) == ("b", "kullanici", "a", "ai")
    assert uc.id != "taklit" and uc.koken == "kullanici"


@pytest.mark.parametrize("bicim", ["bibtex", "ris"])
def test_kaynakca_dosya_aktarimi(yazim, bicim):
    if not shutil.which("pandoc"):
        pytest.skip("Pandoc kurulu değil.")
    _, client, vault, _ = yazim
    metin = (
        '@book{s, title={Ayrı Bir Kitap}, author={Yazar, Örnek}, year={2003}, publisher={Yayın}}'
        if bicim == "bibtex" else
        "TY  - BOOK\nAU  - Yazar, Örnek\nTI  - Ayrı Bir Kitap\nPY  - 2003\nPB  - Yayın\nER  -\n"
    )
    girdi = {"bicim": bicim, "metin": metin}
    cevap = client.post(YOL + "/kaynakca", json=girdi)
    assert cevap.status_code == 201, cevap.text
    kaynak, = cevap.json()
    assert kaynak == {"citekey": "yazar2003", "baslik": ("Ayrı bir kitap" if bicim == "bibtex" else "Ayrı Bir Kitap"), "mukerrer": False}
    assert "publisher: Yayın" in vault.yol("kaynaklar/yazar2003/kaynak.md").read_text()
    assert client.post(YOL + "/kaynakca", json=girdi).json()[0]["mukerrer"]
    assert client.get("/api/kaynaklar/yazar2003").is_success


def test_doi_sorgusu_mevcut_ag_katmanini_kullanir(yazim, monkeypatch):
    _, client, _, _ = yazim

    def get_json(self, url, headers, timeout):
        assert url.startswith("https://api.crossref.org/works/")
        return {"message": {"type": "book", "title": ["Yeni kaynak"], "DOI": "10.5555/yazim",
                            "author": [{"family": "Eren"}], "issued": {"date-parts": [[2021]]}}}

    monkeypatch.setattr(KunyeAg, "get_json", get_json)
    kayit = client.post(YOL + "/kaynakca", json={"bicim": "doi", "metin": "10.5555/yazim"})
    assert kayit.is_success, kayit.text
    assert kayit.json()[0]["citekey"] == "eren2021"


@pytest.mark.parametrize(("stil", "bicim"), [
    ("isnad", "docx"), ("chicago", "docx"), ("apa", "docx"), ("isnad", "pdf"),
])
def test_cikti_is_ve_indirme(yazim, monkeypatch, stil, bicim):
    if not shutil.which("pandoc") or (bicim == "pdf" and not shutil.which("libreoffice")):
        pytest.skip("Belge dönüştürücü kurulu değil.")
    app, client, vault, _ = yazim
    monkeypatch.setattr(cikti, "Ayarlar", lambda: app.state.ayarlar)
    from docx import Document
    sablon = Document()
    sablon.sections[0].header.paragraphs[0].text = "Örnek üst bilgi"
    sablon.save(vault.yol("yazim/timar/sablon/tez.docx"))
    vault.commit("Şablon eklendi", "kullanici")
    cevap = client.post(YOL + "/ciktilar", json={"stil": stil, "bicim": bicim})
    assert cevap.status_code == 202, cevap.text
    is_id = cevap.json()["is_id"]
    kuyruk = app.state.kuyruk
    assert client.get(f"{YOL}/ciktilar/{is_id}").status_code == 404
    with vault.yol(BOLUM_YOLU).open("a") as dosya:
        dosya.write("\n\nBu cümle iş sıraya girdikten sonra eklendi.\n")
    vault.commit("Sonraki düzenleme", "kullanici")
    is_ = kuyruk.al()
    assert is_["id"] == is_id and is_["tur"] == "yazim_cikti"
    calistir(kuyruk, is_)
    assert kuyruk.getir(is_id)["durum"] == "bitti"
    dosya = client.get(f"{YOL}/ciktilar/{is_id}")
    assert dosya.is_success
    if bicim == "pdf":
        assert dosya.content.startswith(b"%PDF-")
    else:
        with ZipFile(io.BytesIO(dosya.content)) as arsiv:
            govde = arsiv.read("word/document.xml").decode()
            assert "Kaynakça" in govde and "Osmanlı İmparatorluğu" in govde
            assert "Sonraki düzenleme" not in govde and "sıraya girdikten" not in govde and "Harita" not in govde
            assert "Örnek üst bilgi" in arsiv.read("word/header1.xml").decode()
            if stil in {"isnad", "chicago"}:
                dipnot = arsiv.read("word/footnotes.xml").decode()
                assert "İnalcık" in dipnot and ", 12." in dipnot and "p. 12" not in dipnot
            else:
                assert "İnalcık, 1973, s. 12" in govde


def test_proje_stili_kaydedilir(yazim):
    _, client, vault, _ = yazim
    yol = vault.yol("yazim/timar/proje.md")
    onceki = yol.read_text()
    assert client.put(YOL + "/atif-stili", json={"stil": "apa"}).json() == {"atif_stili": "apa"}
    assert yol.read_text() == onceki.replace("atif_stili: chicago", "atif_stili: apa")
    assert client.get(YOL).json()["atif_stili"] == "apa"
    is_id = client.post(YOL + "/ciktilar", json={"bicim": "docx"}).json()["is_id"]
    assert is_id > 0


def test_bolum_kaydi_bicimi_ve_eski_isaretsiz_paragrafi_korur():
    eski = "Eski metin.\n\n<!-- p:a yazan:ai -->\nÖnceki paragraf.\n"
    yeni = "Eski metin.\n\nDüzenlenen paragraf.\n\n- Bir\n\n- İki\n\n```\n<!-- p:kod yazan:ai -->\n\nörnek\n```\n"
    kayit = kullanici_metni(eski, yeni)
    assert kayit.startswith("Eski metin.\n\n<!-- p:a yazan:karma -->")
    assert "- Bir\n\n- İki" in kayit and "<!-- p:kod yazan:ai -->\n\nörnek" in kayit


def test_isbn_sorgusu_mevcut_ag_katmanini_kullanir(yazim, monkeypatch):
    _, client, _, _ = yazim

    def get_json(self, url, headers, timeout):
        assert url == "https://openlibrary.org/isbn/9780140449136.json"
        return {"title": "Bir araştırma", "authors": [{"name": "Ada Yazar"}],
                "publish_date": "2008", "isbn_13": ["9780140449136"]}

    monkeypatch.setattr(KunyeAg, "get_json", get_json)
    cevap = client.post(YOL + "/kaynakca", json={"bicim": "isbn", "metin": "978-0140449136"})
    assert cevap.status_code == 201, cevap.text
    assert cevap.json()[0]["citekey"] == "yazar2008"


def test_paragraf_ekleme_yanindaki_duzenlemenin_kimligini_degistirmez():
    eski = "<!-- p:eski yazan:ai -->\nTımarın mali yapısı burada inceleniyor.\n"
    yeni = "Yeni bağlam.\n\nTımarın askerî ve mali yapısı burada inceleniyor.\n"
    ilk, ikinci = parcalar(kullanici_metni(eski, yeni))
    assert ilk.id != "eski" and ilk.koken == "kullanici"
    assert (ikinci.id, ikinci.koken) == ("eski", "karma")


@pytest.mark.parametrize("girdi", [{"bicim": "docx"}, {"bicim": "pdf", "stil": "isnad"}])
def test_stil_secilmeden_cikti_alinamaz(yazim, girdi):
    app, client, vault, _ = yazim
    proje = vault.yol("yazim/timar/proje.md")
    proje.write_text(proje.read_text().replace("atif_stili: chicago\n", ""))
    vault.commit("Atıf stili seçilmemiş proje", "kullanici")
    assert client.get(YOL).json()["atif_stili"] is None
    cevap = client.post(YOL + "/ciktilar", json=girdi)
    assert cevap.status_code == 409
    assert cevap.json() == {"hata": "atif_stili_gerekli", "mesaj": "Önce atıf stilini seç."}
    assert app.state.kuyruk.al() is None


def _tez_bicimini_dogrula(belge):
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    sayfa = belge.sections[0]
    assert sayfa.page_width.cm == pytest.approx(21, abs=0.002)
    assert sayfa.page_height.cm == pytest.approx(29.7, abs=0.002)
    assert sayfa.left_margin.cm == pytest.approx(3.5, abs=0.002)
    for kenar in (sayfa.right_margin, sayfa.top_margin, sayfa.bottom_margin):
        assert kenar.cm == pytest.approx(2.5, abs=0.002)
    for ad, punto, aralik in (
        ("Normal", 12, 1.5), ("Body Text", 12, 1.5), ("First Paragraph", 12, 1.5), ("Footnote Text", 10, 1.0),
    ):
        stil = belge.styles[ad]
        assert (stil.font.name, stil.font.size.pt, stil.paragraph_format.line_spacing) == ("Times New Roman", punto, aralik)
    baslik = belge.styles["Heading 1"]
    assert baslik.font.all_caps and baslik.font.bold
    assert baslik.paragraph_format.alignment == WD_ALIGN_PARAGRAPH.CENTER
    assert baslik.paragraph_format.page_break_before
    assert belge.styles["Heading 2"].paragraph_format.alignment == WD_ALIGN_PARAGRAPH.LEFT


def test_varsayilan_referans_belgesinin_stilleri():
    from docx import Document

    _tez_bicimini_dogrula(Document(cikti.VARSAYILAN_SABLON))


def test_sablon_yukleme_proje_secimine_yazilir(yazim):
    from docx import Document

    _, client, vault, _ = yazim
    assert client.get(YOL).json()["sablon_durumu"] == "varsayilan"
    basliklar = {"Content-Type": cikti.MIME["docx"]}
    assert client.put(YOL + "/sablon", content=b"bozuk", headers=basliklar).status_code == 422
    belge = io.BytesIO()
    Document().save(belge)
    veri = belge.getvalue()
    cevap = client.put(YOL + "/sablon", content=veri, headers=basliklar)
    assert cevap.status_code == 200, cevap.text
    assert cevap.json() == {"sablon_durumu": "proje"}
    assert client.get(YOL).json()["sablon_durumu"] == "proje"
    assert vault.yol("yazim/timar/sablon/yuklenen.docx").read_bytes() == veri
    assert "sablon: sablon/yuklenen.docx" in vault.yol("yazim/timar/proje.md").read_text()
    assert client.put(YOL + "/sablon", content=veri, headers=basliklar).is_success


def test_ciktida_varsayilan_tez_sablonu_uygulanir(yazim, monkeypatch):
    if not shutil.which("pandoc"):
        pytest.skip("Pandoc kurulu değil.")
    from docx import Document

    app, client, _, _ = yazim
    monkeypatch.setattr(cikti, "Ayarlar", lambda: app.state.ayarlar)
    cevap = client.post(YOL + "/ciktilar", json={"bicim": "docx"})
    assert cevap.status_code == 202
    is_id = cevap.json()["is_id"]
    kuyruk = app.state.kuyruk
    calistir(kuyruk, kuyruk.al())
    dosya = client.get(f"{YOL}/ciktilar/{is_id}")
    assert dosya.is_success
    belge = Document(io.BytesIO(dosya.content))
    _tez_bicimini_dogrula(belge)
    assert any(p.style.name == "Heading 1" and p.text == "Tımarın dönüşümü" for p in belge.paragraphs)


def test_proje_kaynaklari_projeye_bagli_olanlari_isaretler(yazim):
    _, client, vault, _ = yazim
    assert client.get(YOL).json()["kaynaklar"] == [
        {"citekey": "inalcik1973", "baslik": "Osmanlı İmparatorluğu", "projede": False},
    ]
    dosya = vault.yol("kaynaklar/inalcik1973/kaynak.md")
    dosya.write_text(dosya.read_text().replace("dil: tr\n", "dil: tr\nalanlar: [timar]\n"))
    vault.commit("Kaynak projeye bağlandı", "ajan")
    assert client.get(YOL).json()["kaynaklar"][0]["projede"] is True
