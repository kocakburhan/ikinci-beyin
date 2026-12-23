CREATE TABLE wiki_onbellek_bas (
    tek INTEGER PRIMARY KEY CHECK (tek = 1),
    git_bas TEXT
);
INSERT INTO wiki_onbellek_bas (tek) VALUES (1);

CREATE TABLE wiki_sayfa (
    yol TEXT PRIMARY KEY NOT NULL,
    id TEXT NOT NULL UNIQUE,
    tip TEXT NOT NULL,
    baslik TEXT NOT NULL,
    frontmatter TEXT NOT NULL,
    sira TEXT NOT NULL,
    harf TEXT NOT NULL,
    arama TEXT NOT NULL,
    esanlamlar TEXT NOT NULL,
    durum TEXT,
    guncellendi TEXT,
    ozet TEXT NOT NULL,
    baglantilar TEXT NOT NULL,
    citekeyler TEXT NOT NULL,
    zaman TEXT,
    baslangic_sayi REAL,
    bitis_sayi REAL
);
CREATE INDEX wiki_sayfa_sira ON wiki_sayfa(sira, id);
CREATE INDEX wiki_sayfa_zaman ON wiki_sayfa(baslangic_sayi, bitis_sayi)
    WHERE zaman IS NOT NULL;
