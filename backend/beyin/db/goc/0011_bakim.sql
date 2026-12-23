CREATE TABLE zamanlama (
    id TEXT PRIMARY KEY NOT NULL,
    is_turu TEXT NOT NULL,
    yuk TEXT NOT NULL CHECK (json_valid(yuk)),
    gun INTEGER NOT NULL CHECK (gun BETWEEN 0 AND 6),
    saat INTEGER NOT NULL CHECK (saat BETWEEN 0 AND 23),
    dakika INTEGER NOT NULL CHECK (dakika BETWEEN 0 AND 59),
    sonraki INTEGER NOT NULL
);

CREATE TABLE zamanlama_calistirma (
    zamanlama_id TEXT NOT NULL REFERENCES zamanlama(id),
    planlanan INTEGER NOT NULL,
    is_id INTEGER NOT NULL UNIQUE REFERENCES is_kuyrugu(id),
    PRIMARY KEY (zamanlama_id, planlanan)
);

CREATE UNIQUE INDEX is_kuyrugu_tek_wiki_bakim ON is_kuyrugu(tur)
    WHERE tur = 'ajan_wiki_bakim' AND durum IN ('bekliyor', 'calisiyor');

CREATE TABLE wiki_bakim_raporu (
    is_id INTEGER PRIMARY KEY REFERENCES is_kuyrugu(id),
    tarandi INTEGER NOT NULL,
    sayfa_sayisi INTEGER NOT NULL CHECK (sayfa_sayisi >= 0),
    bulgular TEXT NOT NULL CHECK (json_valid(bulgular)),
    ajan_raporu TEXT,
    degisiklik_commit TEXT REFERENCES degisiklik_karti("commit")
);
