ALTER TABLE sohbet ADD COLUMN harita TEXT;
CREATE UNIQUE INDEX sohbet_harita ON sohbet(proje_id, harita) WHERE harita IS NOT NULL;
