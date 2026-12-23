KAYNAK_ZINCIRI = frozenset({
    "donustur", "kunye", "kaydet", "indeksle", "ajan_kaynak_isle",
    "wiki_indeksle", "gelen_kutusu_kaydet",
})

# Kullanıcının beklediği kısa adımlar: uzun ajan işlerinin arkasında beklemesinler diye
# işçi bunları ayrı bir şeritte de çalıştırır.
HIZLI_SERIT = frozenset({
    "donustur", "kunye", "kaydet", "indeksle", "gelen_kutusu_kaydet",
})


def oncelik(tur: str) -> int:
    if tur in KAYNAK_ZINCIRI:
        return 10
    return -10 if tur in {"atlas_arastir", "donem_ata"} else 0
