CREATE TABLE beyin_ayari (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    arka_plan TEXT NOT NULL CHECK (arka_plan IN ('codex', 'opencode'))
);
INSERT INTO beyin_ayari (id, arka_plan) VALUES (1, 'codex');
