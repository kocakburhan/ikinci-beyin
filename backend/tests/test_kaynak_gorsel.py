import io
import json
import shutil
from pathlib import Path

import pytest
from PIL import Image

from beyin.isler.calistirici import calistir
from beyin.kaynak import isler
from beyin.kaynak.depo import ayir, markdown, oku, vault_yaz
from beyin.kaynak.gorsel import SayfaOkuyucu, cevabi_ayir, gorsel_hazirla
from beyin.kaynak.servis import Kaynaklar

from test_kaynak import _pdf, _yukle
from test_sohbet_cekirdegi import duzenek, istekler  # noqa: F401


def _png(boyut=(400, 300), renk="white", mod="RGB"):
    cikti = io.BytesIO()
    Image.new(mod, boyut, renk).save(cikti, "PNG")
    return cikti.getvalue()


def _okuma_turlari(iz):
    return [i for i in istekler(iz, "turn/start") if "gördüğünü metne dök" in i["params"]["input"][0]["text"]]


def _kaynak_turlari(iz):
    return [i for i in istekler(iz, "turn/start") if "becerisini uygula" in i["params"]["input"][0]["text"]]


@pytest.fixture
def gorsel(duzenek, monkeypatch):  # noqa: F811
    app, client, iz, kayip = duzenek
    servis = Kaynaklar(app.state.ayarlar, app.state.vt, app.state.vault)
    monkeypatch.setattr(isler, "servis", lambda: servis)
    Path(str(kayip) + "-kaynak").write_text("wiki")
    return servis, client, iz, kayip


def _yurut(servis, dur=None):
    while (is_ := servis.kuyruk.al()) is not None:
        if is_["tur"] == dur:
            return is_
        calistir(servis.kuyruk, is_)
    return None


def test_gorsel_kaynak_metin_tanima_olmadan_modelle_okunur(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _png(renk="navy"), ad="IMG_2041.png", proje_id="osmanli")
    is_ = _yurut(servis, dur="ajan_kaynak_isle")
    assert is_ is not None

    okuma, = _okuma_turlari(iz)
    parametre = okuma["params"]
    assert parametre["model"] == "gpt-6.1-luna" and parametre["effort"] == "max"
    assert parametre["input"][1]["url"].startswith("data:image/jpeg;base64,")

    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    kaynak = client.get(f"/api/kaynaklar/{citekey}").json()
    assert kaynak["kunye"]["baslik"] == "Defter-i Hakani"
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    assert metin["uretim"] == "ajan"
    assert "Okunan Osmanlı metni." in metin["metin"] and "Mühürlü belge." in metin["metin"]
    assert "BAŞLIK" not in metin["metin"]

    calistir(servis.kuyruk, is_)
    isleme, = _kaynak_turlari(iz)
    girdi = isleme["params"]["input"]
    assert "özgün görseli bu mesaja eklidir" in girdi[0]["text"]
    assert len(girdi) == 2 and girdi[1]["type"] == "image"
    assert "yeniden okundu" not in girdi[0]["text"]


def test_pdf_kaynak_isleme_turuna_gorsel_eklenmez(gorsel):
    from test_kaynak import _pdf

    servis, client, iz, _ = gorsel
    _yukle(client, _pdf())
    is_ = _yurut(servis, dur="ajan_kaynak_isle")
    calistir(servis.kuyruk, is_)
    assert _okuma_turlari(iz) == []
    isleme, = _kaynak_turlari(iz)
    assert len(isleme["params"]["input"]) == 1


def test_baglanti_yokken_gorsel_okuma_ertelenir(gorsel):
    servis, client, iz, kayip = gorsel
    Path(str(kayip) + "-bagli-degil").touch()
    _yukle(client, _png(renk="navy"))
    is_ = servis.kuyruk.al()
    assert is_["tur"] == "donustur"
    calistir(servis.kuyruk, is_)
    durum = servis.kuyruk.getir(is_["id"])
    assert durum["durum"] == "bekliyor" and durum["sonraki_deneme"] > is_["deneme"]
    assert _okuma_turlari(iz) == []


def test_bos_cevap_isi_yeniden_denemeye_birakir(gorsel):
    servis, client, iz, kayip = gorsel
    Path(str(kayip) + "-okuma").write_text("   ")
    alim = _yukle(client, _png(renk="navy"))
    is_ = servis.kuyruk.al()
    calistir(servis.kuyruk, is_)
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bekliyor"
    assert client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["hata"] == "Görsel okunamadı."


def test_eski_ocr_gorselleri_yeniden_okunur_ve_isleme_alinir(gorsel):
    servis, client, iz, kayip = gorsel
    alim = _yukle(client, _png(renk="navy"), ad="eski.png")
    is_ = _yurut(servis, dur="ajan_kaynak_isle")
    calistir(servis.kuyruk, is_)
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]

    # Eski hattın bıraktığı hâl: metin tanıma çıktısı ve "ocr" üretimi.
    yol = f"kaynaklar/{citekey}/metin.md"
    ust, _ = ayir(oku(servis.vault.yol(yol)))
    with servis.vault.kilit():
        vault_yaz(servis.vault, yol, markdown(dict(ust, uretim="ocr"), "\nB0zuk 0CR metni\n"))
        servis.vault._commit("Eski metin", "sistem", (yol,))
    assert servis.yeniden_okunacak_kaynaklar() == [citekey]

    Path(str(kayip) + "-okuma").write_text("BAŞLIK:\n---\nYeni ve doğru okuma.")
    assert servis.ocrli_kaynaklari_yeniden_oku() == [citekey]
    assert servis.ocrli_kaynaklari_yeniden_oku() == []  # Bekleyen iş varken ikinci kez kuyruğa alınmaz.

    is_ = _yurut(servis, dur="kaynak_yeniden_oku")
    calistir(servis.kuyruk, is_)
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    assert metin["uretim"] == "ajan" and "Yeni ve doğru okuma." in metin["metin"]
    assert "0CR" not in metin["metin"]
    ara = client.get("/api/ara", params={"q": "doğru okuma"}).json()
    assert citekey in json.dumps(ara, ensure_ascii=False)
    assert servis.yeniden_okunacak_kaynaklar() == []

    isle = _yurut(servis, dur="ajan_kaynak_isle")
    assert isle["yuk"]["yeniden_okuma"] is True
    calistir(servis.kuyruk, isle)
    son = _kaynak_turlari(iz)[-1]["params"]["input"]
    assert "eksik bir okumayla" in son[0]["text"] and son[1]["type"] == "image"

    # İş yeniden çalışsa bile ikinci bir okuma ve işleme yapılmaz.
    onceki = len(_okuma_turlari(iz))
    servis.kaynagi_yeniden_oku(citekey, lambda *_: None)
    assert len(_okuma_turlari(iz)) == onceki
    assert _yurut(servis, dur="ajan_kaynak_isle") is None


def test_gorsel_hazirla_yonu_saydamligi_ve_boyutu_korur():
    saydam, = gorsel_hazirla(_png((5000, 100), (0, 0, 0, 0), "RGBA"), 10)
    assert saydam.mime == "image/png"
    assert max(Image.open(io.BytesIO(saydam.veri)).size) == 2560

    cikti = io.BytesIO()
    resim = Image.new("RGB", (300, 100), "white")
    exif = resim.getexif()
    exif[0x0112] = 6  # 90° döndürülmüş telefon fotoğrafı
    resim.save(cikti, "JPEG", exif=exif)
    duz, = gorsel_hazirla(cikti.getvalue(), 10)
    assert duz.mime == "image/jpeg" and Image.open(io.BytesIO(duz.veri)).size == (100, 300)

    cikti = io.BytesIO()
    Image.new("L", (50, 50)).save(cikti, "TIFF", save_all=True,
                                  append_images=[Image.new("L", (50, 50))])
    assert len(gorsel_hazirla(cikti.getvalue(), 10)) == 2
    with pytest.raises(Exception, match="sınır"):
        gorsel_hazirla(cikti.getvalue(), 1)


def test_cevap_ayirma():
    assert cevabi_ayir("Bakıyorum.\nBaşlık: Kanunname\n---\nMetin") == ("Kanunname", "Metin")
    assert cevabi_ayir("BAŞLIK: \n---\nMetin") == (None, "Metin")
    assert cevabi_ayir("Yalnızca metin") == (None, "Yalnızca metin")


def _karisik_pdf():
    """1. sayfa seçilebilir metinli, 2. sayfa taranmış (metin katmanı yok)."""
    import pypdfium2 as pdfium

    hedef = pdfium.PdfDocument.new()
    for icerik in (_pdf(), _pdf(metin=False)):
        kaynak = pdfium.PdfDocument(icerik)
        hedef.import_pages(kaynak)
    cikti = io.BytesIO()
    hedef.save(cikti)
    return cikti.getvalue()


def test_taranmis_pdf_sayfasi_modele_okutulur_metinli_sayfa_aynen_kalir(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _karisik_pdf(), ad="defter.pdf")
    _yurut(servis, dur="ajan_kaynak_isle")
    okuma, = _okuma_turlari(iz)
    assert "taranmış bir PDF belgesinin 2. fiziksel sayfası" in okuma["params"]["input"][0]["text"]
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    assert metin["uretim"] == "ajan"
    assert "Osmanli kaynaklari" in metin["metin"] and "Okunan Osmanlı metni." in metin["metin"]
    assert metin["metin"].index("Osmanli kaynaklari") < metin["metin"].index("Okunan Osmanlı metni.")
    # Başarılı dönüşümden sonra sayfa önbelleği silinir.
    assert not (servis.ayarlar.veri_dizini / "okuma-onbellegi").exists() or not any(
        (servis.ayarlar.veri_dizini / "okuma-onbellegi").iterdir())


def test_kesintiden_sonra_okunan_sayfa_yeniden_okunmaz(gorsel):
    servis, client, iz, kayip = gorsel
    icerik = _karisik_pdf()
    import hashlib

    ozet = hashlib.sha256(icerik).hexdigest()
    okuyucu = SayfaOkuyucu(servis.ayarlar, servis.vt, servis.vault, ozet)
    okuyucu.dizin.mkdir(parents=True)
    (okuyucu.dizin / "2.md").write_text("BAŞLIK:\n---\nÖnceki denemede okunan sayfa.")
    alim = _yukle(client, icerik, ad="defter.pdf")
    _yurut(servis, dur="ajan_kaynak_isle")
    assert _okuma_turlari(iz) == []
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    assert "Önceki denemede okunan sayfa." in client.get(f"/api/kaynaklar/{citekey}/metin").json()["metin"]


def test_eski_ocrli_pdf_yeniden_okunur(gorsel):
    servis, client, iz, _ = gorsel
    metinli = _yukle(client, _pdf(), ad="metinli.pdf")
    alim = _yukle(client, _karisik_pdf(), ad="eski.pdf")
    is_ = _yurut(servis, dur="ajan_kaynak_isle")
    while is_ is not None:
        calistir(servis.kuyruk, is_)
        is_ = _yurut(servis, dur="ajan_kaynak_isle")
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    yol = f"kaynaklar/{citekey}/metin.md"
    ust, govde = ayir(oku(servis.vault.yol(yol)))
    with servis.vault.kilit():
        vault_yaz(servis.vault, yol, markdown(dict(ust, uretim="ocr"),
                                              "\n" + govde.replace("Okunan Osmanlı metni.", "0CR bozuntusu")))
        servis.vault._commit("Eski metin", "sistem", (yol,))
    # Metin katmanından okunmuş PDF ("donusturme") yeniden okunmaz.
    assert servis.yeniden_okunacak_kaynaklar() == [citekey]
    assert metinli["alim_id"]

    onceki = len(_okuma_turlari(iz))
    servis.ocrli_kaynaklari_yeniden_oku()
    is_ = _yurut(servis, dur="kaynak_yeniden_oku")
    calistir(servis.kuyruk, is_)
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    assert len(_okuma_turlari(iz)) == onceki + 1
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    assert metin["uretim"] == "ajan" and "0CR" not in metin["metin"]
    assert "Osmanli kaynaklari" in metin["metin"] and "Okunan Osmanlı metni." in metin["metin"]
    isle = _yurut(servis, dur="ajan_kaynak_isle")
    assert isle["yuk"]["yeniden_okuma"] is True
    calistir(servis.kuyruk, isle)
    son = _kaynak_turlari(iz)[-1]["params"]["input"]
    assert "eksik bir okumayla" in son[0]["text"] and len(son) == 1


def _turlar(iz, parca):
    return [i for i in istekler(iz, "turn/start") if parca in i["params"]["input"][0]["text"]]


def _pptx():
    from pptx import Presentation
    from pptx.util import Inches

    sunum = Presentation()
    harita = sunum.slides.add_slide(sunum.slide_layouts[5])
    harita.shapes.title.text = "Osmanlı sınırları"
    harita.shapes.add_picture(io.BytesIO(_png(renk="navy")), Inches(1), Inches(2))
    bos = sunum.slides.add_slide(sunum.slide_layouts[5])
    bos.shapes.title.text = "Boş slayt"
    cikti = io.BytesIO()
    sunum.save(cikti)
    return cikti.getvalue()


@pytest.mark.skipif(not shutil.which("soffice"), reason="LibreOffice yerelde kurulu değil")
def test_pptx_slaytlari_goruntu_olarak_okunur(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _pptx(), ad="ders.pptx")
    _yurut(servis, dur="ajan_kaynak_isle")
    slaytlar = _turlar(iz, "slaytının görüntüsüdür")
    assert len(slaytlar) == 2
    assert "1. slaytının" in slaytlar[0]["params"]["input"][0]["text"]
    assert "Osmanlı sınırları" in slaytlar[0]["params"]["input"][0]["text"]  # Çıkarılan metin modele verilir.
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    assert metin["uretim"] == "ajan"
    govde = metin["metin"]
    birinci, ikinci = govde.split("<!-- slayt 2 -->")
    assert "Osmanlı sınırları" in birinci and "### Slaytın görsel içeriği" in birinci
    assert "Haritada Osmanlı sınırları işaretli." in birinci
    assert "görsel içeriği" not in ikinci  # Modelin "-" cevabı eklenmez.
    ust, _ = ayir(oku(servis.vault.yol(f"kaynaklar/{citekey}/metin.md")))
    assert ust["gorseller_okundu"] is True


def _docx(resimli=True):
    from docx import Document

    belge = Document()
    belge.add_paragraph("Birinci paragraf.")
    if resimli:
        belge.add_picture(io.BytesIO(_png(renk="navy")))
        belge.add_picture(io.BytesIO(_png((32, 32), "red")))  # Simge: okunmaz.
        belge.add_picture(io.BytesIO(_png(renk="navy")))  # Aynı resim: bir kez okunur.
    belge.add_paragraph("İkinci paragraf.")
    cikti = io.BytesIO()
    belge.save(cikti)
    return cikti.getvalue()


def test_docx_gomulu_resim_yerinde_okunur(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _docx(), ad="odev.docx")
    _yurut(servis, dur="ajan_kaynak_isle")
    assert len(_turlar(iz, "içinde yer alan bir resimdir")) == 1
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    govde = metin["metin"]
    assert metin["uretim"] == "ajan" and govde.count("Gravürde Topkapı Sarayı.") == 1
    assert govde.index("Birinci") < govde.index("Gravürde") < govde.index("İkinci")
    assert "\ue000" not in govde


def test_resimsiz_docx_modele_gitmez(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _docx(resimli=False), ad="duz.docx")
    _yurut(servis, dur="ajan_kaynak_isle")
    assert _turlar(iz, "içinde yer alan bir resimdir") == []
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    assert client.get(f"/api/kaynaklar/{citekey}/metin").json()["uretim"] == "donusturme"
    # Yeni hatta okunduğu işaretlidir; yeniden okuma göçüne girmez.
    assert servis.yeniden_okunacak_kaynaklar() == []


def _epub():
    from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

    cikti = io.BytesIO()
    with ZipFile(cikti, "w") as arsiv:
        arsiv.writestr("mimetype", "application/epub+zip", compress_type=ZIP_STORED)
        arsiv.writestr("META-INF/container.xml", """<?xml version="1.0"?>
<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles>
<rootfile full-path="OEBPS/icerik.opf" media-type="application/oebps-package+xml"/></rootfiles></container>""")
        arsiv.writestr("OEBPS/icerik.opf", """<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:title>Saray Tarihi</dc:title></metadata><manifest>
<item id="b1" href="metin/b1.xhtml" media-type="application/xhtml+xml"/>
<item id="r1" href="resim/saray.png" media-type="image/png"/></manifest>
<spine><itemref idref="b1"/></spine></package>""", compress_type=ZIP_DEFLATED)
        arsiv.writestr("OEBPS/metin/b1.xhtml", """<html xmlns="http://www.w3.org/1999/xhtml"><body>
<p>Önce gelen metin \ue000gorsel:sahte\ue000.</p><img src="../resim/saray.png"/><p>Sonra gelen metin.</p>
<img src="http://dis.example/x.png"/></body></html>""")
        arsiv.writestr("OEBPS/resim/saray.png", _png(renk="navy"))
    return cikti.getvalue()


def test_epub_resmi_bolumde_yerinde_okunur(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _epub(), ad="kitap.epub")
    _yurut(servis, dur="ajan_kaynak_isle")
    assert len(_turlar(iz, "içinde yer alan bir resimdir")) == 1
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    govde = client.get(f"/api/kaynaklar/{citekey}/metin").json()["metin"]
    assert govde.index("Önce gelen") < govde.index("Gravürde Topkapı") < govde.index("Sonra gelen")
    assert "\ue000" not in govde and "gorsel:sahte" in govde


def test_eski_resimleri_atlanmis_docx_yeniden_okunur(gorsel):
    servis, client, iz, _ = gorsel
    alim = _yukle(client, _docx(), ad="eski.docx")
    is_ = _yurut(servis, dur="ajan_kaynak_isle")
    while is_ is not None:
        calistir(servis.kuyruk, is_)
        is_ = _yurut(servis, dur="ajan_kaynak_isle")
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    yol = f"kaynaklar/{citekey}/metin.md"
    ust, govde = ayir(oku(servis.vault.yol(yol)))
    ust.pop("gorseller_okundu")
    with servis.vault.kilit():
        vault_yaz(servis.vault, yol, markdown(dict(ust, uretim="donusturme"), "\n" + govde.replace(
            "**[Görsel]**\n\nGravürde Topkapı Sarayı.", "")))
        servis.vault._commit("Eski metin", "sistem", (yol,))
    assert servis.yeniden_okunacak_kaynaklar() == [citekey]
    servis.ocrli_kaynaklari_yeniden_oku()
    calistir(servis.kuyruk, _yurut(servis, dur="kaynak_yeniden_oku"))
    metin = client.get(f"/api/kaynaklar/{citekey}/metin").json()
    assert metin["uretim"] == "ajan" and "Gravürde Topkapı Sarayı." in metin["metin"]
    assert servis.yeniden_okunacak_kaynaklar() == []
    assert _yurut(servis, dur="ajan_kaynak_isle")["yuk"]["yeniden_okuma"] is True


def test_luna_en_yuksek_desteklenen_duzeyde_calisir():
    import asyncio

    from beyin.harness.modeller import Model
    from beyin.harness.yonetim import HarnessYoneticisi

    class Katalog:
        yedek = {"luna": None}

        def __init__(self, effortlar):
            self.effortlar = effortlar

        async def liste(self):
            return {"luna": Model("gpt-6-luna", "GPT-6 Luna", "luna", self.effortlar, "")}

        async def ayarlar(self, aile=None, model=None, effort=None):
            return {"model": model, "effort": effort or "medium"}

    yonetici = HarnessYoneticisi.__new__(HarnessYoneticisi)
    codex = object()
    yonetici.adaptorler = {"codex": codex}
    yonetici.opencode, yonetici.opencode_arka_plan = object(), None
    for effortlar, beklenen in ((("low", "medium", "high", "xhigh", "max"), "max"),
                                (("low", "medium", "high"), "high")):
        yonetici.modeller = Katalog(effortlar)
        assert asyncio.run(yonetici.arka_plan_modeli("mekanik", codex)) == {
            "model": "gpt-6-luna", "effort": beklenen}


def test_zorla_yeniden_okuma_ve_yeniden_isleme(gorsel):
    servis, client, iz, kayip = gorsel
    alim = _yukle(client, _png(renk="navy"), ad="ferman.png")
    is_ = _yurut(servis, dur="ajan_kaynak_isle")
    while is_ is not None:
        calistir(servis.kuyruk, is_)
        is_ = _yurut(servis, dur="ajan_kaynak_isle")
    citekey = client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["citekey"]
    assert servis.yeniden_okunacak_kaynaklar() == []  # Model okuması zaten var.
    onceki = len(_okuma_turlari(iz))
    Path(str(kayip) + "-okuma").write_text("BAŞLIK:\n---\nDaha dikkatli okuma.")

    assert servis.kaynaklari_zorla_yeniden_oku([citekey, "olmayan"]) == [citekey]
    assert servis.kaynaklari_zorla_yeniden_oku([citekey]) == []  # Bekleyen iş varken ikinci kez alınmaz.
    calistir(servis.kuyruk, _yurut(servis, dur="kaynak_yeniden_oku"))
    assert len(_okuma_turlari(iz)) == onceki + 1
    assert "Daha dikkatli okuma." in client.get(f"/api/kaynaklar/{citekey}/metin").json()["metin"]
    isle = _yurut(servis, dur="ajan_kaynak_isle")
    assert isle["yuk"]["yeniden_okuma"] is True
    calistir(servis.kuyruk, isle)

    assert servis.kaynaklari_yeniden_isle([citekey]) == [citekey]
    onceki = len(_okuma_turlari(iz))
    isle = _yurut(servis, dur="ajan_kaynak_isle")
    assert isle["yuk"]["yeniden_isleme"] is True
    calistir(servis.kuyruk, isle)
    son = _kaynak_turlari(iz)[-1]["params"]["input"][0]["text"]
    assert "daha düşük bir düşünme düzeyinde" in son and "eksik bir okumayla" not in son
    assert len(_okuma_turlari(iz)) == onceki  # Yeniden işleme metni yeniden okutmaz.


def test_okuma_arka_plan_ayarindan_bagimsiz_codex_ile(gorsel):
    servis, client, iz, _ = gorsel
    with servis.vt.baglan(yaz=True) as db:
        db.execute("UPDATE beyin_ayari SET arka_plan = 'opencode' WHERE id = 1")
    alim = _yukle(client, _png(renk="navy"), ad="ferman.png")
    is_ = _yurut(servis, dur="donustur")
    calistir(servis.kuyruk, is_)
    # Arka plan OpenCode'da olsa da görsel Codex'e (Luna) okutulur.
    assert len(_okuma_turlari(iz)) == 1
    assert servis.kuyruk.getir(is_["id"])["durum"] == "bitti"
    assert client.get(f"/api/kaynaklar/alim/{alim['alim_id']}").json()["durum"] != "donustur"
