import json
import os
import re
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import time

import yaml

from beyin.http import Hata
from beyin.isler.oncelik import oncelik
from beyin.projeler import atomik_yaz

from .bicim import temiz_ad, tanima
from .donustur import METIN_SINIRI

CITEKEY = re.compile(r"[a-z0-9][a-z0-9-]{0,199}")
OZET = re.compile(r"[a-f0-9]{64}")
YAKALAMA = re.compile(r"yakalama-\d{4}-\d{2}-\d{2}-\d{4}-[a-f0-9]{12}")


def json_yaz(veri):
    return json.dumps(veri, ensure_ascii=False, allow_nan=False)


def is_ekle(db, tur, yuk):
    # Alım durumu ve bir sonraki iş aynı işlemde kalıcılaşır.
    simdi = int(time())
    return db.execute("""
        INSERT INTO is_kuyrugu (tur, yuk, en_fazla_deneme, sonraki_deneme, olusturuldu, guncellendi, oncelik)
        VALUES (?, ?, 3, ?, ?, ?, ?)
    """, (tur, json_yaz(yuk), simdi, simdi, simdi, oncelik(tur))).lastrowid


def oku(yol, sinir=METIN_SINIRI + 128_000):
    with yol.open("rb") as dosya:
        metin = dosya.read(sinir + 1)
    if len(metin) > sinir:
        raise Hata(413, "metin_siniri", "Belge metni boyut sınırını aşıyor.")
    return metin.decode("utf-8")


class _YAML(yaml.SafeLoader):
    # Tarih biçimindeki değerler JSON'a da aynı metin olarak aktarılır.
    yaml_implicit_resolvers = {
        ilk: [(etiket, desen) for etiket, desen in kurallar if etiket != "tag:yaml.org,2002:timestamp"]
        for ilk, kurallar in yaml.SafeLoader.yaml_implicit_resolvers.items()
    }

    def compose_node(self, parent, index):
        if self.check_event(yaml.AliasEvent):
            raise ValueError("Belge üst bilgisinde YAML takma adları desteklenmiyor.")
        return super().compose_node(parent, index)


def ayir(metin):
    satirlar = metin.splitlines(keepends=True)
    if not satirlar or satirlar[0].rstrip() != "---":
        return {}, metin
    for i, satir in enumerate(satirlar[1:], 1):
        if satir.rstrip() == "---":
            ust = "".join(satirlar[1:i])
            if len(ust) > 128_000:
                raise Hata(413, "metin_siniri", "Belge üst bilgisi boyut sınırını aşıyor.")
            veri = yaml.load(ust, Loader=_YAML)
            return veri if isinstance(veri, dict) else {}, "".join(satirlar[i + 1:])
    return {}, metin


def markdown(veri, govde):
    ust = yaml.safe_dump(veri, allow_unicode=True, sort_keys=False)
    return f"---\n{ust}---\n{govde}"


def _diskte(dizin, ozet):
    if not OZET.fullmatch(ozet):
        raise ValueError("Dosya özeti geçersiz.")
    hedef = dizin / ozet
    if dizin.is_symlink() or hedef.is_symlink():
        raise Hata(400, "gecersiz_yol", "Dosya yolu bir bağlantı içeriyor.")
    return hedef


class Dosyalar:
    def __init__(self, ayarlar):
        self.dizin = ayarlar.veri_dizini / "kaynak-dosyalari"
        self.ayarlar = ayarlar

    def yol(self, ozet):
        return _diskte(self.dizin, ozet)

    def hazirla(self, girdi, ad, gecici_dizin):
        self.dizin.mkdir(mode=0o700, exist_ok=True)
        if self.dizin.is_symlink():
            raise Hata(400, "gecersiz_yol", "Dosya yolu bir bağlantı içeriyor.")
        ozet = sha256()
        boyut = 0
        with NamedTemporaryFile(dir=gecici_dizin, delete=False) as cikti:
            gecici = Path(cikti.name)
            while parca := girdi.read(1024 * 1024):
                boyut += len(parca)
                if boyut > self.ayarlar.kaynak_yukleme_bayt:
                    raise Hata(413, "dosya_boyutu", "Dosya yükleme boyutu sınırı aşıldı.")
                cikti.write(parca)
                ozet.update(parca)
            cikti.flush()
            bicim = tanima(gecici, self.ayarlar.kaynak_sayfa_siniri)
            os.fsync(cikti.fileno())
        return ozet.hexdigest(), bicim, boyut, temiz_ad(ad), gecici

    def kaydet(self, db, dosya):
        ozet, bicim, boyut, _, gecici = dosya
        try:
            os.link(gecici, self.yol(ozet))
        except FileExistsError:
            pass
        db.execute("INSERT OR IGNORE INTO kaynak_dosya VALUES (?, ?, ?)", (ozet, bicim, boyut))

    def bosta_sil(self, db, ozet, tasi):
        silindi = db.execute("""
            DELETE FROM kaynak_dosya WHERE sha256 = ?
              AND NOT EXISTS (SELECT 1 FROM kaynak WHERE sha256 = ?)
              AND NOT EXISTS (SELECT 1 FROM kaynak_alim WHERE sha256 = ?)
              AND NOT EXISTS (SELECT 1 FROM gelen_kutusu WHERE sha256 = ?)
        """, (ozet, ozet, ozet, ozet))
        if silindi.rowcount:
            tasi(self.yol(ozet))


def vault_gecici_dizin(vault):
    # Aynı dosya sisteminde kalır ve yarım yazılmış dosyalar Git'e girmez.
    git = vault.dizin / ".git"
    if not git.is_dir() or git.is_symlink():
        raise Hata(503, "vault_hazir_degil", "Çalışma kasası hazır değil.")
    return git


def vault_yaz(vault, yol, icerik):
    hedef = vault.yol(yol)
    hedef.parent.mkdir(parents=True, exist_ok=True)
    atomik_yaz(hedef, icerik, vault_gecici_dizin(vault))
