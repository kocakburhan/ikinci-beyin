from beyin.kaynak.depo import markdown
from beyin.yazim.denetim import denetle, denetim_raporu


def _kaynak_yaz(app, citekey, metin_govdesi=None):
    vault = app.state.vault
    kok = vault.dizin / "kaynaklar" / citekey
    kok.mkdir(parents=True, exist_ok=True)
    (kok / "kaynak.md").write_text(markdown(
        {"id": citekey, "tip": "kaynak", "citekey": citekey, "baslik": "Kaynak", "tur": "kitap"},
        "\n## Özet\n",
    ), encoding="utf-8")
    if metin_govdesi is not None:
        (kok / "metin.md").write_text(markdown(
            {"id": f"{citekey}-metin", "tip": "kaynak-metin", "kaynak": citekey,
             "uretim": "donusturme", "guvenilmez": True},
            metin_govdesi,
        ), encoding="utf-8")


def test_pdf_isaretli_kaynak(app, oturumlu):
    _kaynak_yaz(app, "pdf2020", (
        "\n<!-- pdf 1 -->\n\nBirinci fiziksel sayfanın metni burada yer alıyor.\n\n"
        "<!-- slayt 2 -->\n\nİkinci işaretin metni burada yer alıyor.\n"
    ))
    vault = app.state.vault
    assert denetle(vault, "İddia [@pdf2020, pdf 1].\n") == []
    assert denetle(vault, "İddia [@pdf2020, slayt 2].\n") == []
    sorunlar = denetle(vault, "İddia [@pdf2020, pdf 9].\n")
    assert [s["tur"] for s in sorunlar] == ["sayfa_yok"]


def _sayfalar():
    return (
        "\n<!-- s. 1 -->\n\nBirinci sayfada tımar düzeni ve dirlik kayıtları anlatılıyor.\n\n"
        "<!-- s. 2 -->\n\nİkinci sayfada vergiler ve askerî hizmet ilişkisi açıklanıyor.\n\n"
        "<!-- s. 3 -->\n\nTımar sistemi vergi gelirini askerî hizmete bağlıyordu ve düzen böyle sürüyordu.\n"
    )


def test_kaynak_ve_sayfa_yok(app, oturumlu):
    _kaynak_yaz(app, "inalcik1973", _sayfalar())
    vault = app.state.vault

    sorunlar = denetle(vault, "Bir iddia [@yok2020, s. 12].\n")
    assert sorunlar[0]["tur"] == "kaynak_yok"
    assert "yok2020" in sorunlar[0]["atif"]
    assert sorunlar[0]["satir"] == 1
    assert sorunlar[0]["alinti"] is None

    sorunlar = denetle(vault, "Bir iddia [@inalcik1973, s. 99].\n")
    assert [s["tur"] for s in sorunlar] == ["sayfa_yok"]
    assert "99" in sorunlar[0]["mesaj"]

    # Aralık ve çok kaynaklı atıf desteklenir.
    assert denetle(vault, "İddia [@inalcik1973, s. 1-2].\n") == []
    assert denetle(vault, "İddia [@inalcik1973, s. 1–2].\n") == []
    assert denetle(vault, "İddia [@inalcik1973].\n") == []
    _kaynak_yaz(app, "berkes1978", _sayfalar())
    sorunlar = denetle(vault, "İddia [@inalcik1973, s. 1; @berkes1978, s. 99].\n")
    assert [s["tur"] for s in sorunlar] == ["sayfa_yok"]
    assert "berkes1978" in sorunlar[0]["atif"]

    # Genel bilgi işareti sorun değildir.
    assert denetle(vault, "Kendi değerlendirmem [@genel].\n") == []


def test_zaman_damgali_kaynak(app, oturumlu):
    _kaynak_yaz(app, "ses2020", (
        "\n<!-- 00:00:10 -->\n\nO girişte tımar sisteminin kökeni anlatılıyor.\n\n"
        "<!-- 00:00:20 -->\n\nDevamında vergi düzeni ayrıntılı biçimde açıklanıyor.\n\n"
        "<!-- 00:12:34 -->\n\nKapanışta kaynakların nasıl kullanılacağı özetleniyor.\n"
    ))
    vault = app.state.vault
    assert denetle(vault, "Sözlü anlatım [@ses2020, 00:00:10].\n") == []
    assert denetle(vault, "Sözlü anlatım [@ses2020, 12:34].\n") == []
    sorunlar = denetle(vault, "Sözlü anlatım [@ses2020, 00:00:15].\n")
    assert [s["tur"] for s in sorunlar] == ["sayfa_yok"]


def test_alinti_denetimi(app, oturumlu):
    _kaynak_yaz(app, "inalcik1973", _sayfalar())
    vault = app.state.vault
    alinti = "Tımar sistemi vergi gelirini askerî hizmete bağlıyordu"

    # Doğru sayfa ve komşu sayfa kabul edilir; tırnak biçimi fark etmez.
    assert denetle(vault, f"“{alinti}” [@inalcik1973, s. 3].\n") == []
    assert denetle(vault, f"«{alinti}» [@inalcik1973, s. 2].\n") == []
    assert denetle(vault, f'"{alinti}" [@inalcik1973, s. 3].\n') == []
    assert denetle(vault, f"'{alinti}' [@inalcik1973, s. 3].\n") == []

    # Başka sayfadaki alıntı doğru sayfayı mesajda bildirir.
    sorunlar = denetle(vault, f"“{alinti}” [@inalcik1973, s. 1].\n")
    assert [s["tur"] for s in sorunlar] == ["alinti_baska_sayfada"]
    assert "s. 3" in sorunlar[0]["mesaj"]
    assert sorunlar[0]["alinti"] == alinti

    # Hiçbir yerde geçmeyen uzun alıntı ayrı türdür.
    sorunlar = denetle(vault, "“Böyle bir cümle kaynakta kesinlikle geçmeyen bir sözdür” "
                              "[@inalcik1973, s. 1].\n")
    assert [s["tur"] for s in sorunlar] == ["alinti_yok"]

    # Dört kelimeden kısa tırnak denetlenmez; yanlış alarm üretilmez.
    assert denetle(vault, "“Kısa bir alıntı” [@inalcik1973, s. 1].\n") == []


def test_satir_sonu_tire_ve_harf_farki(app, oturumlu):
    _kaynak_yaz(app, "inalcik1973", (
        "\n<!-- s. 1 -->\n\nBu düzen İstan-\nbul çevresinde hızla yaygınlaştı ve yerleşti.\n"
    ))
    vault = app.state.vault
    metin = "“İstanbul çevresinde hızla yaygınlaştı ve yerleşti” [@inalcik1973, s. 1].\n"
    assert denetle(vault, metin) == []


def test_denetlenemedi_sayaci(app, oturumlu):
    _kaynak_yaz(app, "isaretsiz2020", "\nİşaretli sayfası olmayan düz metin.\n")
    _kaynak_yaz(app, "mektupsuz2020", None)
    vault = app.state.vault

    rapor = denetim_raporu(
        vault,
        "İddia [@isaretsiz2020, s. 5]. Başka iddia [@mektupsuz2020, s. 1].\n",
    )
    assert rapor["sorunlar"] == []
    assert rapor["denetlenen"] == 0
    assert rapor["denetlenemedi"] == 2


def test_bolum_denetim_ucU(oturumlu, app):
    assert oturumlu.post(
        "/api/projeler", json={"id": "timar", "ad": "Tımar", "tur": "yazim"},
    ).is_success
    _kaynak_yaz(app, "inalcik1973", _sayfalar())
    vault = app.state.vault
    bolum_yolu = vault.yol("yazim/timar/bolumler/01-giris.md")
    bolum_yolu.parent.mkdir(parents=True, exist_ok=True)
    bolum_yolu.write_text(
        "---\ntip: bolum\nproje: timar\nsira: 1\nbaslik: Giriş\n---\n"
        "Tımar düzeni [@inalcik1973, s. 99].\n\n"
        "“Tımar sistemi vergi gelirini askerî hizmete bağlıyordu” [@inalcik1973, s. 1].\n",
        encoding="utf-8",
    )
    vault.commit("Denetim örneği", "kullanici")

    cevap = oturumlu.get("/api/projeler/timar/yazim/bolumler/01-giris.md/denetim")
    assert cevap.status_code == 200, cevap.json()
    veri = cevap.json()
    assert [s["tur"] for s in veri["sorunlar"]] == ["sayfa_yok", "alinti_baska_sayfada"]
    assert "s. 3" in veri["sorunlar"][1]["mesaj"]
    assert veri["denetlenen"] == 2
    assert veri["denetlenemedi"] == 0


def test_kisaltilmis_ve_ek_sozcuklu_alinti_yanlis_uyari_vermez(tmp_path):
    kaynak = tmp_path / "kaynaklar/ina1973"
    kaynak.mkdir(parents=True)
    (kaynak / "kaynak.md").write_text("---\ntip: kaynak\n---\n")
    (kaynak / "metin.md").write_text(
        "---\ntip: metin\n---\n<!-- s. 12 -->\nOsmanlı beyliği uç bölgesinde kuruldu ve kısa sürede "
        "Bizans aleyhine hızla genişledi.\n<!-- s. 13 -->\nAra.\n<!-- s. 14 -->\nAra.\n"
        "<!-- s. 40 -->\nTımar sistemi temel düzendi.\n")
    for kisaltma in ("…", "...", "[...]", "[…]", "(...)", "[daha sonra]"):
        metin = f"“Osmanlı beyliği uç bölgesinde kuruldu {kisaltma} Bizans aleyhine genişledi” [@ina1973, s. 12]"
        assert denetle(tmp_path, metin)[0]["tur"] == "alinti_yok"
        assert denetle(tmp_path, metin.replace("aleyhine genişledi", "aleyhine hızla genişledi")) == []
    metin = "“Osmanlı beyliği uç bölgesinde … Tımar sistemi temel düzendi” [@ina1973, s. 12]"
    sorun, = denetle(tmp_path, metin)
    assert sorun["tur"] == "alinti_baska_sayfada" and "s. 40" in sorun["mesaj"]
