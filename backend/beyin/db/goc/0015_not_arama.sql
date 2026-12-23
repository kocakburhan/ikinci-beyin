CREATE TABLE not_arama (
    yol TEXT PRIMARY KEY NOT NULL,
    baslik TEXT NOT NULL,
    proje_id TEXT,
    proje_koku TEXT
);

-- Önceki dizin wiki ile sınırlıydı. Bir kere tüm kapsamı yeniden tara.
UPDATE wiki_indeks SET git_bas = NULL;
