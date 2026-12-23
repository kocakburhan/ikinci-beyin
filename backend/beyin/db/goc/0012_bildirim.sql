CREATE TABLE bildirim_tercih (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    degisiklik INTEGER NOT NULL DEFAULT 1 CHECK (degisiklik IN (0, 1)),
    kaynak INTEGER NOT NULL DEFAULT 1 CHECK (kaynak IN (0, 1)),
    tekrar INTEGER NOT NULL DEFAULT 0 CHECK (tekrar IN (0, 1)),
    sinav INTEGER NOT NULL DEFAULT 1 CHECK (sinav IN (0, 1)),
    tekrar_saati TEXT NOT NULL DEFAULT '19:00',
    son_tekrar_gunu TEXT
);
INSERT INTO bildirim_tercih (id) VALUES (1);

CREATE TABLE bildirim_abonelik (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cihaz_id INTEGER NOT NULL UNIQUE REFERENCES oturum(cihaz_id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    bitis INTEGER
);

CREATE TABLE bildirim_gonderim (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    abonelik_id INTEGER NOT NULL REFERENCES bildirim_abonelik(id) ON DELETE CASCADE,
    tur TEXT NOT NULL CHECK (tur IN ('degisiklik', 'kaynak', 'tekrar', 'sinav')),
    hedef TEXT NOT NULL,
    deneme INTEGER NOT NULL DEFAULT 0,
    sonraki_deneme INTEGER NOT NULL,
    bitis INTEGER NOT NULL
);
CREATE INDEX bildirim_gonderim_sira ON bildirim_gonderim(sonraki_deneme);
CREATE INDEX bildirim_gonderim_abonelik ON bildirim_gonderim(abonelik_id);

CREATE TABLE bildirim_kaynak_olayi (
    is_id INTEGER PRIMARY KEY REFERENCES is_kuyrugu(id) ON DELETE CASCADE
);
