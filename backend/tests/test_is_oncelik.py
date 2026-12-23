import sqlite3
from pathlib import Path

import pytest

from beyin import db as db_modulu
from beyin.db import Veritabani
from beyin.isler import simdi
from beyin.isler.oncelik import oncelik
from beyin.kaynak.depo import is_ekle
from beyin.zamanlayici import kuyruga_ekle


def test_tum_yollarda_oncelik_ve_tek_atlas(app, istemci):
    kuyruk = app.state.kuyruk
    atlas = kuyruk.ekle("atlas_arastir", {})
    with pytest.raises(sqlite3.IntegrityError):
        kuyruk.ekle("atlas_arastir", {})
    diger = kuyruk.ekle("atlas_sinir_derle", {})
    with app.state.vt.baglan(yaz=True) as db:
        kaynak = is_ekle(db, "donustur", {})
        wiki = kuyruga_ekle(db, "wiki_indeksle", "{}", simdi())[0]
        db.execute("UPDATE is_kuyrugu SET sonraki_deneme=0 WHERE id IN (?,?)", (atlas, wiki))
    assert [kuyruk.al()["id"] for _ in range(4)] == [wiki, kaynak, diger, atlas]
    with pytest.raises(sqlite3.IntegrityError):
        kuyruk.ekle("atlas_arastir", {})
    assert kuyruk.bitir(atlas, 1)
    assert kuyruk.ekle("atlas_arastir", {}) > atlas
    assert oncelik("atlas_arastir") == -10
    assert oncelik("baska") == oncelik("atlas_sinir_derle") == 0
    for tur in ("donustur", "kunye", "kaydet", "indeksle", "ajan_kaynak_isle",
                "wiki_indeksle", "gelen_kutusu_kaydet"):
        assert oncelik(tur) == 10


def test_goc_sadece_mevcut_sayfalari_taban_yapar(tmp_path):
    vt = Veritabani(tmp_path / "veri.db")
    ekle = """
        INSERT INTO wiki_sayfa (yol,id,tip,baslik,frontmatter,sira,harf,arama,esanlamlar,
                                ozet,baglantilar,citekeyler)
        VALUES (?, ?, 'yer', 'Yer', '{}', '', '', '[]', '[]', '', '[]', '[]')
    """
    with vt.baglan() as db:
        db.execute("CREATE TABLE schema_version (surum INTEGER PRIMARY KEY)")
        for dosya in sorted(Path(db_modulu.__file__).with_name("goc").glob("*.sql"))[:22]:
            db.executescript(dosya.read_text())
            db.execute("INSERT INTO schema_version VALUES (?)", (int(dosya.name[:4]),))
        db.execute(ekle, ("wiki/yerler/eski.md", "eski"))
    vt.gocleri_uygula()
    with vt.baglan(yaz=True) as db:
        db.execute(ekle, ("wiki/yerler/yeni.md", "yeni"))
    vt.gocleri_uygula()
    with vt.baglan() as db:
        assert dict(db.execute("SELECT sayfa_id, durum FROM atlas_arastirma")) == {"eski": "taban"}
