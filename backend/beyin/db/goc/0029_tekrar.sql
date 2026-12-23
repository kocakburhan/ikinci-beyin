-- Tekrar yenilemesi: yinelenen istek koruması, politika ve model izi, kaydedilen kartlar,
-- geri alma izi ve kişisel zamanlama modelleri. Eski kayıtlar olduğu gibi kalır:
-- politika NULL olan kayıt eski politikayla (v1: 1 dk/10 dk öğrenme, 10 dk yeniden öğrenme adımı)
-- üretilmiştir; model_id NULL varsayılan parametre demektir.

ALTER TABLE kart_tekrar_gunlugu ADD COLUMN istek_id TEXT
    CHECK (istek_id IS NULL OR length(istek_id) BETWEEN 8 AND 64);
ALTER TABLE kart_tekrar_gunlugu ADD COLUMN politika TEXT;
ALTER TABLE kart_tekrar_gunlugu ADD COLUMN model_id INTEGER;
ALTER TABLE kart_tekrar_gunlugu ADD COLUMN sonraki_vade INTEGER;
ALTER TABLE kart_tekrar_gunlugu ADD COLUMN sonraki_durum TEXT
    CHECK (sonraki_durum IS NULL OR sonraki_durum IN ('yeni', 'ogreniyor', 'tekrar'));

CREATE UNIQUE INDEX kart_tekrar_gunlugu_istek ON kart_tekrar_gunlugu(istek_id)
    WHERE istek_id IS NOT NULL;
CREATE INDEX kart_tekrar_gunlugu_kart ON kart_tekrar_gunlugu(proje_id, kart_id, zaman, id);
CREATE INDEX kart_tekrar_gunlugu_gun ON kart_tekrar_gunlugu(yerel_gun, proje_id);

CREATE TABLE kart_kayitli (
    proje_id TEXT NOT NULL REFERENCES proje(id),
    kart_id TEXT NOT NULL,
    olusturuldu INTEGER NOT NULL,
    PRIMARY KEY (proje_id, kart_id)
);

-- Geri alınan planlı değerlendirmelerin izi. Günlükten silinen satır olduğu gibi saklanır;
-- istatistik, kota, Takvim ve eğitim bu tabloyu okumaz.
CREATE TABLE kart_geri_alma (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gunluk_id INTEGER NOT NULL,
    proje_id TEXT NOT NULL REFERENCES proje(id),
    kart_id TEXT NOT NULL,
    kayit TEXT NOT NULL CHECK (json_valid(kayit)),
    zaman INTEGER NOT NULL
);

-- Kişisel zamanlama modelleri. Yalnızca bir model aktif olabilir; aktif model yoksa
-- varsayılan parametreler kullanılır.
CREATE TABLE kart_modeli (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    durum TEXT NOT NULL CHECK (durum IN ('aday', 'aktif', 'reddedildi', 'emekli', 'hata')),
    parametreler TEXT CHECK (parametreler IS NULL OR json_valid(parametreler)),
    kutuphane TEXT NOT NULL,
    veri_baslangic INTEGER,
    egitim_bitis INTEGER,
    veri_bitis INTEGER,
    son_gunluk_id INTEGER,
    gozlem_sayisi INTEGER,
    kart_sayisi INTEGER,
    degerlendirme TEXT CHECK (degerlendirme IS NULL OR json_valid(degerlendirme)),
    neden TEXT,
    olusturuldu INTEGER NOT NULL,
    etkinlesti INTEGER,
    birakildi INTEGER
);
CREATE UNIQUE INDEX kart_modeli_tek_aktif ON kart_modeli(durum) WHERE durum = 'aktif';
