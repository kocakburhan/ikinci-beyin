ALTER TABLE passkey ADD COLUMN ad TEXT NOT NULL DEFAULT 'Giriş anahtarı';
ALTER TABLE passkey ADD COLUMN son_kullanim INTEGER;

ALTER TABLE eslestirme ADD COLUMN ureten_cihaz_id INTEGER REFERENCES cihaz(id);
CREATE INDEX eslestirme_uretim_siniri ON eslestirme(bitis) WHERE ureten_cihaz_id IS NOT NULL;
