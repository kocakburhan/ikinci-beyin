"""İçerik serilerinin kaydedilmiş dosyalarını okur ve taslak değişikliklerini kaydeder."""

import json
import re
from dataclasses import dataclass
from datetime import date
from typing import Literal

import yaml

from beyin.http import Hata
from beyin.kaynak.depo import ayir, markdown
from beyin.projeler import atomik_yaz
from beyin.vault import Vault
from beyin.wiki.metin import KOD_CITI, turkce_sira

Platform = Literal["instagram", "x", "youtube", "tiktok", "blog", "linkedin"]
YayinDurumu = Literal["taslak", "hazir", "yayinlandi"]
PLATFORMLAR = ("instagram", "x", "youtube", "tiktok", "blog", "linkedin")
BICIMLER = ("gonderi", "flood", "karusel", "video-metni", "makale")
YAYIN_DURUMLARI = ("taslak", "hazir", "yayinlandi")
DIZINLER = ("taslaklar", "yayinlananlar")
BELGELER = {"alan": "_alan.md", "uslup": "uslup.md", "kararlar": "kararlar.md"}
NOT_BASLIGI = "Doğrulama notları"
KAYNAK_BASLIGI = "Kaynaklar"
BASLIK = re.compile(r"^ {0,3}#{1,2}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$")
METIN_SINIRI = 2_000_000
UST_BILGI = re.compile(r"\A---[ \t]*\r?\n(.*?)^---[ \t]*(?:\r?\n|$)", re.M | re.S)


def ustu_guncelle(ham, ust, degisiklikler, govde):
    """Yalnızca değişen üst bilgi alanlarını yazar. Sıra ve yorumlar korunur."""
    eslesme = UST_BILGI.match(ham)
    if not eslesme:
        return markdown(dict(ust, **degisiklikler), govde)
    kaynak = eslesme[1]
    satir_sonu = "\r\n" if "\r\n" in eslesme[0] else "\n"
    dugum = yaml.compose(kaynak, Loader=yaml.SafeLoader)
    if not isinstance(dugum, yaml.MappingNode) or dugum.flow_style:
        return markdown(dict(ust, **degisiklikler), govde)

    duzeltmeler = []
    eklentiler = []
    degerler = {anahtar.value: deger for anahtar, deger in dugum.value if isinstance(anahtar, yaml.ScalarNode)}
    for alan, deger in degisiklikler.items():
        if alan in ust and ust[alan] == deger:
            continue
        yazim = json.dumps(deger, ensure_ascii=False)
        eski = degerler.get(alan)
        if eski is None:
            eklentiler.append(f"{alan}: {yazim}{satir_sonu}")
        elif (not isinstance(eski, yaml.ScalarNode) or eski.style in ("|", ">")
              or eski.start_mark.line != eski.end_mark.line):
            return markdown(dict(ust, **degisiklikler), govde)
        else:
            # Boş YAML değeri iki noktanın hemen sonunda başlar.
            ek = " " if eski.start_mark.index == eski.end_mark.index else ""
            duzeltmeler.append((eski.start_mark.index, eski.end_mark.index, ek + yazim))
    for bas, son, yazim in sorted(duzeltmeler, reverse=True):
        kaynak = kaynak[:bas] + yazim + kaynak[son:]
    return (
        ham[:eslesme.start(1)] + kaynak + "".join(eklentiler)
        + ham[eslesme.end(1):eslesme.end()] + govde
    )


def dosya_adi_gecerli(ad):
    return bool(re.fullmatch(r"[^./\\\x00-\x1f\x7f][^/\\\x00-\x1f\x7f]*\.md", ad))


def tarih_oku(deger):
    if isinstance(deger, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", deger):
        try:
            return date.fromisoformat(deger).isoformat()
        except ValueError:
            pass
    return None


def govdeyi_ayir(govde):
    """Gövde sonundaki ekleri ham dilimler olarak ayırır."""
    konum = 0
    basliklar = []
    cit = None
    for satir in govde.splitlines(keepends=True):
        yazi = satir.rstrip("\r\n")
        if cit:
            son = yazi.lstrip(" ")
            if len(yazi) - len(son) <= 3 and son.rstrip().startswith(cit) and not son.rstrip().strip(cit[0]):
                cit = None
        elif eslesme := KOD_CITI.match(yazi):
            cit = eslesme[1]
        elif eslesme := BASLIK.fullmatch(yazi):
            basliklar.append((eslesme[1], konum, konum + len(satir)))
        konum += len(satir)

    ekler = {}
    son = len(govde)
    for ad, bas, icerik in reversed(basliklar):
        if ad not in (KAYNAK_BASLIGI, NOT_BASLIGI) or ad in ekler:
            break
        ekler[ad] = (bas, son, govde[icerik:son])
        son = bas
    return govde[:son], ekler


@dataclass(frozen=True)
class Taslak:
    yol: str
    blob: str
    ham: str
    ust: dict
    govde: str

    @property
    def ad(self):
        return self.yol.rsplit("/", 1)[1]

    @property
    def dogrulama(self):
        durum = self.ust.get("dogrulama")
        return durum if durum in ("eksik", "tamam") else "bekliyor"

    def ozet(self, is_=None):
        baslik = self.ust.get("baslik")
        platform = self.ust.get("platform")
        bicim = self.ust.get("bicim")
        durum = self.ust.get("yayin_durumu")
        return {
            "id": self.ad,
            "baslik": baslik.strip() if isinstance(baslik, str) and baslik.strip() else self.ad[:-3],
            "platform": platform if platform in PLATFORMLAR else None,
            "bicim": bicim if bicim in BICIMLER else None,
            "dogrulama": self.dogrulama,
            "yayin_durumu": durum if durum in YAYIN_DURUMLARI else "taslak",
            "yayin_tarihi": tarih_oku(self.ust.get("yayin_tarihi")),
            "is": is_,
        }

    def ayrinti(self, is_=None):
        metin, ekler = govdeyi_ayir(self.govde)
        return {
            **self.ozet(is_),
            "govde": metin.strip(),
            "kaynaklar": ekler.get(KAYNAK_BASLIGI, (0, 0, ""))[2].strip(),
            "dogrulama_notlari": ekler.get(NOT_BASLIGI, (0, 0, ""))[2].strip(),
        }

    def notlari_guncelle(self, durum, notlar):
        _, ekler = govdeyi_ayir(self.govde)
        bolum = f"## {NOT_BASLIGI}\n\n{notlar}\n"
        if NOT_BASLIGI in ekler:
            bas, son, _ = ekler[NOT_BASLIGI]
            govde = self.govde[:bas] + bolum + ("\n" if son < len(self.govde) else "") + self.govde[son:]
        else:
            ayirac = "" if not self.govde else "\n" if self.govde.endswith("\n") else "\n\n"
            govde = self.govde + ayirac + bolum
        return ustu_guncelle(self.ham, self.ust, {"dogrulama": durum}, govde)


class Seri:
    def __init__(self, vault: Vault, id: str, *, head=None):
        self.vault = vault
        self.kok = f"icerik/{id}"
        self.id = id
        vault._hazirlik_kontrolu()
        self.head = head or self.git("rev-parse", "HEAD").stdout.decode().strip()

    def git(self, *args, **kwargs):
        return self.vault._git(self.vault.dizin, *args, **kwargs)

    def agac(self, *yollar):
        kayitlar = self.git("ls-tree", "-rz", self.head, "--", *yollar).stdout
        for kayit in kayitlar.split(b"\0"):
            if kayit:
                ust, yol = kayit.split(b"\t", 1)
                kip, tur, blob = ust.decode().split()
                if kip in ("100644", "100755") and tur == "blob":
                    try:
                        yield yol.decode("utf-8"), blob
                    except UnicodeError:
                        continue

    def oku(self, blob):
        if int(self.git("cat-file", "-s", blob).stdout) > METIN_SINIRI:
            raise Hata(413, "metin_siniri", "Belge metni boyut sınırını aşıyor.")
        return self.git("cat-file", "blob", blob).stdout.decode("utf-8")

    def ayristir(self, yol, blob):
        try:
            ham = self.oku(blob)
            ust, govde = ayir(ham)
        except (ValueError, OverflowError, yaml.YAMLError, RecursionError) as hata:
            raise Hata(409, "taslak_gecersiz", "Taslak bilgileri okunamadı.") from hata
        if ust.get("tip") != "icerik" or ust.get("seri", self.id) != self.id:
            raise Hata(409, "taslak_gecersiz", "Taslak bilgileri bu seriyle uyuşmuyor.")
        return Taslak(yol, blob, ham, ust, govde)

    def yol_adaylari(self, ad):
        if not dosya_adi_gecerli(ad):
            raise Hata(404, "taslak_bulunamadi", "Taslak bulunamadı.")
        return tuple(f"{self.kok}/{dizin}/{ad}" for dizin in DIZINLER)

    def taslak(self, ad):
        kayitlar = list(self.agac(*self.yol_adaylari(ad)))
        if not kayitlar:
            raise Hata(404, "taslak_bulunamadi", "Taslak bulunamadı.")
        if len(kayitlar) > 1:
            raise Hata(409, "taslak_cakismasi", "Aynı adlı iki taslak var.")
        return self.ayristir(*kayitlar[0])

    def taslaklar(self, isler, platform=None, durum=None):
        taslaklar = []
        atlanan = 0
        kokler = tuple(f"{self.kok}/{dizin}" for dizin in DIZINLER)
        kayitlar = {}
        for yol, blob in self.agac(*kokler):
            dizin, ad = yol.rsplit("/", 1)
            if dizin in kokler and dosya_adi_gecerli(ad):
                kayitlar.setdefault(ad, []).append((yol, blob))
        for ad, dosyalar in kayitlar.items():
            if len(dosyalar) != 1:
                atlanan += len(dosyalar)
                continue
            try:
                taslak = self.ayristir(*dosyalar[0])
            except Hata as hata:
                if hata.durum not in (409, 413):
                    raise
                atlanan += 1
                continue
            veri = taslak.ozet(isler.get(ad))
            if ((platform is None or veri["platform"] == platform)
                    and (durum is None or veri["yayin_durumu"] == durum)):
                taslaklar.append(veri)
        taslaklar.sort(key=lambda veri: (turkce_sira(veri["baslik"])[1], veri["id"]))
        return taslaklar, atlanan

    def belgeler(self):
        yollar = {f"{self.kok}/{ad}": alan for alan, ad in BELGELER.items()}
        belgeler = dict.fromkeys(BELGELER)
        for yol, blob in self.agac(*yollar):
            # Seri belgeleri okuyucuda işlenir, ham üst bilgi arayüze taşınmaz.
            ham = self.oku(blob)
            ust = UST_BILGI.match(ham)
            belgeler[yollar[yol]] = (ham[ust.end():] if ust else ham).strip()
        return belgeler

    def kaydet(self, taslak: Taslak, ham: str, mesaj: str, yazar: str, hedef: str | None = None):
        """Çağıran vault kilidini tutar. Yalnızca bu taslağın yolları kayda girer."""
        hedef = hedef or taslak.yol
        if ham == taslak.ham and hedef == taslak.yol:
            return None
        yollar = tuple(dict.fromkeys((taslak.yol, hedef)))
        mevcut = self.vault.yol(taslak.yol)
        yeni = self.vault.yol(hedef)
        if hedef != taslak.yol and self.git("ls-tree", self.head, "--", hedef).stdout:
            raise Hata(409, "taslak_cakismasi", "Hedefte bu adla başka bir taslak var.")
        if self.git("status", "--porcelain", "--untracked-files=all", "--", *yollar).stdout or (
            hedef != taslak.yol and yeni.exists()
        ):
            raise Hata(409, "taslak_degismis", "Taslak değişti. Son hâlini kaydedip tekrar deneyin.")

        yeni.parent.mkdir(parents=True, exist_ok=True)
        atomik_yaz(yeni, ham, self.vault.dizin / ".git")
        try:
            if hedef != taslak.yol:
                mevcut.unlink()
            return self.vault._commit(mesaj, yazar, yollar)
        except Exception:
            if self.git("rev-parse", "HEAD").stdout.decode().strip() == self.head:
                self.git("restore", "--source=HEAD", "--staged", "--worktree", "--", taslak.yol)
                if hedef != taslak.yol:
                    self.git("restore", "--source=HEAD", "--staged", "--", hedef, kontrol=False)
                    yeni.unlink(missing_ok=True)
            raise
