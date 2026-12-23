from collections import defaultdict
from decimal import Decimal
from itertools import groupby

from beyin.kaynak.depo import markdown, vault_yaz

from .depo import git_bas, sinavlari_oku, wiki_konusu

PROFIL_YOLU = "profil/zayif-konular.md"


def sinav_sonuclari(vault, bas):
    return [
        (proje, dosya, konu, sinav.ust["tarih"], oran)
        for proje, dosya, sinav in sinavlari_oku(vault, bas)
        if sinav.ust["tarih"] is not None
        for konu, oran in sinav.konu_sonuclari.items()
    ]


def _agirlikli_oranlar(satirlar):
    gruplar = defaultdict(list)
    for satir in satirlar:
        proje, _, konu, tarih, oran = tuple(satir)
        gruplar[konu].append((tarih, oran, proje))
    sonuc = {}
    for konu, sinavlar in gruplar.items():
        # En eski farklı tarih 1 ağırlık alır; aynı günkü sınavlar eşit ağırlıktadır.
        tarihli = sorted(sinavlar)
        pay = payda = 0
        for agirlik, (tarih, grup) in enumerate(groupby(tarihli, key=lambda sinav: sinav[0]), 1):
            oranlar = [Decimal(str(oran)) for _, oran, _ in grup]
            pay += agirlik * sum(oranlar)
            payda += agirlik * len(oranlar)
        sonuc[konu] = dict(
            oran=pay / payda,
            sayi=len(sinavlar),
            son_tarih=max(tarih for tarih, _, _ in sinavlar),
            projeler=sorted({proje for _, _, proje in sinavlar}),
        )
    return sonuc


def deneme_oranlari(satirlar):
    """Eşiksiz deneme oranı: konu -> {oran, sayi, son_tarih, projeler}."""
    return {
        konu: dict(ozet, oran=float(ozet["oran"]))
        for konu, ozet in _agirlikli_oranlar(satirlar).items()
    }


def hesapla(satirlar, konular):
    sonuc = []
    for konu, ozet in _agirlikli_oranlar(satirlar).items():
        if ozet["oran"] < Decimal("0.7"):
            wiki = wiki_konusu(konular, konu)
            sonuc.append(dict(konu=konu, baslik=wiki["baslik"], yol=wiki["yol"],
                              oran=float(ozet["oran"]), son_tarih=ozet["son_tarih"],
                              sinav_sayisi=ozet["sayi"]))
    return sorted(sonuc, key=lambda kayit: (kayit["oran"], kayit["konu"]))


def deneme_satirlari(vt, vault, proje_id=None):
    """Git başına önbelleklenmiş sınav sonuç satırları."""
    bas = git_bas(vault)
    with vt.baglan() as db:
        db.execute("BEGIN")
        kayit = db.execute("SELECT git_bas FROM sinav_zayif_konu_bas WHERE tek = 1").fetchone()
        if kayit and kayit[0] == bas:
            satirlar = db.execute("""
                SELECT * FROM sinav_zayif_konu WHERE ? IS NULL OR proje_id = ?
            """, (proje_id, proje_id)).fetchall()
            return [tuple(satir) for satir in satirlar]
    satirlar = sinav_sonuclari(vault, bas)
    with vt.baglan(yaz=True) as db:
        onbellegi_yaz(db, bas, satirlar)
    return [satir for satir in satirlar if proje_id is None or satir[0] == proje_id]


def listele(vt, vault, proje_id):
    # Döngüsel import olmaması için gecikmeli: konu, deneme satırlarına buradan erişir.
    from beyin.ogrenme.konu import konu_durumlari

    sonuc = []
    for konu in konu_durumlari(vt, vault, proje_id):
        if konu["durum"] != "zayif":
            continue
        sonuc.append({
            "konu": konu["konu"],
            "baslik": konu["baslik"],
            "yol": konu["yol"],
            "oran": konu["oran"],
            "son_tarih": konu["deneme"]["son_tarih"],
            "sinav_sayisi": konu["deneme"]["sayi"],
            "kart": konu["kart"],
            "test": konu["test"],
            "projeler": konu["projeler"],
        })
    return sonuc


def onbellegi_yaz(db, bas, satirlar):
    db.execute("DELETE FROM sinav_zayif_konu")
    db.executemany("INSERT INTO sinav_zayif_konu VALUES (?, ?, ?, ?, ?)",
                   [tuple(satir) for satir in satirlar])
    db.execute("""
        INSERT INTO sinav_zayif_konu_bas VALUES (1, ?)
        ON CONFLICT(tek) DO UPDATE SET git_bas = excluded.git_bas
    """, (bas,))


def profili_yaz(vt, vault):
    """Çağıran vault kilidini tutar. Dönen veri önbellekte birlikte saklanır."""
    from beyin.ogrenme.konu import konu_durumlari

    bas = git_bas(vault)
    satirlar = sinav_sonuclari(vault, bas)
    durumlar = konu_durumlari(vt, vault, deneme_satirlari=satirlar)
    satir = []
    for konu in durumlar:
        if konu["durum"] != "zayif":
            continue
        kayit = f"- [[{konu['konu']}]] · %{100 * konu['oran']:.1f}"
        if konu["deneme"]["son_tarih"]:
            kayit += f" · Son sınav {konu['deneme']['son_tarih']}"
        satir.append(kayit)
    govde = "# Zayıf konular\n\n" + ("\n".join(satir) if satir else "Zayıf konu kaydı yok.") + "\n"
    vault_yaz(vault, PROFIL_YOLU, markdown({"tip": "profil", "uretilen": "sistem"}, govde))
    commit = vault._commit("Zayıf konular güncellendi", "sistem", (PROFIL_YOLU,))
    return commit or bas, satirlar
