from beyin.harita.bicim import ayristir, yaz


ON_BILGI = """\
---
tip: zihin-haritasi
id: ii-mesrutiyet
proje: osmanli
olusturuldu: 2026-12-10
guncellendi: 2026-12-11
---
"""


def test_harita_ayristirma_ve_gidis_donus():
    baslik = "İkinci Meşrutiyet " * 500 + "son"
    bosluklar = "  "
    metin = ON_BILGI + f"""
<!-- dugum:kok yazan:kullanici -->
## {baslik}
İlk paragraf.

- Çok satırlı **açıklama**.
- Satır sonu boşluğu.{bosluklar}
Ansiklopedi: [[ittihat-ve-terakki]], [[anayasa]] · Kaynak: [@zurcher2004, s. 98]; [@ikinci · dönem]

<!--   renk : #a6d08a  oneri    yazan : ai dugum : 3fa91c ust: kok   -->

## Nedenler
Kaynak: [@a, s. 1] · Ansiklopedi: [[a]]

<!-- dugum:9c0d11 ust:kok yazan:kullanici -->
## 1876 Kanun-i Esasi

<!-- ok:7b2e10 hedef:3fa91c kaynak:9c0d11 oneri yazan:ai -->
1908'de yeniden yürürlüğe girdi
"""
    harita = ayristir(metin, "ii-mesrutiyet", "osmanli")
    assert harita.uyarilar == []
    assert (harita.olusturuldu, harita.guncellendi) == ("2026-12-10", "2026-12-11")
    kok, ilk, ikinci = harita.dugumler
    assert kok["baslik"] == baslik
    assert kok["aciklama"] == "İlk paragraf.\n\n- Çok satırlı **açıklama**.\n- Satır sonu boşluğu.  "
    assert kok["ansiklopedi"] == ["ittihat-ve-terakki", "anayasa"]
    assert kok["kaynaklar"] == ["[@zurcher2004, s. 98]", "[@ikinci · dönem]"]
    assert ilk["renk"] == "#A6D08A" and ilk["yazan"] == "ai" and ilk["oneri"]
    assert ilk["kaynaklar"] == ["[@a, s. 1]"] and ilk["ansiklopedi"] == ["a"]
    assert ikinci["ust"] == "kok"
    assert harita.oklar == [dict(id="7b2e10", hedef="3fa91c", kaynak="9c0d11",
                               yazan="ai", oneri=True, etiket="1908'de yeniden yürürlüğe girdi")]

    def dosyaya_yaz(icerik):
        return yaz("ii-mesrutiyet", "osmanli", icerik.olusturuldu, icerik.guncellendi,
                   icerik.dugumler, icerik.oklar)

    ilk["aciklama"] = "Örnek işaret:\n<!-- dugum:abcdef ust:kok yazan:ai -->\nKaynak: [@örnek]"
    harita.oklar[0]["etiket"] = "<!-- dugum:abcdef -->"
    kanonik = dosyaya_yaz(harita)
    okunmus = ayristir(kanonik, "ii-mesrutiyet", "osmanli")
    assert okunmus == harita
    assert dosyaya_yaz(okunmus) == kanonik


def test_bozuk_harita_dugumleri_kurtarir_ve_gecersiz_oklari_atlar():
    metin = """\
<!-- dugum:000000 yazan:ai -->
## İlk kutu

<!-- dugum:000000 ust:ffffff yazan:ai -->
## Tekrar

<!-- dugum:111111 ust:000000 renk:#yanlis -->
Başlıksız açıklama

<!-- dugum:222222 ust:333333 yazan:ai -->
## A
Kaynak: [bozuk]

<!-- dugum:333333 ust:222222 yazan:kullanici -->
## B

<!-- dugum:444444 ust:999999 yazan:kullanici -->
## Üstü bulunamadı

<!-- dugum:GEÇERSİZ ust:kok yazan:kullanici -->
## Geçersiz

<!-- dugum:128aaa ust:kok yazan:kullanici
## Kesik işaret

<!-- ok:000001 kaynak:000000 hedef:111111 yazan:kullanici -->

<!-- ok:000002 kaynak:111111 hedef:ffff00 yazan:kullanici -->
"""
    harita = ayristir(metin)
    kok, ilk, a, b, son = harita.dugumler
    assert (kok["id"], kok["baslik"], kok["ust"]) == ("kok", "İlk kutu", None)
    assert all(d["ust"] == "kok" for d in (ilk, a, b, son))
    assert ilk["baslik"] == "" and ilk["aciklama"] == "Başlıksız açıklama"
    assert ilk["renk"] is None and ilk["yazan"] == "kullanici"
    assert a["aciklama"] == "Kaynak: [bozuk]" and a["kaynaklar"] == []
    assert [(ok["kaynak"], ok["hedef"], ok["etiket"]) for ok in harita.oklar] == [("kok", "111111", "")]
    for beklenen in ("ön bilgisi", "tekrar", "başlığı eksik", "rengi geçersiz", "yazan bilgisi",
                     "döngüdeydi", "üstü bulunamadı", "Geçersiz kimlik", "uçları geçersiz",
                     "Kök eksik", "bağlantı satırı", "Kapanmamış"):
        assert any(beklenen in uyari for uyari in harita.uyarilar), beklenen


def test_kutusuz_ve_on_bilgisi_bozuk_harita():
    harita = ayristir("---\n[bozuk\n---\nSahipsiz açıklama")
    assert [(d["id"], d["ust"], d["baslik"]) for d in harita.dugumler] == [("kok", None, "")]
    assert len(harita.uyarilar) == 3
