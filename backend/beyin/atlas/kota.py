"""Her yeni çalışma bağlantısının kendi kota pencerelerini kullan."""

from beyin.harness import HarnessHatasi, Kota
from beyin.harness.modeller import varsayilan_model
from beyin.isler import IsErtelendi, simdi


def kontrol(saglayici, kota, zaman):
    kisa, hafta = kota.bes_saatlik, kota.haftalik
    engeller = []
    for pencere, esik in ((kisa, 51), (hafta, 1)):
        codex = saglayici == "codex"
        if not pencere or type(pencere.kalan_yuzde) is not int or not 0 <= pencere.kalan_yuzde <= 100:
            if codex:
                engeller.append(None)
            continue
        sifir = pencere.sifirlanma_zamani
        if type(sifir) is not int or sifir <= zaman:
            if codex or (sifir is None and pencere.kalan_yuzde < 10):
                engeller.append(None)
            continue
        if pencere.kalan_yuzde < (esik if codex else 10):
            engeller.append(sifir)
    if engeller:
        raise IsErtelendi(max((t for t in engeller if t), default=None))


async def model_sec(yonetici, ad=None):
    """Araştırma modeli. `ad`: arka plan seçimi (codex|opencode); verilmezse ana bağlantı."""
    ad = ad or yonetici.ana
    if ad not in ("codex", "opencode"):
        raise IsErtelendi()
    if ad == "opencode" and yonetici.opencode_arka_plan:
        # Owner kararı (2026-12-14): araştırma arka plan modeliyle (Muse Ember max). Bu ücretsiz modelin
        # kendi günlük sınırı vardır, OpenCode'un 5 saatlik/haftalık penceresinden yemez; sınır dolarsa
        # tur KotaDoldu ile biter ve iş ertelenir.
        try:
            await yonetici.adaptorler[ad].baslat()
            await yonetici.hazir_kota(ad)
        except (HarnessHatasi, TimeoutError, OSError) as hata:
            raise IsErtelendi() from hata
        return await yonetici.arka_plan_modeli("wiki", yonetici.opencode)
    try:
        await yonetici.adaptorler[ad].baslat()
        veri = await yonetici.hazir_kota(ad)
    except (HarnessHatasi, TimeoutError, OSError, TypeError, ValueError, AttributeError, KeyError):
        veri = Kota()
    kontrol(ad, veri, simdi())
    if ad == "codex":
        secim = varsayilan_model(await yonetici.modeller.liste())
        model, duzeyler = secim.id, secim.effortlar
    else:
        katalog = await yonetici.opencode.katalog()
        if not katalog:
            raise IsErtelendi()
        model = katalog["varsayilan"]["model"]
        duzeyler = next(m["effortlar"] for m in katalog["modeller"] if m["id"] == model)
    sira = ("low", "none", "off", "minimal", "medium", "high", "xhigh", "max")
    effort = next((e for e in sira if e in duzeyler), next(iter(duzeyler), None))
    if ad == "codex":
        if not effort:
            raise IsErtelendi()
        return await yonetici.modeller.ayarlar(effort=effort)
    return {"model": model, "effort": effort}
