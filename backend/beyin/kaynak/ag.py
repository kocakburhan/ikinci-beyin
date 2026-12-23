"""Tüm dış bağlantılar için DNS doğrulaması ve doğrudan IP'ye bağlantı."""

import http.client
import ipaddress
import json
import socket
import ssl
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from threading import BoundedSemaphore, Timer
from time import monotonic
from urllib.error import URLError
from urllib.parse import quote, urljoin, urlsplit

from beyin.http import Hata

DNS = ThreadPoolExecutor(max_workers=4)
DNS_YER = BoundedSemaphore(4)
TLS = ssl.create_default_context()


def adres(url):
    try:
        if any(ord(karakter) <= 32 or ord(karakter) == 127 for karakter in url) or "\\" in url:
            raise ValueError
        parca = urlsplit(url)
        if (len(url) > 4096 or parca.scheme not in {"http", "https"} or not parca.hostname
                or parca.username is not None or parca.password is not None
                or parca.port not in {None, 443 if parca.scheme == "https" else 80}
                or "%" in parca.hostname):
            raise ValueError
        host = parca.hostname.rstrip(".").encode("idna").decode("ascii")
        if not host:
            raise ValueError
    except (UnicodeError, ValueError) as hata:
        raise Hata(400, "gecersiz_url", "Geçerli bir web bağlantısı girin.") from hata
    return parca, host


def ip_kontrol(ip):
    ip = ipaddress.ip_address(ip)
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            ip_kontrol(ip.ipv4_mapped)
        elif ip.sixtofour or ip.teredo or ip in ipaddress.ip_network("64:ff9b::/96"):
            raise Hata(400, "yerel_adres", "Bu ağ adresine erişilemez.")
    if (not ip.is_global or ip.is_multicast or ip.is_reserved
            or getattr(ip, "is_site_local", False)):
        raise Hata(400, "yerel_adres", "Bu ağ adresine erişilemez.")


def _kalan(son):
    kalan = son - monotonic()
    if kalan <= 0:
        raise TimeoutError
    return kalan


def genel_adres(url, son):
    parca, host = adres(url)
    port = 443 if parca.scheme == "https" else 80
    if not DNS_YER.acquire(timeout=_kalan(son)):
        raise TimeoutError
    sonuc = DNS.submit(socket.getaddrinfo, host, port, 0, socket.SOCK_STREAM)
    sonuc.add_done_callback(lambda _: DNS_YER.release())
    kayitlar = sonuc.result(timeout=_kalan(son))
    if not kayitlar:
        raise OSError("Adres bulunamadı.")
    for kayit in kayitlar:
        ip_kontrol(kayit[4][0])
    return parca, host, port, kayitlar


@dataclass
class Yanit:
    url: str
    durum: int
    basliklar: object
    govde: bytes


class Ag:
    def __init__(self, bayt, saniye, izinli_host=None):
        self.kalan_bayt = bayt
        self.son = monotonic() + saniye
        self.izinli_host = izinli_host
        self.istek_sayisi = 0

    def iste(self, url, *, yontem="GET", basliklar=None, veri=None):
        basliklar = {k: v for k, v in (basliklar or {}).items()
                     if k.lower() not in {"host", "connection", "accept-encoding", "proxy-authorization"}}
        basliklar.update({"Accept-Encoding": "identity", "Connection": "close"})
        for _ in range(6):
            _, host = adres(url)
            if self.izinli_host and not self.izinli_host(host):
                raise Hata(400, "gecersiz_url", "Bu bağlantıya erişilemez.")
            self.istek_sayisi += 1
            if self.istek_sayisi > 30 or self.kalan_bayt <= 0:
                raise Hata(413, "baglanti_siniri", "Bağlantı indirme sınırını aştı.")
            parca, host, port, kayitlar = genel_adres(url, self.son)
            yanit = self._tek_istek(url, parca, host, port, kayitlar, yontem, basliklar, veri)
            konum = yanit.basliklar.get("Location")
            if yanit.durum not in {301, 302, 303, 307, 308} or not konum:
                return yanit
            yeni_url = urljoin(url, konum)
            if adres(yeni_url)[1] != host:
                basliklar = {k: v for k, v in basliklar.items()
                             if k.lower() not in {"authorization", "cookie"}}
            if yanit.durum == 303 or (yanit.durum in {301, 302} and yontem == "POST"):
                yontem, veri = "GET", None
                basliklar = {k: v for k, v in basliklar.items()
                             if k.lower() not in {"content-length", "content-type"}}
            url = yeni_url
        raise Hata(422, "yonlendirme_siniri", "Bağlantı çok fazla yönlendirme içeriyor.")

    def _tek_istek(self, url, parca, host, port, kayitlar, yontem, basliklar, veri):
        # Bağlantı katmanına ad yerine doğrulanmış soket adresini ver. TLS yine
        # URL'nin özgün sunucu adıyla sertifikayı doğrular.
        baglanti = http.client.HTTPConnection(host, port)
        soket = None
        zamanlayici = None

        def zaman_asimi(s):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

        def baglan():
            nonlocal soket, zamanlayici
            for aile, tur, protokol, _, ip in kayitlar:
                soket = socket.socket(aile, tur, protokol)
                try:
                    soket.settimeout(min(3, _kalan(self.son)))
                    soket.connect(ip)
                except OSError:
                    soket.close()
                    continue
                try:
                    if parca.scheme == "https":
                        soket.settimeout(_kalan(self.son))
                        soket = TLS.wrap_socket(soket, server_hostname=host, do_handshake_on_connect=False)
                    soket.settimeout(_kalan(self.son))
                    zamanlayici = Timer(_kalan(self.son), zaman_asimi, args=(soket,))
                    zamanlayici.daemon = True
                    zamanlayici.start()
                    if parca.scheme == "https":
                        soket.do_handshake()
                    baglanti.sock = soket
                    return
                except OSError:
                    soket.close()
                    raise
            raise OSError("Sunucuya bağlanılamadı.")

        baglanti.connect = baglan
        yol = quote(parca.path or "/", safe="/%:@!$&'()*+,;=-._~")
        if parca.query:
            yol += "?" + quote(parca.query, safe="/?%:@!$&'()*+,;=-._~[]")
        if parca.scheme == "https":
            basliklar = {**basliklar, "Host": f"[{host}]" if ":" in host else host}
        try:
            baglanti.request(yontem, yol, body=veri, headers=basliklar)
            with baglanti.getresponse() as yanit:
                if yanit.status in {301, 302, 303, 307, 308}:
                    return Yanit(url, yanit.status, yanit.headers, b"")
                if yanit.headers.get("Content-Encoding", "identity").lower() != "identity":
                    raise Hata(422, "baglanti_bicimi", "Bağlantının yanıt biçimi desteklenmiyor.")
                boyut = yanit.headers.get("Content-Length", "")
                if yontem != "HEAD" and boyut.isascii() and boyut.isdecimal() and (
                    len(boyut) > 18 or int(boyut) > self.kalan_bayt
                ):
                    raise Hata(413, "baglanti_siniri", "Bağlantı indirme sınırını aştı.")
                govde = yanit.read(self.kalan_bayt + 1)
                _kalan(self.son)
                self.kalan_bayt -= len(govde)
                if self.kalan_bayt < 0:
                    raise Hata(413, "baglanti_siniri", "Bağlantı indirme sınırını aştı.")
                return Yanit(url, yanit.status, yanit.headers, govde)
        finally:
            if zamanlayici:
                zamanlayici.cancel()
            baglanti.close()
            if soket:
                soket.close()


class KunyeAg:
    def __init__(self, bayt):
        self.bayt = bayt

    def get_json(self, url, headers, timeout):
        try:
            yanit = Ag(self.bayt, timeout).iste(url, basliklar=headers)
            if yanit.durum != 200:
                raise URLError("Künye servisi yanıt vermedi.")
            veri = json.loads(yanit.govde)
            if not isinstance(veri, dict):
                raise ValueError("Künye yanıtı okunamadı.")
            return veri
        except (Hata, http.client.HTTPException) as hata:
            raise URLError("Künye servisi yanıt vermedi.") from hata
