import io
import json
import shutil
import socket
import subprocess
from email.message import Message
from hashlib import sha256
from os import utime
from zipfile import ZIP_DEFLATED, ZipFile

import pytest
from docx import Document
from PIL import Image, ImageDraw
from pptx import Presentation

from beyin.http import Hata
from beyin.isler.calistirici import calistir
from beyin.kaynak import ag, donustur, isler
from beyin.kaynak.depo import ayir, markdown
from beyin.kaynak.servis import Kaynaklar, icindekiler_ayristir


def _pdf(etiket=False, metin=True):
    katalog = "<< /Type /Catalog /Pages 2 0 R"
    if etiket:
        katalog += " /PageLabels << /Nums [0 << /S /D /St 45 >>] >>"
    komut = (
        b"BT /F1 20 Tf 65 500 Td (Osmanli kaynaklari ve tarih yazimi bu sayfada inceleniyor.) Tj ET"
        if metin else b""
    )
    nesneler = [
        (katalog + " >>").encode(),
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(komut), komut),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    govde = bytearray(b"%PDF-1.4\n")
    konumlar = [0]
    for sira, nesne in enumerate(nesneler, 1):
        konumlar.append(len(govde))
        govde.extend(b"%d 0 obj\n%s\nendobj\n" % (sira, nesne))
    xref = len(govde)
    govde.extend(b"xref\n0 %d\n0000000000 65535 f \n" % len(konumlar))
    for konum in konumlar[1:]:
        govde.extend(b"%010d 00000 n \n" % konum)
    govde.extend(b"trailer\n<< /Root 1 0 R /Size %d >>\nstartxref\n%d\n%%%%EOF\n" % (len(konumlar), xref))
    return bytes(govde)


def _html(metin):
    return f"<!doctype html><html><body><article><p>{metin}</p></article></body></html>".encode()


def _yukle(istemci, icerik, ad="kitap.pdf", proje_id=None):
    yanit = istemci.post("/api/kaynaklar/yukle", files={"dosya": (ad, icerik)},
                         data={"proje_id": proje_id} if proje_id else None)
    assert yanit.status_code == 202, yanit.json()
    return yanit.json()[0]


@pytest.fixture
def servis(app, oturumlu, monkeypatch):
    nesne = Kaynaklar(app.state.ayarlar, app.state.vt, app.state.vault)
    monkeypatch.setattr(isler, "servis", lambda: nesne)

    def ag_yasak(*args, **kwargs):
        pytest.fail("Test içinde gerçek ağ isteği")

    monkeypatch.setattr(socket, "getaddrinfo", ag_yasak)
    return nesne


def _isleri_yurut(servis):
    tamamlanan = []
    while (is_ := servis.kuyruk.al()) is not None:
        if is_["tur"] == "ajan_kaynak_isle":
            # Bu testler metin çıkarma hattına odaklanır. Ajan turu ayrıca sınanır.
            tamamlanan.append(is_)
            servis.kuyruk.bitir(is_["id"], is_["deneme"])
        else:
            calistir(servis.kuyruk, is_)
            durum = servis.kuyruk.getir(is_["id"])
            assert durum["durum"] == "bitti", durum
            tamamlanan.append(is_)
    return tamamlanan


@pytest.mark.parametrize(("etiket", "isaret"), [(True, "s. 45"), (False, "pdf 1")])
def test_pdf_hatti(oturumlu, servis, etiket, isaret):
    pdf = _pdf(etiket)
    alim = _yukle(oturumlu, pdf, ad="../../kaynak.txt")
    kopya = _yukle(oturumlu, pdf)
    assert kopya["alim_id"] == alim["alim_id"]
    assert alim["mukerrer"] is False and kopya["mukerrer"] is True
    assert [is_["tur"] for is_ in _isleri_yurut(servis)] == [
        "donustur", "kunye", "kaydet", "indeksle", "ajan_kaynak_isle",
    ]
    ilerleme = servis.kuyruk.getir(alim["is_id"])
    assert ilerleme["ilerleme"] == 100 and ilerleme["ilerleme_metni"] == "Çıkarılan metin kaydediliyor"
    gorunum = oturumlu.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()
    assert gorunum["citekey"] == "anonimtarihsiz" and gorunum["mukerrer"] is False
    kaynak = oturumlu.get("/api/kaynaklar/anonimtarihsiz").json()
    assert kaynak["kunye"]["kunye_eksik"] is True
    assert kaynak["kunye"]["baslik"] == "kaynak"
    kok = servis.vault.dizin / "kaynaklar/anonimtarihsiz"
    assert kaynak["kunye"]["dosya"] == "orijinal.pdf"
    assert not (kok / "orijinal.pdf").exists()
    assert servis.vault.gecmis("kaynaklar/anonimtarihsiz/orijinal.pdf") == []
    assert servis.dosyalar.yol(sha256(pdf).hexdigest()).read_bytes() == pdf
    assert [kayit["yazar"] for kayit in servis.vault.gecmis("kaynaklar")] == ["sistem"]
    metin = oturumlu.get("/api/kaynaklar/anonimtarihsiz/metin").json()
    assert f"<!-- {isaret} -->" in metin["metin"]
    assert metin["uretim"] == "donusturme"
    assert "Osmanli" in oturumlu.get("/api/kaynaklar/anonimtarihsiz/metin",
                                   params={"sayfa": isaret}).json()["metin"]
    yanit = oturumlu.get("/api/kaynaklar/anonimtarihsiz/dosya", headers={"Range": "bytes=0-7"})
    assert yanit.status_code == 206
    assert yanit.content == pdf[:8]
    assert yanit.headers["content-range"] == f"bytes 0-7/{len(pdf)}"
    sonuc = oturumlu.get("/api/ara", params={"q": "OSMANLI", "tur": "kaynak"}).json()[0]
    assert sonuc["sayfa"] == isaret and "<mark>Osmanli</mark>" in sonuc["alinti"]
    assert sonuc["baslik"] == "kaynak"
    sayfalar = "/api/kaynaklar/anonimtarihsiz/sayfalar"
    beklenen = [
        {"sira": 1, "tur": "s" if etiket else "pdf", "deger": "45" if etiket else "1", "pdf_sayfa": 1},
    ]
    assert oturumlu.get(sayfalar).json() == beklenen
    metin_yolu = kok / "metin.md"
    zaman = metin_yolu.stat()
    utime(metin_yolu, ns=(zaman.st_atime_ns, zaman.st_mtime_ns + 1_000_000_000))
    assert oturumlu.get(sayfalar).json() == beklenen


def test_eski_pdf_sayfa_indeksi_ilk_okumada_kurulur(oturumlu, servis, monkeypatch):
    _yukle(oturumlu, _pdf(etiket=True))
    _isleri_yurut(servis)
    # Göçten önceki bir kaynakta dönüştürme eşlemesi bulunmaz.
    with servis.vt.baglan(yaz=True) as db:
        db.execute("DELETE FROM kaynak_metin_indeks WHERE citekey = 'anonimtarihsiz'")
    uc = "/api/kaynaklar/anonimtarihsiz/sayfalar"
    beklenen = [{"sira": 1, "tur": "s", "deger": "45", "pdf_sayfa": None}]
    assert oturumlu.get(uc).json() == beklenen

    def metin_okunmasin(*args):
        pytest.fail("Dizindeki sayfalar için dosya yeniden açıldı")

    monkeypatch.setattr(Kaynaklar, "_metin_oku", metin_okunmasin)
    assert oturumlu.get(uc).json() == beklenen


def test_slayt_sayfalari_ve_metin_araligi(oturumlu, servis, monkeypatch):
    # Slayt görüntülerinin modele okunması test_kaynak_gorsel.py'de; burada yalnızca metin ve sayfa aralığı.
    monkeypatch.setattr(donustur, "_slaytlari_hazirla", lambda *_: False)
    sunum = Presentation()
    for sira in range(1, 53):
        slayt = sunum.slides.add_slide(sunum.slide_layouts[0])
        slayt.shapes.title.text = f"Slayt metni {sira}"
    tampon = io.BytesIO()
    sunum.save(tampon)
    _yukle(oturumlu, tampon.getvalue(), ad="sunum.pptx")
    _isleri_yurut(servis)
    kok = "/api/kaynaklar/anonimtarihsiz"
    govde = oturumlu.get(f"{kok}/metin").json()["metin"]

    def metin_okunmasin(*args):
        pytest.fail("Sayfa aralığı için tüm dosya yeniden açıldı")

    monkeypatch.setattr(Kaynaklar, "_metin_oku", metin_okunmasin)
    assert oturumlu.get(f"{kok}/sayfalar").json() == [
        {"sira": sira, "tur": "slayt", "deger": str(sira), "pdf_sayfa": None}
        for sira in range(1, 53)
    ]
    yanit = oturumlu.get(f"{kok}/metin", params={"bas": 2, "son": 51})
    assert yanit.status_code == 200
    assert yanit.json() == {
        "citekey": "anonimtarihsiz", "uretim": "donusturme",
        "metin": govde[govde.index("<!-- slayt 2 -->"):govde.index("<!-- slayt 52 -->")],
    }
    assert oturumlu.get(f"{kok}/metin?bas=52&son=53").json()["metin"].startswith("<!-- slayt 52 -->")
    assert oturumlu.get(f"{kok}/metin?bas=53&son=53").status_code == 404
    for sorgu in ("bas=1&son=51", "bas=2&son=1", "bas=0&son=1", "bas=1", "son=1",
                  "bas=1&son=1&sayfa=slayt+1"):
        assert oturumlu.get(f"{kok}/metin?{sorgu}").status_code == 422


def test_tur_boyut_ve_oturum(oturumlu, istemci, servis):
    assert oturumlu.post("/api/kaynaklar/yukle", files={"dosya": ("taklit.pdf", b"taklit")}).status_code == 415
    assert oturumlu.post("/api/kaynaklar/yukle", headers={"X-Beyin": "0"}).status_code == 403
    servis.ayarlar.kaynak_yukleme_bayt = 100
    assert oturumlu.post("/api/kaynaklar/yukle", files={"dosya": ("kitap.pdf", _pdf())}).status_code == 413
    with ZipFile(tampon := io.BytesIO(), "w", compression=ZIP_DEFLATED) as arsiv:
        arsiv.writestr("[Content_Types].xml", b" " * 2_500_000)
        arsiv.writestr("word/document.xml", "<x/>")
    servis.ayarlar.kaynak_yukleme_bayt = 100_000
    assert oturumlu.post("/api/kaynaklar/yukle", files={"dosya": ("tehlikeli.docx", tampon.getvalue())}).status_code == 415
    oturumlu.cookies.clear()
    assert istemci.get("/api/kaynaklar").status_code == 401


def test_pptx_ve_docx(tmp_path):
    sunum = Presentation()
    for ad in ("İlk slayt", "Son slayt"):
        slayt = sunum.slides.add_slide(sunum.slide_layouts[0])
        slayt.shapes.title.text = ad
    slayt.notes_slide.notes_text_frame.text = "Tımarın işlevi"
    pptx = tmp_path / "sunum"
    sunum.save(pptx)
    ilerleme = []
    sonuc = donustur.pptx_donustur(pptx, 10, lambda *args: ilerleme.append(args))
    assert [s[0] for s in sonuc.sayfalar] == ["slayt 1", "slayt 2"]
    assert "Tımarın işlevi" in sonuc.sayfalar[1][1]
    assert ilerleme[-1][1] == "Slaytlar okunuyor · 2 / 2"
    assert 0 < ilerleme[0][0] < ilerleme[-1][0] <= 100
    belge = Document()
    belge.add_paragraph("Önce")
    belge.add_table(rows=1, cols=1).cell(0, 0).text = "Tablo"
    belge.add_paragraph("Sonra")
    docx = tmp_path / "belge"
    belge.save(docx)
    assert donustur.docx_donustur(docx, 10, lambda *_: None).govde().split() == ["Önce", "Tablo", "Sonra"]


def test_epub_okuma_sirasi(tmp_path):
    yol = tmp_path / "kitap"
    with ZipFile(yol, "w") as arsiv:
        arsiv.writestr("mimetype", "application/epub+zip")
        arsiv.writestr("META-INF/container.xml", '<container><rootfile full-path="OEB/kitap.opf"/></container>')
        arsiv.writestr("OEB/kitap.opf", """<package><metadata><title>Tarih</title></metadata><manifest>
          <item id="a" href="bir.xhtml" media-type="application/xhtml+xml"/>
          <item id="b" href="iki.xhtml" media-type="application/xhtml+xml"/></manifest>
          <spine><itemref idref="b"/><itemref idref="a"/></spine></package>""")
        arsiv.writestr("OEB/bir.xhtml", "<html><body>Bir</body></html>")
        arsiv.writestr("OEB/iki.xhtml", "<html><body>İki</body></html>")
    belge = donustur.epub_donustur(yol, 2, lambda *_: None)
    assert belge.baslik == "Tarih" and belge.govde().split() == ["İki", "Bir"]


def test_kunye_mukerrer_ve_citekey(oturumlu, servis):
    class AgTaklidi:
        def get_json(self, url, headers, timeout):
            assert url.startswith("https://api.crossref.org/works/")
            return {"message": {"title": ["Osmanlı tarihi"], "type": "journal-article",
                                "author": [{"family": "İnalcık", "given": "Halil"}],
                                "issued": {"date-parts": [[1973]]},
                                "DOI": "10.1234/ikinci" if url.endswith("ikinci") else "10.1234/ilk"}}

    servis.kunye_ag = AgTaklidi()
    bir = _yukle(oturumlu, _html("İlk metin DOI: 10.1234/ilk"))
    ayni = _yukle(oturumlu, _html("Aynı eser farklı dosyada DOI: 10.1234/ilk"))
    iki = _yukle(oturumlu, _html("İkinci metin DOI: 10.1234/ikinci"))
    isler = _isleri_yurut(servis)
    assert [k["mukerrer"] for k in (bir, ayni, iki)] == [False, False, False]
    gorunumler = [oturumlu.get(f"/api/kaynaklar/alim/{k['alim_id']}").json() for k in (bir, ayni, iki)]
    assert [(k["citekey"], k["mukerrer"]) for k in gorunumler] == [
        ("inalcik1973", False), ("inalcik1973", True), ("inalcik1973a", False),
    ]
    assert [i["yuk"] for i in isler if i["tur"] == "ajan_kaynak_isle"][0] == {
        "citekey": "inalcik1973", "kaynak_yolu": "kaynaklar/inalcik1973/kaynak.md",
        "metin_yolu": "kaynaklar/inalcik1973/metin.md",
    }
    assert len([i for i in isler if i["tur"] == "ajan_kaynak_isle"]) == 2
    kart = servis.getir("inalcik1973")["kunye"]
    assert kart["kunye_eksik"] is False and kart["csl"]["DOI"] == "10.1234/ilk"
    assert len(oturumlu.get("/api/kaynaklar", params={"tur": "makale", "q": "osmanli"}).json()) == 2


def test_yakalama_donustur_proje_null_ve_govdesiz(oturumlu, servis):
    for id in ("ilk", "ikinci"):
        assert oturumlu.post("/api/projeler", json={"id": id, "ad": id, "tur": "genel"}).is_success

    bos = oturumlu.post("/api/gelen-kutusu", json={
        "metin": "Projesiz dönüştürülecek not.", "proje_id": "ilk",
    }).json()
    cevap = oturumlu.post(f"/api/gelen-kutusu/{bos['id']}/kaynaga-donustur", json={"proje_id": None})
    assert cevap.status_code == 202, cevap.json()
    alim_id = cevap.json()["alim_id"]
    with servis.vt.baglan() as db:
        assert db.execute("SELECT proje_id FROM gelen_kutusu WHERE id = ?",
                          (bos["id"],)).fetchone()["proje_id"] is None
        assert db.execute("SELECT 1 FROM kaynak_alim_proje WHERE alim_id = ?",
                          (alim_id,)).fetchone() is None
    kart = ayir(servis.vault.yol(f"gelen-kutusu/{bos['id']}.md").read_text())[0]
    assert "alan" not in kart and kart["durum"] == "islendi"

    korunan = oturumlu.post("/api/gelen-kutusu", json={
        "metin": "Proje bağı korunacak not.", "proje_id": "ilk",
    }).json()
    cevap = oturumlu.post(f"/api/gelen-kutusu/{korunan['id']}/kaynaga-donustur", json={})
    assert cevap.status_code == 202, cevap.json()
    korunan_alim = cevap.json()["alim_id"]
    with servis.vt.baglan() as db:
        assert db.execute("SELECT proje_id FROM gelen_kutusu WHERE id = ?",
                          (korunan["id"],)).fetchone()["proje_id"] == "ilk"
        assert [satir[0] for satir in db.execute(
            "SELECT proje_id FROM kaynak_alim_proje WHERE alim_id = ?", (korunan_alim,))
        ] == ["ilk"]
    kart = ayir(servis.vault.yol(f"gelen-kutusu/{korunan['id']}.md").read_text())[0]
    assert kart["alan"] == "ilk"

    _isleri_yurut(servis)
    assert servis.getir(servis.alim_gorunumu(alim_id)["citekey"])["alanlar"] == []
    assert servis.getir(servis.alim_gorunumu(korunan_alim)["citekey"])["alanlar"] == ["ilk"]


def test_yakalama_donustur_gecersiz_proje_ve_idempotent(oturumlu, servis):
    assert oturumlu.post("/api/projeler", json={"id": "ilk", "ad": "İlk", "tur": "genel"}).is_success
    yakalama = oturumlu.post("/api/gelen-kutusu", json={
        "metin": "Geçersiz proje denemesi.", "proje_id": "ilk",
    }).json()
    yol = f"/api/gelen-kutusu/{yakalama['id']}/kaynaga-donustur"
    with servis.vt.baglan() as db:
        once = db.execute("SELECT COUNT(*) FROM kaynak_alim").fetchone()[0]
    hata = oturumlu.post(yol, json={"proje_id": "yok"})
    assert hata.status_code in (404, 422), hata.json()
    with servis.vt.baglan() as db:
        assert db.execute("SELECT alim_id FROM gelen_kutusu WHERE id = ?",
                          (yakalama["id"],)).fetchone()["alim_id"] is None
        assert db.execute("SELECT COUNT(*) FROM kaynak_alim").fetchone()[0] == once
    kart = ayir(servis.vault.yol(f"gelen-kutusu/{yakalama['id']}.md").read_text())[0]
    assert kart["durum"] == "bekliyor"

    ilk = oturumlu.post(yol, json={})
    assert ilk.status_code == 202, ilk.json()
    with servis.vt.baglan() as db:
        sonra = db.execute("SELECT COUNT(*) FROM kaynak_alim").fetchone()[0]
    tekrar = oturumlu.post(yol, json={})
    assert tekrar.status_code == 202, tekrar.json()
    assert tekrar.json()["alim_id"] == ilk.json()["alim_id"]
    with servis.vt.baglan() as db:
        assert db.execute("SELECT COUNT(*) FROM kaynak_alim").fetchone()[0] == sonra


def test_yakalama_proje_patch_ve_fts(oturumlu, servis):
    for id in ("ilk", "ikinci"):
        assert oturumlu.post("/api/projeler", json={"id": id, "ad": id, "tur": "genel"}).is_success
    yakalama = oturumlu.post("/api/gelen-kutusu", json={
        "metin": "Tımar ve ʿOsmânlı târîhi. <script>örnek</script>", "proje_id": "ilk",
    }).json()
    yol = servis.vault.yol(f"gelen-kutusu/{yakalama['id']}.md")
    assert ayir(yol.read_text())[0]["guvenilmez"] is True
    sonuc = oturumlu.post(f"/api/gelen-kutusu/{yakalama['id']}/kaynaga-donustur")
    assert sonuc.status_code == 202, sonuc.json()
    tekrar = oturumlu.post(f"/api/gelen-kutusu/{yakalama['id']}/kaynaga-donustur")
    assert tekrar.json()["alim_id"] == sonuc.json()["alim_id"]
    assert ayir(yol.read_text())[0]["durum"] == "islendi"
    _isleri_yurut(servis)
    filtre = {"q": '"osmanli tarihi" TIMAR', "proje_id": "ilk"}
    sonuc = oturumlu.get("/api/ara", params=filtre).json()[0]
    assert "<mark>ʿOsmânlı târîhi</mark>" in sonuc["alinti"]
    assert "&lt;script&gt;" in sonuc["alinti"]
    degisiklik = oturumlu.patch("/api/kaynaklar/anonimtarihsiz", json={
        "alanlar": ["ikinci"], "baslik": "Yeni künye", "kunye_eksik": False,
    })
    assert degisiklik.json()["alanlar"] == ["ikinci"]
    assert degisiklik.json()["kunye"]["baslik"] == "Yeni künye"
    assert oturumlu.get("/api/ara", params=filtre).json() == []
    assert oturumlu.get("/api/ara", params={**filtre, "proje_id": "ikinci"}).json()[0]["baslik"] == "Yeni künye"


def test_ayni_dosya_yeni_projeye_baglanir(oturumlu, servis):
    assert oturumlu.post("/api/projeler", json={"id": "ders", "ad": "Ders", "tur": "genel"}).is_success
    icerik = _pdf()
    _yukle(oturumlu, icerik)
    _isleri_yurut(servis)
    sonuc = _yukle(oturumlu, icerik, proje_id="ders")
    assert sonuc["citekey"] == "anonimtarihsiz"
    assert not _isleri_yurut(servis)
    assert servis.getir("anonimtarihsiz")["alanlar"] == ["ders"]


def test_wiki_indeksi_degisim_ve_silme(oturumlu, servis):
    wiki = servis.vault.yol("wiki/kavramlar/timar.md")
    wiki.parent.mkdir(parents=True, exist_ok=True)
    wiki.write_text("---\nid: timar\ntip: kavram\nbaslik: Tımar\n---\nOsmanlı dirlik düzeni.")
    eksik = wiki.with_name("dirlik.md")
    eksik.write_text("---\nbaslik: Önbelleğe alınmayan başlık\n---\nOsmanlı dirlik düzeni.")
    servis.vault.commit("Wiki testi", "ajan")
    servis.indeks.wiki_isi_gerekirse_ekle()
    assert [i["tur"] for i in _isleri_yurut(servis)] == ["wiki_indeksle"]
    arama = {"q": "timar", "tur": "wiki", "proje_id": "test"}
    sonuc = oturumlu.get("/api/ara", params=arama).json()[0]
    assert sonuc["yol"] == "wiki/kavramlar/timar.md" and sonuc["baslik"] == "Tımar"
    assert {s["yol"]: s["baslik"] for s in oturumlu.get("/api/ara?q=dirlik&tur=wiki").json()} == {
        "wiki/kavramlar/timar.md": "Tımar", "wiki/kavramlar/dirlik.md": "dirlik",
    }
    wiki.unlink()
    servis.vault.commit("Wiki silme testi", "ajan")
    servis.indeks.wiki_isi_gerekirse_ekle()
    _isleri_yurut(servis)
    assert oturumlu.get("/api/ara", params=arama).json() == []


@pytest.mark.parametrize("ip", [
    "127.0.0.1", "10.1.1.1", "172.16.0.1", "192.168.1.1", "169.254.169.254", "::1", "fe80::1",
])
def test_ssrf_dns_uzerinden(oturumlu, servis, monkeypatch, ip):
    monkeypatch.setattr(socket, "getaddrinfo", lambda *args: [
        (socket.AF_INET, socket.SOCK_STREAM, 0, "", ("8.8.8.8", 80)),
        (socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 0, "", (ip, 80)),
    ])
    yanit = oturumlu.post("/api/kaynaklar/baglanti", json={"url": "https://example.com"})
    assert yanit.status_code == 400 and yanit.json()["hata"] == "yerel_adres"
    assert oturumlu.post("/api/kaynaklar/baglanti", json={"url": "file:///tmp/deneme"}).status_code == 400


def test_dns_yokken_baglanti_kabul_edilir_yerel_adres_reddedilir(oturumlu, servis, monkeypatch):
    def dns_yok(*args):
        raise socket.gaierror(-3, "Temporary failure in name resolution")

    monkeypatch.setattr(socket, "getaddrinfo", dns_yok)
    yanit = oturumlu.post("/api/kaynaklar/baglanti", json={"url": "https://www.youtube.com/watch?v=ABGpGp9tiKw"})
    assert yanit.status_code == 202
    for url in ("http://127.0.0.1/", "http://[::1]/", "http://localhost/", "http://metadata.internal/", "http://sunucu/"):
        yanit = oturumlu.post("/api/kaynaklar/baglanti", json={"url": url})
        assert yanit.status_code == 400 and yanit.json()["hata"] == "yerel_adres", url


def test_yonlendirme_ssrf(monkeypatch):
    def dns(host, port, *_):
        ip = "8.8.8.8" if host == "example.com" else "169.254.169.254"
        return [(socket.AF_INET, socket.SOCK_STREAM, 0, "", (ip, port))]

    def yonlendir(self, url, parca, host, port, kayitlar, *args):
        assert host == "example.com" and kayitlar[0][-1][0] == "8.8.8.8"
        return ag.Yanit(url, 302, {"Location": "http://metadata.internal"}, b"")

    monkeypatch.setattr(socket, "getaddrinfo", dns)
    monkeypatch.setattr(ag.Ag, "_tek_istek", yonlendir)
    with pytest.raises(Hata, match="ağ adresine"):
        ag.Ag(1000, 1).iste("https://example.com")


def test_web_ve_youtube(oturumlu, servis, monkeypatch):
    class AgTaklidi:
        def __init__(self, *args):
            pass

        def iste(self, url):
            basliklar = Message()
            basliklar["Content-Type"] = "text/html; charset=utf-8"
            if "altyazi" in url:
                assert url.endswith("/tr")
                govde = json.dumps({
                    "events": [{"tStartMs": 750000, "segs": [{"utf8": "İlk altyazı"}]}],
                }).encode()
            else:
                govde = _html("Hürriyet ve meşrutiyet tarihi")
            return ag.Yanit(url, 200, basliklar, govde)

    class YoutubeTaklidi:
        def __init__(self, _):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def extract_info(self, url, *, download, process, ie_key):
            assert not download and not process and ie_key == "Youtube"
            if url.endswith("yok"):
                return {}
            return {
                "title": "Ders",
                "subtitles": {"en": [{"ext": "json3", "url": "https://altyazi/en"}],
                              "tr": [{"ext": "json3", "url": "https://altyazi/tr"}]},
                "automatic_captions": {"tr": [{"ext": "json3", "url": "https://altyazi/otomatik"}]},
            }

    monkeypatch.setattr(Kaynaklar, "url_dogrula", lambda self, url: None)
    monkeypatch.setattr("beyin.kaynak.servis.Ag", AgTaklidi)
    monkeypatch.setattr(donustur, "Ag", AgTaklidi)
    monkeypatch.setattr(donustur, "_YouTube", YoutubeTaklidi)
    kayitlar = [oturumlu.post("/api/kaynaklar/baglanti", json={"url": url}).json()
                for url in ("https://example.com/tarih", "https://youtu.be/ders", "https://youtu.be/yok")]
    tekrar = oturumlu.post("/api/kaynaklar/baglanti", json={"url": "https://example.com/tarih"})
    assert tekrar.status_code == 202
    assert kayitlar[0]["mukerrer"] is False and tekrar.json()["mukerrer"] is True
    assert tekrar.json()["alim_id"] == kayitlar[0]["alim_id"]
    _isleri_yurut(servis)
    web, youtube, yok = [servis.alim_gorunumu(k["alim_id"]) for k in kayitlar]
    assert "Hürriyet" in servis.metin(web["citekey"], None)["metin"]
    assert servis.metin(youtube["citekey"], "00:12:30")["metin"] == "İlk altyazı"
    assert oturumlu.get(f"/api/kaynaklar/{web['citekey']}/sayfalar").json() == []
    assert oturumlu.get(f"/api/kaynaklar/{youtube['citekey']}/sayfalar").json() == [
        {"sira": 1, "tur": "zaman", "deger": "00:12:30", "pdf_sayfa": None},
    ]
    assert yok["hata"] == "Altyazı bulunamadı." and yok["durum"] == "hata"


class _SahteOkuyucu:
    def __init__(self):
        self.hazir, self.okunan = {}, []

    def okundu_mu(self, sira):
        return False

    def goruntu_hazirla(self, sira, im):
        self.hazir[sira] = im.size

    @staticmethod
    def pdf_gorevi(sira):
        return f"sayfa {sira}"

    def oku(self, siralar, ilerleme, gorev):
        self.okunan.append([gorev(sira) for sira in siralar])
        return {sira: ("Kapak Başlığı", "Model okuması") for sira in siralar}


def test_pdf_zayif_katman_modele_okutulur_ocr_kullanilmaz(tmp_path):
    yol = tmp_path / "taranmis.pdf"
    yol.write_bytes(_pdf(etiket=True, metin=False))
    okuyucu = _SahteOkuyucu()
    sonuc = donustur.pdf_donustur(yol, 10, lambda *_: None, okuyucu)
    assert sonuc.uretim == "ajan" and sonuc.sayfalar == [("s. 45", "Model okuması")]
    assert sonuc.baslik == "Kapak Başlığı"
    assert okuyucu.okunan == [["sayfa 1"]] and okuyucu.hazir == {1: (1700, 2200)}

    saglam = tmp_path / "saglam.pdf"
    saglam.write_bytes(_pdf())
    okuyucu = _SahteOkuyucu()
    sonuc = donustur.pdf_donustur(saglam, 10, lambda *_: None, okuyucu)
    assert sonuc.uretim == "donusturme" and okuyucu.okunan == [] and "Osmanli" in sonuc.govde()


def test_kaydet_committen_sonra_yeniden_denenebilir(oturumlu, servis, monkeypatch):
    alim = _yukle(oturumlu, _pdf())
    for beklenen in ("donustur", "kunye"):
        is_ = servis.kuyruk.al()
        assert is_["tur"] == beklenen
        calistir(servis.kuyruk, is_)

    adim_ekle = servis._yeni_adim

    def kesinti(*args):
        raise OSError("Commit sonrası geçici yazma hatası")

    monkeypatch.setattr(servis, "_yeni_adim", kesinti)
    with pytest.raises(OSError):
        servis.kaydet(alim["alim_id"], lambda *_: None)
    assert len(servis.vault.gecmis("kaynaklar")) == 1
    monkeypatch.setattr(servis, "_yeni_adim", adim_ekle)
    assert [i["tur"] for i in _isleri_yurut(servis)] == ["kaydet", "indeksle", "ajan_kaynak_isle"]
    assert len(servis.vault.gecmis("kaynaklar")) == 1


def test_reddedilen_yakalama_kaynaga_donusmez(oturumlu, servis):
    yakalama = oturumlu.post("/api/gelen-kutusu", json={"metin": "Reddedilecek metin."}).json()
    yol = servis.vault.yol(f"gelen-kutusu/{yakalama['id']}.md")
    yol.write_text(yol.read_text().replace("durum: bekliyor", "durum: reddedildi"))
    servis.vault.commit("Yakalama reddedildi", "kullanici")
    assert oturumlu.post(f"/api/gelen-kutusu/{yakalama['id']}/kaynaga-donustur").status_code == 409
    assert [i["tur"] for i in _isleri_yurut(servis)] == ["gelen_kutusu_kaydet"]


def test_otomatik_altyazi_ve_vtt():
    url = "https://www.youtube.com/altyazi"
    assert donustur._altyazi_bul({"automatic_captions": {"de-orig": [{"ext": "vtt", "url": url}]}}) == (
        url, "vtt",
    )
    vtt = b"WEBVTT\n\n12:30.042 --> 12:31.500 align:start\n<v Anlatan>Metin &amp; atif\n"
    assert list(donustur._altyazi_bolumleri(vtt, "vtt")) == [("00:12:30", "Metin & atif")]


def test_icindekiler_ayristir():
    govde = """
## Özet

Kısa özet.

## İçindekiler

- Giriş — s. 1
- Dirlik kayıtları – s. 12-18
  - Tımar gelirleri (s. 14)
- Kaynakça [@inalcik1973, s. 45-50]
- Sunum bölümü — slayt 3
- Ses kaydı — 00:12:30
- Kapak: pdf 1
- Sayfasız madde

## Temel argümanlar

- Bu bölüm içindekilere girmemeli — s. 99
"""
    assert icindekiler_ayristir(govde) == [
        {"baslik": "Giriş", "sayfa": "s. 1", "duzey": 0},
        {"baslik": "Dirlik kayıtları", "sayfa": "s. 12", "duzey": 0},
        {"baslik": "Tımar gelirleri", "sayfa": "s. 14", "duzey": 1},
        {"baslik": "Kaynakça", "sayfa": "s. 45", "duzey": 0},
        {"baslik": "Sunum bölümü", "sayfa": "slayt 3", "duzey": 0},
        {"baslik": "Ses kaydı", "sayfa": "00:12:30", "duzey": 0},
        {"baslik": "Kapak", "sayfa": "pdf 1", "duzey": 0},
        {"baslik": "Sayfasız madde", "sayfa": None, "duzey": 0},
    ]
    assert icindekiler_ayristir("") == []


def test_kaynak_api_icindekiler_dondurur(oturumlu, servis):
    _yukle(oturumlu, _pdf())
    _isleri_yurut(servis)
    assert oturumlu.get("/api/kaynaklar/anonimtarihsiz").json()["icindekiler"] == []

    yol = servis.vault.yol("kaynaklar/anonimtarihsiz/kaynak.md")
    kart, _ = ayir(yol.read_text(encoding="utf-8"))
    govde = "\n## Özet\n\nÖzet metni.\n\n## İçindekiler\n\n- Giriş — s. 1\n- Dirlik kayıtları — s. 2\n"
    yol.write_text(markdown(kart, govde), encoding="utf-8")

    kaynak = oturumlu.get("/api/kaynaklar/anonimtarihsiz").json()
    assert kaynak["icindekiler"] == [
        {"baslik": "Giriş", "sayfa": "s. 1", "duzey": 0},
        {"baslik": "Dirlik kayıtları", "sayfa": "s. 2", "duzey": 0},
    ]


def test_kaynak_silme_atiflari_korur_ve_indeksleri_temizler(oturumlu, servis):
    pdf = _pdf()
    alim = _yukle(oturumlu, pdf)
    _isleri_yurut(servis)
    citekey = servis.alim_gorunumu(alim["alim_id"])["citekey"]
    api = f"/api/kaynaklar/{citekey}"
    kaynak_dizini = servis.vault.yol(f"kaynaklar/{citekey}")
    calisma = servis._gecici_yol(alim["alim_id"])
    calisma.write_text("Eski çalışma kopyası")
    atif = f"Kaynak [@{citekey}, s. 1]. Yine [@{citekey}]."
    wiki = servis.vault.yol("wiki/kavramlar/kaynakli.md")
    wiki.parent.mkdir(parents=True, exist_ok=True)
    wiki.write_text(atif)
    servis.vault.commit("Atıf eklendi", "kullanici")
    assert oturumlu.get(f"{api}/atif-sayisi").json() == {"belge_sayisi": 1}

    assert oturumlu.post(f"{api}/isle").status_code == 202
    calisan = servis.kuyruk.al()
    assert calisan["tur"] == "ajan_kaynak_isle"
    assert oturumlu.delete(api).status_code == 409
    assert kaynak_dizini.is_dir()
    servis.kuyruk.bitir(calisan["id"], calisan["deneme"])
    bekleyen = oturumlu.post(f"{api}/isle").json()["is_id"]
    with servis.vt.baglan(yaz=True) as db:
        db.execute("""
            INSERT INTO kaynak_anlam
            SELECT rowid, 'test', zeroblob(4) FROM kaynak_fts WHERE citekey = ?
        """, (citekey,))
        assert db.execute("SELECT 1 FROM kaynak_anlam").fetchone()
    assert oturumlu.delete(api).status_code == 204
    assert oturumlu.get(api).status_code == 404
    assert oturumlu.delete(api).status_code == 404
    assert servis.kuyruk.getir(bekleyen)["hata_mesaji"] == "Kaynak silindi."
    assert not kaynak_dizini.exists()
    assert not calisma.exists()
    assert not servis.dosyalar.yol(sha256(pdf).hexdigest()).exists()
    assert wiki.read_text() == atif
    degisiklik = servis.vault.degisiklik_ozeti(servis.vault.gecmis()[0]["commit"])
    assert f"kaynaklar/{citekey}/kaynak.md" in {dosya["yol"] for dosya in degisiklik["dosyalar"]}
    with servis.vt.baglan() as db:
        for tablo in ("kaynak", "kaynak_alim", "kaynak_dosya", "kaynak_metin_indeks", "kaynak_sayfa", "kaynak_anlam"):
            assert db.execute(f"SELECT 1 FROM {tablo}").fetchone() is None
        assert db.execute("SELECT 1 FROM kaynak_fts WHERE citekey = ?", (citekey,)).fetchone() is None

    yeni_alim = _yukle(oturumlu, _pdf(etiket=True))
    _isleri_yurut(servis)
    assert servis.alim_gorunumu(yeni_alim["alim_id"])["citekey"] != citekey
    assert oturumlu.get(api).status_code == 404


def test_yakalama_silme_dosyayi_son_baglantida_kaldirir(oturumlu, servis):
    pdf = _pdf()
    kimlikler = [
        oturumlu.post("/api/gelen-kutusu", files={"dosya": ("belge.pdf", pdf)}).json()["id"]
        for _ in range(2)
    ]
    dosya = servis.dosyalar.yol(sha256(pdf).hexdigest())
    for sira, id in enumerate(kimlikler):
        assert oturumlu.delete(f"/api/gelen-kutusu/{id}").status_code == 204
        assert not servis.vault.yol(f"gelen-kutusu/{id}.md").exists()
        assert oturumlu.delete(f"/api/gelen-kutusu/{id}").status_code == 404
        assert dosya.exists() == (sira == 0)
    _isleri_yurut(servis)
    assert oturumlu.get("/api/gelen-kutusu").json() == []
    assert servis.vault.gecmis()[0]["mesaj"] == "Gelen kutusu kaydı silindi"


def test_yakalama_silme_kaynakla_ortak_dosyayi_korur(oturumlu, servis):
    pdf = _pdf()
    id = oturumlu.post("/api/gelen-kutusu", files={"dosya": ("belge.pdf", pdf)}).json()["id"]
    sonuc = oturumlu.post(f"/api/gelen-kutusu/{id}/kaynaga-donustur")
    _isleri_yurut(servis)
    citekey = servis.alim_gorunumu(sonuc.json()["alim_id"])["citekey"]
    assert oturumlu.delete(f"/api/gelen-kutusu/{id}").status_code == 204
    assert oturumlu.get(f"/api/kaynaklar/{citekey}/dosya").content == pdf


def test_proje_silme_kaynak_ve_yakalamayi_ayirir(oturumlu, servis):
    for id in ("silinecek", "kalan"):
        assert oturumlu.post("/api/projeler", json={"id": id, "ad": id, "tur": "ders"}).is_success
    pdf = _pdf()
    alim = _yukle(oturumlu, pdf, proje_id="silinecek")
    _yukle(oturumlu, pdf, proje_id="kalan")
    yakalama = oturumlu.post("/api/gelen-kutusu", json={"metin": "Bir not", "proje_id": "silinecek"}).json()
    _isleri_yurut(servis)
    citekey = servis.alim_gorunumu(alim["alim_id"])["citekey"]
    yol = "/api/projeler/silinecek"
    assert oturumlu.patch(yol, json={"ad": "Yeni ad"}).json()["id"] == "silinecek"
    sohbet = oturumlu.post(f"{yol}/sohbetler", json={"ad": "Sohbet"}).json()
    assert oturumlu.request("DELETE", yol, json={"ad": "silinecek"}).status_code == 409
    assert oturumlu.request("DELETE", yol, json={"ad": "Yeni ad"}).status_code == 204
    assert oturumlu.get(yol).status_code == 404
    assert oturumlu.get(f"/api/sohbetler/{sohbet['id']}").status_code == 404
    assert not servis.vault.yol("dersler/silinecek").exists()
    assert servis.vault.gecmis()[0]["mesaj"] == "Proje silindi (silinecek)"
    assert oturumlu.get(f"/api/kaynaklar/{citekey}").json()["alanlar"] == ["kalan"]
    assert oturumlu.get(f"/api/kaynaklar/{citekey}/dosya").content == pdf
    assert oturumlu.get("/api/gelen-kutusu").json()[0]["id"] == yakalama["id"]
    assert oturumlu.get("/api/gelen-kutusu").json()[0]["alan"] is None


def test_yakalama_silme_commit_hatasinda_kaydi_ve_dosyayi_korur(oturumlu, servis, monkeypatch):
    pdf = _pdf()
    id = oturumlu.post("/api/gelen-kutusu", files={"dosya": ("belge.pdf", pdf)}).json()["id"]

    def commit_hatasi(*args):
        raise Hata(503, "vault_islemi", "Kayıt tamamlanamadı.")

    monkeypatch.setattr(servis.vault, "_commit", commit_hatasi)
    assert oturumlu.delete(f"/api/gelen-kutusu/{id}").status_code == 503
    assert servis.dosyalar.yol(sha256(pdf).hexdigest()).read_bytes() == pdf
    assert oturumlu.get("/api/gelen-kutusu").json()[0]["id"] == id


def test_youtube_giris_istediginde_acik_hata(monkeypatch):
    from yt_dlp.utils import DownloadError

    from beyin.kaynak import donustur

    class Engelli:
        def __init__(self, ag):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def extract_info(self, *args, **kwargs):
            raise DownloadError("ERROR: [youtube] x: Sign in to confirm you're not a bot")

    monkeypatch.setattr(donustur, "_YouTube", Engelli)
    with pytest.raises(Hata) as hata:
        donustur.youtube_donustur("https://www.youtube.com/watch?v=ABGpGp9tiKw", 1000, 5, 10)
    assert hata.value.kod == "youtube_engelledi"


def test_youtube_engelinde_transkript_servisi(monkeypatch):
    from yt_dlp.utils import DownloadError

    from beyin.kaynak import donustur

    class Engelli:
        def __init__(self, ag):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def extract_info(self, *args, **kwargs):
            raise DownloadError("ERROR: [youtube] x: Sign in to confirm you're not a bot")

    istekler = []

    def iste(self, url, *, yontem="GET", basliklar=None, veri=None):
        istekler.append((url, dict(basliklar or {})))
        if url.startswith(donustur.TRANSKRIPT_SERVISI):
            assert self.izinli_host("api.supadata.ai") and not self.izinli_host("ornek.com")
            govde = json.dumps({"content": [
                {"text": "Mutlakiyet", "offset": 0, "duration": 1500, "lang": "en"},
                {"text": "&amp; devlet", "offset": 61_000, "duration": 1000, "lang": "en"},
            ], "lang": "en", "availableLangs": ["en"]}).encode()
            return ag.Yanit(url, 200, {}, govde)
        return ag.Yanit(url, 200, {}, json.dumps({"title": "Mutlakiyetçilik"}).encode())

    monkeypatch.setattr(donustur, "_YouTube", Engelli)
    monkeypatch.setattr(ag.Ag, "iste", iste)
    belge = donustur.youtube_donustur("https://www.youtube.com/watch?v=ABGpGp9tiKw", 1000, 5, 10, "anahtar")
    assert belge.baslik == "Mutlakiyetçilik"
    assert belge.sayfalar == [("00:00:00", "Mutlakiyet"), ("00:01:01", "& devlet")]
    servis_url, basliklar = istekler[0]
    assert "mode=native" in servis_url and "watch%3Fv%3DABGpGp9tiKw" in servis_url
    assert basliklar["x-api-key"] == "anahtar"


@pytest.mark.parametrize(("durum", "kod"), [(206, "altyazi_bulunamadi"), (429, "altyazi_servisi")])
def test_transkript_servisi_hatalari(monkeypatch, durum, kod):
    from beyin.kaynak import donustur

    monkeypatch.setattr(ag.Ag, "iste", lambda self, url, **_: ag.Yanit(url, durum, {}, b"{}"))
    with pytest.raises(Hata) as hata:
        donustur._servisten_transkript("https://youtu.be/x", 1000, 5, 10, "anahtar")
    assert hata.value.kod == kod


def test_etkin_alimlar_ve_hizli_serit(oturumlu, servis):
    from beyin.isler.oncelik import HIZLI_SERIT

    # Uzun bir ajan işi sırada olsa da hızlı şerit yalnızca alım adımlarını alır.
    servis.kuyruk.ekle("ajan_kaynak_isle", {"citekey": "yok"})
    alim = _yukle(oturumlu, _pdf(), ad="bekleyen.pdf")
    etkin = oturumlu.get("/api/kaynaklar/alimlar").json()
    assert [(k["alim_id"], k["ad"], k["durum"]) for k in etkin] == [
        (alim["alim_id"], "bekleyen.pdf", "donustur"),
    ]
    alinan = []
    while (is_ := servis.kuyruk.al(HIZLI_SERIT)) is not None:
        alinan.append(is_["tur"])
        calistir(servis.kuyruk, is_)
    assert alinan == ["donustur", "kunye", "kaydet", "indeksle"]
    assert oturumlu.get("/api/kaynaklar/alimlar").json() == []
    assert servis.kuyruk.al(frozenset()) is None
