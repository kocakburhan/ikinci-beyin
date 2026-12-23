ALTER TABLE sohbet ADD COLUMN thread_harness TEXT
    CHECK (thread_harness IN ('codex', 'claude', 'opencode'));
UPDATE sohbet SET thread_harness = harness WHERE harness_thread_id IS NOT NULL;

CREATE TABLE sohbet_turu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sohbet_id INTEGER NOT NULL REFERENCES sohbet(id),
    kullanici_mesaj_id INTEGER NOT NULL UNIQUE REFERENCES mesaj(id),
    asistan_mesaj_id INTEGER UNIQUE REFERENCES mesaj(id),
    durum TEXT NOT NULL CHECK (durum IN ('sirada', 'suruyor', 'tamamlandi', 'kesildi', 'hata')),
    olusturuldu INTEGER NOT NULL,
    baslangic INTEGER,
    bitis INTEGER,
    hata TEXT
);
CREATE UNIQUE INDEX sohbet_aktif_tur ON sohbet_turu(sohbet_id)
    WHERE durum IN ('sirada', 'suruyor');
CREATE INDEX sohbet_son_tur ON sohbet_turu(sohbet_id, id DESC);

CREATE TABLE degisiklik_karti (
    "commit" TEXT PRIMARY KEY NOT NULL,
    durum TEXT NOT NULL CHECK (durum IN ('bekliyor', 'onaylandi', 'geri_alindi')),
    mesaj_id INTEGER NOT NULL REFERENCES mesaj(id),
    olusturuldu INTEGER NOT NULL,
    islem_commit TEXT
);
CREATE INDEX degisiklik_karti_durum ON degisiklik_karti(durum, olusturuldu DESC);
