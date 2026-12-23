import html
import json
import logging
import re
from collections import deque
from hashlib import sha256
from itertools import chain, islice, pairwise
from pathlib import PurePosixPath

import yaml

from beyin.arama import anlam
from beyin.arama.normallestir import arama_bicimi, fts_sorgusu
from beyin.atlas.indeks import guncelle as atlas_guncelle
from beyin.gunluk import kaydet
from beyin.http import Hata
from beyin.projeler import GORUNUR_PROJE, KOKLER
from beyin.takvim.bicim import ayristir as takvim_ayristir
from beyin.takvim.depo import ARSIV as TAKVIM_ARSIVI
from beyin.wiki.metin import dizin_metin
from beyin.wiki.onbellek import guncelle as wiki_onbellegi_guncelle

from .depo import ayir, is_ekle, json_yaz, oku
from .donustur import ISARET, METIN_SINIRI, bolumler

KELIME = re.compile(r"[\w’‘'ʿʾʻʼ\u0300-\u036f]+")
SORGU = re.compile(r'"([^"]+)"(\*)?')
NOT_BASLIGI = re.compile(r"^ {0,3}#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$", re.MULTILINE)
PROJE_KOKLERI = {tur: kok for tur, (kok, _) in KOKLER.items()}
NOT_KOKLERI = frozenset(PROJE_KOKLERI.values()) | {"gunluk", "gelen-kutusu"}
NOT_HARIC_DIZINLER = {"profil", "arsiv", "site"}
DIZIN_KOKLERI = ("wiki", "atlas", "takvim/arsiv", *sorted(NOT_KOKLERI))
ANLAM_ISI = "anlam_indeksle"
# Küçük grup: model kilidi arama sorgularını uzun süre bekletmesin.
GOMME_GRUBU = 16
_EKSIK_PARCA = """
    FROM kaynak_fts f LEFT JOIN kaynak_anlam a ON a.parca_id = f.rowid AND a.model = ?
    WHERE a.parca_id IS NULL
"""
_ARAMA_FILTRESI = """
    (:tur = 'hepsi' OR f.tur = :tur)
    AND (:proje_id IS NULL OR f.tur = 'wiki'
         OR (f.tur = 'not' AND p.id = :proje_id)
         OR (f.tur = 'kaynak' AND EXISTS (SELECT 1 FROM json_each(f.alanlar) WHERE value = :proje_id)))
"""
_NOT_BAGLANTISI = f"""
    LEFT JOIN not_arama n ON f.tur = 'not' AND n.yol = f.yol
    LEFT JOIN ({GORUNUR_PROJE}) p ON p.id = n.proje_id
        AND n.proje_koku = json_extract(:proje_kokleri, '$.' || p.tur)
"""


def _esanlamli_sorgu(db, q, sorgu):
    # Başlık ve eşanlamlar önbellekte aynı normalleştirilmiş ad listesinde tutulur.
    adlar = db.execute("""
        SELECT DISTINCT arama FROM wiki_sayfa, json_each(arama) ad
        WHERE ad.value <> '' AND instr(' ' || ? || ' ', ' ' || ad.value || ' ') > 0
    """, (arama_bicimi(q),))
    esler = {}
    for (arama,) in adlar:
        grup = {ad for ad in json.loads(arama) if ad}
        for ad in grup:
            esler.setdefault(ad, set()).update(grup - {ad})
    if not esler:
        return sorgu

    terimler = SORGU.findall(sorgu)
    genisletilmis = []
    i = 0
    while i < len(terimler):
        ad, onek = terimler[i]
        if onek:
            # Tırnak içindeki öbekleri koru, tırnaksız çok sözcüklü adları birlikte genişlet.
            aday, kume = [], []
            for kelime, yildiz in islice(terimler, i, None):
                if not yildiz:
                    break
                aday.append(kelime)
                if esler.get(" ".join(aday)):
                    kume = aday.copy()
            obek = " ".join(kume)
            secenekler = [f'"{es}"' if " " in es else f'"{es}"*'
                         for es in sorted(esler.get(obek, ()))]
            if secenekler:
                ozgun = " AND ".join(f'"{kelime}"*' for kelime in kume)
                genisletilmis.append(f"(({ozgun}) OR " + " OR ".join(secenekler) + ")")
                i += len(kume)
                continue
        genisletilmis.append(f'"{ad}"{onek}')
        i += 1
    return " AND ".join(genisletilmis)


def _parcalari_sil(db, *, yol=None, tur=None):
    kosul, deger = ("tur", tur) if yol is None else ("yol", yol)
    # FTS5 sanal tablosuna yabancı anahtar bağlanamadığı için iki silme aynı işlemde.
    db.execute(f"""
        DELETE FROM kaynak_anlam WHERE parca_id IN (SELECT rowid FROM kaynak_fts WHERE {kosul} = ?)
    """, (deger,))
    db.execute(f"DELETE FROM kaynak_fts WHERE {kosul} = ?", (deger,))
    if yol is not None:
        db.execute("DELETE FROM not_arama WHERE yol = ?", (yol,))
    elif tur == "not":
        db.execute("DELETE FROM not_arama")


def kaynak_indeksini_sil(db, citekey):
    db.execute("""
        DELETE FROM kaynak_anlam WHERE parca_id IN (SELECT rowid FROM kaynak_fts WHERE citekey = ?)
    """, (citekey,))
    db.execute("DELETE FROM kaynak_fts WHERE citekey = ?", (citekey,))


def proje_indeksini_sil(db, kok):
    for satir in db.execute("SELECT yol FROM not_arama WHERE instr(yol, ?) = 1", (kok + "/",)).fetchall():
        _parcalari_sil(db, yol=satir["yol"])


def _not_parcalari(baslik, govde):
    # Başlığı her parçaya ekle, uzun notlarda gövdenin tamamı aranabilsin.
    kisa_baslik = baslik[:499]
    sinir = anlam.GOMME_METIN_SINIRI - len(kisa_baslik) - 1
    bas = 0
    while bas + sinir < len(govde):
        bitis = govde.rfind("\n", bas + sinir // 2, bas + sinir + 1)
        if bitis == -1:
            bitis = govde.rfind(" ", bas + sinir // 2, bas + sinir + 1)
        if bitis == -1:
            bitis = bas + sinir
        yield None, f"{baslik if not bas else kisa_baslik}\n{govde[bas:bitis]}"
        bas = bitis
    yield None, f"{baslik if not bas else kisa_baslik}\n{govde[bas:]}".rstrip()


def _alinti(metin, sorgu):
    ifadeler = [(obek.split(), bool(onek)) for obek, onek in SORGU.findall(sorgu)]
    if not ifadeler:
        return html.escape(metin[:260]) + ("…" if len(metin) > 260 else "")
    pencere = deque(maxlen=max(len(obek) for obek, _ in ifadeler))
    eslesen = set()
    ilk = None
    for eslesme in KELIME.finditer(metin):
        bas, bit = eslesme.span()
        if ilk is not None and bas > ilk + 300:
            break
        for kelime in arama_bicimi(eslesme[0]).split():
            pencere.append((kelime, bas, bit))
            for ifade, onek in ifadeler:
                if onek and kelime.startswith(ifade[0]):
                    eslesen.add((bas, bit))
                elif not onek and kelime == ifade[-1] and len(pencere) >= len(ifade):
                    parca = list(pencere)[-len(ifade):]
                    if [k[0] for k in parca] == ifade:
                        eslesen.add((parca[0][1], bit))
        if eslesen and ilk is None:
            ilk = min(a for a, _ in eslesen)
    bas = 0 if ilk is None else max(0, ilk - 65)
    bit = min(len(metin), bas + 260)
    cikti = ["…" if bas else ""]
    konum = bas
    for a, b in sorted(eslesen):
        if a >= bit:
            break
        if b <= konum:
            continue
        if a < konum:
            # Örtüşen öbek önceki vurgunun sağındaki kısmı sürdürür.
            a = konum
        cikti.append(html.escape(metin[konum:a]))
        cikti.extend(("<mark>", html.escape(metin[a:min(b, bit)]), "</mark>"))
        konum = min(b, bit)
    cikti.append(html.escape(metin[konum:bit]))
    if bit < len(metin):
        cikti.append("…")
    return "".join(cikti)


class Indeks:
    def __init__(self, vt, vault):
        self.vt, self.vault = vt, vault

    @staticmethod
    def _wiki_mi(yol):
        return yol.startswith("wiki/") and yol.endswith(".md")

    @staticmethod
    def _not_mu(yol):
        if TAKVIM_ARSIVI.fullmatch(yol):
            return True
        parcalar = yol.split("/")
        return (len(parcalar) > 1 and parcalar[0] in NOT_KOKLERI and yol.endswith(".md")
                and not any(p.startswith(".") or p in NOT_HARIC_DIZINLER for p in parcalar[1:-1]))

    @staticmethod
    def sayfalari_yaz(db, citekey, uretim, govde, degisim_ns, *, pdf, pdf_sirasi_biliniyor=False):
        onceki = db.execute("SELECT pdf_govde_ozeti FROM kaynak_metin_indeks WHERE citekey = ?",
                            (citekey,)).fetchone()
        pdf_ozeti = onceki["pdf_govde_ozeti"] if onceki else None
        if pdf_sirasi_biliniyor or (pdf and pdf_ozeti):
            govde_ozeti = sha256(govde.encode("utf-8")).hexdigest()
            if pdf_sirasi_biliniyor:
                pdf_ozeti = govde_ozeti
            pdf_sirasi_biliniyor = govde_ozeti == pdf_ozeti
        db.execute("DELETE FROM kaynak_metin_indeks WHERE citekey = ?", (citekey,))
        db.execute("INSERT INTO kaynak_metin_indeks VALUES (?, ?, ?, ?)",
                   (citekey, uretim, degisim_ns, pdf_ozeti))
        isaretler = pairwise(chain(ISARET.finditer(govde), (None,)))
        for sira, (isaret, sonraki) in enumerate(isaretler, 1):
            tur, bosluk, deger = isaret[1].partition(" ")
            tur, deger = (tur.removesuffix("."), deger) if bosluk else ("zaman", tur)
            pdf_sayfa = None
            if pdf_sirasi_biliniyor:
                pdf_sayfa = sira
            elif pdf and tur == "pdf" and re.fullmatch(r"[0-9]{1,18}", deger):
                pdf_sayfa = int(deger) or None
            bitis = sonraki.start() if sonraki else len(govde)
            db.execute("INSERT INTO kaynak_sayfa VALUES (?, ?, ?, ?, ?, ?)",
                       (citekey, sira, tur, deger, pdf_sayfa, govde[isaret.start():bitis]))

    def indeksle_dosya(self, yol, *, db=None, metin=None, alanlar=None):
        """Vault içindeki wiki sayfasını, notu veya kaynak metnini yeniden indeksle."""
        kaynak = re.fullmatch(r"kaynaklar/([a-z0-9][a-z0-9-]{0,199})/metin\.md", yol)
        not_mu = self._not_mu(yol)
        if not kaynak and not not_mu and not self._wiki_mi(yol):
            raise ValueError("Arama dizinine alınacak dosya türü geçersiz.")
        if db is None:
            with self.vault.kilit(), self.vt.baglan(yaz=True) as baglanti:
                return self.indeksle_dosya(yol, db=baglanti, metin=metin, alanlar=alanlar)

        _parcalari_sil(db, yol=yol)
        if metin is None:
            hedef = self.vault.yol(yol)
            if not hedef.is_file():
                return
            metin = oku(hedef)
        if TAKVIM_ARSIVI.fullmatch(yol):
            tur, citekey, alanlar = "not", None, []
            baslik = f"Takvim arşivi · {PurePosixPath(yol).stem}"
            db.execute("INSERT INTO not_arama VALUES (?, ?, NULL, NULL)", (yol, baslik))
            parcalar = (
                parca for oge in takvim_ayristir("gorev", metin).ogeler.values()
                for parca in _not_parcalari(oge["baslik"], "\n".join(
                    [oge["aciklama"], *(adim["metin"] for adim in oge["adimlar"])]
                ))
            )
        elif kaynak:
            if alanlar is None:
                kart = oku(self.vault.yol(f"kaynaklar/{kaynak[1]}/kaynak.md"))
                alanlar = ayir(kart)[0].get("alanlar", [])
            tur, citekey = "kaynak", kaynak[1]
            parcalar = bolumler(ayir(metin)[1])
        elif not_mu:
            ust, govde = ayir(metin)
            tur, citekey, alanlar = "not", None, []
            baslik = ust.get("baslik")
            if not isinstance(baslik, str) or not baslik.strip():
                eslesme = NOT_BASLIGI.search(dizin_metin(govde))
                baslik = eslesme[1] if eslesme else PurePosixPath(yol).stem
            baslik = baslik.strip()
            yol_parcalari = yol.split("/")
            kok, proje_id = yol_parcalari[:2] if len(yol_parcalari) > 2 else (None, None)
            db.execute("INSERT INTO not_arama VALUES (?, ?, ?, ?)", (yol, baslik, proje_id, kok))
            parcalar = _not_parcalari(baslik, govde)
        else:
            ust, govde = ayir(metin)
            tur, citekey = "wiki", None
            alanlar = []
            parcalar = [(None, "\n".join([str(ust.get("baslik", "")), govde]))]
        alanlar = json_yaz(alanlar if isinstance(alanlar, list) else [])
        db.executemany("INSERT INTO kaynak_fts VALUES (?, ?, ?, ?, ?, ?, ?)", (
            (yol, tur, citekey, isaret, alanlar, ozgun, arama_bicimi(ozgun))
            for isaret, ozgun in parcalar if ozgun
        ))

    def _git_bas(self):
        sonuc = self.vault._git(self.vault.dizin, "rev-parse", "HEAD")
        return sonuc.stdout.decode("ascii").strip()

    def _degisen_yollar(self, onceki, bas):
        git, dizin = self.vault._git, self.vault.dizin
        onceki_var = bool(onceki and git(dizin, "cat-file", "-e", onceki, kontrol=False).returncode == 0)
        if onceki_var:
            yollar = git(dizin, "diff", "--no-renames", "--name-only", "-z",
                         onceki, bas, "--", *DIZIN_KOKLERI).stdout
        else:
            yollar = git(dizin, "ls-tree", "-rz", "--name-only", bas, "--", *DIZIN_KOKLERI).stdout
        yollar = yollar.decode("utf-8", errors="replace").split("\0")
        return onceki_var, [yol for yol in yollar if self._wiki_mi(yol) or self._not_mu(yol)
                            or yol.startswith("atlas/")]

    def wiki_isi_gerekirse_ekle(self):
        bas = self._git_bas()
        with self.vt.baglan() as db:
            if db.execute("SELECT git_bas FROM wiki_indeks").fetchone()[0] == bas:
                return
        with self.vt.baglan(yaz=True) as db:
            satir = db.execute("""
                SELECT w.git_bas, i.durum FROM wiki_indeks w
                LEFT JOIN is_kuyrugu i ON i.id = w.is_id WHERE w.tek = 1
            """).fetchone()
            if satir["git_bas"] == bas or satir["durum"] in {"bekliyor", "calisiyor"}:
                return
            onceki = satir["git_bas"]
            onceki_var, yollar = self._degisen_yollar(onceki, bas)
            if not yollar and (onceki_var or onceki is None):
                db.execute("UPDATE wiki_indeks SET git_bas = ? WHERE tek = 1", (bas,))
            else:
                is_id = is_ekle(db, "wiki_indeksle", {})
                db.execute("UPDATE wiki_indeks SET is_id = ? WHERE tek = 1", (is_id,))

    def wiki_indeksle(self, ilerleme):
        ilerleme(5, "Ansiklopedi ve not değişiklikleri okunuyor")
        with self.vault.kilit():
            bas = self._git_bas()
            with self.vt.baglan() as db:
                onceki = db.execute("SELECT git_bas FROM wiki_indeks").fetchone()[0]
            if bas == onceki:
                atlas_guncelle(self, bas)
                return
            onceki_var, yollar = self._degisen_yollar(onceki, bas)
            if not onceki_var:
                with self.vt.baglan(yaz=True) as db:
                    _parcalari_sil(db, tur="wiki")
                    _parcalari_sil(db, tur="not")
            yollar = [yol for yol in yollar if not yol.startswith("atlas/")]
            for i, yol in enumerate(yollar, 1):
                ilerleme(5 + 85 * i // len(yollar), f"Arama dizini güncelleniyor · {i} / {len(yollar)}")
                metin = self._wiki_blob(bas, yol)
                with self.vt.baglan(yaz=True) as db:
                    if metin is None:
                        _parcalari_sil(db, yol=yol)
                    else:
                        try:
                            self.indeksle_dosya(yol, db=db, metin=metin)
                        except (Hata, ValueError, yaml.YAMLError, RecursionError) as hata:
                            kaydet(logging.WARNING, "vault_indeks_okunamadi", istisna=type(hata).__name__)
            wiki_yollari = [yol for yol in yollar if self._wiki_mi(yol)]
            wiki_onbellegi_guncelle(self, bas, wiki_yollari, onceki if onceki_var else None)
            atlas_guncelle(self, bas)
            with self.vt.baglan(yaz=True) as db:
                db.execute("UPDATE wiki_indeks SET git_bas = ? WHERE tek = 1", (bas,))

    def _wiki_blob(self, bas, yol):
        git = self.vault._git
        dizin = self.vault.dizin
        kayit = git(dizin, "ls-tree", "-z", bas, "--", yol).stdout
        if not kayit.startswith((b"100644 blob ", b"100755 blob ")):
            return None
        nesne = kayit.split(b"\t", 1)[0].rsplit(b" ", 1)[-1].decode("ascii")
        if int(git(dizin, "cat-file", "-s", nesne).stdout) > METIN_SINIRI:
            kaydet(logging.WARNING, "vault_indeks_boyut_siniri")
            return None
        return git(dizin, "cat-file", "blob", nesne).stdout.decode("utf-8", errors="replace")

    def anlam_bekleyen_var(self, gomucu):
        if not gomucu.hazir_mi():
            return False
        with self.vt.baglan() as db:
            return db.execute(f"SELECT EXISTS (SELECT 1 {_EKSIK_PARCA})", (gomucu.ad,)).fetchone()[0] == 1

    def anlam_indeksle(self, gomucu, ilerleme):
        """Eksik vektörlerden bir grup üretir. İş yapıldıysa True döner."""
        with self.vt.baglan(yaz=True) as db:
            db.execute("DELETE FROM kaynak_anlam WHERE model <> ?", (gomucu.ad,))
            parcalar = db.execute(f"""
                SELECT f.rowid, substr(f.ozgun, 1, ?) {_EKSIK_PARCA} ORDER BY f.rowid LIMIT ?
            """, (anlam.GOMME_METIN_SINIRI, gomucu.ad, GOMME_GRUBU)).fetchall()
        if not parcalar:
            return False
        ilerleme(5, "Arama dizini güncelleniyor")
        vektorler = gomucu.gom([anlam.gomulecek_metin(gomucu.ad, ozgun) for _, ozgun in parcalar])
        if vektorler is None:
            return False
        satirlar = [
            (gomucu.ad, anlam.birim_vektor(vektor).astype(anlam.VEKTOR_TURU, copy=False).tobytes(),
             parca_id, anlam.GOMME_METIN_SINIRI, ozgun)
            for (parca_id, ozgun), vektor in zip(parcalar, vektorler, strict=True)
        ]
        ilerleme(90, "Arama dizini kaydediliyor")
        with self.vt.baglan(yaz=True) as db:
            # Çıkarım sırasında parça değişirse yalnızca aynı girdiyi üreten metne vektör yaz.
            db.executemany("""
                INSERT INTO kaynak_anlam (model, vektor, parca_id)
                SELECT ?, ?, rowid FROM kaynak_fts WHERE rowid = ? AND substr(ozgun, 1, ?) = ?
                ON CONFLICT(parca_id) DO UPDATE SET model = excluded.model, vektor = excluded.vektor
            """, satirlar)
        return True

    @staticmethod
    def _sorgu_vektoru(gomucu, q):
        if gomucu is None:
            return None
        try:
            vektorler = gomucu.gom([anlam.gomulecek_metin(gomucu.ad, q.strip(), sorgu=True)])
            return anlam.birim_vektor(vektorler[0]) if vektorler is not None else None
        except Exception as hata:
            kaydet(logging.DEBUG, "anlam_sorgusu_kullanilamiyor", istisna=type(hata).__name__)
            return None

    def ara(self, q, tur, proje_id, *, gomucu=None):
        sorgu = fts_sorgusu(q)
        if not sorgu:
            return []
        vektor = self._sorgu_vektoru(gomucu, q)
        with self.vt.baglan() as db:
            # İki sıralama ve sonuç metinleri aynı veritabanı görünümünden okunur.
            db.execute("PRAGMA query_only = ON")
            db.execute("BEGIN")
            sorgu = _esanlamli_sorgu(db, q, sorgu)
            filtreler = {"tur": tur, "proje_id": proje_id, "proje_kokleri": json_yaz(PROJE_KOKLERI)}
            fts = [rowid for (rowid,) in db.execute(f"""
                SELECT f.rowid FROM kaynak_fts f {_NOT_BAGLANTISI}
                WHERE bicim MATCH :sorgu AND {_ARAMA_FILTRESI}
                ORDER BY rank, f.rowid LIMIT :sinir
            """, {**filtreler, "sorgu": sorgu, "sinir": anlam.SONUC_SINIRI})]
            anlamsal = []
            if vektor is not None:
                benzerler = db.execute(f"""
                    SELECT a.parca_id, a.vektor FROM kaynak_anlam a JOIN kaynak_fts f ON f.rowid = a.parca_id
                    {_NOT_BAGLANTISI}
                    WHERE a.model = :model AND {_ARAMA_FILTRESI} ORDER BY a.parca_id
                """, {**filtreler, "model": gomucu.ad})
                anlamsal = anlam.benzerleri_sirala(benzerler, vektor)
            siralama = anlam.siralari_birlestir(fts, anlamsal)
            if not siralama:
                return []
            satirlar = db.execute(f"""
                SELECT f.rowid, f.tur, f.yol, f.citekey, sayfa, ozgun, n.baslik AS not_baslik, p.id AS proje_id,
                       w.baslik AS wiki_baslik, json_extract(k.kunye, '$.baslik') AS kaynak_baslik
                FROM kaynak_fts f
                {_NOT_BAGLANTISI}
                LEFT JOIN wiki_sayfa w ON f.tur = 'wiki' AND w.yol = f.yol
                LEFT JOIN kaynak k ON k.citekey = f.citekey
                WHERE f.rowid IN (SELECT value FROM json_each(:parcalar))
            """, {**filtreler, "parcalar": json_yaz(siralama)}).fetchall()
        satir_id = {satir["rowid"]: satir for satir in satirlar}
        satirlar = [satir_id[parca_id] for parca_id in siralama]
        fts_id = set(fts)
        basliklar = {}
        sonuclar = []
        for satir in satirlar:
            yol, citekey = satir["yol"], satir["citekey"]
            if satir["tur"] == "not" and yol in basliklar:
                continue
            if yol not in basliklar:
                if satir["tur"] == "not":
                    basliklar[yol] = satir["not_baslik"]
                elif satir["tur"] == "wiki":
                    basliklar[yol] = satir["wiki_baslik"] or PurePosixPath(yol).stem
                else:
                    basliklar[yol] = self._kaynak_basligi(citekey, satir["kaynak_baslik"])
            sonuclar.append({
                "tur": satir["tur"], "yol": yol, "citekey": citekey, "baslik": basliklar[yol],
                "sayfa": satir["sayfa"], "proje_id": satir["proje_id"],
                "alinti": _alinti(satir["ozgun"], sorgu if satir["rowid"] in fts_id else ""),
            })
        return sonuclar

    def _kaynak_basligi(self, citekey, kayitli_baslik):
        try:
            kart, _ = ayir(oku(self.vault.yol(f"kaynaklar/{citekey}/kaynak.md")))
        except (OSError, Hata, ValueError, yaml.YAMLError, RecursionError):
            return kayitli_baslik or citekey
        baslik = kart.get("baslik")
        return baslik if isinstance(baslik, str) and baslik else kayitli_baslik or citekey
