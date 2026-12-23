CREATE TABLE sohbet_yeni (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    proje_id TEXT REFERENCES proje(id),
    ad TEXT NOT NULL,
    harness TEXT NOT NULL CHECK (harness IN ('codex', 'claude', 'opencode')),
    harness_thread_id TEXT,
    son_etkinlik INTEGER NOT NULL,
    thread_harness TEXT CHECK (thread_harness IN ('codex', 'claude', 'opencode')),
    model TEXT,
    effort TEXT,
    baglam_yuzde INTEGER CHECK (baglam_yuzde BETWEEN 0 AND 100)
);

INSERT INTO sohbet_yeni (id, proje_id, ad, harness, harness_thread_id, son_etkinlik, thread_harness)
SELECT id, proje_id, ad, harness, harness_thread_id, son_etkinlik, thread_harness FROM sohbet;

-- Daha önce silinmiş bir sohbetin kimliği yeniden kullanılmasın.
DELETE FROM sqlite_sequence WHERE name = 'sohbet_yeni';
INSERT INTO sqlite_sequence (name, seq)
SELECT 'sohbet_yeni', seq FROM sqlite_sequence WHERE name = 'sohbet';

DROP TRIGGER mesaj_son_etkinlik;
DROP TABLE sohbet;
ALTER TABLE sohbet_yeni RENAME TO sohbet;
CREATE INDEX sohbet_proje ON sohbet(proje_id, son_etkinlik DESC, id DESC);

CREATE TRIGGER mesaj_son_etkinlik AFTER INSERT ON mesaj BEGIN
    UPDATE sohbet SET son_etkinlik = max(son_etkinlik, NEW.zaman) WHERE id = NEW.sohbet_id;
END;
