CREATE TABLE kart_zamanlama (
    proje_id TEXT NOT NULL REFERENCES proje(id),
    kart_id TEXT NOT NULL,
    fsrs TEXT NOT NULL CHECK (json_valid(fsrs)),
    vade INTEGER NOT NULL,
    durum TEXT NOT NULL CHECK (durum IN ('yeni', 'ogreniyor', 'tekrar')),
    son_tekrar INTEGER,
    PRIMARY KEY (proje_id, kart_id)
);
CREATE INDEX kart_zamanlama_vade ON kart_zamanlama(vade, proje_id, kart_id);

CREATE TABLE kart_tekrar_gunlugu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proje_id TEXT NOT NULL REFERENCES proje(id),
    kart_id TEXT NOT NULL,
    zaman INTEGER NOT NULL,
    derece INTEGER NOT NULL CHECK (derece IN (1, 2, 3, 4)),
    sure_ms INTEGER CHECK (sure_ms IS NULL OR (sure_ms >= 0 AND sure_ms <= 600000)),
    onceki_fsrs TEXT CHECK (onceki_fsrs IS NULL OR json_valid(onceki_fsrs)),
    yerel_gun TEXT NOT NULL
);
CREATE INDEX kart_tekrar_gunlugu_yerel_gun ON kart_tekrar_gunlugu(yerel_gun)
    WHERE onceki_fsrs IS NULL;
