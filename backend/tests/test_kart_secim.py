"""Dinamik kart seçimi birim testleri ve 30 günlük benzetim (sözleşme §3)."""

import random
from datetime import UTC, datetime, timedelta

from beyin.kartlar import secim, zamanlama
from beyin.kartlar.ayristir import Kart
from beyin.kartlar.secim import GecmisKaydi, ZamanlamaBilgisi, kart_sirasi_sec, ozet_sayilari


def _kart(pid: str, kid: str, *, konu: str | None = None, kaynak: str | None = None) -> Kart:
    return Kart(
        proje_id=pid,
        kart_id=kid,
        soru=f"Soru {pid}-{kid}?",
        cevap=f"Cevap {pid}-{kid}.",
        konu_id=konu,
        kaynak=kaynak,
    )


def test_basit_kart_dinlenir_ve_sinirda_ya_da_sinavda_uyanir():
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    simdi_ts = int(simdi.timestamp())
    aralik = 30 * 86400  # 30 gün (>= 21 gün)
    vade_ts = simdi_ts - 5 * 86400  # 5 gün gecikmiş (<= 15 gün %50 sınırı)
    son_tekrar_ts = vade_ts - aralik

    kart = _kart("ders-1", "aa0001", konu="k1")
    zaman = ZamanlamaBilgisi(vade=vade_ts, durum="tekrar", son_tekrar=son_tekrar_ts)
    gecmis = [
        GecmisKaydi(1, "ders-1", "aa0001", son_tekrar_ts - 40 * 86400, 4, "2026-10-01"),
        GecmisKaydi(2, "ders-1", "aa0001", son_tekrar_ts, 4, "2026-11-17"),
    ]

    # Sınırın altında ve sınav yok -> dinlenir.
    sonuc = kart_sirasi_sec(
        ders_sirasi=["ders-1"],
        ders_kartlari={"ders-1": [kart]},
        zamanlamalar={("ders-1", "aa0001"): zaman},
        gecmis=gecmis,
        sinavlar={},
        konu_durumlari={},
        simdi=simdi,
        rng=random.Random(1),
    )
    assert sonuc.kartlar == ()
    assert sonuc.dinlenen == 1

    # Özet de dinlenen kartı vade olarak saymaz.
    ozet = ozet_sayilari(
        ders_kartlari={"ders-1": [kart]},
        zamanlamalar={("ders-1", "aa0001"): zaman},
        gecmis=gecmis,
        sinavlar={},
        haftalar={},
        simdi=simdi,
    )
    assert ozet["ders-1"].vade == 0
    assert ozet["ders-1"].dinlenen == 1

    # Gecikme son aralığın %50'sini aşınca (16 gün > 15 gün) uyanır.
    sonraki_zaman = simdi + timedelta(days=11)
    sonuc_uyan = kart_sirasi_sec(
        ders_sirasi=["ders-1"],
        ders_kartlari={"ders-1": [kart]},
        zamanlamalar={("ders-1", "aa0001"): zaman},
        gecmis=gecmis,
        sinavlar={},
        konu_durumlari={},
        simdi=sonraki_zaman,
        rng=random.Random(1),
    )
    assert [k.kart.kart_id for k in sonuc_uyan.kartlar] == ["aa0001"]
    assert sonuc_uyan.dinlenen == 0

    # Kapsamdaki sınava <=14 gün kalınca gecikme küçük olsa da uyanır.
    sonuc_sinav = kart_sirasi_sec(
        ders_sirasi=["ders-1"],
        ders_kartlari={"ders-1": [kart]},
        zamanlamalar={("ders-1", "aa0001"): zaman},
        gecmis=gecmis,
        sinavlar={"ders-1": {"tur": "Vize", "tarih": "2027-01-01", "kalan_gun": 10, "haftalar": None}},
        konu_durumlari={},
        simdi=simdi,
        rng=random.Random(1),
    )
    assert [k.kart.kart_id for k in sonuc_sinav.kartlar] == ["aa0001"]
    assert sonuc_sinav.kartlar[0].sebep == "sinav"


def test_yeni_kart_kotasi_harmanlama_ve_ayni_konu_ayirma():
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    simdi_ts = int(simdi.timestamp())

    # 5 vadeli (aynı konu k1'den 3 tane, k2'den 2 tane) + 2 yeni kart (farklı derslerde)
    d1_kartlar = [
        _kart("d1", f"00000{i}", konu="k1" if i <= 3 else "k2")
        for i in range(1, 6)
    ] + [_kart("d1", "00000a", konu="k3")]
    d2_kartlar = [_kart("d2", "00000b", konu="k4"), _kart("d2", "00000c", konu="k5")]
    d3_kartlar = [_kart("d3", "00000d", konu="k6"), _kart("d3", "00000e", konu="k7")]

    zamanlamalar = {
        ("d1", f"00000{i}"): ZamanlamaBilgisi(
            vade=simdi_ts - 86400, durum="tekrar", son_tekrar=simdi_ts - 5 * 86400
        )
        for i in range(1, 6)
    }

    # d2'de sınav var -> yeni kota önce d2'den, kalan d1 ve d3 arasında dönüşümlü.
    sonuc = kart_sirasi_sec(
        ders_sirasi=["d1", "d2", "d3"],
        ders_kartlari={"d1": d1_kartlar, "d2": d2_kartlar, "d3": d3_kartlar},
        zamanlamalar=zamanlamalar,
        gecmis=[],
        sinavlar={"d2": {"tur": "Final", "tarih": "2027-01-10", "kalan_gun": 19, "haftalar": None}},
        konu_durumlari={},
        kalan_gunluk_yeni=4,
        simdi=simdi,
        rng=random.Random(7),
    )

    yeniler = [k.kart for k in sonuc.kartlar if k.sebep == "yeni"]
    # Önce d2'nin 2 yenisi, sonra d1 ve d3 dönüşümlü (1 + 1).
    assert [k.proje_id for k in yeniler] == ["d2", "d2", "d1", "d3"]

    # Ardışık iki kart aynı konudan olmamalı (mümkün olduğu için).
    konular = [k.kart.konu_id for k in sonuc.kartlar]
    for a, b in zip(konular, konular[1:]):
        if a is not None and b is not None:
            assert a != b


def test_sure_butcesi_gosterim_cezasi_ve_alistirma():
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    simdi_ts = int(simdi.timestamp())

    k1 = _kart("d1", "000001", konu="zayif-k")
    k2 = _kart("d1", "000002", konu="zayif-k")
    k3 = _kart("d1", "000003", konu="zayif-k")
    zamanlamalar = {
        ("d1", "000001"): ZamanlamaBilgisi(vade=simdi_ts - 3600, durum="tekrar", son_tekrar=simdi_ts - 86400),
        ("d1", "000002"): ZamanlamaBilgisi(vade=simdi_ts - 3600, durum="tekrar", son_tekrar=simdi_ts - 86400),
        ("d1", "000003"): ZamanlamaBilgisi(vade=simdi_ts + 5 * 86400, durum="tekrar", son_tekrar=simdi_ts - 86400),
    }
    # k1 son 1 saatte gösterilmiş ama cevaplanmamış -> k2'nin arkasına düşmeli.
    gosterimler = {("d1", "000001"): simdi_ts - 1800}
    gecmis = [
        GecmisKaydi(1, "d1", "000001", simdi_ts - 86400, 3, "2026-12-21", sure_ms=180_000),
        GecmisKaydi(2, "d1", "000002", simdi_ts - 86400, 3, "2026-12-21", sure_ms=180_000),
    ]

    # Konu süzgecinde vadesi gelmemiş ama zayıf k3 alıştırma olarak gelir.
    sonuc = kart_sirasi_sec(
        ders_sirasi=["d1"],
        ders_kartlari={"d1": [k1, k2, k3]},
        zamanlamalar=zamanlamalar,
        gecmis=gecmis,
        sinavlar={},
        konu_durumlari={"zayif-k": "zayif"},
        gosterimler=gosterimler,
        simdi=simdi,
        rng=random.Random(3),
        konu_id="zayif-k",
    )
    assert [k.kart.kart_id for k in sonuc.kartlar] == ["000002", "000001", "000003"]
    assert sonuc.kartlar[2].alistirma is True
    assert sonuc.kartlar[0].alistirma is False

    # sure_dk=5 (300 sn) bütçesine 180 sn'lik kartlardan yalnızca 1 tane sığar.
    sinirli = kart_sirasi_sec(
        ders_sirasi=["d1"],
        ders_kartlari={"d1": [k1, k2, k3]},
        zamanlamalar=zamanlamalar,
        gecmis=gecmis,
        sinavlar={},
        konu_durumlari={"zayif-k": "zayif"},
        gosterimler=gosterimler,
        simdi=simdi,
        rng=random.Random(3),
        konu_id="zayif-k",
        sure_dk=5,
    )
    assert len(sinirli.kartlar) == 1
    assert sinirli.tahmini_dk == 3


def test_benzetim_3_ders_200_kart_30_gun_bir_sinav():
    """Sözleşme §3 benzetimi: 3 ders, 200 kart, 30 gün, 1 sınav.

    Doğrulanan özellikler:
    (a) 3-4 ile cevaplanan kart aynı gün yeniden gelmiyor.
    (b) Basit kart dinleniyor ama gecikme sınırını aşınca geliyor.
    (c) Art arda iki girişte sıra farklı.
    (d) Sınav kapsamı öne geçiyor.
    (e) Hiçbir kart sonsuza dek aç kalmıyor.
    """
    sch = zamanlama.zamanlayici("v2")
    baslangic = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)

    ders_sirasi = ["osmanli", "selcuklu", "avrupa"]
    sayilar = {"osmanli": 70, "selcuklu": 65, "avrupa": 65}  # toplam 200 kart
    ders_kartlari: dict[str, list[Kart]] = {}
    konu_durumlari: dict[str, str] = {}
    haftalar = {
        "osmanli": [
            {"hafta": 1, "konu": "Kuruluş", "kaynaklar": [], "konular": ["osmanli-k0", "osmanli-k1"]},
            {"hafta": 2, "konu": "Yükselme", "kaynaklar": [], "konular": ["osmanli-k2", "osmanli-k3"]},
            {"hafta": 3, "konu": "Kurumlar", "kaynaklar": [], "konular": ["osmanli-k4"]},
        ],
        "selcuklu": [],
        "avrupa": [],
    }
    for pid in ders_sirasi:
        liste = []
        for i in range(sayilar[pid]):
            konu = f"{pid}-k{i % 7}"
            konu_durumlari[konu] = "zayif" if i % 7 == 0 else ("orta" if i % 7 == 1 else "iyi")
            liste.append(_kart(pid, f"{i:06x}", konu=konu))
        ders_kartlari[pid] = liste

    # Bazı kartları başlangıçta "basit kart" yap (2x4, 22 gün aralık, 5. günde vadesi gelecek)
    # böylece 30 günlük pencerede hem dinlendiğini hem %50 gecikme sınırını (11 gün -> 16. gün)
    # aşarak uyandığını gözlemleriz.
    zamanlamalar: dict[tuple[str, str], ZamanlamaBilgisi] = {}
    fsrs_durumu: dict[tuple[str, str], str] = {}
    gecmis: list[GecmisKaydi] = []
    kayit_id = 1

    basit_anahtar = ("avrupa", f"{0:06x}")
    basit_vade = int((baslangic + timedelta(days=4)).timestamp())
    basit_aralik = 22 * 86400
    basit_son_tekrar = basit_vade - basit_aralik
    zamanlamalar[basit_anahtar] = ZamanlamaBilgisi(
        vade=basit_vade, durum="tekrar", son_tekrar=basit_son_tekrar
    )
    gecmis.append(GecmisKaydi(kayit_id, "avrupa", basit_anahtar[1], basit_son_tekrar - 25 * 86400, 4, "2026-10-19"))
    kayit_id += 1
    gecmis.append(GecmisKaydi(kayit_id, "avrupa", basit_anahtar[1], basit_son_tekrar, 4, "2026-11-13"))
    kayit_id += 1

    sinav_gunu = 20  # 20. günde osmanli sınavı (hafta 1-2 kapsamda)
    basit_dinlendi = False
    basit_uyandi = False
    farkli_sira_goruldu = False
    sinav_one_gecti = False
    gorulen_kartlar: set[tuple[str, str]] = {basit_anahtar}
    cevap_rng = random.Random(2026)

    for gun_no in range(30):
        simdi = baslangic + timedelta(days=gun_no)
        bugun_str = zamanlama.yerel_gun(simdi)
        sinavlar = {}
        if gun_no <= sinav_gunu:
            sinavlar["osmanli"] = {
                "tur": "Vize",
                "tarih": (baslangic + timedelta(days=sinav_gunu)).date().isoformat(),
                "kalan_gun": sinav_gunu - gun_no,
                "kapsam": "Hafta 1-2",
                "haftalar": {1, 2},
            }

        # (c) Art arda iki girişte (vadeli kartlar varken) sıra farklı olmalı.
        giris1 = kart_sirasi_sec(
            ders_sirasi=ders_sirasi,
            ders_kartlari=ders_kartlari,
            zamanlamalar=zamanlamalar,
            gecmis=gecmis,
            sinavlar=sinavlar,
            konu_durumlari=konu_durumlari,
            haftalar=haftalar,
            kalan_gunluk_yeni=20,
            simdi=simdi,
            rng=random.Random(1000 + gun_no * 2),
            limit=40,
        )
        giris2 = kart_sirasi_sec(
            ders_sirasi=ders_sirasi,
            ders_kartlari=ders_kartlari,
            zamanlamalar=zamanlamalar,
            gecmis=gecmis,
            sinavlar=sinavlar,
            konu_durumlari=konu_durumlari,
            haftalar=haftalar,
            kalan_gunluk_yeni=20,
            simdi=simdi,
            rng=random.Random(1000 + gun_no * 2 + 1),
            limit=40,
        )
        sira1 = [(k.kart.proje_id, k.kart.kart_id) for k in giris1.kartlar]
        sira2 = [(k.kart.proje_id, k.kart.kart_id) for k in giris2.kartlar]
        if len(sira1) >= 5 and sira1 != sira2:
            farkli_sira_goruldu = True

        # (b) Basit kart 4..14. günler arasında dinlenmeli, 16. günden sonra uyanmalı.
        if gun_no == 6:
            assert basit_anahtar not in sira1
            assert giris1.dinlenen >= 1
            basit_dinlendi = True
        if gun_no >= 16 and basit_anahtar in sira1:
            basit_uyandi = True

        # (d) Sınav kapsamındaki vadeli kartlar diğer vadeli kartların önüne geçmeli.
        if gun_no <= sinav_gunu:
            vadeliler = [k for k in giris1.kartlar if k.sebep != "yeni"]
            sinav_indeks = [i for i, k in enumerate(vadeliler) if k.sebep == "sinav"]
            diger_indeks = [i for i, k in enumerate(vadeliler) if k.sebep != "sinav"]
            if sinav_indeks and diger_indeks:
                assert sum(sinav_indeks) / len(sinav_indeks) < sum(diger_indeks) / len(diger_indeks)
                sinav_one_gecti = True

        # Kullanıcı günün sırasındaki kartları cevaplıyor.
        bugun_34: set[tuple[str, str]] = set()
        for oge in giris1.kartlar:
            anahtar = (oge.kart.proje_id, oge.kart.kart_id)
            gorulen_kartlar.add(anahtar)
            derece = cevap_rng.choices([1, 2, 3, 4], weights=[1, 2, 5, 2])[0]
            yeni_kart, yeni_durum, _ = zamanlama.tekrar_uygula(
                fsrs_durumu.get(anahtar), oge.kart.kart_id, derece, simdi, zamanlayici_=sch
            )
            fsrs_durumu[anahtar] = yeni_kart.to_json()
            zamanlamalar[anahtar] = ZamanlamaBilgisi(
                vade=int(yeni_kart.due.timestamp()),
                durum=yeni_durum,
                son_tekrar=int(simdi.timestamp()),
            )
            gecmis.append(
                GecmisKaydi(kayit_id, oge.kart.proje_id, oge.kart.kart_id, int(simdi.timestamp()), derece, bugun_str, 15_000)
            )
            kayit_id += 1
            if derece in (3, 4):
                bugun_34.add(anahtar)

        # (a) Aynı gün 1 saat sonra yeniden girildiğinde 3-4 ile cevaplanan hiçbir kart gelmemeli.
        ayni_gun_sonra = kart_sirasi_sec(
            ders_sirasi=ders_sirasi,
            ders_kartlari=ders_kartlari,
            zamanlamalar=zamanlamalar,
            gecmis=gecmis,
            sinavlar=sinavlar,
            konu_durumlari=konu_durumlari,
            haftalar=haftalar,
            kalan_gunluk_yeni=0,
            simdi=simdi + timedelta(hours=1),
            rng=random.Random(9999 + gun_no),
            limit=100,
        )
        gelenler = {(k.kart.proje_id, k.kart.kart_id) for k in ayni_gun_sonra.kartlar}
        assert gelenler.isdisjoint(bugun_34)

    assert basit_dinlendi, "Basit kart dinlenmedi."
    assert basit_uyandi, "Basit kart gecikme sınırını aşınca uyanmadı."
    assert farkli_sira_goruldu, "Art arda iki girişte sıra farklılaşmadı."
    assert sinav_one_gecti, "Sınav kapsamı öne geçmedi."
    # (e) 30 gün sonunda 200 kartın tamamı en az bir kez gösterilmiş olmalı (aç kalan yok).
    assert len(gorulen_kartlar) == 200


def test_sure_secilince_en_az_bir_kart_gelir_ve_uzak_sinav_yeni_kartlari_tuketmez():
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    kartlar = {pid: [_kart(pid, f"{pid[-1]}0000{i}") for i in range(3)] for pid in ("d1", "d2")}
    sonuc = kart_sirasi_sec(
        ders_sirasi=["d1", "d2"],
        ders_kartlari=kartlar,
        zamanlamalar={},
        gecmis=[GecmisKaydi(1, "d1", "eski00", 0, 3, "2026-12-01", sure_ms=600_000)],
        sinavlar={"d2": {"tur": "Final", "tarih": "2027-06-01", "kalan_gun": 161, "haftalar": None}},
        konu_durumlari={},
        kalan_gunluk_yeni=2,
        simdi=simdi,
        rng=random.Random(1),
        sure_dk=5,
    )
    assert [k.kart.proje_id for k in sonuc.kartlar] == ["d1"]
    assert sonuc.tahmini_dk == 3
    assert sonuc.kalan_yeni == 1


def test_bugun_bilinen_kart_ozette_en_erken_yarin_gorunur():
    simdi = datetime(2026, 12, 22, 10, 0, tzinfo=UTC)
    ts = int(simdi.timestamp())
    ozet = ozet_sayilari(
        ders_kartlari={"d1": [_kart("d1", "000001")]},
        zamanlamalar={("d1", "000001"): ZamanlamaBilgisi(vade=ts + 600, durum="ogreniliyor", son_tekrar=ts)},
        gecmis=[GecmisKaydi(1, "d1", "000001", ts, 3, "2026-12-22")],
        sinavlar={},
        haftalar={},
        simdi=simdi,
    )
    assert ozet["d1"].vade == 0
    assert ozet["d1"].sonraki_vade == int(datetime(2026, 12, 22, 21, 0, tzinfo=UTC).timestamp())
