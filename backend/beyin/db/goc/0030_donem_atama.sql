-- Dönem ataması denemeleri: atanan sayfalar ve dönemler üstü bırakılanlar.
-- Sayfa içeriği (sha256) ve dönem listesi özeti (sha256) değişmedikçe
-- dönemler üstü sayfalar yeniden denenmez.
CREATE TABLE donem_atama (
    sayfa_id TEXT PRIMARY KEY,
    durum TEXT NOT NULL CHECK (durum IN ('atandi', 'ustu')),
    icerik_ozeti TEXT NOT NULL,
    liste_ozeti TEXT NOT NULL,
    guncellendi INTEGER NOT NULL
);
