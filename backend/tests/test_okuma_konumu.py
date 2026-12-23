import json

from beyin.kaynak.depo import markdown, vault_yaz

CITEKEY = "inalcik1973"
YOL = f"/api/kaynaklar/{CITEKEY}/okuma-konumu"


def _kaynak_hazirla(app, citekey=CITEKEY):
    vault = app.state.vault
    kart = {"id": citekey, "tip": "kaynak", "citekey": citekey,
            "baslik": "Osmanlı İmparatorluğu", "tur": "kitap"}
    vault_yaz(vault, f"kaynaklar/{citekey}/kaynak.md", markdown(kart, "\n## Özet\n"))
    vault.commit(f"{citekey} kaynağı eklendi", "sistem")


def test_okuma_konumu_yasam_dongusu(oturumlu, app):
    _kaynak_hazirla(app)
    assert oturumlu.get(YOL).json() == {"sayfa": None}

    cevap = oturumlu.put(YOL, json={"sayfa": "s. 12"})
    assert cevap.status_code == 200, cevap.json()
    assert cevap.json() == {"sayfa": "s. 12"}
    assert oturumlu.get(YOL).json() == {"sayfa": "s. 12"}

    # Zaman damgalı konum da saklanır ve güncellenir.
    assert oturumlu.put(YOL, json={"sayfa": "00:12:34"}).json() == {"sayfa": "00:12:34"}
    with app.state.vt.baglan() as db:
        satir = db.execute("SELECT sayfa, guncellendi FROM okuma_konumu WHERE citekey = ?",
                           (CITEKEY,)).fetchone()
        assert satir["sayfa"] == "00:12:34" and satir["guncellendi"] > 0

    # null konumu temizler.
    assert oturumlu.put(YOL, json={"sayfa": None}).json() == {"sayfa": None}
    assert oturumlu.get(YOL).json() == {"sayfa": None}
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT 1 FROM okuma_konumu WHERE citekey = ?",
                          (CITEKEY,)).fetchone() is None


def test_okuma_konumu_hatalar(oturumlu, app):
    _kaynak_hazirla(app)
    assert oturumlu.get("/api/kaynaklar/GECERSIZ!/okuma-konumu").status_code == 400
    assert oturumlu.put("/api/kaynaklar/GECERSIZ!/okuma-konumu",
                        json={"sayfa": "s. 1"}).status_code == 400
    assert oturumlu.get("/api/kaynaklar/yok1999/okuma-konumu").status_code == 404
    assert oturumlu.put("/api/kaynaklar/yok1999/okuma-konumu",
                        json={"sayfa": "s. 1"}).status_code == 404
    assert oturumlu.put(YOL, json={"sayfa": "s. 1", "fazla": 1}).status_code == 422


def test_kaynak_silinince_okuma_konumu_da_silinir(oturumlu, app):
    _kaynak_hazirla(app)
    with app.state.vt.baglan(yaz=True) as db:
        db.execute("""
            INSERT INTO kaynak (citekey, tur, durum, kunye) VALUES (?, 'kitap', 'hazir', ?)
        """, (CITEKEY, json.dumps({"baslik": "Osmanlı İmparatorluğu", "tur": "kitap"})))
    assert oturumlu.put(YOL, json={"sayfa": "s. 45"}).status_code == 200

    assert oturumlu.delete(f"/api/kaynaklar/{CITEKEY}").status_code == 204
    with app.state.vt.baglan() as db:
        assert db.execute("SELECT 1 FROM okuma_konumu WHERE citekey = ?",
                          (CITEKEY,)).fetchone() is None
    assert oturumlu.get(YOL).status_code == 404
