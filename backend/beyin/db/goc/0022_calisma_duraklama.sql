ALTER TABLE calisma_oturumu ADD COLUMN duraklatildi_an INTEGER;
ALTER TABLE calisma_oturumu ADD COLUMN duraklama_saniye INTEGER NOT NULL DEFAULT 0 CHECK (duraklama_saniye >= 0);
