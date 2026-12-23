# Uçtan uca testler (Playwright)


```sh
cd frontend
pnpm e2e                                   # tam koşu (paralel; akışlar tablette, @telefon etiketliler telefonda da)
BEYIN_E2E_ISCI=2 pnpm e2e                  # işçi/sunucu sayısı (--workers yerine)
BEYIN_E2E_TUM_TELEFON=1 pnpm e2e           # her test iki görünümde (eski tam matris)
BEYIN_E2E_ISCI=1 pnpm e2e e2e/tema.spec.ts # tek dosya
ATLAS_VERI_DIZINI=/yol/atlas-cikti pnpm e2e e2e/atlas.spec.ts  # harita verisi isteyen atlas testleri
```

`ATLAS_VERI_DIZINI` yoksa harita verisi isteyen atlas testleri atlanır (başarısız sayılmaz).
