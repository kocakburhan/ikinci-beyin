from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from multiprocessing import get_context

from beyin.db import Veritabani
from beyin.isler import IsKuyrugu
from beyin.wiki.bakim import IS_TURU
from beyin.zamanlayici import ISTANBUL, kaydet, kuyruga_ekle, vadesi_gelenleri_ekle


def _zaman(gun, saat, dakika=0):
    return int(datetime(2026, 12, gun, saat, dakika, tzinfo=ISTANBUL).timestamp())


def test_zamanlama_iki_surecte_bir_kez_ve_tek_telafi(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    vt.gocleri_uygula()
    kaydet(vt, "test", "periyodik_test", {"test": 1}, 6, 3, 0, zaman=_zaman(1, 0))
    vadesi_gelenleri_ekle(vt, zaman=_zaman(6, 2, 59))
    assert IsKuyrugu(vt).liste() == []

    # İki haftalık aradan sonra aynı tanımla açılış, bekleyen vadeyi silmez.
    acilis = _zaman(20, 9)
    kaydet(vt, "test", "periyodik_test", {"test": 1}, 6, 3, 0, zaman=acilis)
    surec = get_context("spawn")
    with surec.Pool(2) as havuz:
        havuz.starmap(_adim, [(vt.yol, acilis)] * 4)
    with vt.baglan() as db:
        kayit, = db.execute("SELECT planlanan, is_id FROM zamanlama_calistirma").fetchall()
        assert kayit["planlanan"] == _zaman(20, 3)
        assert db.execute("SELECT sonraki FROM zamanlama").fetchone()[0] == _zaman(27, 3)
    is_, = IsKuyrugu(vt).liste()
    assert is_["id"] == kayit["is_id"] and is_["olusturuldu"] == acilis


def _adim(yol, zaman):
    vadesi_gelenleri_ekle(Veritabani(yol), zaman=zaman)


def test_elle_ve_zamanlanmis_is_ayni_anda_yalniz_bir_aktif_is_birakir(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    vt.gocleri_uygula()
    kaydet(vt, IS_TURU, IS_TURU, {}, 6, 3, 0, zaman=_zaman(1, 0))

    def elle():
        with vt.baglan(yaz=True) as db:
            return kuyruga_ekle(db, IS_TURU, "{}", _zaman(6, 3))

    with ThreadPoolExecutor(max_workers=2) as havuz:
        zamanli = havuz.submit(_adim, vt.yol, _zaman(6, 3))
        manuel = havuz.submit(elle)
        zamanli.result()
        manuel_is = manuel.result()
    is_, = IsKuyrugu(vt).liste()

    with vt.baglan(yaz=True) as db:
        db.execute("UPDATE is_kuyrugu SET durum = 'bitti', sonraki_deneme = NULL WHERE id = ?", (is_["id"],))
    vadesi_gelenleri_ekle(vt, zaman=_zaman(6, 3, 10))
    assert len(IsKuyrugu(vt).liste()) == (2 if manuel_is else 1)
    with vt.baglan() as db:
        kayit, = db.execute("SELECT planlanan FROM zamanlama_calistirma").fetchall()
        assert kayit["planlanan"] == _zaman(6, 3)


def test_saat_ayari_yeni_takvime_gecer(tmp_path):
    vt = Veritabani(tmp_path / "app.db")
    vt.gocleri_uygula()
    kaydet(vt, "test", "periyodik_test", {}, 6, 3, 0, zaman=_zaman(1, 0))
    kaydet(vt, "test", "periyodik_test", {}, 5, 4, 30, zaman=_zaman(2, 0))
    vadesi_gelenleri_ekle(vt, zaman=_zaman(5, 4, 29))
    assert IsKuyrugu(vt).liste() == []
    vadesi_gelenleri_ekle(vt, zaman=_zaman(5, 4, 30))
    assert len(IsKuyrugu(vt).liste()) == 1
