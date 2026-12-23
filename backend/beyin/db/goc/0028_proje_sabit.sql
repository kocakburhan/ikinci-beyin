-- Proje sabitleme (docs/PROJELER.md §1.1).
ALTER TABLE proje ADD COLUMN sabit INTEGER NOT NULL DEFAULT 0 CHECK (sabit IN (0, 1));
