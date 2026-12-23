from collections import Counter
from datetime import date, datetime, timedelta

from beyin.bildirim import israr
from beyin.kartlar.zamanlama import ISTANBUL
from beyin.takvim.zaman import sessiz_mi
from test_bildirim import abone_ol


def an(deger):
    return datetime.fromisoformat(deger).replace(tzinfo=ISTANBUL)


def dosya_yaz(vault, yol, metin):
    dosya = vault.yol(yol)
    dosya.parent.mkdir(parents=True, exist_ok=True)
    dosya.write_text(metin, encoding="utf-8")
    vault.commit("Deneme verisi", "ajan")


def proje_ekle(client, pid, tur, ad):
    cevap = client.post("/api/projeler", json={"id": pid, "ad": ad, "tur": tur})
    assert cevap.status_code == 201, cevap.text


def tercihleri_ayarla(app, **alanlar):
    sutunlar = ", ".join(f"{alan} = ?" for alan in alanlar)
    with app.state.vt.baglan(yaz=True) as db:
        db.execute(f"UPDATE bildirim_tercih SET {sutunlar} WHERE id = 1", tuple(alanlar.values()))


def gonderimlerdeki(app):
    with app.state.vt.baglan() as db:
        return [dict(s) for s in db.execute(
            "SELECT tur, hedef, metin, sonraki_deneme FROM bildirim_gonderim ORDER BY id"
        )]


def test_saf_vakitler():
    gun = date(2026, 12, 22)
    assert [v.strftime("%H:%M") for v in israr.tekrar_slotlari(gun, "09:00", "israrli")] == [
        "09:00", "11:30", "14:00", "16:30",
    ]
    assert [v.strftime("%H:%M") for v in israr.tekrar_slotlari(gun, "19:00", "sakin")] == ["19:00"]
    yakin = israr.tekrar_slotlari(gun, "19:00", "israrli", yakin_sinav=True)
    assert [v.strftime("%H:%M") for v in yakin] == [
        "10:00", "12:30", "15:00", "17:30", "20:00", "22:30",
    ]
    # Gece yarısını aşan dizi çıpa gününe bağlı kalır.
    gece = israr.tekrar_slotlari(gun, "19:00", "israrli")
    assert gece[-1].strftime("%Y-%m-%d %H:%M") == "2026-12-23 02:30"
    assert israr.tekrar_slotu(an("2026-12-23T02:30"), "19:00", "israrli") == (gun, 3)
    assert israr.tekrar_slotu(an("2026-12-22T09:01"), "09:00", "israrli") is None

    assert [v.strftime("%H:%M") for v in israr.bilgi_slotlari(gun, "israrli", 1)] == [
        "11:00", "15:00", "20:00",
    ]
    assert [v.strftime("%H:%M") for v in israr.bilgi_slotlari(gun, "israrli", 2)] == ["15:00"]
    assert israr.bilgi_slotlari(gun, "israrli", 3) == []
    assert [v.strftime("%H:%M") for v in israr.bilgi_slotlari(gun, "sakin", 1)] == ["15:00"]


def test_yedi_gunluk_saf_benzetim():
    senaryolar = [
        # mod, tekrar saati, yakın sınav, gün üst sınırı
        ("israrli", "09:00", False, 4),
        ("sakin", "19:00", False, 1),
        ("israrli", "19:00", True, 6),
        ("israrli", "19:00", False, 4),
    ]
    for mod, saat, yakin, ust_sinir in senaryolar:
        sayac = Counter()
        baslangic = an("2026-12-21T00:00")
        for dakika in range(7 * 24 * 60):
            simdi = baslangic + timedelta(minutes=dakika)
            if israr.tekrar_slotu(simdi, saat, mod, yakin_sinav=yakin) is None:
                continue
            if sessiz_mi(simdi.strftime("%H:%M"), "23:00", "08:00"):
                continue
            sayac[simdi.date()] += 1
        assert sayac
        assert max(sayac.values()) <= ust_sinir, (mod, saat, yakin, sayac)
        if (mod, saat, yakin) == ("israrli", "09:00", False):
            assert set(sayac.values()) == {4}
        if (mod, saat, yakin) == ("israrli", "19:00", True):
            assert set(sayac.values()) == {6}


def test_metnin_her_seferinde_degistigi_ve_somut_oldugu():
    gun = date(2026, 12, 22)
    sinav = {"ders": "Tarih", "kalan_gun": 3}
    metinler = [
        israr.tekrar_metni(sira, gun, 12, sinav=sinav, zayif_konu="Tımar")
        for sira in range(4)
    ]
    assert len(set(metinler)) == 4
    for metin in metinler:
        assert "12" in metin and "Tarih" in metin and "3 gün" in metin and "Tımar" in metin
    assert "sınavı bugün" in israr.tekrar_metni(0, gun, 1, sinav={"ders": "Tarih", "kalan_gun": 0})


def test_tekrar_karti_sayisi_ve_son_cevap(oturumlu, app):
    abone_ol(app, oturumlu)
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    dosya_yaz(app.state.vault, "dersler/tarih/ders.md", """---
id: tarih
tip: ders
sinavlar:
  - {tur: vize, tarih: 2027-01-14, bicim: klasik, kapsam: Tümü}
---
""")
    tercihleri_ayarla(app, tekrar=1, bilgi=0, israr="israrli", tekrar_saati="09:00")
    vt, vault = app.state.vt, app.state.vault

    israr.kontrol_et(vt, vault, an("2026-12-22T08:59"), lambda: 3)
    assert gonderimlerdeki(app) == []
    israr.kontrol_et(vt, vault, an("2026-12-22T09:00"), lambda: 3)
    israr.kontrol_et(vt, vault, an("2026-12-22T09:00"), lambda: 3)
    satirlar = gonderimlerdeki(app)
    assert len(satirlar) == 1
    assert satirlar[0]["tur"] == "tekrar" and satirlar[0]["hedef"] == "/tekrar"
    assert "3" in satirlar[0]["metin"] and "kart" in satirlar[0]["metin"] and "Tarih" in satirlar[0]["metin"]

    israr.kontrol_et(vt, vault, an("2026-12-22T11:30"), lambda: 3)
    assert len(gonderimlerdeki(app)) == 2

    # Son cevap 14:00 vaktinden 10 dakika önce: o vakit atlanır.
    with vt.baglan(yaz=True) as db:
        db.execute(
            "INSERT INTO kart_tekrar_gunlugu (proje_id, kart_id, zaman, derece, yerel_gun) "
            "VALUES ('tarih', 'abc123', ?, 3, '2026-12-22')",
            (int(an("2026-12-22T13:50").timestamp()),),
        )
    israr.kontrol_et(vt, vault, an("2026-12-22T14:00"), lambda: 3)
    assert len(gonderimlerdeki(app)) == 2
    israr.kontrol_et(vt, vault, an("2026-12-22T16:30"), lambda: 3)
    assert len(gonderimlerdeki(app)) == 3

    # Sessiz saatte yeni vakit kuyruğa girmez.
    tercihleri_ayarla(app, tekrar_saati="23:30")
    israr.kontrol_et(vt, vault, an("2026-12-23T23:30"), lambda: 3)
    assert len(gonderimlerdeki(app)) == 3

    # Kart kalmayınca susar.
    tercihleri_ayarla(app, tekrar_saati="09:00")
    israr.kontrol_et(vt, vault, an("2026-12-24T09:00"), lambda: 0)
    assert len(gonderimlerdeki(app)) == 3


def test_yedi_gunluk_benzetimde_ust_sinir_ve_kart_bitisi(oturumlu, app):
    abone_ol(app, oturumlu)
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    dosya_yaz(app.state.vault, "dersler/tarih/ders.md", """---
id: tarih
tip: ders
sinavlar:
  - {tur: vize, tarih: 2026-12-24, bicim: klasik, kapsam: Tümü}
---
""")
    tercihleri_ayarla(app, tekrar=1, bilgi=0, israr="israrli", tekrar_saati="19:00")
    vt, vault = app.state.vt, app.state.vault
    kart = {"adet": 5}
    simdi = an("2026-12-21T00:00")
    for adim in range(7 * 24 * 4):
        kart["adet"] = 0 if simdi >= an("2026-12-26T00:00") else 5
        israr.kontrol_et(vt, vault, simdi, lambda: kart["adet"])
        simdi += timedelta(minutes=15)

    satirlar = [
        s for s in gonderimlerdeki(app) if s["tur"] == "tekrar"
    ]
    gunluk = Counter(
        datetime.fromtimestamp(s["sonraki_deneme"], ISTANBUL).date() for s in satirlar
    )
    assert gunluk
    assert max(gunluk.values()) <= 6
    for gun in (date(2026, 12, 21), date(2026, 12, 22), date(2026, 12, 23), date(2026, 12, 24)):
        assert gunluk[gun] == 6, gunluk
    for s in satirlar:
        yerel = datetime.fromtimestamp(s["sonraki_deneme"], ISTANBUL)
        assert not sessiz_mi(yerel.strftime("%H:%M"), "23:00", "08:00")
        assert yerel.date() < date(2026, 12, 26)


def test_bilgi_israri_vakitleri_ve_hedefi(oturumlu, app):
    abone_ol(app, oturumlu)
    proje_ekle(oturumlu, "tarih", "ders", "Tarih")
    tercihleri_ayarla(app, tekrar=0, bilgi=1, israr="israrli", tekrar_saati="19:00")
    vt, vault = app.state.vt, app.state.vault

    israr.kontrol_et(vt, vault, an("2026-12-22T10:59"), lambda: 0)
    assert gonderimlerdeki(app) == []
    israr.kontrol_et(vt, vault, an("2026-12-22T11:00"), lambda: 0)
    israr.kontrol_et(vt, vault, an("2026-12-22T11:00"), lambda: 0)
    satirlar = gonderimlerdeki(app)
    assert len(satirlar) == 1
    assert satirlar[0]["tur"] == "bilgi"
    assert satirlar[0]["hedef"] == "/?bilgi=ders%3Atarih%3Asinav"
    assert "Tarih" in satirlar[0]["metin"]

    israr.kontrol_et(vt, vault, an("2026-12-22T15:00"), lambda: 0)
    israr.kontrol_et(vt, vault, an("2026-12-22T20:00"), lambda: 0)
    satirlar = gonderimlerdeki(app)
    assert [s["tur"] for s in satirlar] == ["bilgi"] * 3
    assert satirlar[1]["metin"] != satirlar[0]["metin"]

    # Sakin kip ertesi gün yalnızca 15:00'te gönderir.
    tercihleri_ayarla(app, israr="sakin")
    israr.kontrol_et(vt, vault, an("2026-12-23T11:00"), lambda: 0)
    assert len(gonderimlerdeki(app)) == 3
    israr.kontrol_et(vt, vault, an("2026-12-23T15:00"), lambda: 0)
    assert len(gonderimlerdeki(app)) == 4
    israr.kontrol_et(vt, vault, an("2026-12-23T20:00"), lambda: 0)
    assert len(gonderimlerdeki(app)) == 4

    # Kapalı tercihte gönderilmez.
    tercihleri_ayarla(app, bilgi=0, israr="israrli")
    israr.kontrol_et(vt, vault, an("2026-12-24T15:00"), lambda: 0)
    assert len(gonderimlerdeki(app)) == 4


def test_kacan_dakika_telafi_edilir_ama_iki_kez_gonderilmez(oturumlu, app):
    abone_ol(app, oturumlu)
    tercihleri_ayarla(app, bilgi=0, tekrar=1, israr="israrli", tekrar_saati="09:00")
    for saat in ("09:07", "09:08", "09:19", "09:45"):
        israr.kontrol_et(app.state.vt, app.state.vault, an(f"2026-12-22T{saat}"), lambda: 5)
    assert len(gonderimlerdeki(app)) == 1
    israr.kontrol_et(app.state.vt, app.state.vault, an("2026-12-22T11:50"), lambda: 5)
    assert len(gonderimlerdeki(app)) == 1
