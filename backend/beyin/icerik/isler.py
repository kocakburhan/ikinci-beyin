"""İçerik doğrulama işinin kuyruk kaydı ve çalışma akışı."""

import asyncio
import logging

from beyin.ayarlar import Ayarlar
from beyin.db import Veritabani
from beyin.http import Hata
from beyin.isler import isleyici, simdi
from beyin.isler.calistirici import IsSuresiDoldu
from beyin.vault import Vault

from .ajan import ISLEME_HATASI, taslagi_dogrula
from .taslaklar import Seri

IS_TURU = "ajan_icerik_dogrula"
logger = logging.getLogger(__name__)


def dogrulama_isleri(db, proje_id, taslak_id=None):
    kosullar = ["tur = ?", "json_extract(yuk, '$.proje_id') = ?"]
    parametreler = [IS_TURU, proje_id]
    if taslak_id is not None:
        kosullar.append("json_extract(yuk, '$.taslak_id') = ?")
        parametreler.append(taslak_id)
    sonuc = {}
    for satir in db.execute(
        "SELECT *, json_extract(yuk, '$.taslak_id') AS taslak_id FROM is_kuyrugu WHERE "
        + " AND ".join(kosullar) + " ORDER BY id DESC",
        parametreler,
    ):
        sonuc.setdefault(satir["taslak_id"], {
            alan: satir[alan] for alan in ("id", "durum", "ilerleme", "ilerleme_metni", "hata_mesaji")
        })
    return sonuc


def _taslak_degisti():
    return Hata(409, "taslak_degismis", "Taslak değişti. Son hâli için doğrulamayı yeniden isteyin.")


def _dogrula(ayarlar, vt, vault, yuk, ilerleme):
    proje_id, taslak_id = yuk["proje_id"], yuk["taslak_id"]
    with vt.baglan() as db:
        is_ = db.execute("""
            SELECT id, deneme FROM is_kuyrugu WHERE tur = ? AND durum = 'calisiyor'
                AND json_extract(yuk, '$.proje_id') = ? AND json_extract(yuk, '$.taslak_id') = ?
            ORDER BY id DESC LIMIT 1
        """, (IS_TURU, proje_id, taslak_id)).fetchone()
    if is_ is None:
        raise IsSuresiDoldu

    is_id, deneme = is_
    mesaj = f"İçerik doğrulandı [iş #{is_id}]"
    ilerleme(10, "Taslak okunuyor")
    try:
        seri = Seri(vault, proje_id)
        onceki_kayit = seri.git(
            "log", "-1", "--format=%H", "--fixed-strings", "--author=ajan@ikinci-beyin.local",
            f"--grep={mesaj}", "--", *seri.yol_adaylari(taslak_id),
        ).stdout
        if not onceki_kayit:
            taslak = seri.taslak(taslak_id)
            if taslak.blob != yuk["blob"]:
                raise _taslak_degisti()
            ilerleme(35, "İddialar kaynaklarla karşılaştırılıyor")
            durum, notlar = asyncio.run(taslagi_dogrula(ayarlar, seri, taslak))
            ilerleme(85, "Doğrulama notları kaydediliyor")
            with vault.kilit():
                guncel = Seri(vault, proje_id)
                son_taslak = guncel.taslak(taslak_id)
                if (son_taslak.yol, son_taslak.blob) != (taslak.yol, taslak.blob):
                    raise _taslak_degisti()
                if guncel.git("diff", "--name-only", seri.head, guncel.head, "--", "kaynaklar", "wiki").stdout:
                    raise Hata(409, "kaynaklar_degismis", "Kaynaklar değişti. Doğrulamayı yeniden isteyin.")
                with vt.baglan() as db:
                    kira = db.execute("""
                        SELECT kira_bitis FROM is_kuyrugu WHERE id = ? AND deneme = ? AND durum = 'calisiyor'
                    """, (is_id, deneme)).fetchone()
                if kira is None or kira["kira_bitis"] <= simdi():
                    raise IsSuresiDoldu
                guncel.kaydet(taslak, taslak.notlari_guncelle(durum, notlar), mesaj, "ajan")
    except IsSuresiDoldu:
        raise
    except Exception as hata:
        if not isinstance(hata, Hata):
            logger.exception("İçerik doğrulama tamamlanamadı.")
        aciklama = hata.mesaj if isinstance(hata, Hata) else ISLEME_HATASI
        # Kullanıcıya belirli hata döndür. Süreç kaybı gibi durumlarda kuyruğun yeniden denemesi geçerli.
        with vt.baglan(yaz=True) as db:
            zaman = simdi()
            db.execute("""
                UPDATE is_kuyrugu SET durum = 'hata', hata_mesaji = ?, kira_bitis = NULL,
                    bitti = ?, guncellendi = ?
                WHERE id = ? AND deneme = ? AND durum = 'calisiyor' AND kira_bitis > ?
            """, (aciklama, zaman, zaman, is_id, deneme, zaman))


def servis():
    ayarlar = Ayarlar()
    return ayarlar, Veritabani(ayarlar.db_yolu), Vault(ayarlar.vault_dizini, ayarlar.vault_sablon_dizini)


@isleyici(IS_TURU)
def ajan_icerik_dogrula(yuk, ilerleme):
    _dogrula(*servis(), yuk, ilerleme)
