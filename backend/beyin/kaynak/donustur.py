import html as html_std
import http.client
import io
import json
import logging
import os
import posixpath
import re
import signal
import subprocess
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from urllib.parse import quote, unquote, urlsplit
from zipfile import ZipFile

import pypdfium2 as pdfium
from docx import Document
from docx.text.paragraph import Paragraph
from lxml import etree, html
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from readability import Document as OkunabilirBelge
from yt_dlp import YoutubeDL
from yt_dlp.networking import Request as YouTubeIstek, Response as YouTubeYanit
from yt_dlp.networking.exceptions import HTTPError, TransportError
from yt_dlp.utils import DownloadError

from beyin.http import Hata

from .ag import Ag, adres
from .bicim import arsiv_bicimi

ISARET = re.compile(r"(?m)^<!-- ((?:s\. |pdf |slayt )[\w .:/–-]{1,80}|\d{2,}:\d{2}:\d{2}) -->[ \t]*$")
METIN_SINIRI = 32_000_000
GORSEL_PIKSEL = 40_000_000
PDF_KILIT = Lock()
SLAYT_DPI = 150
GOMULU_EN_FAZLA = 300  # Bir belgede modele okutulan en fazla farklı resim.
GORSEL_YERI = "\ue000gorsel:{}\ue000"
GORSEL_YERI_DESEN = re.compile("\ue000gorsel:([a-z0-9-]{1,40})\ue000")
gunluk = logging.getLogger(__name__)


@dataclass
class Belge:
    sayfalar: list[tuple[str | None, str]]
    uretim: str = "donusturme"
    baslik: str | None = None
    # PPTX/DOCX/EPUB: slaytlar ya da gömülü resimler modele okutuldu (yeniden okuma göçü buna bakar).
    gorseller_okundu: bool = False

    def govde(self):
        kisimlar = []
        toplam = 0
        for isaret, metin in self.sayfalar:
            metin = ISARET.sub(lambda eslesme: "&lt;" + eslesme[0][1:], metin.strip())
            kisim = f"<!-- {isaret} -->\n\n{metin}" if isaret else metin
            toplam += len(kisim.encode("utf-8")) + 2
            if toplam > METIN_SINIRI:
                raise Hata(413, "metin_siniri", "Çıkarılan metin boyut sınırını aşıyor.")
            kisimlar.append(kisim)
        return "\n\n".join(kisimlar).rstrip() + "\n"


class Sayfalar(list):
    def __init__(self):
        super().__init__()
        self.bayt = 0

    def append(self, sayfa):
        self.bayt += len(sayfa[1].encode("utf-8"))
        if self.bayt > METIN_SINIRI:
            raise Hata(413, "metin_siniri", "Çıkarılan metin boyut sınırını aşıyor.")
        super().append(sayfa)


def bolumler(metin):
    sonuc = []
    bas, isaret = 0, None
    for eslesme in ISARET.finditer(metin):
        parca = metin[bas:eslesme.start()].strip()
        if parca or isaret is not None:
            sonuc.append((isaret, parca))
        bas, isaret = eslesme.end(), eslesme[1]
    parca = metin[bas:].strip()
    if parca or isaret is not None:
        sonuc.append((isaret, parca))
    return sonuc


def _sinir(sayi, sinir):
    if not 0 < sayi <= sinir:
        raise Hata(413, "sayfa_siniri", "Belgenin sayfa veya bölüm sayısı sınırı aşıyor.")


def _ilerle(ilerleme, islem, sira, toplam):
    ilerleme(min(98, 5 + 92 * sira // toplam), f"{islem} · {sira} / {toplam}")


def _metin_katmani_saglam_mi(metin):
    gorunur = [harf for harf in metin if not harf.isspace()]
    harfler = sum(harf.isalnum() for harf in gorunur)
    bozuk = sum(not harf.isprintable() or harf == "\ufffd" or "\ue000" <= harf <= "\uf8ff"
                for harf in gorunur)
    return harfler >= 24 and harfler >= len(gorunur) * 0.45 and bozuk <= len(gorunur) * 0.05


def _pdf_metin(pdf, sira):
    sayfa = pdf[sira]
    try:
        metin = sayfa.get_textpage()
        if metin.count_chars() > 1_000_000:
            raise Hata(413, "metin_siniri", "Bir sayfanın metni boyut sınırını aşıyor.")
        return metin.get_text_bounded().replace("\r\n", "\n").strip()
    finally:
        sayfa.close()


PDF_OKUMA_DPI = 200


def _sayfa_goruntusu(pdf, sira):
    sayfa = pdf[sira]
    try:
        return sayfa.render(scale=PDF_OKUMA_DPI / 72).to_pil()
    finally:
        sayfa.close()


def pdf_donustur(yol, sinir, ilerleme, okuyucu=None):
    """Metin katmanı sağlam sayfalar doğrudan okunur. Taranmış ya da bozuk katmanlı sayfalar
    görüntü olarak modele okutulur (okuyucu: gorsel.SayfaOkuyucu); OCR kullanılmaz."""
    sayfalar = []
    zayiflar = []
    with PDF_KILIT, pdfium.PdfDocument(yol) as pdf:
        _sinir(len(pdf), sinir)
        for sira in range(len(pdf)):
            _ilerle(ilerleme, "Sayfalar okunuyor", sira + 1, len(pdf))
            genislik, yukseklik = pdf.get_page_size(sira)
            if not (0 < genislik <= 5000 and 0 < yukseklik <= 5000
                    and genislik * yukseklik * (300 / 72) ** 2 <= GORSEL_PIKSEL):
                raise Hata(413, "sayfa_boyutu", "Belgedeki bir sayfa boyut sınırını aşıyor.")
            etiket = pdf.get_page_label(sira).strip()
            isaret = f"s. {etiket}"
            if not ISARET.fullmatch(f"<!-- {isaret} -->"):
                isaret = f"pdf {sira + 1}"
            metin = _pdf_metin(pdf, sira)
            if okuyucu is not None and not _metin_katmani_saglam_mi(metin):
                zayiflar.append(sira + 1)
                if not okuyucu.okundu_mu(sira + 1):
                    okuyucu.goruntu_hazirla(sira + 1, _sayfa_goruntusu(pdf, sira))
            sayfalar.append([isaret, metin])
    baslik = None
    if zayiflar:
        okunan = okuyucu.oku(zayiflar, ilerleme, okuyucu.pdf_gorevi)
        for sira in zayiflar:
            sayfa_basligi, govde = okunan[sira]
            if sira == 1:
                baslik = sayfa_basligi
            sayfalar[sira - 1][1] = govde or sayfalar[sira - 1][1]
    sonuc = Sayfalar()
    for isaret, metin in sayfalar:
        sonuc.append((isaret, metin))
    return Belge(sonuc, "ajan" if zayiflar else "donusturme", baslik)


def _sekil_metni(sekiller):
    for sekil in sekiller:
        if sekil.shape_type == MSO_SHAPE_TYPE.GROUP:
            yield from _sekil_metni(sekil.shapes)
        elif sekil.has_table:
            for satir in sekil.table.rows:
                yield " | ".join(hucre.text for hucre in satir.cells if not hucre.is_spanned)
        elif sekil.has_text_frame and sekil.text.strip():
            yield sekil.text


def _sunumu_pdfe_cevir(yol, dizin):
    """Sunumu LibreOffice Impress ile PDF'e çevirir; gizli slaytlar da sayfa olur, sıra slaytlarla eşleşir."""
    girdi = dizin / "sunum.pptx"
    girdi.write_bytes(Path(yol).read_bytes())
    filtre = 'pdf:impress_pdf_Export:{"ExportHiddenSlides":{"type":"boolean","value":"true"},' \
             '"ExportNotesPages":{"type":"boolean","value":"false"}}'
    komut = ["soffice", f"-env:UserInstallation={(dizin / 'profil').as_uri()}", "--headless", "--norestore",
             "--convert-to", filtre, "--outdir", str(dizin), str(girdi)]
    with subprocess.Popen(komut, cwd=dizin, start_new_session=True, stdin=subprocess.DEVNULL,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) as surec:
        try:
            surec.wait(timeout=300)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(surec.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            raise
    cikti = dizin / "sunum.pdf"
    if surec.returncode != 0 or not cikti.is_file():
        raise RuntimeError("Sunum görüntüye çevrilemedi.")
    return cikti


def _slaytlari_hazirla(yol, okuyucu, anahtarlar):
    eksik = [sira for sira, anahtar in enumerate(anahtarlar) if not okuyucu.okundu_mu(anahtar)]
    if not eksik:
        return True
    try:
        with tempfile.TemporaryDirectory() as gecici:
            pdf_yolu = _sunumu_pdfe_cevir(yol, Path(gecici))
            with PDF_KILIT, pdfium.PdfDocument(pdf_yolu) as pdf:
                if len(pdf) != len(anahtarlar):
                    raise RuntimeError(f"Slayt sayısı eşleşmedi: {len(pdf)} / {len(anahtarlar)}")
                for sira in eksik:
                    sayfa = pdf[sira]
                    try:
                        goruntu = sayfa.render(scale=SLAYT_DPI / 72).to_pil()
                    finally:
                        sayfa.close()
                    okuyucu.goruntu_hazirla(anahtarlar[sira], goruntu)
    except (OSError, RuntimeError, subprocess.SubprocessError, pdfium.PdfiumError) as hata:
        # Slayt görüntüsü çıkarılamazsa metin yine kaydedilir; kaynak, yeniden okuma komutuyla
        # (gorseller_okundu işareti olmadığı için) sonradan tamamlanabilir.
        gunluk.warning("Slayt görüntüleri hazırlanamadı: %s", hata)
        return False
    return True


def _model_ekini_ayikla(metin):
    metin = (metin or "").strip()
    return "" if metin in {"", "-", "—"} else metin


def pptx_donustur(yol, sinir, ilerleme, okuyucu=None):
    with ZipFile(yol) as arsiv:
        arsiv_bicimi(arsiv, sinir)
    sunum = Presentation(yol)
    _sinir(len(sunum.slides), sinir)
    metinler = []
    for sira, slayt in enumerate(sunum.slides, 1):
        _ilerle(ilerleme, "Slaytlar okunuyor", sira, len(sunum.slides))
        metin = list(_sekil_metni(slayt.shapes))
        if slayt.has_notes_slide and (notlar := slayt.notes_slide.notes_text_frame):
            if notlar.text.strip():
                metin.extend(("### Slayt notları", notlar.text))
        metinler.append("\n\n".join(metin))
    baslik = sunum.core_properties.title or None
    okunan = {}
    anahtarlar = [f"slayt-{sira}" for sira in range(1, len(metinler) + 1)]
    gorseller_okundu = False
    if okuyucu is not None and anahtarlar and _slaytlari_hazirla(yol, okuyucu, anahtarlar):
        cikarilan = dict(zip(anahtarlar, metinler))
        okunan = okuyucu.oku(anahtarlar, ilerleme,
                             lambda anahtar: okuyucu.slayt_gorevi(int(anahtar[6:]), cikarilan[anahtar]))
        gorseller_okundu = True
    sayfalar = Sayfalar()
    ek_var = False
    for sira, (anahtar, metin) in enumerate(zip(anahtarlar, metinler), 1):
        ek = _model_ekini_ayikla(okunan.get(anahtar, (None, ""))[1])
        if ek:
            ek_var = True
            metin = (metin + "\n\n" if metin else "") + "### Slaytın görsel içeriği\n\n" + ek
        sayfalar.append((f"slayt {sira}", metin))
    return Belge(sayfalar, "ajan" if ek_var else "donusturme", baslik, gorseller_okundu)


_DOCX_RESIM = ".//*[local-name()='blip']/@*[local-name()='embed'] | .//*[local-name()='imagedata']/@*[local-name()='id']"


class _GomuluResimler:
    """Belgedeki resimleri okuyucuya hazırlatır; metne yer tutucu koyar, okumadan sonra yerine yazar."""

    def __init__(self, okuyucu):
        self.okuyucu = okuyucu
        self.anahtarlar = []

    def ekle(self, veri):
        if self.okuyucu is None or veri is None:
            return ""
        if len(self.anahtarlar) >= GOMULU_EN_FAZLA:
            return ""
        anahtar = self.okuyucu.gomulu_hazirla(veri)
        if anahtar is None:
            return ""
        if anahtar in self.anahtarlar:
            return ""  # Aynı resim ilk geçtiği yerde bir kez anlatılır.
        self.anahtarlar.append(anahtar)
        return GORSEL_YERI.format(anahtar)

    def yerlestir(self, metinler, ilerleme):
        okunan = {}
        if self.anahtarlar:
            okunan = self.okuyucu.oku(self.anahtarlar, ilerleme, lambda _: self.okuyucu.gomulu_gorevi())
        ek_var = False

        def yerine(eslesme):
            nonlocal ek_var
            ek = _model_ekini_ayikla(okunan.get(eslesme[1], (None, ""))[1])
            if not ek:
                return ""
            ek_var = True
            return "**[Görsel]**\n\n" + ek
        return [GORSEL_YERI_DESEN.sub(yerine, metin) for metin in metinler], ek_var


def _metni_temizle(metin):
    return metin.replace("\ue000", "")


def _docx_metin(kapsayici, resimler):
    for oge in kapsayici.iter_inner_content():
        if isinstance(oge, Paragraph):
            yield "\n\n".join([_metni_temizle(oge.text), *_docx_resimleri_xml(oge._p, oge.part, resimler)]).strip()
        else:
            for satir in oge.rows:
                yield " | ".join(" ".join(_docx_metin(hucre, resimler)) for hucre in satir.cells)


def _docx_resimleri_xml(eleman, parca, resimler):
    yerler = []
    for kimlik in eleman.xpath(_DOCX_RESIM):
        ilgili = parca.related_parts.get(kimlik)
        yer = resimler.ekle(getattr(ilgili, "blob", None))
        if yer:
            yerler.append(yer)
    return yerler


def docx_donustur(yol, sinir, ilerleme, okuyucu=None):
    with ZipFile(yol) as arsiv:
        arsiv_bicimi(arsiv, sinir)
    ilerleme(30, "Belge okunuyor")
    belge = Document(yol)
    resimler = _GomuluResimler(okuyucu)
    # Word'un akış düzeninde güvenilir bir basılı sayfa numarası yoktur.
    paragraflar = [metin for metin in _docx_metin(belge, resimler)]
    paragraflar, ek_var = resimler.yerlestir(paragraflar, ilerleme)
    metin = "\n\n".join(paragraflar)
    return Belge([(None, metin)], "ajan" if ek_var else "donusturme",
                 belge.core_properties.title or None, okuyucu is not None)


def _html_metin(icerik, encoding=None, resim=None):
    govde = html.fromstring(icerik, parser=html.HTMLParser(no_network=True, encoding=encoding))
    for etiket in govde.xpath(".//script|.//style|.//template|.//noscript|.//svg|.//iframe"):
        etiket.drop_tree()
    for metin_dugumu in govde.xpath(".//text()"):
        if "\ue000" in metin_dugumu:
            ebeveyn = metin_dugumu.getparent()
            if metin_dugumu.is_text:
                ebeveyn.text = _metni_temizle(ebeveyn.text)
            else:
                ebeveyn.tail = _metni_temizle(ebeveyn.tail)
    if resim is not None:
        for etiket in govde.xpath(".//img"):
            yer = resim(etiket.get("src") or "")
            if yer:
                etiket.tail = "\n" + yer + "\n" + (etiket.tail or "")
    for etiket in govde.xpath(".//br|.//p|.//div|.//li|.//tr|.//section|.//h1|.//h2|.//h3|.//h4|.//h5|.//h6"):
        etiket.tail = "\n" + (etiket.tail or "")
    return "\n".join(satir.strip() for satir in govde.text_content().splitlines() if satir.strip())


def html_donustur(icerik, encoding=None):
    if encoding:
        try:
            icerik = icerik.decode(encoding, errors="replace")
        except LookupError:
            pass
    belge = OkunabilirBelge(icerik)
    return Belge([(None, _html_metin(belge.summary()))], baslik=belge.short_title() or None)


def _xml(arsiv, ad):
    return etree.fromstring(arsiv.read(ad), parser=etree.XMLParser(
        resolve_entities=False, load_dtd=False, no_network=True,
    ))


def epub_donustur(yol, sinir, ilerleme, okuyucu=None):
    with ZipFile(yol) as arsiv:
        arsiv_bicimi(arsiv, sinir)
        kok = _xml(arsiv, "META-INF/container.xml")
        opf = kok.xpath("string(//*[local-name()='rootfile']/@full-path)")
        paket = _xml(arsiv, opf)
        icerikler = {oge.get("id"): oge.get("href")
                    for oge in paket.xpath("//*[local-name()='manifest']/*[local-name()='item']")
                    if oge.get("media-type") in {"application/xhtml+xml", "text/html"}}
        sira = paket.xpath("//*[local-name()='spine']/*[local-name()='itemref']/@idref")
        _sinir(len(sira), sinir)
        parcalar = Sayfalar()
        resimler = _GomuluResimler(okuyucu)
        for sayi, kimlik in enumerate(sira, 1):
            _ilerle(ilerleme, "Bölümler okunuyor", sayi, len(sira))
            if kimlik not in icerikler:
                continue
            href = urlsplit(icerikler[kimlik])
            if href.scheme or href.netloc:
                continue
            ad = posixpath.normpath(posixpath.join(posixpath.dirname(opf), unquote(href.path)))

            def resim(src, bolum=ad):
                hedef = urlsplit(src)
                if hedef.scheme or hedef.netloc or not hedef.path:
                    return ""
                yol_ = posixpath.normpath(posixpath.join(posixpath.dirname(bolum), unquote(hedef.path)))
                try:
                    bilgi = arsiv.getinfo(yol_)
                except KeyError:
                    return ""
                if bilgi.file_size > 40_000_000:
                    return ""
                return resimler.ekle(arsiv.read(bilgi))
            parcalar.append((None, _html_metin(arsiv.read(ad), "utf-8", resim if okuyucu else None)))
        baslik = str(paket.xpath("string(//*[local-name()='metadata']/*[local-name()='title'])")).strip()
    metinler, ek_var = resimler.yerlestir([metin for _, metin in parcalar], ilerleme)
    return Belge([(None, "\n\n".join(metinler))], "ajan" if ek_var else "donusturme", baslik or None,
                 okuyucu is not None)


def youtube_mu(url):
    return adres(url)[1] in {"www.youtube.com", "youtube.com", "m.youtube.com", "youtu.be",
                             "www.youtube-nocookie.com", "youtube-nocookie.com"}


def _youtube_host(host):
    return (host in {"youtu.be", "youtubei.googleapis.com", "www.google.com"}
            or any(host == alan or host.endswith("." + alan)
                   for alan in ("youtube.com", "youtube-nocookie.com", "googlevideo.com", "ytimg.com")))


class _YouTube(YoutubeDL):
    def __init__(self, ag):
        self.ag = ag
        super().__init__({
            "quiet": True, "no_warnings": True, "cachedir": False, "noplaylist": True,
            "skip_download": True, "remote_components": set(), "js_runtimes": {},
            "extractor_retries": 0, "allowed_extractors": ["Youtube"],
        })

    def urlopen(self, istek):
        if isinstance(istek, str):
            istek = YouTubeIstek(istek)
        try:
            yanit = self.ag.iste(istek.url, yontem=istek.method,
                                 basliklar=dict(istek.headers), veri=istek.data)
        except (OSError, Hata, http.client.HTTPException) as hata:
            raise TransportError("YouTube bağlantısı tamamlanamadı.") from hata
        sonuc = YouTubeYanit(io.BytesIO(yanit.govde), yanit.url, dict(yanit.basliklar), yanit.durum)
        if yanit.durum >= 400:
            raise HTTPError(sonuc)
        return sonuc

    def to_stderr(self, message, *args, **kwargs):
        # Kullanıcı bağlantısı ve dış servis metni işçi günlüğüne yazılmaz.
        pass


def _altyazi_bul(bilgi):
    def oncelik(ad):
        dil = ad.split("-")[0]
        return ({"tr": 0, "en": 1}.get(dil, 2), not ad.endswith("-orig"), ad)

    for kaynak in ("subtitles", "automatic_captions"):
        diller = bilgi.get(kaynak) or {}
        for aday in sorted(diller, key=oncelik):
            if kaynak == "subtitles" and aday.split("-")[0] not in {"tr", "en"}:
                continue
            for bicim in ("json3", "vtt", "srt"):
                for alt in diller[aday]:
                    if alt.get("ext") == bicim and alt.get("url"):
                        return alt["url"], bicim
    return None


def _zaman(ms):
    saniye = ms // 1000
    return f"{saniye // 3600:02}:{saniye % 3600 // 60:02}:{saniye % 60:02}"


ALTYAZI_ZAMANI = re.compile(r"^((?:\d{2,}:)?\d{2}:\d{2})[.,]\d{3}\s+--> ")


def _altyazi_bolumleri(govde, bicim):
    if bicim == "json3":
        for olay in json.loads(govde).get("events", []):
            metin = "".join(parca.get("utf8", "") for parca in olay.get("segs", [])).strip()
            if metin and isinstance(olay.get("tStartMs"), int) and olay["tStartMs"] >= 0:
                yield _zaman(olay["tStartMs"]), metin
        return
    for blok in re.split(r"\n[ \t]*\n", govde.decode("utf-8-sig").replace("\r", "")):
        satirlar = blok.splitlines()
        for i, satir in enumerate(satirlar[:2]):
            eslesme = ALTYAZI_ZAMANI.match(satir)
            if eslesme:
                isaret = eslesme[1]
                if isaret.count(":") == 1:
                    isaret = "00:" + isaret
                metin = re.sub(r"<[^>]*>", "", "\n".join(satirlar[i + 1:])).strip()
                if metin:
                    yield isaret, html_std.unescape(metin)
                break


TRANSKRIPT_SERVISI = "https://api.supadata.ai/v1/transcript"


def _servis_host(host):
    return host in {"api.supadata.ai", "www.youtube.com"}


def _servisten_transkript(url, bayt, sure, sinir, anahtar):
    """YouTube sunucuyu engellediğinde altyazıyı transkript servisinden alır.

    Servise yalnızca video bağlantısı gider. Yalnızca var olan altyazı istenir (yapay zekâ ile döküm yok).
    """
    ag = Ag(bayt, sure, _servis_host)
    basliklar = {"x-api-key": anahtar, "Accept": "application/json"}
    yanit = ag.iste(f"{TRANSKRIPT_SERVISI}?url={quote(url, safe='')}&mode=native", basliklar=basliklar)
    son = time.monotonic() + sure
    while yanit.durum == 202:
        is_kimligi = json.loads(yanit.govde).get("jobId")
        if not isinstance(is_kimligi, str) or not re.fullmatch(r"[\w-]{1,200}", is_kimligi):
            raise Hata(422, "altyazi_okunamadi", "Altyazı okunamadı.")
        while True:
            if time.monotonic() > son:
                raise Hata(422, "altyazi_okunamadi", "Altyazı servisi zamanında yanıt vermedi.")
            time.sleep(2)
            yanit = ag.iste(f"{TRANSKRIPT_SERVISI}/{is_kimligi}", basliklar=basliklar)
            veri = json.loads(yanit.govde) if yanit.durum == 200 else {}
            if yanit.durum != 200 or veri.get("status") in {"completed", "failed", None}:
                break
        if veri.get("status") == "failed":
            raise Hata(422, "altyazi_bulunamadi", "Altyazı bulunamadı.")
        break
    if yanit.durum in {206, 403, 404}:
        raise Hata(422, "altyazi_bulunamadi", "Bu videonun altyazısı bulunamadı.")
    if yanit.durum in {401, 402, 429}:
        raise Hata(422, "altyazi_servisi", "Altyazı servisinin kotası doldu ya da anahtarı geçersiz.")
    if yanit.durum != 200:
        raise Hata(422, "altyazi_okunamadi", "Altyazı okunamadı.")
    veri = json.loads(yanit.govde)
    sayfalar = {}
    for parca in veri.get("content") or []:
        metin = str(parca.get("text") or "").strip() if isinstance(parca, dict) else ""
        baslangic = parca.get("offset") if isinstance(parca, dict) else None
        if metin and isinstance(baslangic, (int, float)) and baslangic >= 0:
            sayfalar.setdefault(_zaman(int(baslangic)), []).append(html_std.unescape(metin))
    if not sayfalar:
        raise Hata(422, "altyazi_bulunamadi", "Altyazı bulunamadı.")
    _sinir(len(sayfalar), sinir)
    baslik = None
    try:
        oembed = ag.iste(f"https://www.youtube.com/oembed?url={quote(url, safe='')}&format=json")
        if oembed.durum == 200:
            baslik = json.loads(oembed.govde).get("title") or None
    except (OSError, Hata, ValueError, http.client.HTTPException):
        pass
    return Belge([(isaret, "\n".join(metinler)) for isaret, metinler in sayfalar.items()],
                 "transkript", baslik if isinstance(baslik, str) else None)


def youtube_donustur(url, bayt, sure, sinir, transkript_anahtari=""):
    # İstekler ve yönlendirmeler ortak, DNS sabitlemeli ağ katmanından geçer.
    ag = Ag(bayt, sure, _youtube_host)
    try:
        with _YouTube(ag) as istemci:
            bilgi = istemci.extract_info(url, ie_key="Youtube", download=False, process=False)
    except DownloadError as hata:
        if transkript_anahtari:
            return _servisten_transkript(url, bayt, sure, sinir, transkript_anahtari)
        metin = str(hata).lower()
        if any(iz in metin for iz in ("bot", "sign in", "anmelden", "melde dich an", "giriş yap", "oturum aç")):
            raise Hata(422, "youtube_engelledi",
                       "YouTube bu videoyu sunucuya vermedi; giriş yapılmasını istiyor.") from hata
        raise Hata(422, "youtube_okunamadi", "YouTube bağlantısı okunamadı.") from hata
    altyazi = _altyazi_bul(bilgi or {})
    if not altyazi:
        raise Hata(422, "altyazi_bulunamadi", "Altyazı bulunamadı.")
    url, bicim = altyazi
    yanit = ag.iste(url)
    if yanit.durum != 200:
        raise Hata(422, "altyazi_okunamadi", "Altyazı okunamadı.")
    sayfalar = {}
    for isaret, metin in _altyazi_bolumleri(yanit.govde, bicim):
        sayfalar.setdefault(isaret, []).append(metin)
    if not sayfalar:
        raise Hata(422, "altyazi_bulunamadi", "Altyazı bulunamadı.")
    _sinir(len(sayfalar), sinir)
    return Belge([(isaret, "\n".join(metinler)) for isaret, metinler in sayfalar.items()],
                 "transkript", bilgi.get("title"))


def dosya_donustur(yol, bicim, sinir, ilerleme, ag_bayt, okuyucu=None):
    if bicim == "html":
        ilerleme(40, "Belge okunuyor")
        if yol.stat().st_size > ag_bayt:
            raise Hata(413, "html_siniri", "Web belgesi boyut sınırını aşıyor.")
        return html_donustur(yol.read_bytes())
    cevir = {"pdf": pdf_donustur, "pptx": pptx_donustur, "docx": docx_donustur, "epub": epub_donustur}
    if bicim not in cevir:
        # Görseller burada değil, gorsel.gorselleri_oku ile modele okutulur.
        raise Hata(415, "desteklenmeyen_dosya", "Bu dosya türü desteklenmiyor.")
    return cevir[bicim](yol, sinir, ilerleme, okuyucu)
