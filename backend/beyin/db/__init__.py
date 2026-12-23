import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from time import monotonic, sleep

KILIT_BEKLEME_SURESI = 15


class Veritabani:
    def __init__(self, yol: Path):
        self.yol = yol

    @contextmanager
    def baglan(self, *, yaz: bool = False) -> Iterator[sqlite3.Connection]:
        db = sqlite3.connect(self.yol, timeout=KILIT_BEKLEME_SURESI, isolation_level=None)
        try:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            if yaz:
                db.execute("BEGIN IMMEDIATE")
            with db:
                yield db
        finally:
            db.close()

    def _wal_ac(self) -> None:
        son = monotonic() + KILIT_BEKLEME_SURESI
        while True:
            try:
                with self.baglan() as db:
                    mod = db.execute("PRAGMA journal_mode = WAL").fetchone()[0]
                    if mod != "wal":
                        raise RuntimeError("Veritabanı WAL moduna alınamadı.")
                return
            except sqlite3.OperationalError as hata:
                # İlk açılışta başka bir süreç modu değiştiriyorsa PRAGMA hemen BUSY dönebilir.
                if hata.sqlite_errorcode != sqlite3.SQLITE_BUSY or monotonic() >= son:
                    raise
                sleep(0.05)

    def gocleri_uygula(self) -> None:
        self.yol.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        self._wal_ac()
        with self.baglan() as db:
            # Tablo yeniden kurulumunda gelen yabancı anahtarlar yerinde kalır.
            # Bu ayar yalnızca göç bağlantısında geçerlidir.
            db.execute("PRAGMA foreign_keys = OFF")
            db.execute("BEGIN IMMEDIATE")
            db.execute("""
                CREATE TABLE IF NOT EXISTS schema_version (
                    surum INTEGER PRIMARY KEY,
                    uygulandi INTEGER NOT NULL DEFAULT (unixepoch())
                )
            """)
            mevcut = [satir["surum"] for satir in db.execute(
                "SELECT surum FROM schema_version ORDER BY surum"
            )]
            dosyalar = sorted(Path(__file__).with_name("goc").glob("[0-9][0-9][0-9][0-9]_*.sql"))
            surumler = [int(dosya.name[:4]) for dosya in dosyalar]
            if surumler != list(range(1, len(dosyalar) + 1)) or mevcut != surumler[:len(mevcut)]:
                raise RuntimeError("Veritabanı göç sırası geçersiz.")
            for surum, dosya in zip(surumler[len(mevcut):], dosyalar[len(mevcut):]):
                # executescript, açık işlemi kapatabileceğinden ifadeleri tek tek yürüt.
                ifade = ""
                for karakter in dosya.read_text(encoding="utf-8"):
                    ifade += karakter
                    if karakter == ";" and sqlite3.complete_statement(ifade):
                        db.execute(ifade)
                        ifade = ""
                if ifade.strip():
                    raise RuntimeError(f"Göç dosyası tamamlanmamış: {dosya.name}")
                db.execute("INSERT INTO schema_version (surum) VALUES (?)", (surum,))
            if len(mevcut) < len(surumler) and db.execute("PRAGMA foreign_key_check").fetchone():
                raise RuntimeError("Veritabanı göçünde yabancı anahtar ihlali bulundu.")
