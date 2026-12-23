import asyncio
import json
import os
import re
from contextlib import ExitStack, contextmanager
from datetime import UTC, datetime
from hashlib import sha256
from pathlib import Path
from sqlite3 import Connection, Row
from tempfile import NamedTemporaryFile, TemporaryDirectory
from time import time
from typing import Annotated, Literal

import yaml
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, ConfigDict, StrictBool, StringConstraints, field_validator, model_validator

from beyin.db import Veritabani
from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata, SayisalKimlik
from beyin.vault import Vault

router = APIRouter()
ProjeTuru = Literal["ders", "arastirma", "yazim", "icerik", "genel"]
Harness = Literal["codex", "claude", "opencode"]
ProjeAdi = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
ProjeKimligi = Annotated[str, StringConstraints(max_length=80, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
KOKLER = {
    "ders": ("dersler", ("notlar", "sinavlar")),
    "arastirma": ("arastirmalar", ("notlar",)),
    "yazim": ("yazim", ("notlar", "bolumler", "sablon")),
    "icerik": ("icerik", ("notlar", "taslaklar", "yayinlananlar")),
    "genel": ("projeler", ("notlar",)),
}
GORUNUR_PROJE = """
    SELECT p.* FROM proje p
    WHERE NOT EXISTS (SELECT 1 FROM proje_vault_islemi v WHERE v.proje_id = p.id AND v.islem = 'olustur')
"""
KART_AYIRACI = re.compile(r"\A(---\r?\n)(.*?)(^---[ \t]*\r?$)", re.DOTALL | re.MULTILINE)
HAFIZA_SINIRI = 20_000


class ProjeOlustur(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ProjeKimligi
    ad: ProjeAdi
    tur: ProjeTuru


class ProjeGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ad: ProjeAdi | None = None
    arsivli: StrictBool | None = None
    sabit: StrictBool | None = None

    @model_validator(mode="after")
    def null_olamaz(self):
        if any(getattr(self, alan) is None for alan in self.model_fields_set):
            raise ValueError("Güncellenen alan boş olamaz.")
        return self


class ProjeSil(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ad: ProjeAdi


class ProjeHafizasiKaydet(BaseModel):
    model_config = ConfigDict(extra="forbid")
    metin: Annotated[str, StringConstraints(max_length=HAFIZA_SINIRI)]
    surum: str


class ModelSecimi(BaseModel):
    model_config = ConfigDict(extra="forbid")
    harness: Literal["codex", "opencode"] | None = None
    model: str | None = None
    effort: str | None = None

    @field_validator("harness", mode="before")
    @classmethod
    def harness_dogrula(cls, deger):
        if deger not in ("codex", "opencode"):
            raise Hata(422, "gecersiz_model", "Bu bağlantı kullanılamıyor.")
        return deger

    @field_validator("model", "effort", mode="before")
    @classmethod
    def model_alani_dogrula(cls, deger):
        if deger is not None and not isinstance(deger, str):
            raise Hata(422, "gecersiz_model", "Bu model veya çalışma düzeyi kullanılamıyor.")
        return deger


class GenelSohbetOlustur(ModelSecimi):
    ad: ProjeAdi


class SohbetGuncelle(ModelSecimi):
    ad: ProjeAdi | None = None

    @model_validator(mode="after")
    def adi_dogrula(self):
        if "ad" in self.model_fields_set and self.ad is None:
            raise ValueError("Sohbet adı boş olamaz.")
        return self


def yaml_metin(metin: str) -> str:
    # YAML çift tırnaklı dizge, JSON kaçışlarının yanı sıra fiziksel satır ayırıcılarını da kaçırır.
    kacislar = {kod: f"\\u{kod:04x}" for kod in (*range(127, 160), 0x2028, 0x2029, 0xFFFE, 0xFFFF)}
    return json.dumps(metin, ensure_ascii=False).translate(kacislar)


def tarih(zaman: int) -> str:
    return datetime.fromtimestamp(zaman, UTC).date().isoformat()


def proje_karti(veri: ProjeOlustur, zaman: int) -> str:
    return (
        f"---\nid: alan-{veri.id}\ntip: alan\nalan_turu: {veri.tur}\n"
        f"baslik: {yaml_metin(veri.ad)}\nhedef: \"\"\nesanlamlar: []\netiketler: []\n"
        f"durum: taslak\nolusturan: kullanici\nguncellendi: {tarih(zaman)}\n---\n\n"
        "## Şu anki durum\n\n## Açık sorular\n\n## Bu alanın kuralları\n\n## Son oturum\n"
    )


def guncellendi_tarihi(ust: str, zaman: int) -> str:
    return re.sub(r"^guncellendi: \d{4}-\d{2}-\d{2}(?=\r?$)",
                  f"guncellendi: {tarih(zaman)}", ust, count=1, flags=re.MULTILINE)


def kart_adini_guncelle(kart: str, ad: str, zaman: int) -> str:
    ayirac = KART_AYIRACI.match(kart)
    if ayirac is None:
        raise Hata(409, "proje_karti_gecersiz", "Proje kartının üst bilgisi okunamadı.")
    ust = ayirac[2]
    basliklar = list(re.finditer(r"^baslik:[^\r\n]*(?=\r?$)", ust, re.MULTILINE))
    if len(basliklar) != 1 or re.match(r"\r?\n[ \t]+\S", ust[basliklar[0].end():]):
        raise Hata(409, "proje_karti_gecersiz", "Proje kartındaki başlık güvenli biçimde güncellenemedi.")
    baslik = basliklar[0]
    ust = ust[:baslik.start()] + f"baslik: {yaml_metin(ad)}" + ust[baslik.end():]
    ust = guncellendi_tarihi(ust, zaman)
    return kart[:ayirac.start(2)] + ust + kart[ayirac.end(2):]


def hafiza_ayir(kart: str):
    ayirac = KART_AYIRACI.match(kart)
    if ayirac is None:
        raise Hata(409, "proje_karti_gecersiz", "Proje kartının üst bilgisi okunamadı.")
    kuyruk = kart[ayirac.end():]
    if kuyruk.startswith("\n"):
        return ayirac, kuyruk[1:], "\n"
    return ayirac, kuyruk, ""


def atomik_yaz(yol: Path, veri: str | bytes, gecici_dizin: Path) -> None:
    secenekler = {"mode": "wb"} if isinstance(veri, bytes) else {"mode": "w", "encoding": "utf-8"}
    with NamedTemporaryFile(dir=gecici_dizin, delete=False, **secenekler) as dosya:
        gecici = Path(dosya.name)
        try:
            dosya.write(veri)
            dosya.flush()
            os.fsync(dosya.fileno())
            dosya.close()
            gecici.replace(yol)
        finally:
            gecici.unlink(missing_ok=True)


@contextmanager
def silme_dosyalari(vault, mesaj):
    """Veritabanı işlemi sonuçlanana kadar taşınan dosyaları geri yüklenebilir tutar."""
    vault._hazirlik_kontrolu()
    yollar, yedekler = [], []
    kayit_deneniyor = False
    commit = None
    with ExitStack() as geciciler:
        def tasi(hedef, gecici_kok=None):
            if hedef.exists():
                dizin = Path(geciciler.enter_context(TemporaryDirectory(dir=gecici_kok or hedef.parent)))
                yedekler.append((hedef, hedef.rename(dizin / hedef.name)))

        def degistir(yol, icerik=None):
            hedef = vault.yol(yol)
            if icerik is None:
                if hedef.exists() and vault._git(vault.dizin, "status", "--porcelain", "--", yol).stdout:
                    vault._commit("Silmeden önce dosyalar kaydedildi", "sistem", (yol,))
                if not vault._git(vault.dizin, "ls-files", "-z", "--", yol).stdout:
                    tasi(hedef, vault.dizin / ".git")
                    return
            tasi(hedef, vault.dizin / ".git")
            yollar.append(yol)
            if icerik is not None:
                atomik_yaz(hedef, icerik, vault.dizin / ".git")

        def kaydet():
            nonlocal kayit_deneniyor, commit
            if yollar:
                kayit_deneniyor = True
                commit = vault._commit(mesaj, "sistem", tuple(yollar))

        try:
            yield degistir, tasi, kaydet
        except Exception:
            for hedef, yedek in reversed(yedekler):
                yedek.replace(hedef)
            if commit:
                vault._commit("Tamamlanamayan silme geri alındı", "sistem", tuple(yollar))
            elif kayit_deneniyor:
                vault._git(vault.dizin, "reset", "-q", "HEAD", "--", *yollar)
            raise


class Projeler:
    def __init__(self, vt: Veritabani, vault: Vault):
        self.vt = vt
        self.vault = vault

    def bekleyen_kimlikler(self) -> list[str]:
        with self.vt.baglan() as db:
            return [satir[0] for satir in db.execute("SELECT proje_id FROM proje_vault_islemi")]

    def tamamla(self, id: str) -> None:
        with self.vt.baglan() as db:
            if not db.execute("SELECT 1 FROM proje_vault_islemi WHERE proje_id = ?", (id,)).fetchone():
                return
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            islem = db.execute("""
                SELECT v.*, p.tur FROM proje_vault_islemi v JOIN proje p ON p.id = v.proje_id
                WHERE v.proje_id = ?
            """, (id,)).fetchone()
            if islem is None:
                return
            self._karti_kaydet(islem)
            db.execute("UPDATE proje SET ad = ?, arsivli = ?, guncellendi = ? WHERE id = ?",
                       (islem["ad"], islem["arsivli"], islem["zaman"], id))
            db.execute("DELETE FROM proje_vault_islemi WHERE proje_id = ?", (id,))

    def _karti_kaydet(self, islem: Row) -> None:
        self.vault._hazirlik_kontrolu()
        kok, alt_dizinler = KOKLER[islem["tur"]]
        yol = f"{kok}/{islem['proje_id']}/_alan.md"
        dosya = self.vault.yol(yol)
        mevcut = dosya.read_bytes().decode("utf-8") if dosya.exists() else None
        if mevcut not in (islem["onceki_kart"], islem["kart"]):
            raise Hata(409, "proje_karti_degismis", "Proje kartı değişti. İşlem tamamlanamadı.")

        yollar = [yol]
        if islem["islem"] == "olustur":
            for alt in alt_dizinler:
                isaret_yolu = f"{kok}/{islem['proje_id']}/{alt}/.gitkeep"
                isaret = self.vault.yol(isaret_yolu)
                isaret.parent.mkdir(parents=True, exist_ok=True)
                isaret.touch(exist_ok=True)
                yollar.append(isaret_yolu)
        if mevcut != islem["kart"]:
            atomik_yaz(dosya, islem["kart"], self.vault.dizin / ".git")
        mesaj = "Proje oluşturuldu" if islem["islem"] == "olustur" else "Proje adı güncellendi"
        self.vault._commit(f"{mesaj} ({islem['proje_id']})", "sistem", tuple(yollar))

    def olustur(self, veri: ProjeOlustur, oturum: Row) -> dict:
        self.tamamla(veri.id)
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            oturum_kontrol(db, oturum)
            if db.execute("SELECT 1 FROM proje WHERE id = ?", (veri.id,)).fetchone():
                raise Hata(409, "proje_zaten_var", "Bu kimlikle bir proje zaten var.")
            self.vault._hazirlik_kontrolu()
            kok, _ = KOKLER[veri.tur]
            if self.vault.yol(f"{kok}/{veri.id}").exists():
                raise Hata(409, "proje_klasoru_zaten_var", "Projenin klasörü zaten var.")
            zaman = int(time())
            db.execute("INSERT INTO proje (id, ad, tur, olusturuldu, guncellendi) VALUES (?, ?, ?, ?, ?)",
                       (veri.id, veri.ad, veri.tur, zaman, zaman))
            db.execute("""
                INSERT INTO proje_vault_islemi VALUES (?, 'olustur', NULL, ?, ?, 0, ?)
            """, (veri.id, proje_karti(veri, zaman), veri.ad, zaman))
        self.tamamla(veri.id)
        with self.vt.baglan() as db:
            return proje_gorunumu(proje_bul(db, veri.id))

    def guncelle(self, id: str, veri: ProjeGuncelle, oturum: Row) -> dict:
        self.tamamla(id)
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            oturum_kontrol(db, oturum)
            proje = proje_bul(db, id)
            if db.execute("SELECT 1 FROM proje_vault_islemi WHERE proje_id = ?", (id,)).fetchone():
                raise Hata(409, "proje_islemde", "Proje güncelleniyor. Lütfen tekrar deneyin.")
            ad = veri.ad if veri.ad is not None else proje["ad"]
            arsivli = veri.arsivli if veri.arsivli is not None else proje["arsivli"]
            sabit = veri.sabit if veri.sabit is not None else bool(proje["sabit"])
            zaman = int(time())
            if ad != proje["ad"]:
                self.vault._hazirlik_kontrolu()
                yol = self.vault.yol(f"{KOKLER[proje['tur']][0]}/{id}/_alan.md")
                if not yol.is_file():
                    raise Hata(409, "proje_karti_yok", "Proje kartı bulunamadı.")
                kart = yol.read_bytes().decode("utf-8")
                db.execute("""
                    INSERT INTO proje_vault_islemi VALUES (?, 'adlandir', ?, ?, ?, ?, ?)
                """, (id, kart, kart_adini_guncelle(kart, ad, zaman), ad, arsivli, zaman))
            elif arsivli != proje["arsivli"]:
                db.execute("UPDATE proje SET arsivli = ?, guncellendi = ? WHERE id = ?",
                           (arsivli, zaman, id))
            if sabit != bool(proje["sabit"]):
                db.execute("UPDATE proje SET sabit = ? WHERE id = ?", (int(sabit), id))
        self.tamamla(id)
        with self.vt.baglan() as db:
            return proje_gorunumu(proje_bul(db, id))

    def hafiza_getir(self, id: str, oturum: Row) -> dict:
        with self.vt.baglan() as db:
            oturum_kontrol(db, oturum)
            if db.execute("SELECT 1 FROM proje_vault_islemi WHERE proje_id = ?", (id,)).fetchone():
                raise Hata(409, "proje_islemde", "Proje güncelleniyor. Lütfen tekrar deneyin.")
            proje = proje_bul(db, id)
        yol = self.vault.yol(f"{KOKLER[proje['tur']][0]}/{id}/_alan.md")
        if not yol.is_file():
            raise Hata(409, "proje_karti_yok", "Proje kartı bulunamadı.")
        ham = yol.read_bytes()
        try:
            kart = ham.decode("utf-8")
        except UnicodeDecodeError as hata:
            raise Hata(409, "proje_karti_gecersiz", "Proje kartı okunamadı.") from hata
        _, metin, _ = hafiza_ayir(kart)
        return {"metin": metin, "surum": sha256(ham).hexdigest()}

    def hafiza_kaydet(self, id: str, veri: ProjeHafizasiKaydet, oturum: Row) -> dict:
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            oturum_kontrol(db, oturum)
            if db.execute("SELECT 1 FROM proje_vault_islemi WHERE proje_id = ?", (id,)).fetchone():
                raise Hata(409, "proje_islemde", "Proje güncelleniyor. Lütfen tekrar deneyin.")
            proje = proje_bul(db, id)
            self.vault._hazirlik_kontrolu()
            yol = f"{KOKLER[proje['tur']][0]}/{id}/_alan.md"
            dosya = self.vault.yol(yol)
            if not dosya.is_file():
                raise Hata(409, "proje_karti_yok", "Proje kartı bulunamadı.")
            ham = dosya.read_bytes()
            if sha256(ham).hexdigest() != veri.surum:
                raise Hata(409, "proje_hafizasi_degismis",
                           "Proje hafızası bu sırada değişti. Sayfayı yenileyip tekrar deneyin.")
            try:
                kart = ham.decode("utf-8")
            except UnicodeDecodeError as hata:
                raise Hata(409, "proje_karti_gecersiz", "Proje kartı okunamadı.") from hata
            ayirac, _, ayirici = hafiza_ayir(kart)
            yeni_ust = guncellendi_tarihi(ayirac[2], int(time()))
            ek = ayirici
            if not ek and veri.metin:
                ek = "\r\n" if ayirac[1].endswith("\r\n") else "\n"
            yeni_kart = kart[:ayirac.start(2)] + yeni_ust + kart[ayirac.end(2):ayirac.end()] + ek + veri.metin
            try:
                atomik_yaz(dosya, yeni_kart, self.vault.dizin / ".git")
                self.vault._commit(f"Proje hafızası güncellendi ({id})", "kullanici", (yol,))
            except (Hata, OSError):
                atomik_yaz(dosya, ham, self.vault.dizin / ".git")
                self.vault._git(self.vault.dizin, "reset", "-q", "HEAD", "--", yol, kontrol=False)
                raise
        return {"metin": veri.metin, "surum": sha256(yeni_kart.encode("utf-8")).hexdigest()}

    def sil(self, id, ad, oturum):
        from beyin.kaynak.depo import ayir, markdown, oku
        from beyin.kaynak.indeks import proje_indeksini_sil
        from beyin.kaynak.servis import proje_kaynaklarini_ayir
        from beyin.sohbet.servis import sohbet_kayitlarini_sil
        from beyin.takvim.depo import TakvimDeposu

        self.tamamla(id)
        with (self.vault.kilit(), silme_dosyalari(self.vault, f"Proje silindi ({id})") as dosyalar,
              self.vt.baglan(yaz=True) as db):
            oturum_kontrol(db, oturum)
            proje = proje_bul(db, id)
            proje_silme_onayini_dogrula(proje, ad)
            if db.execute("""
                SELECT 1 FROM is_kuyrugu WHERE durum IN ('bekliyor', 'calisiyor')
                    AND json_extract(yuk, '$.proje_id') = ?
            """, (id,)).fetchone():
                raise Hata(409, "proje_islemde", "Projede bir işlem sürüyor. Bitince tekrar dene.")

            degistir, _, kaydet = dosyalar
            for takvim_yolu, icerik in TakvimDeposu(self.vault).proje_silme_degisiklikleri(id).items():
                degistir(takvim_yolu, icerik)
            kok = f"{KOKLER[proje['tur']][0]}/{id}"
            for sohbet in db.execute("SELECT id FROM sohbet WHERE proje_id = ?", (id,)).fetchall():
                sohbet_kayitlarini_sil(db, sohbet["id"])
            proje_kaynaklarini_ayir(db, self.vault, id, degistir)
            for dosya in self.vault.yol("gelen-kutusu").glob("yakalama-*.md"):
                if dosya.is_symlink() or not dosya.is_file():
                    continue
                try:
                    ust, govde = ayir(oku(dosya))
                except (ValueError, UnicodeError, yaml.YAMLError, RecursionError):
                    continue
                if ust.get("alan") == id:
                    del ust["alan"]
                    degistir(f"gelen-kutusu/{dosya.name}", markdown(ust, govde))
            db.execute("UPDATE gelen_kutusu SET proje_id = NULL WHERE proje_id = ?", (id,))
            db.execute("UPDATE calisma_oturumu SET proje_id = NULL WHERE proje_id = ?", (id,))
            for tablo in ("kart_zamanlama", "kart_tekrar_gunlugu", "kart_kayitli", "kart_geri_alma",
                          "kart_gosterim", "kart_cesidi", "kendini_test",
                          "sinav_oturumu", "sinav_taslak", "sinav_isi", "sinav_zayif_konu",
                          "proje_vault_islemi"):
                db.execute(f"DELETE FROM {tablo} WHERE proje_id = ?", (id,))
            proje_indeksini_sil(db, kok)
            db.execute("DELETE FROM proje WHERE id = ?", (id,))
            degistir(kok)
            kaydet()


def proje_silme_onayini_dogrula(proje, ad):
    if proje["ad"] != ad:
        raise Hata(409, "proje_adi_eslesmiyor", "Silmek için projenin adını olduğu gibi yaz.")


def proje_bul(db: Connection, id: str) -> Row:
    satir = db.execute(GORUNUR_PROJE + " AND p.id = ?", (id,)).fetchone()
    if satir is None:
        raise Hata(404, "proje_bulunamadi", "Proje bulunamadı.")
    return satir


def proje_gorunumu(satir: Row) -> dict:
    return dict(satir, arsivli=bool(satir["arsivli"]), sabit=bool(satir["sabit"]))


@router.post("/projeler", status_code=201)
def proje_olustur(veri: ProjeOlustur, request: Request, oturum: Oturum):
    return request.app.state.projeler.olustur(veri, oturum)


SON_SOHBET_ADEDI = 3


@router.get("/projeler")
def projeleri_getir(request: Request, oturum: Oturum):
    """Projeler en son sohbet edilenden başlayarak sıralanır; sohbeti olmayanlar güncellenme
    tarihine göre sona gelir. Her proje bütün sohbetlerini ve proje dosyası sayısını taşır."""
    from beyin.proje_dosyalari import dosya_sayisi
    from beyin.sinav.depo import git_bas

    with request.app.state.vt.baglan() as db:
        projeler = [proje_gorunumu(satir) for satir in db.execute(GORUNUR_PROJE)]
        sohbetler: dict[str, list] = {}
        for satir in db.execute("""
            SELECT id, proje_id, ad, son_etkinlik, harita FROM sohbet WHERE proje_id IS NOT NULL
            ORDER BY son_etkinlik DESC, id DESC
        """):
            sohbetler.setdefault(satir["proje_id"], []).append(satir)
    vault = request.app.state.vault
    bas = git_bas(vault) if projeler else None
    for proje in projeler:
        liste = sohbetler.get(proje["id"], [])
        ozetler = [
            {"id": s["id"], "ad": s["ad"], "son_etkinlik": s["son_etkinlik"], "harita": s["harita"]}
            for s in liste
        ]
        proje["sohbet_sayisi"] = len(liste)
        proje["son_sohbet"] = liste[0]["son_etkinlik"] if liste else None
        proje["son_sohbetler"] = ozetler[:SON_SOHBET_ADEDI]
        proje["sohbetler"] = ozetler
        proje["dosya_sayisi"] = dosya_sayisi(vault, proje, bas)
    projeler.sort(key=lambda p: (p["arsivli"], p["son_sohbet"] is None,
                                 -(p["son_sohbet"] or 0), -p["guncellendi"], p["id"]))
    return projeler


@router.get("/projeler/{id}")
def projeyi_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return proje_gorunumu(proje_bul(db, id))


@router.get("/projeler/{id}/dosyalar")
def proje_dosyalarini_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    from beyin.proje_dosyalari import listele

    with request.app.state.vt.baglan() as db:
        return listele(db, request.app.state.vault, proje_bul(db, id))


@router.get("/projeler/{id}/hafiza")
def proje_hafizasini_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    return request.app.state.projeler.hafiza_getir(id, oturum)


@router.put("/projeler/{id}/hafiza")
def proje_hafizasini_kaydet(
    id: ProjeKimligi, veri: ProjeHafizasiKaydet, request: Request, oturum: Oturum,
):
    return request.app.state.projeler.hafiza_kaydet(id, veri, oturum)


@router.get("/projeler/{id}/dosya")
def proje_dosyasini_getir(
    id: ProjeKimligi, request: Request, oturum: Oturum,
    yol: Annotated[str, Query(min_length=1, max_length=4096)],
):
    from beyin.proje_dosyalari import dosyayi_ac

    with request.app.state.vt.baglan() as db:
        return dosyayi_ac(request.app.state.vault, proje_bul(db, id), yol)


@router.patch("/projeler/{id}")
def projeyi_guncelle(id: ProjeKimligi, veri: ProjeGuncelle, request: Request, oturum: Oturum):
    return request.app.state.projeler.guncelle(id, veri, oturum)


@router.delete("/projeler/{id}", status_code=204)
async def projeyi_sil(id: ProjeKimligi, veri: ProjeSil, request: Request, oturum: Oturum):
    state = request.app.state
    async with state.sohbetler.silme_kilidi:
        with state.vt.baglan() as db:
            oturum_kontrol(db, oturum)
            proje_silme_onayini_dogrula(proje_bul(db, id), veri.ad)
            sohbetler = [satir["id"] for satir in db.execute("SELECT id FROM sohbet WHERE proje_id = ?", (id,))]
        await state.sohbetler.silme_icin_durdur(sohbetler)
        await asyncio.to_thread(state.projeler.sil, id, veri.ad, oturum)
        state.sohbetler.silinenleri_kapat(sohbetler)


@router.get("/projeler/{id}/sohbetler")
def sohbetleri_getir(id: ProjeKimligi, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        proje_bul(db, id)
        return [dict(satir) for satir in db.execute("""
            SELECT * FROM sohbet WHERE proje_id = ? ORDER BY son_etkinlik DESC, id DESC
        """, (id,))]


@router.post("/projeler/{id}/sohbetler", status_code=201)
async def sohbet_olustur(id: ProjeKimligi, veri: GenelSohbetOlustur, request: Request, oturum: Oturum):
    return await _sohbet_olustur(request, oturum, veri, id)


@router.get("/sohbetler")
def genel_sohbetleri_getir(request: Request, oturum: Oturum, tur: Literal["genel"] = "genel"):
    with request.app.state.vt.baglan() as db:
        return [dict(satir) for satir in db.execute("""
            SELECT * FROM sohbet WHERE proje_id IS NULL ORDER BY son_etkinlik DESC, id DESC
        """)]


@router.post("/sohbetler", status_code=201)
async def genel_sohbet_olustur(veri: GenelSohbetOlustur, request: Request, oturum: Oturum):
    return await _sohbet_olustur(request, oturum, veri)


async def _sohbet_olustur(request, oturum, veri, proje_id=None):
    harness = await sohbet_baglantisini_dogrula(request, veri.harness, veri.model, veri.effort)
    return await asyncio.to_thread(_sohbet_kaydet, request.app.state.vt, oturum, veri, harness, proje_id)


async def sohbet_baglantisini_dogrula(request, harness=None, model=None, effort=None):
    yonetici = request.app.state.sohbetler.harness
    harness = harness or yonetici.ana
    await yonetici.model_secimini_dogrula(harness, model, effort)
    return harness


def _sohbet_kaydet(vt, oturum, veri, harness, proje_id):
    with vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        if proje_id is not None:
            proje_bul(db, proje_id)
        return sohbet_satiri_ekle(db, proje_id, veri.ad, harness, model=veri.model, effort=veri.effort)


def sohbet_satiri_ekle(db, proje_id, ad, harness, *, model=None, effort=None, harita=None, ozel=None):
    satir = db.execute("""
        INSERT INTO sohbet (proje_id, ad, harness, son_etkinlik, model, effort, harita, ozel)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (proje_id, harita) WHERE harita IS NOT NULL DO NOTHING
        RETURNING *
    """, (proje_id, ad, harness, int(time()), model, effort, harita, ozel)).fetchone()
    if satir is None:
        satir = db.execute("SELECT * FROM sohbet WHERE proje_id = ? AND harita = ?",
                           (proje_id, harita)).fetchone()
    return dict(satir)


def _sohbet_bul(db, id):
    satir = db.execute("SELECT * FROM sohbet WHERE id = ?", (id,)).fetchone()
    if satir is None:
        raise Hata(404, "sohbet_bulunamadi", "Sohbet bulunamadı.")
    return dict(satir)


@router.get("/sohbetler/{id}")
def sohbeti_getir(id: SayisalKimlik, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return _sohbet_bul(db, id)


_SECIM_ALANLARI = ("harness", "model", "effort")


@router.patch("/sohbetler/{id}")
async def sohbeti_guncelle(id: SayisalKimlik, veri: SohbetGuncelle, request: Request, oturum: Oturum):
    degisiklikler = veri.model_dump(exclude_unset=True)
    vt = request.app.state.vt
    onceki = secim = None
    if set(_SECIM_ALANLARI) & degisiklikler.keys():
        def oku():
            with vt.baglan() as db:
                return _sohbet_bul(db, id)

        onceki = await asyncio.to_thread(oku)
    while True:
        if onceki is not None:
            harness = degisiklikler.get("harness", onceki["harness"])
            ayni_harness = harness == onceki["harness"]
            model = degisiklikler.get("model", onceki["model"] if ayni_harness else None)
            effort = degisiklikler.get("effort", onceki["effort"] if ayni_harness else None)
            await request.app.state.sohbetler.harness.model_secimini_dogrula(harness, model, effort)
            secim = (harness, model, effort)
        guncel, kaydedildi = await asyncio.to_thread(
            _sohbeti_guncelle, vt, id, oturum, degisiklikler.get("ad"), onceki, secim,
        )
        if kaydedildi:
            return guncel
        onceki = guncel


def _sohbeti_guncelle(vt, id, oturum, ad, onceki, secim):
    with vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        satir = _sohbet_bul(db, id)
        if secim is not None:
            if any(satir[alan] != onceki[alan] for alan in _SECIM_ALANLARI):
                return satir, False
            harness, model, effort = secim
            db.execute("""
                UPDATE sohbet SET harness = :harness, model = :model, effort = :effort,
                    thread_harness = CASE WHEN harness = :harness THEN thread_harness END,
                    harness_thread_id = CASE WHEN harness = :harness THEN harness_thread_id END,
                    baglam_yuzde = CASE WHEN harness = :harness THEN baglam_yuzde END
                WHERE id = :id
            """, dict(harness=harness, model=model, effort=effort, id=id))
        if ad is not None:
            db.execute("UPDATE sohbet SET ad = ? WHERE id = ?", (ad, id))
        return _sohbet_bul(db, id), True


@router.get("/sohbetler/{id}/mesajlar")
def mesajlari_getir(
    id: SayisalKimlik, request: Request, oturum: Oturum,
    once: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    with request.app.state.vt.baglan() as db:
        if db.execute("SELECT 1 FROM sohbet WHERE id = ?", (id,)).fetchone() is None:
            raise Hata(404, "sohbet_bulunamadi", "Sohbet bulunamadı.")
        if once is None:
            satirlar = db.execute("""
                SELECT * FROM mesaj WHERE sohbet_id = ? ORDER BY id DESC LIMIT ?
            """, (id, limit + 1)).fetchall()
        else:
            satirlar = db.execute("""
                SELECT * FROM mesaj WHERE sohbet_id = ? AND id < ? ORDER BY id DESC LIMIT ?
            """, (id, once, limit + 1)).fetchall()
        from beyin.sohbet.gorseller import mesaj_gorselleri

        gorseller = mesaj_gorselleri(db, [satir["id"] for satir in satirlar[:limit]])
    mesajlar = [dict(satir, ek_veriler=json.loads(satir["ek_veriler"]), gorseller=gorseller.get(satir["id"], []))
                for satir in satirlar[:limit]]
    return {"mesajlar": mesajlar, "sonraki_once": mesajlar[-1]["id"] if len(satirlar) > limit else None}
