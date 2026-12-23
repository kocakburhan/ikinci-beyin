import io
import re
import subprocess
import zipfile
from hashlib import sha256


def test_disa_aktar_oturumsuz_reddedilir(istemci):
    assert istemci.get("/api/disa-aktar").status_code == 401


def test_disa_aktar_zip_icerigi_ozgun_dosyalar_ve_guvenlik(oturumlu, app, tmp_path):
    vault = app.state.vault
    veri_dizini = app.state.ayarlar.veri_dizini

    # Vault içine normal dosya ve sembolik bağlantı ekle.
    not_yolu = vault.dizin / "wiki" / "kisiler" / "kanuni.md"
    not_yolu.parent.mkdir(parents=True, exist_ok=True)
    not_yolu.write_text("# Kanunî Sultan Süleyman\n", encoding="utf-8")

    dis_gizli = tmp_path / "gizli-dis.txt"
    dis_gizli.write_text("BU DISARIDA", encoding="utf-8")
    (vault.dizin / "gizli-baglanti.md").symlink_to(dis_gizli)

    subprocess.run(["git", "add", "wiki/kisiler/kanuni.md", "gizli-baglanti.md"], cwd=vault.dizin, check=True)
    subprocess.run(
        ["git", "-c", "user.name=kullanici", "-c", "user.email=kullanici@ikinci-beyin.local",
         "commit", "-qm", "Test notu ve bağlantı"],
        cwd=vault.dizin,
        check=True,
    )

    # Commit edilmemiş dosya ZIP'e girmemeli (git HEAD esas alınır).
    (vault.dizin / "commit-edilmemis.md").write_text("henuz commit yok", encoding="utf-8")

    # Özgün kaynak dosyası ekle (normal PDF + sembolik bağlantılı kaynak).
    kaynak_dizin = veri_dizini / "kaynak-dosyalari"
    kaynak_dizin.mkdir(parents=True, exist_ok=True)

    pdf_icerik = b"%PDF-1.4\nOrnek kaynak icerigi\n"
    pdf_ozet = sha256(pdf_icerik).hexdigest()
    (kaynak_dizin / pdf_ozet).write_bytes(pdf_icerik)

    bag_ozet = sha256(b"baglanti-icin-ozet").hexdigest()
    (kaynak_dizin / bag_ozet).symlink_to(dis_gizli)

    with app.state.vt.baglan(yaz=True) as db:
        db.execute("INSERT INTO kaynak_dosya (sha256, bicim, boyut) VALUES (?, 'pdf', ?)", (pdf_ozet, len(pdf_icerik)))
        db.execute(
            "INSERT INTO kaynak (citekey, sha256, tur, durum, kunye) VALUES (?, ?, 'kitap', 'hazir', '{}')",
            ("inalcik1973", pdf_ozet),
        )
        db.execute("INSERT INTO kaynak_dosya (sha256, bicim, boyut) VALUES (?, 'pdf', ?)", (bag_ozet, 12))
        db.execute(
            "INSERT INTO kaynak (citekey, sha256, tur, durum, kunye) VALUES (?, ?, 'kitap', 'hazir', '{}')",
            ("baglanti2026", bag_ozet),
        )

    cevap = oturumlu.get("/api/disa-aktar")
    assert cevap.status_code == 200
    assert cevap.headers["content-type"] == "application/zip"
    assert re.fullmatch(
        r'attachment; filename="ikinci-beyin-\d{4}-\d{2}-\d{2}\.zip"',
        cevap.headers["content-disposition"],
    )

    with zipfile.ZipFile(io.BytesIO(cevap.content)) as arsiv:
        assert arsiv.testzip() is None
        adlar = set(arsiv.namelist())
        assert "AGENTS.md" in adlar
        assert "wiki/kisiler/kanuni.md" in adlar
        assert arsiv.read("wiki/kisiler/kanuni.md").decode("utf-8") == "# Kanunî Sultan Süleyman\n"
        assert "kaynaklar/inalcik1973/orijinal.pdf" in adlar
        assert arsiv.read("kaynaklar/inalcik1973/orijinal.pdf") == pdf_icerik

        # Güvenlik ve kapsam denetimleri:
        assert not any(ad == ".git" or ad.startswith(".git/") or "/.git/" in ad for ad in adlar)
        assert "commit-edilmemis.md" not in adlar
        assert "gizli-baglanti.md" not in adlar
        assert "kaynaklar/baglanti2026/orijinal.pdf" not in adlar
