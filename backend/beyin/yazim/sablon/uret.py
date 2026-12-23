"""Pandoc 3.14 ve python-docx 1.2 ile reference.docx üretir."""

import io
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt


def yazi_tipi(stil, punto):
    stil.font.name = "Times New Roman"
    stil.font.size = Pt(punto)
    ozellikler = stil.element.rPr
    fontlar = ozellikler.rFonts
    for ad in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
        fontlar.attrib.pop(qn(f"w:{ad}"), None)
    for ad in ("eastAsia", "cs"):
        fontlar.set(qn(f"w:{ad}"), "Times New Roman")
    karma_boyut = ozellikler.find(qn("w:szCs"))
    if karma_boyut is None:
        karma_boyut = OxmlElement("w:szCs")
        ozellikler.find(qn("w:sz")).addnext(karma_boyut)
    karma_boyut.set(qn("w:val"), str(punto * 2))
    dil = ozellikler.find(qn("w:lang"))
    if dil is None:
        dil = OxmlElement("w:lang")
        ozellikler.append(dil)
    dil.set(qn("w:val"), "tr-TR")


def uret():
    temel = subprocess.check_output(["pandoc", "--print-default-data-file=reference.docx"])
    belge = Document(io.BytesIO(temel))
    sayfa = belge.sections[0]
    sayfa.page_width, sayfa.page_height = Cm(21), Cm(29.7)
    sayfa.left_margin = Cm(3.5)
    sayfa.right_margin = sayfa.top_margin = sayfa.bottom_margin = Cm(2.5)

    for ad in ("Normal", "Body Text", "First Paragraph", "Compact", "Bibliography", "Block Text"):
        stil = belge.styles[ad]
        yazi_tipi(stil, 12)
        bicim = stil.paragraph_format
        bicim.line_spacing = 1.5
        bicim.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    dipnot = belge.styles["Footnote Text"]
    yazi_tipi(dipnot, 10)
    dipnot.paragraph_format.line_spacing = 1.0
    dipnot.paragraph_format.space_after = Pt(0)

    for duzey in range(1, 10):
        stil = belge.styles[f"Heading {duzey}"]
        yazi_tipi(stil, 12)
        stil.font.bold = True
        stil.font.italic = False
        stil.font.color.rgb = None
        stil.font.all_caps = duzey == 1
        bicim = stil.paragraph_format
        bicim.alignment = WD_ALIGN_PARAGRAPH.CENTER if duzey == 1 else WD_ALIGN_PARAGRAPH.LEFT
        bicim.page_break_before = duzey == 1
        bicim.keep_with_next = True

    baslik = belge.styles["Title"]
    yazi_tipi(baslik, 14)
    baslik.font.bold = True
    baslik.font.all_caps = True
    baslik.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER

    # Pandoc referansına ait İngilizce örnek metni çıkarırken sayfa ayarlarını koru.
    belge._body.clear_content()
    belge.add_paragraph()

    cikti = io.BytesIO()
    belge.save(cikti)
    with ZipFile(cikti) as kaynak, ZipFile(
        Path(__file__).with_name("reference.docx"), "w", compression=ZIP_DEFLATED,
    ) as hedef:
        for ad in sorted(kaynak.namelist()):
            hedef.writestr(ZipInfo(ad), kaynak.read(ad), compress_type=ZIP_DEFLATED)


if __name__ == "__main__":
    uret()
