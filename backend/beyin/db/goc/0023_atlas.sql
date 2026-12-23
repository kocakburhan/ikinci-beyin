ALTER TABLE is_kuyrugu ADD COLUMN oncelik INTEGER NOT NULL DEFAULT 0;
CREATE INDEX is_kuyrugu_sira ON is_kuyrugu(durum, oncelik DESC, sonraki_deneme, id);
CREATE UNIQUE INDEX is_kuyrugu_tek_atlas ON is_kuyrugu(tur)
  WHERE tur = 'atlas_arastir' AND durum IN ('bekliyor', 'calisiyor');

CREATE TABLE atlas_indeks_bas (tek INTEGER PRIMARY KEY CHECK (tek = 1), git_bas TEXT);
INSERT INTO atlas_indeks_bas (tek) VALUES (1);

CREATE TABLE atlas_konum (
  sayfa_id TEXT NOT NULL, sira INTEGER NOT NULL, ad TEXT NOT NULL, yer_id TEXT,
  enlem REAL NOT NULL, boylam REAL NOT NULL, tarih TEXT NOT NULL,
  baslangic_sayi REAL NOT NULL, bitis_sayi REAL NOT NULL,
  tur TEXT NOT NULL, kesinlik TEXT NOT NULL, yaricap_km REAL, dayanak TEXT NOT NULL,  -- JSON dizi
  PRIMARY KEY (sayfa_id, sira)
);
CREATE INDEX atlas_konum_zaman ON atlas_konum(baslangic_sayi, bitis_sayi);

CREATE TABLE atlas_guzergah (
  sayfa_id TEXT NOT NULL, sira INTEGER NOT NULL, ad TEXT NOT NULL,
  enlem REAL NOT NULL, boylam REAL NOT NULL, tarih TEXT NOT NULL,
  baslangic_sayi REAL NOT NULL, bitis_sayi REAL NOT NULL, dayanak TEXT NOT NULL,
  PRIMARY KEY (sayfa_id, sira)
);

CREATE TABLE atlas_anlati (
  id TEXT PRIMARY KEY, yol TEXT NOT NULL UNIQUE, baslik TEXT NOT NULL, grup TEXT NOT NULL UNIQUE,
  uyeler TEXT NOT NULL, duraklar TEXT NOT NULL, baslangic_sayi REAL NOT NULL, bitis_sayi REAL NOT NULL
);

CREATE TABLE atlas_soru (
  id TEXT PRIMARY KEY, yol TEXT NOT NULL UNIQUE, hedef_anahtari TEXT NOT NULL UNIQUE,
  ozet TEXT NOT NULL, durum TEXT NOT NULL CHECK (durum IN ('acik','cevaplandi','onemsiz')),
  bildirildi INTEGER, olusturuldu INTEGER NOT NULL, cevaplandi INTEGER
);

-- Araştırma durumu: taban = göç anında var olan sayfa (yalnızca atlas-doldur açar).
CREATE TABLE atlas_arastirma (
  sayfa_id TEXT PRIMARY KEY,
  alan_izleri TEXT NOT NULL DEFAULT '{}',      -- {"tarih": "<özet>", "konum:0": "<özet>", ...}; kod hesaplar
  durum TEXT NOT NULL CHECK (durum IN ('taban','bekliyor','sahiplenildi','tamam')),
  degisen_alanlar TEXT NOT NULL DEFAULT '[]',  -- bekliyor iken yeniden araştırılacak alanlar
  parti_id TEXT, guncellendi INTEGER NOT NULL
);
CREATE TABLE atlas_parti (
  id TEXT PRIMARY KEY, is_id INTEGER NOT NULL, durum TEXT NOT NULL CHECK (durum IN ('calisiyor','yayimlandi','tamam','reddedildi')),
  sayfalar TEXT NOT NULL, commit_ TEXT, olusturuldu INTEGER NOT NULL, bitti INTEGER
);
INSERT INTO atlas_arastirma (sayfa_id, durum, guncellendi)
SELECT id, 'taban', unixepoch() FROM wiki_sayfa;
