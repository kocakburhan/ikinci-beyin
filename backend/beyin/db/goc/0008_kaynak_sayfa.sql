CREATE TABLE kaynak_metin_indeks (
    citekey TEXT PRIMARY KEY NOT NULL REFERENCES kaynak(citekey) ON DELETE CASCADE,
    uretim TEXT NOT NULL,
    degisim_ns INTEGER NOT NULL,
    pdf_govde_ozeti TEXT
);

CREATE TABLE kaynak_sayfa (
    citekey TEXT NOT NULL REFERENCES kaynak_metin_indeks(citekey) ON DELETE CASCADE,
    sira INTEGER NOT NULL CHECK (sira > 0),
    tur TEXT NOT NULL CHECK (tur IN ('s', 'pdf', 'slayt', 'zaman')),
    deger TEXT NOT NULL,
    pdf_sayfa INTEGER CHECK (pdf_sayfa > 0),
    metin TEXT NOT NULL,
    PRIMARY KEY (citekey, sira)
);
