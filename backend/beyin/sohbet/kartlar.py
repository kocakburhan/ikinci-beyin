import json
import re
from sqlite3 import Connection

import yaml
from yaml.nodes import MappingNode, ScalarNode

from beyin.baglam import frontmatter
from beyin.db import Veritabani
from beyin.harness.codex import ust_baslik
from beyin.http import Hata
from beyin.kaynak.depo import ayir, oku
from beyin.bildirim.olaylar import kuyruga_al
from beyin.projeler import atomik_yaz
from beyin.vault import Vault

KIMLIK = re.compile(r"[a-f0-9]{40}|[a-f0-9]{64}")


def _yeni_yollar(vault: Vault, commit: str) -> set[str]:
    yeni = vault._git(
        vault.dizin, "diff-tree", "--root", "--no-commit-id", "--no-renames",
        "--diff-filter=A", "--name-only", "-r", "-z", commit,
    ).stdout.decode(errors="replace").split("\0")
    return set(yeni) - {""}


def kart_verisi(vault: Vault, commit: str) -> dict:
    ozet = vault.degisiklik_ozeti(commit)
    yeni_yollar = _yeni_yollar(vault, commit)
    for dosya in ozet["dosyalar"]:
        yol = dosya["yol"]
        dosya["yeni"] = yol in yeni_yollar
        dosya["yeni_sayfa"] = dosya["yeni"] and yol.endswith(".md")
        if yol.endswith(".md"):
            try:
                dosya["baslik"] = ust_baslik(vault.yol(yol))
            except Hata:
                dosya["baslik"] = None
    return dict(ozet, durum="bekliyor")


def _durum_dugumu(metin: str):
    eslesme = frontmatter(metin)
    if eslesme is None:
        return None
    try:
        belge = yaml.compose(eslesme[1], Loader=yaml.SafeLoader)
    except (yaml.YAMLError, RecursionError):
        return None
    if not isinstance(belge, MappingNode):
        return None
    alanlar = [
        (anahtar, deger) for anahtar, deger in belge.value
        if isinstance(anahtar, ScalarNode) and anahtar.value == "durum"
    ]
    if len(alanlar) == 1:
        anahtar, deger = alanlar[0]
        if (
            isinstance(deger, ScalarNode) and deger.tag == "tag:yaml.org,2002:str"
            and anahtar.end_mark.index < deger.start_mark.index
            and sum(d is deger for _, d in belge.value) == 1
        ):
            return deger, eslesme.start(1)
    return None


def _taslagi_onayla(metin: str) -> str:
    alan = _durum_dugumu(metin)
    if alan is None or alan[0].value.strip() != "taslak":
        return metin
    dugum, bas = alan
    ilk = bas + dugum.start_mark.index
    son = bas + dugum.end_mark.index
    if dugum.style in ("'", '"') and metin[ilk] == dugum.style:
        yeni = dugum.style + "onayli" + dugum.style
    elif dugum.style in ("|", ">"):
        yeni = "onayli" + ("\r\n" if metin[:son].endswith("\r\n") else "\n")
    else:
        yeni = "onayli"
    return metin[:ilk] + yeni + metin[son:]


def _sayfalari_onayla(vault: Vault, commit: str) -> str | None:
    eski_metinler = {}
    yeni_metinler = {}
    for yol in sorted(_yeni_yollar(vault, commit)):
        if not yol.startswith("wiki/") or not yol.endswith(".md"):
            continue
        agac = vault._git(vault.dizin, "ls-tree", commit, "--", yol).stdout
        if not agac.startswith((b"100644 blob ", b"100755 blob ")):
            continue
        kaydedilen = vault._git(vault.dizin, "cat-file", "blob", f"{commit}:{yol}").stdout
        try:
            ilk_metin = kaydedilen.decode("utf-8")
        except UnicodeError:
            continue
        if _taslagi_onayla(ilk_metin) == ilk_metin:
            continue
        try:
            hedef = vault.yol(yol)
        except Hata:
            continue
        if not hedef.is_file():
            continue
        # Sonra silinip yeniden oluşturulmuş bir sayfa başka bir karta aittir.
        silindi = vault._git(
            vault.dizin, "log", "-1", "--format=%H", "--diff-filter=D", f"{commit}..HEAD", "--", yol,
        ).stdout
        if silindi:
            continue
        try:
            metin = hedef.read_bytes().decode("utf-8")
        except UnicodeError:
            continue
        yeni = _taslagi_onayla(metin)
        if yeni != metin:
            eski_metinler[yol] = metin
            yeni_metinler[yol] = yeni
    if not yeni_metinler:
        return None

    yazilan = []
    try:
        for yol, metin in yeni_metinler.items():
            atomik_yaz(vault.yol(yol), metin, vault.dizin / ".git")
            yazilan.append(yol)
        return vault._commit(_onay_mesaji(commit), "sistem", tuple(yazilan))
    except Exception:
        for yol in yazilan:
            atomik_yaz(vault.yol(yol), eski_metinler[yol], vault.dizin / ".git")
        if yazilan:
            vault._git(vault.dizin, "reset", "HEAD", "--", *yazilan)
        raise


def _onay_mesaji(commit: str) -> str:
    return f"Wiki sayfaları onaylandı [{commit}]"


def _onceki_karar(vault: Vault, commit: str) -> tuple[str, str] | None:
    onay = _onay_mesaji(commit)
    geri_alma = f"This reverts commit {commit}."
    kayit = vault._git(
        vault.dizin, "log", "-1", "--format=%H%x00%s", "--fixed-strings",
        "--author=sistem@ikinci-beyin.local", f"--grep={onay}", f"--grep={geri_alma}",
        f"{commit}..HEAD",
    ).stdout.decode().strip()
    if kayit:
        kimlik, _, baslik = kayit.partition("\0")
        return ("onaylandi" if baslik == onay else "geri_alindi", kimlik)
    return None


def yalnizca_takvim(kart: dict) -> bool:
    """Takvim dosyalarındaki değişikliklerin onayı takvimin kendi öneri akışındadır."""
    dosyalar = kart.get("dosyalar") or []
    return bool(dosyalar) and all(d["yol"].startswith("takvim/") for d in dosyalar)


def kart_kaydet(
    db: Connection, commit: str, mesaj_id: int | None, zaman: int, *,
    kaynak: str | None = None, is_id: int | None = None, durum: str = "bekliyor",
) -> None:
    db.execute(
        """INSERT INTO degisiklik_karti ("commit", durum, mesaj_id, olusturuldu, kaynak, is_id)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (commit, durum, mesaj_id, zaman, kaynak, is_id),
    )
    if durum == "bekliyor":
        kuyruga_al(db, "degisiklik", "/degisiklikler", zaman)


class Kartlar:
    def __init__(self, vt: Veritabani, vault: Vault):
        self.vt = vt
        self.vault = vault

    def listele(self, durum: str):
        with self.vt.baglan() as db:
            kayitlar = db.execute(
                """SELECT k.*, json_extract(a.kunye, '$.baslik') AS kaynak_basligi,
                          s.id AS sohbet_id, s.ad AS sohbet_adi, s.proje_id AS proje_id,
                          i.tur AS is_turu
                   FROM degisiklik_karti k LEFT JOIN kaynak a ON a.citekey = k.kaynak
                   LEFT JOIN mesaj m ON m.id = k.mesaj_id LEFT JOIN sohbet s ON s.id = m.sohbet_id
                   LEFT JOIN is_kuyrugu i ON i.id = k.is_id
                   WHERE k.durum = ? ORDER BY k.olusturuldu DESC, k."commit" """,
                (durum,),
            ).fetchall()
        sonuc = []
        for kayit in kayitlar:
            kart = dict(kayit)
            baslik = kart.pop("kaynak_basligi")
            kart.update(kart_verisi(self.vault, kayit["commit"]), durum=kayit["durum"])
            if citekey := kayit["kaynak"]:
                try:
                    ust, _ = ayir(oku(self.vault.yol(f"kaynaklar/{citekey}/kaynak.md")))
                    baslik = ust.get("baslik") or baslik
                except (OSError, Hata, ValueError, yaml.YAMLError, RecursionError):
                    pass
                kart["kaynak"] = {"citekey": citekey, "baslik": baslik}
            sonuc.append(kart)
        return {"adet": len(sonuc), "degisiklikler": sonuc}

    def isle(self, commit: str, durum: str, *, bekle: bool = True) -> dict:
        """Kartı onaylar ya da geri alır. bekle=False iken kasa meşgulse BlockingIOError yükseltir."""
        if not KIMLIK.fullmatch(commit):
            raise Hata(400, "gecersiz_degisiklik", "Değişiklik kimliği geçersiz.")
        vault = self.vault
        with vault.kilit(bekle=bekle), self.vt.baglan(yaz=True) as db:
            kayit = db.execute("""
                SELECT k.*, m.ek_veriler FROM degisiklik_karti k LEFT JOIN mesaj m ON m.id = k.mesaj_id
                WHERE k."commit" = ?
            """, (commit,)).fetchone()
            if kayit is None:
                raise Hata(404, "degisiklik_bulunamadi", "Değişiklik bulunamadı.")
            sonuc = {"commit": commit, "durum": durum, "islem_commit": kayit["islem_commit"]}
            if kayit["durum"] == durum:
                return sonuc
            if kayit["durum"] != "bekliyor":
                raise Hata(409, "degisiklik_islenmis", "Bu değişiklik için karar zaten verildi.")
            vault._hazirlik_kontrolu()
            onceki = _onceki_karar(vault, commit)
            if onceki is not None:
                uygulanan_durum, islem_commit = onceki
            elif durum == "geri_alindi":
                uygulanan_durum, islem_commit = durum, vault._geri_al(commit)
            else:
                if vault._git(vault.dizin, "status", "--porcelain").stdout:
                    raise Hata(409, "vault_degismis", "Önce bekleyen dosya değişikliklerini kaydedin.")
                uygulanan_durum, islem_commit = durum, _sayfalari_onayla(vault, commit)
            if kayit["mesaj_id"] is not None:
                ek = json.loads(kayit["ek_veriler"])
                ek["degisiklik"]["durum"] = uygulanan_durum
                db.execute("UPDATE mesaj SET ek_veriler = ? WHERE id = ?",
                           (json.dumps(ek, ensure_ascii=False), kayit["mesaj_id"]))
            db.execute('UPDATE degisiklik_karti SET durum = ?, islem_commit = ? WHERE "commit" = ?',
                       (uygulanan_durum, islem_commit, commit))
        if uygulanan_durum != durum:
            raise Hata(409, "degisiklik_islenmis", "Bu değişiklik için karar zaten verildi.")
        return dict(sonuc, islem_commit=islem_commit)
