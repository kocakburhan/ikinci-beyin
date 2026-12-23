"""Uygulamanın eski özgün dosya kopyalarını kasadan kaldırır."""

from hashlib import file_digest

from beyin.http import Hata

from .bicim import BICIMLER


def _sha256(yol):
    with yol.open("rb") as dosya:
        return file_digest(dosya, "sha256").hexdigest()


def eski_kopyalari_temizle(kaynaklar):
    vault = kaynaklar.vault
    with vault.kilit(), kaynaklar.vt.baglan() as db:
        vault._hazirlik_kontrolu()
        silinen, korunan = [], []
        bekleyen = set(vault._git(
            vault.dizin, "diff", "--name-only", "--no-renames", "--diff-filter=D", "-z", "HEAD",
        ).stdout.decode().split("\0"))
        for kaynak in db.execute("""
            SELECT k.citekey, k.sha256, d.bicim FROM kaynak k JOIN kaynak_dosya d USING (sha256)
        """):
            ozet = kaynak["sha256"]
            uzanti = BICIMLER[kaynak["bicim"]][0]
            yol = f"kaynaklar/{kaynak['citekey']}/orijinal{uzanti}"
            try:
                kopya = vault.yol(yol)
                if not kopya.is_file() and yol not in bekleyen:
                    continue
                if (_sha256(kaynaklar.dosyalar.yol(ozet)) != ozet
                        or (kopya.exists() and _sha256(kopya) != ozet)):
                    korunan.append(yol)
                    continue
                kopya.unlink(missing_ok=True)
            except (OSError, Hata):
                korunan.append(yol)
                continue
            silinen.append(yol)

        # Önceki çalıştırma silme ile Git kaydı arasında kesilmiş olabilir.
        silinmis = vault._git(
            vault.dizin, "diff", "--name-only", "--no-renames", "--diff-filter=D", "-z", "HEAD",
        ).stdout.decode().split("\0")
        kaydedilecek = tuple(yol for yol in silinmis if yol in silinen)
        commit = None
        if kaydedilecek:
            commit = vault._commit("Özgün kaynak dosyalarının eski kopyaları kaldırıldı", "sistem",
                                   kaydedilecek)
        return commit, silinen, korunan


def main():
    from .isler import servis

    kaynaklar = servis()
    kaynaklar.vt.gocleri_uygula()
    _, silinen, korunan = eski_kopyalari_temizle(kaynaklar)
    print(f"{len(silinen)} eski özgün dosya kopyası kaldırıldı.")
    for yol in korunan:
        print(f"Doğrulanamadığı için dosya korundu: {yol}")


if __name__ == "__main__":
    main()
