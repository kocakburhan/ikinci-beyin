CREATE TABLE proje (
    id TEXT PRIMARY KEY NOT NULL,
    ad TEXT NOT NULL,
    tur TEXT NOT NULL CHECK (tur IN ('ders', 'arastirma', 'yazim', 'icerik', 'genel')),
    arsivli INTEGER NOT NULL DEFAULT 0 CHECK (arsivli IN (0, 1)),
    olusturuldu INTEGER NOT NULL,
    guncellendi INTEGER NOT NULL
);

CREATE TABLE proje_vault_islemi (
    proje_id TEXT PRIMARY KEY NOT NULL REFERENCES proje(id),
    islem TEXT NOT NULL CHECK (islem IN ('olustur', 'adlandir')),
    onceki_kart TEXT,
    kart TEXT NOT NULL,
    ad TEXT NOT NULL,
    arsivli INTEGER NOT NULL CHECK (arsivli IN (0, 1)),
    zaman INTEGER NOT NULL
);

CREATE TABLE sohbet (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proje_id TEXT NOT NULL REFERENCES proje(id),
    ad TEXT NOT NULL,
    harness TEXT NOT NULL CHECK (harness IN ('codex', 'claude', 'opencode')),
    harness_thread_id TEXT,
    son_etkinlik INTEGER NOT NULL
);
CREATE INDEX sohbet_proje ON sohbet(proje_id, son_etkinlik DESC, id DESC);

CREATE TABLE mesaj (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sohbet_id INTEGER NOT NULL REFERENCES sohbet(id),
    rol TEXT NOT NULL CHECK (rol IN ('kullanici', 'asistan', 'sistem')),
    icerik TEXT NOT NULL,
    ek_veriler TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(ek_veriler)),
    zaman INTEGER NOT NULL
);
CREATE INDEX mesaj_sohbet ON mesaj(sohbet_id, id DESC);

CREATE TRIGGER mesaj_son_etkinlik AFTER INSERT ON mesaj BEGIN
    UPDATE sohbet SET son_etkinlik = max(son_etkinlik, NEW.zaman) WHERE id = NEW.sohbet_id;
END;
