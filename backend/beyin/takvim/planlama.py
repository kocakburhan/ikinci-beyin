"""Akıllı planlama önerisi için salt okunur yerleştirme algoritması."""

from datetime import date, timedelta

from . import zaman

ADIM_DK = 15
VARSAYILAN_SURE_DK = 60


def _dk(saat: str) -> int:
    return int(saat[:2]) * 60 + int(saat[3:])


def _saat_str(dakika: int) -> str:
    return f"{dakika // 60:02d}:{dakika % 60:02d}"


def _sessiz_araliklar(baslangic: str, bitis: str) -> list[tuple[int, int]]:
    bas, bit = _dk(baslangic), _dk(bitis)
    if bas == bit:
        return []
    if bas < bit:
        return [(bas, bit)]
    return [(0, bit), (bas, 1440)]


def _cakisma_var(bas: int, son: int, araliklar: list[tuple[int, int]]) -> bool:
    return any(bas < b_son and son > b_bas for b_bas, b_son in araliklar)


def _bos_saat_bul(bas_min: int, bit_max: int, sure: int, mesgul: list[tuple[int, int]]) -> int | None:
    if bas_min % ADIM_DK != 0:
        bas_min = ((bas_min + ADIM_DK - 1) // ADIM_DK) * ADIM_DK
    t = bas_min
    while t + sure <= bit_max:
        if not _cakisma_var(t, t + sure, mesgul):
            return t
        t += ADIM_DK
    return None


def plan_oner(
    takvim,
    ayar: dict,
    *,
    gorevler: list[str] | None = None,
    baslangic: date | None = None,
    gun_sayisi: int = 14,
    son: date | None = None,
    sureler: dict[str, int] | None = None,
) -> dict:
    bugun = takvim.bugun
    ilk_gun = max(bugun, baslangic) if baslangic is not None else bugun
    son_gun_aralik = ilk_gun + timedelta(days=gun_sayisi - 1)
    if son is not None:
        son_gun_aralik = min(son_gun_aralik, son)

    aralik_gunleri = list(zaman.gunler(ilk_gun, son_gun_aralik)) if ilk_gun <= son_gun_aralik else []
    aralik_kume = {g.isoformat() for g in aralik_gunleri}

    cal_bas = _dk(ayar["calisma_baslangic"])
    cal_bit = _dk(ayar["calisma_bitis"])
    sessiz = _sessiz_araliklar(ayar["sessiz_baslangic"], ayar["sessiz_bitis"])
    sinir_dk = ayar["gunluk_sinir_dk"]

    simdi_yerel = takvim.zaman.astimezone(zaman.ISTANBUL)
    simdi_dk = simdi_yerel.hour * 60 + simdi_yerel.minute
    bugun_bas = ((simdi_dk // ADIM_DK) + 1) * ADIM_DK

    if aralik_gunleri:
        etkinlikler = takvim.etkinlikler(ilk_gun, son_gun_aralik)
        ozetler = takvim.gun_ozetleri(ilk_gun, son_gun_aralik, etkinlikler, {})
        gun_yuku = {o["gun"]: o["planlanan_dk"] for o in ozetler}
    else:
        etkinlikler = []
        gun_yuku = {}

    dolu_etkinlik: dict[str, list[tuple[int, int]]] = {g: [] for g in aralik_kume}
    for e in etkinlikler:
        if e["oneri"] or not e["baslangic"]:
            continue
        ebas, eson = zaman.etkinlik_saatleri(e, date.fromisoformat(e["tekrar_gunu"]))
        for gun in aralik_gunleri:
            g_bas = zaman.an(gun)
            g_son = zaman.an(gun + zaman.GUN)
            kes_bas, kes_son = max(ebas, g_bas), min(eson, g_son)
            if kes_bas < kes_son:
                dolu_etkinlik[gun.isoformat()].append((
                    int((kes_bas - g_bas).total_seconds()) // 60,
                    int((kes_son - g_bas).total_seconds()) // 60,
                ))

    dolu_gorev: dict[str, list[tuple[str, int, int]]] = {g: [] for g in aralik_kume}
    for g in takvim.gorevler:
        if g["durum"] == "iptal" or not g["gun"] or not g["saat"]:
            continue
        g_bas = _dk(g["saat"])
        g_sure = g["sure"] or VARSAYILAN_SURE_DK
        g_son = g_bas + g_sure
        if g["gun"] in aralik_kume:
            dolu_gorev[g["gun"]].append((g["id"], g_bas, min(1440, g_son)))
        if g_son > 1440:
            ertesi = (date.fromisoformat(g["gun"]) + zaman.GUN).isoformat()
            if ertesi in aralik_kume:
                dolu_gorev[ertesi].append((g["id"], 0, min(1440, g_son - 1440)))

    dolu_oneri: dict[str, list[tuple[int, int]]] = {g: [] for g in aralik_kume}

    proje_sinav: dict[str, date] = {}
    bugun_str = bugun.isoformat()
    for s in takvim.kaynaklar.sinavlar:
        if s["tarih"] < bugun_str or not s["proje"]:
            continue
        st = date.fromisoformat(s["tarih"])
        if s["proje"] not in proje_sinav or st < proje_sinav[s["proje"]]:
            proje_sinav[s["proje"]] = st

    gorev_haritasi = {g["id"]: g for g in takvim.gorevler}
    yerlesmeyen = []
    secilenler = []
    if gorevler is None:
        secilenler = [g for g in takvim.gorevler if g["durum"] == "acik" and not g["oneri"] and not g["gun"]]
    else:
        for gid in dict.fromkeys(gorevler):
            g = gorev_haritasi.get(gid)
            if g is None or g["durum"] != "acik":
                yerlesmeyen.append({
                    "id": gid,
                    "baslik": g["baslik"] if g else "",
                    "neden": "bulunamadı",
                })
            else:
                secilenler.append(g)

    secilenler.sort(key=lambda g: (0, g["son_gun"]) if g["son_gun"] else (1, ""))

    oneriler = []
    for g in secilenler:
        sure = (sureler or {}).get(g["id"]) or g["sure"] or VARSAYILAN_SURE_DK
        ust = son_gun_aralik
        neden = f"{gun_sayisi} gün içinde uygun boşluk yok"
        if g["son_gun"]:
            sg = date.fromisoformat(g["son_gun"])
            if sg < ust:
                ust = sg
                neden = "Son günden önce boşluk yok"
        if g["proje"] and g["proje"] in proje_sinav:
            sinav_oncesi = proje_sinav[g["proje"]] - zaman.GUN
            if sinav_oncesi < ust:
                ust = sinav_oncesi
                neden = "Sınavdan önce boşluk yok"

        yer = None
        for gun in aralik_gunleri:
            if gun > ust:
                break
            g_str = gun.isoformat()
            eski_sure = g["sure"] or 0 if g["gun"] == g_str else 0
            if gun_yuku[g_str] - eski_sure + sure > sinir_dk:
                continue
            bas_min = max(cal_bas, bugun_bas) if gun == bugun else cal_bas
            mesgul = [
                *sessiz,
                *dolu_etkinlik[g_str],
                *dolu_oneri[g_str],
                *((b, s) for gid, b, s in dolu_gorev[g_str] if gid != g["id"]),
            ]
            saat_dk = _bos_saat_bul(bas_min, cal_bit, sure, mesgul)
            if saat_dk is not None:
                yer = (g_str, saat_dk)
                break

        if yer is None:
            yerlesmeyen.append({"id": g["id"], "baslik": g["baslik"], "neden": neden})
            continue

        yer_gun, yer_dk = yer
        if g["gun"] in gun_yuku and g["sure"]:
            gun_yuku[g["gun"]] -= g["sure"]
        gun_yuku[yer_gun] += sure
        if g["gun"]:
            if g["gun"] in dolu_gorev:
                dolu_gorev[g["gun"]] = [x for x in dolu_gorev[g["gun"]] if x[0] != g["id"]]
            ertesi = (date.fromisoformat(g["gun"]) + zaman.GUN).isoformat()
            if ertesi in dolu_gorev:
                dolu_gorev[ertesi] = [x for x in dolu_gorev[ertesi] if x[0] != g["id"]]
        dolu_oneri[yer_gun].append((yer_dk, yer_dk + sure))
        oneriler.append({
            "id": g["id"],
            "baslik": g["baslik"],
            "proje": g["proje"],
            "gun": yer_gun,
            "saat": _saat_str(yer_dk),
            "sure": sure,
        })

    return {
        "oneriler": oneriler,
        "yerlesmeyen": yerlesmeyen,
        "gunler": [
            {"gun": gun.isoformat(), "planlanan_dk": gun_yuku[gun.isoformat()], "sinir_dk": sinir_dk}
            for gun in aralik_gunleri
        ],
    }
