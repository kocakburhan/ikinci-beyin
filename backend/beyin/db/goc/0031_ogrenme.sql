-- Öğrenme iyileştirmesi (docs/OGRENME-SOZLESMESI.md). Tek göç; işçiler değiştirmez.

-- Okuyucudaki "Kendini test et" cevapları.
CREATE TABLE kendini_test (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    istek_id TEXT NOT NULL UNIQUE CHECK (length(istek_id) BETWEEN 8 AND 64),
    proje_id TEXT REFERENCES proje(id),
    konu_id TEXT NOT NULL,
    soru_ozeti TEXT NOT NULL,
    dogru INTEGER NOT NULL CHECK (dogru IN (0, 1)),
    zaman INTEGER NOT NULL
);
CREATE INDEX kendini_test_konu ON kendini_test(konu_id, zaman);

-- Kart ekranda gösterildi; cevaplanmadan çıkılırsa sonraki girişte arkaya düşer.
CREATE TABLE kart_gosterim (
    proje_id TEXT NOT NULL REFERENCES proje(id),
    kart_id TEXT NOT NULL,
    zaman INTEGER NOT NULL,
    PRIMARY KEY (proje_id, kart_id)
);

-- Aynı bilgiyi başka cümleyle soran çeşitler. Kart metni değişirse (ozet) geçersiz kalır.
CREATE TABLE kart_cesidi (
    proje_id TEXT NOT NULL REFERENCES proje(id),
    kart_id TEXT NOT NULL,
    sira INTEGER NOT NULL CHECK (sira BETWEEN 1 AND 3),
    ozet TEXT NOT NULL,
    soru TEXT NOT NULL,
    olusturuldu INTEGER NOT NULL,
    PRIMARY KEY (proje_id, kart_id, sira)
);

CREATE TABLE okuma_konumu (
    citekey TEXT PRIMARY KEY,
    sayfa TEXT NOT NULL,
    guncellendi INTEGER NOT NULL
);

-- Kullanıcıdan beklenen bilgiler: yalnızca erteleme ve "bende yok" kaydı. Liste koddan üretilir.
CREATE TABLE eksik_bilgi (
    anahtar TEXT PRIMARY KEY,
    ertelendi INTEGER,
    gecersiz INTEGER NOT NULL DEFAULT 0 CHECK (gecersiz IN (0, 1)),
    guncellendi INTEGER NOT NULL
);

-- Israrlı hatırlatmaların tekilleştirme anahtarı (tür:gün:sıra).
CREATE TABLE israr_kaydi (
    anahtar TEXT PRIMARY KEY,
    zaman INTEGER NOT NULL
);

ALTER TABLE bildirim_tercih ADD COLUMN bilgi INTEGER NOT NULL DEFAULT 1 CHECK (bilgi IN (0, 1));
ALTER TABLE bildirim_tercih ADD COLUMN israr TEXT NOT NULL DEFAULT 'israrli'
    CHECK (israr IN ('sakin', 'israrli'));
-- Owner kararı (2026-12-22): tekrar hatırlatması varsayılan olarak açık.
UPDATE bildirim_tercih SET tekrar = 1 WHERE id = 1;

CREATE TABLE bildirim_gonderim_yeni (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    abonelik_id INTEGER NOT NULL REFERENCES bildirim_abonelik(id) ON DELETE CASCADE,
    tur TEXT NOT NULL CHECK (tur IN ('degisiklik', 'kaynak', 'tekrar', 'sinav', 'takvim', 'bilgi')),
    hedef TEXT NOT NULL,
    deneme INTEGER NOT NULL DEFAULT 0,
    sonraki_deneme INTEGER NOT NULL,
    bitis INTEGER NOT NULL,
    metin TEXT,
    veri TEXT
);
INSERT INTO bildirim_gonderim_yeni SELECT id, abonelik_id, tur, hedef, deneme, sonraki_deneme, bitis, metin, veri
    FROM bildirim_gonderim;
DELETE FROM sqlite_sequence WHERE name = 'bildirim_gonderim_yeni';
INSERT INTO sqlite_sequence (name, seq)
    SELECT 'bildirim_gonderim_yeni', seq FROM sqlite_sequence WHERE name = 'bildirim_gonderim';
DROP TABLE bildirim_gonderim;
ALTER TABLE bildirim_gonderim_yeni RENAME TO bildirim_gonderim;
CREATE INDEX bildirim_gonderim_sira ON bildirim_gonderim(sonraki_deneme);
CREATE INDEX bildirim_gonderim_abonelik ON bildirim_gonderim(abonelik_id);
