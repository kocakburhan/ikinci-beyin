CREATE TABLE sinav_oturumu (
    proje_id TEXT NOT NULL REFERENCES proje(id),
    dosya TEXT NOT NULL,
    baslangic INTEGER NOT NULL,
    PRIMARY KEY (proje_id, dosya)
);

CREATE TABLE sinav_taslak (
    proje_id TEXT NOT NULL REFERENCES proje(id),
    dosya TEXT NOT NULL,
    no INTEGER NOT NULL CHECK (no > 0),
    metin TEXT NOT NULL,
    kaydedildi INTEGER NOT NULL,
    PRIMARY KEY (proje_id, dosya, no)
);

CREATE TABLE sinav_isi (
    is_id INTEGER PRIMARY KEY REFERENCES is_kuyrugu(id),
    proje_id TEXT NOT NULL REFERENCES proje(id),
    dosya TEXT
);
CREATE INDEX sinav_isi_proje ON sinav_isi(proje_id, dosya, is_id);

CREATE TABLE sinav_zayif_konu (
    proje_id TEXT NOT NULL,
    dosya TEXT NOT NULL,
    konu TEXT NOT NULL,
    tarih TEXT NOT NULL,
    oran REAL NOT NULL CHECK (oran BETWEEN 0 AND 1),
    PRIMARY KEY (proje_id, dosya, konu)
);

CREATE TABLE sinav_zayif_konu_bas (
    tek INTEGER PRIMARY KEY CHECK (tek = 1),
    git_bas TEXT NOT NULL
);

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
        OR (mesaj_id IS NULL AND is_id IS NOT NULL)
    )
);
INSERT INTO degisiklik_karti_yeni ("commit", durum, mesaj_id, olusturuldu, islem_commit, kaynak, is_id)
    SELECT "commit", durum, mesaj_id, olusturuldu, islem_commit, kaynak, is_id FROM degisiklik_karti;
DROP TABLE degisiklik_karti;
ALTER TABLE degisiklik_karti_yeni RENAME TO degisiklik_karti;
CREATE INDEX degisiklik_karti_durum ON degisiklik_karti(durum, olusturuldu DESC);
