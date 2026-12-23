CREATE TABLE kaynak_dosya (
    sha256 TEXT PRIMARY KEY NOT NULL CHECK (length(sha256) = 64),
    bicim TEXT NOT NULL,
    boyut INTEGER NOT NULL CHECK (boyut > 0)
);

CREATE TABLE kaynak (
    citekey TEXT PRIMARY KEY NOT NULL,
    alim_id INTEGER REFERENCES kaynak_alim(id),
    sha256 TEXT REFERENCES kaynak_dosya(sha256),
    tur TEXT NOT NULL,
    durum TEXT NOT NULL CHECK (durum IN ('kaydet', 'indeksle', 'hazir')),
    kunye TEXT NOT NULL CHECK (json_valid(kunye)),
    is_id INTEGER REFERENCES is_kuyrugu(id)
);

CREATE TABLE kaynak_alim (
    id INTEGER PRIMARY KEY,
    sha256 TEXT UNIQUE REFERENCES kaynak_dosya(sha256),
    url TEXT UNIQUE,
    metin TEXT,
    ad TEXT NOT NULL,
    citekey TEXT REFERENCES kaynak(citekey),
    durum TEXT NOT NULL CHECK (durum IN ('donustur', 'kunye', 'kaydet', 'indeksle', 'hazir', 'hata')),
    is_id INTEGER REFERENCES is_kuyrugu(id),
    hata TEXT,
    CHECK ((sha256 IS NOT NULL) + (url IS NOT NULL) + (metin IS NOT NULL) = 1)
);

CREATE TABLE gelen_kutusu (
    id TEXT PRIMARY KEY NOT NULL,
    sha256 TEXT REFERENCES kaynak_dosya(sha256),
    ad TEXT,
    url TEXT,
    metin TEXT,
    proje_id TEXT REFERENCES proje(id),
    yakalandi TEXT NOT NULL,
    alim_id INTEGER REFERENCES kaynak_alim(id),
    is_id INTEGER REFERENCES is_kuyrugu(id)
);

CREATE TABLE kaynak_alim_proje (
    alim_id INTEGER NOT NULL REFERENCES kaynak_alim(id),
    proje_id TEXT NOT NULL REFERENCES proje(id),
    PRIMARY KEY (alim_id, proje_id)
);

CREATE VIRTUAL TABLE kaynak_fts USING fts5(
    yol UNINDEXED, tur UNINDEXED, citekey UNINDEXED, sayfa UNINDEXED,
    alanlar UNINDEXED, ozgun UNINDEXED, bicim,
    tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE wiki_indeks (
    tek INTEGER PRIMARY KEY CHECK (tek = 1),
    git_bas TEXT,
    is_id INTEGER REFERENCES is_kuyrugu(id)
);
INSERT INTO wiki_indeks (tek) VALUES (1);
