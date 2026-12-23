-- Takvim yenilemesi: çalışma saatleri, saatli işler için 30 dk varsayılan hatırlatma,
-- hatırlatma ertelemeleri ve bildirime ek veri (başlık, etiket, eylemler).
ALTER TABLE takvim_ayari ADD COLUMN calisma_baslangic TEXT NOT NULL DEFAULT '09:00';
ALTER TABLE takvim_ayari ADD COLUMN calisma_bitis TEXT NOT NULL DEFAULT '21:00';
-- Owner kararı (2026-12-14): saatli işlerde varsayılan hatırlatma 30 dk. Kullanıcının
-- seçtiği başka bir değer (5, 10, 30, 60 ya da kapalı) korunur.
UPDATE takvim_ayari SET etkinlik_hatirlat_dk = 30 WHERE etkinlik_hatirlat_dk = 15;

CREATE TABLE takvim_erteleme (
    anahtar TEXT PRIMARY KEY,
    tur TEXT NOT NULL CHECK (tur IN ('gorev', 'etkinlik')),
    oge_id TEXT NOT NULL,
    gun TEXT NOT NULL,
    saat TEXT NOT NULL,
    zaman INTEGER NOT NULL
);
CREATE INDEX takvim_erteleme_zaman ON takvim_erteleme(zaman);

ALTER TABLE bildirim_gonderim ADD COLUMN veri TEXT;
