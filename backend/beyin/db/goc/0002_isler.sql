CREATE TABLE is_kuyrugu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tur TEXT NOT NULL CHECK (length(tur) > 0),
    yuk TEXT NOT NULL CHECK (json_valid(yuk)),
    durum TEXT NOT NULL DEFAULT 'bekliyor' CHECK (durum IN ('bekliyor', 'calisiyor', 'bitti', 'hata')),
    deneme INTEGER NOT NULL DEFAULT 0,
    en_fazla_deneme INTEGER NOT NULL CHECK (en_fazla_deneme > 0),
    sonraki_deneme INTEGER,
    hata_mesaji TEXT,
    olusturuldu INTEGER NOT NULL,
    guncellendi INTEGER NOT NULL,
    basladi INTEGER,
    bitti INTEGER,
    kira_bitis INTEGER,
    ilerleme INTEGER NOT NULL DEFAULT 0 CHECK (ilerleme BETWEEN 0 AND 100),
    ilerleme_metni TEXT,
    CHECK ((durum = 'calisiyor') = (kira_bitis IS NOT NULL)),
    CHECK ((durum = 'bekliyor') = (sonraki_deneme IS NOT NULL))
);
CREATE INDEX is_kuyrugu_bekleyen ON is_kuyrugu(sonraki_deneme, id) WHERE durum = 'bekliyor';
CREATE INDEX is_kuyrugu_calisan ON is_kuyrugu(kira_bitis) WHERE durum = 'calisiyor';
