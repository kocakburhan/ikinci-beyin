from pathlib import Path

import pytest

from test_bildirim import abone_ol
from test_kaynak_ajan import CITEKEY, kaynak, tukenene_kadar
from test_sohbet_cekirdegi import duzenek


@pytest.mark.parametrize(("mod", "beklenen"), [("wiki", ["degisiklik", "kaynak"]), ("bos", ["kaynak"]), ("hata", ["degisiklik"])])
def test_ajan_kaynak_olayi(kaynak, mod, beklenen):
    servis, client, _, kayip, is_ = kaynak
    Path(str(kayip) + "-kaynak").write_text(mod)
    abone_ol(client.app, client)
    tukenene_kadar(servis, is_)
    with servis.vt.baglan() as db:
        sonuc = [tuple(r) for r in db.execute("SELECT tur, hedef FROM bildirim_gonderim ORDER BY id")]
    assert [tur for tur, _ in sonuc] == beklenen
    if "kaynak" in beklenen:
        assert sonuc[-1] == ("kaynak", f"/kutuphane?kaynak={CITEKEY}")
