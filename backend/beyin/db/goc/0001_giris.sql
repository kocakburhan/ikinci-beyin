CREATE TABLE eslestirme (
    kod_ozeti BLOB PRIMARY KEY NOT NULL,
    cihaz_adi TEXT,
    bitis INTEGER NOT NULL,
    kullanildi INTEGER
);

CREATE TABLE cihaz (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ad TEXT NOT NULL,
    olusturuldu INTEGER NOT NULL,
    iptal_edildi INTEGER
);

CREATE TABLE oturum (
    belirtec_ozeti BLOB PRIMARY KEY NOT NULL,
    cihaz_id INTEGER NOT NULL UNIQUE REFERENCES cihaz(id),
    son_kullanim INTEGER NOT NULL,
    bitis INTEGER NOT NULL
);

CREATE TABLE giris_olayi (
    id INTEGER PRIMARY KEY,
    ip TEXT NOT NULL,
    tur TEXT NOT NULL,
    sonuc TEXT NOT NULL CHECK (sonuc IN ('basarili', 'basarisiz', 'kilitli')),
    zaman INTEGER NOT NULL
);

CREATE TABLE giris_siniri (
    ip TEXT PRIMARY KEY NOT NULL,
    kilit_bitis INTEGER NOT NULL,
    kilit_sayisi INTEGER NOT NULL
);

CREATE TABLE yedek_sifre (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    ozet TEXT NOT NULL
);

CREATE TABLE passkey (
    id BLOB PRIMARY KEY NOT NULL,
    acik_anahtar BLOB NOT NULL,
    sayac INTEGER NOT NULL CHECK (sayac >= 0),
    olusturuldu INTEGER NOT NULL
);

CREATE TABLE passkey_challenge (
    challenge BLOB PRIMARY KEY NOT NULL,
    amac TEXT NOT NULL CHECK (amac IN ('kayit', 'giris')),
    oturum_ozeti BLOB REFERENCES oturum(belirtec_ozeti) ON DELETE CASCADE,
    bitis INTEGER NOT NULL,
    CHECK ((amac = 'kayit') = (oturum_ozeti IS NOT NULL))
);
CREATE INDEX passkey_challenge_bitis ON passkey_challenge(bitis);

CREATE TABLE passkey_kullanici (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    tutamac BLOB NOT NULL
);
INSERT INTO passkey_kullanici VALUES (1, randomblob(32));

CREATE INDEX giris_olayi_sinir ON giris_olayi(ip, zaman)
    WHERE sonuc = 'basarisiz' AND tur IN ('eslestirme', 'sifre');
