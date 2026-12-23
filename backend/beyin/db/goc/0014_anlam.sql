CREATE TABLE kaynak_anlam (
    parca_id INTEGER PRIMARY KEY,
    model TEXT NOT NULL,
    vektor BLOB NOT NULL CHECK (length(vektor) > 0 AND length(vektor) % 4 = 0)
);
CREATE INDEX kaynak_anlam_model ON kaynak_anlam(model);
CREATE INDEX is_kuyrugu_anlam_aktif ON is_kuyrugu(tur)
    WHERE tur = 'anlam_indeksle' AND durum IN ('bekliyor', 'calisiyor');
