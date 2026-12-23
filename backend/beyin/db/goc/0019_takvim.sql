CREATE TABLE calisma_oturumu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    baslangic INTEGER NOT NULL,
    bitis INTEGER CHECK (bitis >= baslangic),
    gorev_id TEXT,
    proje_id TEXT,
    "not" TEXT
);
CREATE UNIQUE INDEX calisma_tek_aktif ON calisma_oturumu((1)) WHERE bitis IS NULL;
CREATE INDEX calisma_gorev ON calisma_oturumu(gorev_id);
CREATE INDEX calisma_baslangic ON calisma_oturumu(baslangic);

CREATE TABLE takvim_ayari (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    gunluk_sinir_dk INTEGER NOT NULL DEFAULT 360 CHECK (gunluk_sinir_dk BETWEEN 1 AND 1440),
    sabah_ozeti INTEGER NOT NULL DEFAULT 1 CHECK (sabah_ozeti IN (0, 1)),
    sabah_saati TEXT NOT NULL DEFAULT '08:30',
    aksam_notu INTEGER NOT NULL DEFAULT 1 CHECK (aksam_notu IN (0, 1)),
    aksam_saati TEXT NOT NULL DEFAULT '21:00',
    etkinlik_hatirlat_dk INTEGER DEFAULT 15 CHECK (etkinlik_hatirlat_dk IN (5, 10, 15, 30, 60)),
    sessiz_baslangic TEXT NOT NULL DEFAULT '23:00',
    sessiz_bitis TEXT NOT NULL DEFAULT '08:00',
    haftalik_davet INTEGER NOT NULL DEFAULT 1 CHECK (haftalik_davet IN (0, 1)),
    haftalik_davet_saati TEXT NOT NULL DEFAULT '19:00',
    aylik_davet INTEGER NOT NULL DEFAULT 1 CHECK (aylik_davet IN (0, 1)),
    sinav_daveti INTEGER NOT NULL DEFAULT 1 CHECK (sinav_daveti IN (0, 1))
);
INSERT INTO takvim_ayari (id) VALUES (1);

CREATE TABLE takvim_bildirimi (
    anahtar TEXT PRIMARY KEY
);
CREATE TABLE takvim_daveti (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tur TEXT NOT NULL CHECK (tur IN ('haftalik', 'aylik', 'sinav')),
    baslik TEXT NOT NULL,
    metin TEXT NOT NULL,
    hedef_mesaj TEXT NOT NULL,
    olusturuldu INTEGER NOT NULL,
    kapandi INTEGER
);

ALTER TABLE sohbet ADD COLUMN ozel TEXT CHECK (ozel IS NULL OR (ozel IN ('takvim') AND proje_id IS NULL));
CREATE UNIQUE INDEX sohbet_ozel ON sohbet(ozel) WHERE ozel IS NOT NULL;

ALTER TABLE bildirim_tercih ADD COLUMN takvim INTEGER NOT NULL DEFAULT 1 CHECK (takvim IN (0, 1));
CREATE TABLE bildirim_gonderim_yeni (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    abonelik_id INTEGER NOT NULL REFERENCES bildirim_abonelik(id) ON DELETE CASCADE,
    tur TEXT NOT NULL CHECK (tur IN ('degisiklik', 'kaynak', 'tekrar', 'sinav', 'takvim')),
    hedef TEXT NOT NULL,
    deneme INTEGER NOT NULL DEFAULT 0,
    sonraki_deneme INTEGER NOT NULL,
    bitis INTEGER NOT NULL,
    metin TEXT
);
INSERT INTO bildirim_gonderim_yeni (id, abonelik_id, tur, hedef, deneme, sonraki_deneme, bitis)
SELECT id, abonelik_id, tur, hedef, deneme, sonraki_deneme, bitis FROM bildirim_gonderim;
UPDATE sqlite_sequence SET seq = MAX(seq, COALESCE(
    (SELECT seq FROM sqlite_sequence WHERE name = 'bildirim_gonderim'), 0
)) WHERE name = 'bildirim_gonderim_yeni';
INSERT INTO sqlite_sequence (name, seq)
SELECT 'bildirim_gonderim_yeni', seq FROM sqlite_sequence WHERE name = 'bildirim_gonderim'
AND NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'bildirim_gonderim_yeni');
DROP TABLE bildirim_gonderim;
ALTER TABLE bildirim_gonderim_yeni RENAME TO bildirim_gonderim;
CREATE INDEX bildirim_gonderim_sira ON bildirim_gonderim(sonraki_deneme);
CREATE INDEX bildirim_gonderim_abonelik ON bildirim_gonderim(abonelik_id);
