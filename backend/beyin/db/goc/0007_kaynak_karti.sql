CREATE TABLE degisiklik_karti_yeni (
    "commit" TEXT PRIMARY KEY NOT NULL,
    durum TEXT NOT NULL CHECK (durum IN ('bekliyor', 'onaylandi', 'geri_alindi')),
    mesaj_id INTEGER REFERENCES mesaj(id),
    olusturuldu INTEGER NOT NULL,
    islem_commit TEXT,
    kaynak TEXT REFERENCES kaynak(citekey),
    is_id INTEGER UNIQUE REFERENCES is_kuyrugu(id),
    CHECK (
        (mesaj_id IS NOT NULL AND kaynak IS NULL AND is_id IS NULL)
        OR (mesaj_id IS NULL AND kaynak IS NOT NULL AND is_id IS NOT NULL)
    )
);
INSERT INTO degisiklik_karti_yeni ("commit", durum, mesaj_id, olusturuldu, islem_commit)
    SELECT "commit", durum, mesaj_id, olusturuldu, islem_commit FROM degisiklik_karti;
DROP TABLE degisiklik_karti;
ALTER TABLE degisiklik_karti_yeni RENAME TO degisiklik_karti;
CREATE INDEX degisiklik_karti_durum ON degisiklik_karti(durum, olusturuldu DESC);
