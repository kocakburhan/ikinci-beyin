CREATE TABLE maskot_ayari (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    ad TEXT CHECK (ad IS NULL OR length(ad) BETWEEN 1 AND 20)
);
INSERT INTO maskot_ayari (id, ad) VALUES (1, NULL);
