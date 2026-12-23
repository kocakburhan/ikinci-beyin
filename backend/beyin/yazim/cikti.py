import io
import json
import os
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

from beyin.ayarlar import Ayarlar
from beyin.isler import isleyici
from beyin.vault import Vault

from .depo import Goruntu, YazimProjesi, csl_kaydi, kaynaklar

CSL = Path(__file__).with_name("csl")
VARSAYILAN_SABLON = Path(__file__).with_name("sablon") / "reference.docx"
STIL_DOSYALARI = {
    "isnad": "isnad-dipnotlu.csl",
    "chicago": "chicago-notes-bibliography.csl",
    "apa": "apa.csl",
}
MIME = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pdf": "application/pdf",
}


def cikti_yolu(ayarlar, kimlik, bicim):
    if not re.fullmatch(r"[a-f0-9]{32}", kimlik) or bicim not in MIME:
        raise ValueError("Geçersiz belge kimliği.")
    return ayarlar.veri_dizini / "yazim-ciktilari" / f"{kimlik}.{bicim}"


def _dugumleri_isle(deger, atiflar):
    if isinstance(deger, list):
        return [_dugumleri_isle(d, atiflar) for d in deger]
    if not isinstance(deger, dict):
        return deger
    if deger.get("t") == "Image":
        # Çıktıya yerel/uzak dosya yüklememek için görselin açıklamasını kullan.
        return {"t": "Span", "c": [["", [], []], _dugumleri_isle(deger["c"][1], atiflar)]}
    if deger.get("t") == "Cite":
        for atif in deger["c"][0]:
            atiflar.add(atif["citationId"])
    return {anahtar: _dugumleri_isle(d, atiflar) for anahtar, d in deger.items()}


def _komut(args, dizin, veri=None):
    return subprocess.run(
        args, cwd=dizin, input=veri, check=True, capture_output=True, timeout=120,
    ).stdout


def sablonu_dogrula(sablon):
    # Referans belgesindeki dış bağlantılar ve etkin içerik dönüştürücüye verilmez.
    try:
        with ZipFile(io.BytesIO(sablon)) as arsiv:
            adlar = arsiv.namelist()
            gerekli = {"[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml"}
            if not gerekli.issubset(adlar) or len(adlar) != len(set(adlar)):
                raise ValueError("Geçerli bir Word şablonu seç.")
            if sum(girdi.file_size for girdi in arsiv.infolist()) > 100_000_000:
                raise ValueError("Belge şablonu boyut sınırını aşıyor.")
            for ad in adlar:
                kucuk_ad = ad.lower()
                if "vbaproject" in kucuk_ad or kucuk_ad.startswith(("word/embeddings/", "word/activex/")):
                    raise ValueError("Belge şablonu etkin içerik barındırıyor.")
                if kucuk_ad.endswith(".rels"):
                    iliskiler = ElementTree.fromstring(arsiv.read(ad))
                    if any(iliski.get("TargetMode", "").lower() == "external" for iliski in iliskiler):
                        raise ValueError("Belge şablonu dış bağlantı barındırıyor.")
            turler = ElementTree.fromstring(arsiv.read("[Content_Types].xml"))
            belge_turu = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
            if not any(tur.get("PartName") == "/word/document.xml" and tur.get("ContentType") == belge_turu
                       for tur in turler):
                raise ValueError("Geçerli bir Word şablonu seç.")
            for ad in ("word/document.xml", "word/styles.xml"):
                ElementTree.fromstring(arsiv.read(ad))
    except (BadZipFile, ElementTree.ParseError, RuntimeError) as hata:
        raise ValueError("Geçerli bir Word şablonu seç.") from hata


@isleyici("yazim_cikti")
def cikti_uret(yuk, ilerleme, *, ayarlar=None):
    ayarlar = ayarlar or Ayarlar()
    hedef = cikti_yolu(ayarlar, yuk["kimlik"], yuk["bicim"])
    vault = Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)
    proje = YazimProjesi(Goruntu(vault, yuk["surum"]), yuk["proje_id"])
    bolumler = proje.bolumler()
    sablon = proje.sablon()
    hedef.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    ilerleme(15, "Bölümler ve kaynaklar okunuyor")
    with TemporaryDirectory(dir=hedef.parent) as gecici:
        dizin = Path(gecici)
        markdown = "\n\n".join(
            bolum["metin"] if re.match(r"^\s*#\s", bolum["metin"])
            else f"# {bolum['baslik']}\n\n{bolum['metin']}"
            for bolum in bolumler
        )
        agac = json.loads(_komut([
            "pandoc", "--sandbox", "-f", "markdown-yaml_metadata_block-raw_html-raw_tex-raw_attribute", "-t", "json",
        ], dizin, markdown.encode()))
        atiflar = set()
        agac["blocks"] = _dugumleri_isle(agac["blocks"], atiflar)
        kaynakca = [csl_kaydi(key, kart) for key, kart in kaynaklar(proje.goruntu, atiflar)]
        eksik = atiflar.difference(kayit["id"] for kayit in kaynakca)
        kaynakca_yolu = dizin / "kaynakca.json"
        kaynakca_yolu.write_text(json.dumps(kaynakca, ensure_ascii=False), encoding="utf-8")
        agac["meta"] = {
            "title": {"t": "MetaString", "c": yuk["ad"]},
            "lang": {"t": "MetaString", "c": "tr-TR"},
            "reference-section-title": {"t": "MetaString", "c": "Kaynakça"},
        }
        docx = dizin / "belge.docx"
        secenekler = [
            "pandoc", "-f", "json", "-t", "docx", "--citeproc", "--bibliography", str(kaynakca_yolu),
            "--csl", str(CSL / STIL_DOSYALARI[yuk["stil"]]), "-o", str(docx),
        ]
        sablon_yolu = VARSAYILAN_SABLON
        if sablon is not None:
            sablon_yolu = dizin / "sablon.docx"
            sablonu_dogrula(sablon)
            sablon_yolu.write_bytes(sablon)
        secenekler += ["--reference-doc", str(sablon_yolu)]
        ilerleme(45, "Atıflar ve kaynakça biçimlendiriliyor")
        _komut(secenekler, dizin, json.dumps(agac, ensure_ascii=False).encode())
        cikti = docx
        if yuk["bicim"] == "pdf":
            ilerleme(75, "PDF hazırlanıyor")
            _komut([
                "libreoffice", f"-env:UserInstallation={(dizin / 'profil').as_uri()}",
                "--headless", "--convert-to", "pdf:writer_pdf_Export", "--outdir", str(dizin), str(docx),
            ], dizin)
            cikti = dizin / "belge.pdf"
        if not cikti.is_file() or not cikti.stat().st_size:
            raise ValueError("Çıktı dosyası oluşturulamadı.")
        mesaj = f"{len(eksik)} atıf için kaynak künyesi bulunamadı." if eksik else "Belge hazır."
        ilerleme(95, mesaj)
        os.replace(cikti, hedef)
