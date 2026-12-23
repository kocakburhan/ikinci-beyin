from collections import Counter
from math import floor

# Haritada bir konum, bitişinden sonra bu kadar yıl solarak görünmeye devam eder
# (frontend/src/atlas-motoru/veri.ts SOLMA_YILI ile aynı olmalı).
SOLMA_YILI = 25
# Açılışta gösterilecek bölgenin en büyük ölçüsü (derece). Telefonda da dünya küresi yerine
# haritaya inilecek kadar dar olmalı (kure.ts ATLAS_ESIGI).
BOLGE_ENLEM, BOLGE_BOYLAM = 14, 26


def _tarihler(kayit):
    if kayit["tarih"]:
        yield kayit["tarih"]
    for alan in ("konumlar", "guzergah"):
        for nokta in kayit[alan]:
            yield nokta["tarih"]


def aralik(kayitlar):
    tarihler = [t for k in kayitlar for t in _tarihler(k)]
    if not tarihler:
        return None
    return {"baslangic": min(t["baslangic"] for t in tarihler),
            "bitis": max(t["bitis"] for t in tarihler)}


def _yogun_bolge(noktalar):
    """En çok kaydın toplandığı bölgenin sınırları.

    Bütün noktaları kapsayan kutu kullanılmaz: tek bir uzak kayıt (Japonya, ABD) kutuyu
    dünya boyuna çıkarır ve Atlas açılışta hiçbir yere yakınlaşmaz.
    """
    en_iyi = None
    for bati in sorted({boylam for _, boylam in noktalar}):
        serit = [(enlem, boylam) for enlem, boylam in noktalar if bati <= boylam <= bati + BOLGE_BOYLAM]
        for guney in sorted({enlem for enlem, _ in serit}):
            secilen = [n for n in serit if guney <= n[0] <= guney + BOLGE_ENLEM]
            enlemler, boylamlar = zip(*secilen)
            kayit = len(set().union(*(noktalar[n] for n in secilen)))
            alan = (max(enlemler) - min(enlemler)) * (max(boylamlar) - min(boylamlar))
            if en_iyi is None or (kayit, -alan) > en_iyi[0]:
                en_iyi = (kayit, -alan), {
                    "kuzey": max(enlemler), "guney": min(enlemler),
                    "dogu": max(boylamlar), "bati": min(boylamlar),
                }
    return en_iyi[1]


def yogun_donem(kayitlar):
    # Bir kayıt, kendisi veya duraklarından biri pencereyle kesişirse bir kez sayılır.
    # Önce o kayıt için olası pencere başlangıçlarını birleştir.
    fark = Counter()
    adaylar = set()
    for k in kayitlar:
        son = None
        for t in sorted(_tarihler(k), key=lambda t: t["baslangic"]):
            yil = floor(t["baslangic"])
            adaylar.add(yil)
            ilk, bitis = yil - 49, floor(t["bitis"]) + 1
            adaylar.add(bitis - 1)
            if son is None or ilk > son:
                fark[ilk] += 1
            else:
                fark[son] += 1
                bitis = max(bitis, son)
            fark[bitis] -= 1
            son = bitis
    if not adaylar:
        # Tarihsiz kasada K14'teki tam zaman aralığı.
        return {"yil": (-3399 + 2024) / 2, "aralik": {"baslangic": -3399, "bitis": 2024},
                "kadraj": None}
    en_fazla = sayi = 0
    for yil in sorted(adaylar | fark.keys()):
        sayi += fark[yil]
        if yil in adaylar and sayi > en_fazla:
            bas, en_fazla = yil, sayi

    def icinde(t):
        return t and t["baslangic"] < bas + 50 and t["bitis"] >= bas

    noktalar = {}  # koordinat -> o noktadaki kayıtlar
    for sira, k in enumerate(kayitlar):
        if k["koordinat"] and icinde(k["tarih"]):
            noktalar.setdefault(tuple(k["koordinat"]), set()).add(sira)
        for alan in ("konumlar", "guzergah"):
            for n in k[alan]:
                if icinde(n["tarih"]):
                    noktalar.setdefault(tuple(n["koordinat"]), set()).add(sira)
    kadraj = _yogun_bolge(noktalar) if noktalar else None
    return {"yil": _acilis_yili(kayitlar, bas), "aralik": {"baslangic": bas, "bitis": bas + 50},
            "kadraj": kadraj}


def _acilis_yili(kayitlar, bas):
    """Pencerede haritada en çok kaydın göründüğü yıl; eşitlikte tam o yıldaki kayıt
    sayısı, sonra pencerenin ortasına yakınlık. Haritadaki süzgeçle aynı kurallar
    (frontend/src/atlas-motoru/veri.ts): olay konumları bitişten sonra SOLMA_YILI solarak
    kalır, güzergâh başladıktan sonra görünür, kişinin yönetim merkezi yalnızca seçilince."""
    adaylar = []
    for k in kayitlar:
        if k.get("tip") == "donem":
            continue
        konumlar = [n["tarih"] for n in k["konumlar"]
                    if not (k.get("tip") == "kisi" and n.get("tur") == "yonetim-merkezi")]
        guzergah = [n["tarih"] for n in k["guzergah"]]
        if konumlar or guzergah:
            adaylar.append((k.get("tip") == "olay", konumlar, guzergah))

    def puan(yil):
        gorunur = tam = 0
        for olay, konumlar, guzergah in adaylar:
            basladi = [t for t in konumlar if t["baslangic"] < yil + 1]
            simdi = any(t["bitis"] >= yil for t in basladi)
            soluk = olay and any(t["bitis"] >= yil - SOLMA_YILI for t in basladi)
            yol = any(t["baslangic"] < yil + 1 for t in guzergah)
            gorunur += simdi or soluk or yol
            tam += simdi
        return gorunur, tam, -abs(yil - (bas + 25))

    return max(range(bas, bas + 50), key=puan)
