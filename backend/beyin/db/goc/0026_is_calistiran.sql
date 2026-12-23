-- İşi hangi bağlantının hangi modelle yaptığı (arka plan işleri ekranı için).
ALTER TABLE is_kuyrugu ADD COLUMN calistiran TEXT CHECK (calistiran IS NULL OR json_valid(calistiran));
