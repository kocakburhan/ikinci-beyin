import re
from pathlib import Path
from zipfile import BadZipFile, ZipFile

from beyin.http import Hata

BICIMLER = {
    "pdf": (".pdf", "application/pdf", "belge", "ders-notu"),
    "pptx": (".pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
             "pptx", "slayt"),
    "docx": (".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
             "belge", "ders-notu"),
    "epub": (".epub", "application/epub+zip", "belge", "kitap"),
    "html": (".html", "text/html", "belge", "web"),
    "png": (".png", "image/png", "foto", "gorsel"),
    "jpeg": (".jpg", "image/jpeg", "foto", "gorsel"),
    "tiff": (".tiff", "image/tiff", "foto", "gorsel"),
    "webp": (".webp", "image/webp", "foto", "gorsel"),
}
HTML_BASLANGIC = re.compile(
    rb"^\s*(?:(?:<!--.*?-->|<\?xml[^>]*\?>)\s*)*"
    rb"<(?:!doctype\s+html\b|html\b|head\b|body\b|article\b|title\b|meta\b)",
    re.I | re.S,
)


def temiz_ad(ad: str) -> str:
    ad = ad.replace("\\", "/").rsplit("/", 1)[-1]
    temiz = "".join(harf for harf in ad if harf.isprintable()).strip(" .")
    return temiz[:200] or "Kaynak"


def arsiv_bicimi(arsiv: ZipFile, sayfa_siniri: int) -> str:
    uyeler = arsiv.infolist()
    adlar = {uye.filename for uye in uyeler}
    if (len(uyeler) > 12_000 or len(uyeler) != len(adlar)
            or sum(uye.file_size for uye in uyeler) > 512_000_000
            or sum(bool(re.fullmatch(r"ppt/slides/slide\d+\.xml", ad)) for ad in adlar) > sayfa_siniri):
        raise Hata(413, "arsiv_siniri", "Belge, arşiv veya sayfa sınırını aşıyor.")
    for uye in uyeler:
        if (uye.flag_bits & 1 or "\\" in uye.filename or uye.filename.startswith("/")
                or ".." in uye.filename.split("/") or re.match(r"^[A-Za-z]:", uye.filename)
                or (uye.file_size > 2_000_000 and uye.file_size > 250 * max(uye.compress_size, 1))
                or (uye.filename.lower().endswith((".html", ".xhtml", ".xml", ".opf", ".rels"))
                    and uye.file_size > 24_000_000)):
            raise Hata(415, "gecersiz_arsiv", "Arşivin yapısı desteklenmiyor.")
    if "mimetype" in adlar and "META-INF/container.xml" in adlar:
        with arsiv.open("mimetype") as dosya:
            if dosya.read(32) == b"application/epub+zip":
                return "epub"
    if "[Content_Types].xml" in adlar:
        if "ppt/presentation.xml" in adlar:
            return "pptx"
        if "word/document.xml" in adlar:
            return "docx"
    raise Hata(415, "desteklenmeyen_dosya", "Bu dosya türü desteklenmiyor.")


def tanima(yol: Path, sayfa_siniri: int) -> str:
    with yol.open("rb") as dosya:
        bas = dosya.read(8192)
    if bas.startswith(b"%PDF-"):
        return "pdf"
    if bas.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if bas.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if bas.startswith((b"II*\x00", b"MM\x00*")):
        return "tiff"
    if bas.startswith(b"RIFF") and bas[8:12] == b"WEBP":
        return "webp"
    if HTML_BASLANGIC.match(bas.removeprefix(b"\xef\xbb\xbf")):
        return "html"
    if bas.startswith(b"PK\x03\x04"):
        try:
            with ZipFile(yol) as arsiv:
                return arsiv_bicimi(arsiv, sayfa_siniri)
        except (BadZipFile, RuntimeError, NotImplementedError) as hata:
            raise Hata(415, "gecersiz_arsiv", "Arşiv okunamadı.") from hata
    raise Hata(415, "desteklenmeyen_dosya", "Bu dosya türü desteklenmiyor.")
