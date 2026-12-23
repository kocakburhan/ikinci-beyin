CREATE TABLE sohbet_gorseli (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sohbet_id INTEGER NOT NULL REFERENCES sohbet(id),
    mesaj_id INTEGER REFERENCES mesaj(id),
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
    bicim TEXT NOT NULL CHECK (bicim IN ('png', 'jpeg', 'tiff', 'webp')),
    ad TEXT NOT NULL,
    boyut INTEGER NOT NULL,
    kutuphane TEXT CHECK (kutuphane IN ('eklendi', 'hayir')),
    alim_id INTEGER REFERENCES kaynak_alim(id),
    olusturuldu INTEGER NOT NULL
);
CREATE INDEX sohbet_gorseli_sohbet ON sohbet_gorseli(sohbet_id, id);
CREATE INDEX sohbet_gorseli_mesaj ON sohbet_gorseli(mesaj_id);
CREATE INDEX sohbet_gorseli_ozet ON sohbet_gorseli(sha256);
