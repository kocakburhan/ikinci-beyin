import json
import re
import sqlite3
from datetime import date, datetime
from typing import Annotated
from urllib.parse import quote

import yaml
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from beyin.giris import Oturum, oturum_kontrol
from beyin.http import Hata
from beyin.icerik.taslaklar import tarih_oku
from beyin.kartlar.zamanlama import ISTANBUL, simdi_utc
from beyin.kaynak.depo import CITEKEY, ayir, markdown, oku, vault_yaz
from beyin.projeler import GORUNUR_PROJE
from beyin.yazim.depo import STILLER, Goruntu, proje_alanini_yaz

router = APIRouter()

_PID = r"[a-z0-9]+(?:-[a-z0-9]+)*"
ANAHTAR_DESENI = re.compile(
    rf"^(?:ders:{_PID}:(?:sinav|haftalar|hoca-vurgu)"
    rf"|ders:{_PID}:(?:kapsam|bicim):[^:/]+?:\d{{4}}-\d{{2}}-\d{{2}}"
    rf"|yazim:{_PID}:(?:teslim|soru|atif)"
    rf"|profil:(?:calisma-tarzi|okul)"
    rf"|kaynak:[a-z0-9][a-z0-9-]{{0,199}}:kunye|kaynak:kunyeler"
    rf"|atlas:sorular)$"
)
HOCA_BASLIGI = "Hocanın vurguları"


class BilgiGuncelle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    degerler: dict[str, Annotated[str, Field(max_length=20_000)]] = Field(max_length=10)


def _gecersiz():
    return Hata(422, "gecersiz_istek", "Gönderilen bilgiler eksik veya geçersiz.")


def _bulunamadi():
    return Hata(404, "bulunamadi", "Eksik bilgi bulunamadı.")


def _anahtari_dogrula(anahtar: str) -> str:
    if not ANAHTAR_DESENI.fullmatch(anahtar):
        raise _bulunamadi()
    parcalar = anahtar.split(":")
    kimlik = parcalar[1] if parcalar[0] in ("ders", "yazim") else None
    if kimlik is not None and len(kimlik) > 80:
        raise _bulunamadi()
    if parcalar[0] == "ders" and len(parcalar) == 5:
        tur = parcalar[3]
        if not tur or tur != tur.strip():
            raise _bulunamadi()
        try:
            date.fromisoformat(parcalar[4])
        except ValueError:
            raise _bulunamadi() from None
    return anahtar


def _bos(deger) -> bool:
    # YAML'da `sinif: 3` gibi sayılar da dolu bilgidir.
    return deger is None or deger is False or (
        not deger.strip() if isinstance(deger, str) else deger in ([], {})
    )


def _anahtar_parcasi(tur: str) -> str:
    """Sınav türü adres parçasıdır; ayraç karakterleri anahtarı bozmasın."""
    return re.sub(r"[:/\s]+", "-", tur).strip("-") or "sinav"


def _bas_harf_buyuk(metin: str) -> str:
    return ("İ" if metin[0] == "i" else metin[0].upper()) + metin[1:]


def _alan(ad, etiket, tur, zorunlu=True, secenekler=None):
    alan = {"ad": ad, "etiket": etiket, "tur": tur}
    if secenekler is not None:
        alan["secenekler"] = secenekler
    alan["zorunlu"] = zorunlu
    return alan


def _oku(vault, yol):
    """(metin | None, üst bilgi, gövde). Okunamayan dosya boş sayılır."""
    try:
        hedef = vault.yol(yol)
    except Hata:
        return None, {}, ""
    if not hedef.is_file():
        return None, {}, ""
    try:
        metin = oku(hedef)
    except (Hata, OSError, UnicodeError):
        return None, {}, ""
    try:
        ust, govde = ayir(metin)
    except (Hata, ValueError, yaml.YAMLError, RecursionError):
        return metin, {}, metin
    return metin, ust or {}, govde


def _bolum(govde: str, baslik: str) -> str | None:
    eslesme = re.search(rf"^##[ \t]+{re.escape(baslik)}[ \t]*$", govde, re.M)
    if eslesme is None:
        return None
    bas = eslesme.end()
    if bas < len(govde) and govde[bas] == "\n":
        bas += 1
    sonraki = re.search(r"^##[ \t]+", govde[bas:], re.M)
    son = bas + sonraki.start() if sonraki else len(govde)
    return govde[bas:son]


def _bolumu_yaz(govde: str, baslik: str, yeni_metin: str) -> str:
    satirlar = govde.splitlines(keepends=True)
    bas_idx = None
    son_idx = len(satirlar)
    for i, satir in enumerate(satirlar):
        if re.fullmatch(rf"##[ \t]+{re.escape(baslik)}[ \t]*\r?\n?", satir.rstrip("\r\n")):
            bas_idx = i
        elif bas_idx is not None and re.match(r"##[ \t]+", satir):
            son_idx = i
            break
    icerik = f"\n{yeni_metin.strip()}\n" + ("\n" if son_idx < len(satirlar) else "")
    if bas_idx is None:
        if govde.strip():
            return govde.rstrip("\n") + f"\n\n## {baslik}\n\n{yeni_metin.strip()}\n"
        return f"\n## {baslik}\n\n{yeni_metin.strip()}\n"
    return "".join(satirlar[: bas_idx + 1]) + icerik + "".join(satirlar[son_idx:])


def _ekle(sonuc, sira, anahtar, onem, baslik, neden, sure, proje, alanlar, adres, baglam):
    oge = {
        "anahtar": anahtar,
        "onem": onem,
        "baslik": baslik,
        "neden": neden,
        "sure": sure,
        "proje_id": proje["id"] if proje else None,
        "proje_adi": proje["ad"] if proje else None,
        "alanlar": alanlar,
        "adres": adres,
    }
    sonuc.append((sira, oge, baglam))


def _kaynak_kunye_bilgileri(db, vault):
    """citekey -> (kunye_eksik, baslik). Kasa dosyası veritabanına göre önceliklidir."""
    sonuc = {}
    kok = vault.yol("kaynaklar")
    if kok.is_dir():
        for dizin in sorted(kok.iterdir(), key=lambda p: p.name):
            if (
                not dizin.is_dir()
                or dizin.is_symlink()
                or not CITEKEY.fullmatch(dizin.name)
            ):
                continue
            _, ust, _ = _oku(vault, f"kaynaklar/{dizin.name}/kaynak.md")
            baslik = ust.get("baslik") if isinstance(ust.get("baslik"), str) else None
            sonuc[dizin.name] = (ust.get("kunye_eksik") is True, baslik)
    try:
        satirlar = db.execute(
            "SELECT citekey, kunye FROM kaynak WHERE durum = 'kaydet'"
        ).fetchall()
    except sqlite3.Error:
        satirlar = []
    for satir in satirlar:
        if satir["citekey"] in sonuc:
            continue
        try:
            kunye = json.loads(satir["kunye"])
        except (TypeError, ValueError):
            continue
        if isinstance(kunye, dict) and kunye.get("kunye_eksik") is True:
            baslik = kunye.get("baslik") if isinstance(kunye.get("baslik"), str) else None
            sonuc[satir["citekey"]] = (True, baslik)
    return sonuc


def _atlas_acik_soru_var(db, vault) -> bool:
    try:
        if db.execute("SELECT 1 FROM atlas_soru WHERE durum = 'acik' LIMIT 1").fetchone():
            return True
    except sqlite3.Error:
        pass
    kok = vault.yol("atlas/sorular")
    if not kok.is_dir():
        return False
    for dosya in sorted(kok.glob("*.md")):
        if dosya.is_symlink() or not dosya.is_file():
            continue
        _, ust, _ = _oku(vault, f"atlas/sorular/{dosya.name}")
        if ust.get("durum") == "acik":
            return True
    return False


def _ham_ogeler(db, vault, simdi: datetime):
    """Belirtilen anda koşulu oluşan öğeler (erteleme/bilmiyorum süzgeci olmadan)."""
    bugun = simdi.astimezone(ISTANBUL).date()
    sonuc = []
    projeler = [dict(s) for s in db.execute(
        GORUNUR_PROJE + " AND p.arsivli = 0 ORDER BY p.id"
    ).fetchall()]

    for proje in projeler:
        pid = proje["id"]
        if proje["tur"] == "ders":
            _, ust, govde = _oku(vault, f"dersler/{pid}/ders.md")
            ham_sinavlar = ust.get("sinavlar") if isinstance(ust.get("sinavlar"), list) else []
            gecerli = []
            for giris in ham_sinavlar:
                if not isinstance(giris, dict):
                    continue
                tarih = tarih_oku(giris.get("tarih"))
                tur = giris.get("tur")
                if tarih is None or not isinstance(tur, str) or not tur.strip():
                    continue
                if date.fromisoformat(tarih) >= bugun:
                    gecerli.append((tur.strip(), tarih, giris))
            gecerli.sort(key=lambda kayit: (kayit[1], kayit[0]))
            if not gecerli:
                _ekle(
                    sonuc, 0, f"ders:{pid}:sinav", 1, "Sınavını ekle",
                    "Sınav tarihini bilmeden kartlarını sınava göre sıralayamıyorum.",
                    "20 saniye", proje,
                    [
                        _alan("tur", "Sınav türü", "metin"),
                        _alan("tarih", "Sınav tarihi", "tarih"),
                        _alan("bicim", "Sınav biçimi", "secim", False, ["klasik", "test", "karma"]),
                        _alan("kapsam", "Kapsam (biliyorsan)", "metin", False),
                    ],
                    None, {"tur": "sinav_ekle", "proje_id": pid},
                )
            gorulen = set()
            for tur, tarih, giris in gecerli:
                if _bos(giris.get("kapsam")):
                    anahtar = f"ders:{pid}:kapsam:{_anahtar_parcasi(tur)}:{tarih}"
                    if anahtar not in gorulen:
                        gorulen.add(anahtar)
                        _ekle(
                            sonuc, 1, anahtar, 1, f"{_bas_harf_buyuk(tur)} kapsamı eksik",
                            "Kapsamı bilmeden hangi kartların sınavda çıkacağını önceliklendiremiyorum.",
                            "10 saniye", proje,
                            [_alan("kapsam", "Kapsam", "metin")],
                            None, {"tur": "kapsam", "proje_id": pid, "sinav_turu": tur, "tarih": tarih},
                        )
                if _bos(giris.get("bicim")):
                    anahtar = f"ders:{pid}:bicim:{_anahtar_parcasi(tur)}:{tarih}"
                    if anahtar not in gorulen:
                        gorulen.add(anahtar)
                        _ekle(
                            sonuc, 3, anahtar, 2, "Sınav biçimi eksik",
                            "Biçimi bilmeden hazırladığım deneme sınavı gerçek sınavdan farklı olabilir.",
                            "5 saniye", proje,
                            [_alan("bicim", "Sınav biçimi", "secim", secenekler=["klasik", "test", "karma"])],
                            None, {"tur": "bicim", "proje_id": pid, "sinav_turu": tur, "tarih": tarih},
                        )
            if not isinstance(ust.get("haftalar"), list) or not ust.get("haftalar"):
                _ekle(
                    sonuc, 2, f"ders:{pid}:haftalar", 1, "Ders haftaları eksik",
                    "Haftaları girmeden hangi kartların hangi haftaya ait olduğunu bilemem.",
                    "1 dakika", proje, [],
                    f"/projeler/{quote(pid, safe='')}/haftalar",
                    {"tur": "haftalar", "proje_id": pid},
                )
            bolum = _bolum(govde, HOCA_BASLIGI)
            if bolum is None or not bolum.strip():
                _ekle(
                    sonuc, 4, f"ders:{pid}:hoca-vurgu", 2, "Hocanın vurguları boş",
                    "Hocanın vurgularını bilmeden önemli konuları ayırt edemiyorum.",
                    "1 dakika", proje,
                    [_alan("vurgular", "Hocanın vurguları", "uzun_metin")],
                    None, {"tur": "hoca-vurgu", "proje_id": pid},
                )
        elif proje["tur"] == "yazim":
            _, ust, _ = _oku(vault, f"yazim/{pid}/proje.md")
            if tarih_oku(ust.get("teslim")) is None:
                _ekle(
                    sonuc, 5, f"yazim:{pid}:teslim", 1, "Teslim tarihi eksik",
                    "Teslim tarihini bilmeden yazımın kalan süresini hesaplayamıyorum.",
                    "10 saniye", proje,
                    [_alan("teslim", "Teslim tarihi", "tarih")],
                    None, {"tur": "teslim", "proje_id": pid},
                )
            asama = ust.get("asama") if type(ust.get("asama")) is int else 0
            if _bos(ust.get("arastirma_sorusu")) and asama >= 1:
                _ekle(
                    sonuc, 6, f"yazim:{pid}:soru", 2, "Araştırma sorusu eksik",
                    "Araştırma sorusu olmadan bölümlerin neye cevap vereceğini netleştiremiyorum.",
                    "1 dakika", proje,
                    [_alan("arastirma_sorusu", "Araştırma sorusu", "uzun_metin")],
                    None, {"tur": "soru", "proje_id": pid},
                )
            if ust.get("atif_stili") not in STILLER:
                _ekle(
                    sonuc, 7, f"yazim:{pid}:atif", 2, "Atıf stili seçilmedi",
                    "Atıf stilini bilmeden kaynakçayı ve atıfları doğru biçimde hazırlayamıyorum.",
                    "10 saniye", proje, [],
                    f"/projeler/{quote(pid, safe='')}/yazim",
                    {"tur": "atif", "proje_id": pid},
                )

    # Profil: çalışma tarzı
    metin, ust, govde = _oku(vault, "profil/calisma-tarzi.md")
    govde_anlamli = "\n".join(
        satir for satir in govde.splitlines() if satir.strip() and not satir.lstrip().startswith("#")
    ).strip()
    ortak = {"id", "tip", "baslik", "esanlamlar", "etiketler", "durum", "olusturan", "guncellendi"}
    ust_ekstra = any(not _bos(ust.get(alan)) and ust.get(alan) not in ([], {}) for alan in ust if alan not in ortak)
    if metin is None or (not govde_anlamli and not ust_ekstra):
        _ekle(
            sonuc, 8, "profil:calisma-tarzi", 1, "Çalışma tarzın eksik",
            "Nasıl çalıştığını bilmeden sana uygun sürede ve biçimde hatırlatma yapamıyorum.",
            "30 saniye", None,
            [
                _alan("gunluk_sure", "Günlük çalışma süren", "metin"),
                _alan("verimli_saat", "En verimli olduğun saatler", "metin"),
                _alan("ogrenme_bicimi", "Nasıl öğreniyorsun?", "uzun_metin"),
            ],
            None, {"tur": "calisma-tarzi"},
        )

    # Profil: okul
    _, ust, _ = _oku(vault, "profil/ben.md")
    eksik_okul_adlari = []
    if _bos(ust.get("universite")):
        eksik_okul_adlari.append("universite")
    if _bos(ust.get("sinif")):
        eksik_okul_adlari.append("sinif")
    if eksik_okul_adlari:
        _ekle(
            sonuc, 9, "profil:okul", 2, "Okul bilgisi eksik",
            "Okul bilgini bilmeden sana uygun örnekler veremiyorum.",
            "10 saniye", None,
            [
                _alan("universite", "Üniversiten", "metin"),
                _alan("sinif", "Sınıfın", "metin"),
            ],
            None, {"tur": "okul", "zorunlu_alanlar": eksik_okul_adlari},
        )

    eksik_kunyeler = [
        (citekey, baslik)
        for citekey, (eksik, baslik) in sorted(_kaynak_kunye_bilgileri(db, vault).items()) if eksik
    ]
    if len(eksik_kunyeler) > 1:
        # Onlarca kaynak listeyi boğmasın: hepsi tek satırda toplanır.
        _ekle(
            sonuc, 10, "kaynak:kunyeler", 3, f"{len(eksik_kunyeler)} kaynağın künyesini tamamla",
            "Künyesi eksik kaynakları kaynakçanda doğru gösteremiyorum. Yazılarında kullandıklarından başlayabilirsin.",
            "Kaynak başına 1 dakika", None, [],
            "/kutuphane?sekme=kunye_eksik",
            {"tur": "kunye"},
        )
        eksik_kunyeler = []
    for citekey, baslik in eksik_kunyeler:
        _ekle(
            sonuc, 10, f"kaynak:{citekey}:kunye", 3,
            f"{baslik} künyesi eksik" if baslik else "Kaynak künyesi eksik",
            "Künyesi eksik kaynağı kaynakçanda doğru gösteremiyorum.",
            "1 dakika", None, [],
            f"/kutuphane?kaynak={quote(citekey, safe='')}",
            {"tur": "kunye", "citekey": citekey},
        )

    if _atlas_acik_soru_var(db, vault):
        _ekle(
            sonuc, 11, "atlas:sorular", 3, "Atlas'ta açık sorular var",
            "Açık soruları cevaplamadan atlas kayıtlarındaki eksikler kapanmıyor.",
            "1 dakika", None, [], "/atlas", {"tur": "atlas"},
        )

    sonuc.sort(key=lambda kayit: (kayit[1]["onem"], kayit[0], kayit[1]["proje_id"] or "", kayit[1]["anahtar"]))
    return sonuc


def gorunur_ogeler(db, vault, simdi: datetime):
    simdi_ts = int(simdi.timestamp())
    gizli = {}
    try:
        for satir in db.execute("SELECT anahtar, ertelendi, gecersiz FROM eksik_bilgi"):
            gizli[satir["anahtar"]] = (satir["ertelendi"], satir["gecersiz"])
    except sqlite3.Error:
        gizli = {}
    sonuc = []
    for _, oge, _ in _ham_ogeler(db, vault, simdi):
        ertelendi, gecersiz = gizli.get(oge["anahtar"], (None, 0))
        if gecersiz:
            continue
        if ertelendi is not None and ertelendi > simdi_ts:
            continue
        sonuc.append(oge)
    return sonuc


def _liste_sonucu(db, vault, simdi: datetime):
    ogeler = gorunur_ogeler(db, vault, simdi)
    return {
        "toplam": len(ogeler),
        "onemli": sum(1 for oge in ogeler if oge["onem"] == 1),
        "ogeler": ogeler,
    }


def _degerleri_dogrula(alanlar, degerler, zorunlu_adlar=None):
    tanim = {alan["ad"]: alan for alan in alanlar}
    if set(degerler) - set(tanim):
        raise _gecersiz()
    sonuc = {}
    for ad, alan in tanim.items():
        zorunlu = alan["zorunlu"] if zorunlu_adlar is None else ad in zorunlu_adlar
        if ad not in degerler:
            if zorunlu:
                raise _gecersiz()
            continue
        deger = degerler[ad]
        if not isinstance(deger, str):
            raise _gecersiz()
        temiz = deger.strip()
        if zorunlu and not temiz:
            raise _gecersiz()
        if not temiz:
            continue
        sinir = 20_000 if alan["tur"] == "uzun_metin" else 2_000
        if len(temiz) > sinir:
            raise _gecersiz()
        if alan["tur"] == "tarih" and tarih_oku(temiz) is None:
            raise _gecersiz()
        if alan["tur"] == "secim" and temiz not in alan.get("secenekler", []):
            raise _gecersiz()
        if alan["tur"] in ("metin", "secim", "tarih") and ("\n" in temiz or "\r" in temiz):
            raise _gecersiz()
        if ad == "tur" and any(karakter in temiz for karakter in ":/"):
            raise _gecersiz()
        sonuc[ad] = temiz
    return sonuc


def _dosyayi_guncelle(vault, yol, simdi, mesaj, degistir, varsayilan_ust=None, varsayilan_govde=""):
    metin, ust, govde = _oku(vault, yol)
    if metin is None:
        try:
            var_mi = vault.yol(yol).is_file()
        except Hata:
            var_mi = False
        if var_mi:
            # Var olan ama okunamayan dosyanın üzerine yeni dosya yazma.
            raise _gecersiz()
        ust = dict(varsayilan_ust or {})
        govde = varsayilan_govde
    elif metin.startswith("---") and not ust and not re.match(r"---\s*\n---", metin):
        # Üst bilgisi okunamayan dosyaya ikinci bir üst bilgi eklenmez.
        raise Hata(422, "dosya_okunamadi", "Bu bilginin dosyası okunamadı. Sohbette düzelttirebilirsin.")
    yeni_govde = degistir(ust, govde)
    if "guncellendi" in ust:
        ust["guncellendi"] = simdi.astimezone(ISTANBUL).date().isoformat()
    yeni = markdown(ust, yeni_govde)
    if yeni == metin:
        return False
    vault_yaz(vault, yol, yeni)
    vault._commit(mesaj, "kullanici", (yol,))
    return True


def _yazim_alanini_yaz(vault, pid, alan, deger):
    yol = f"yazim/{pid}/proje.md"
    goruntu = Goruntu(vault)
    nesne = dict(goruntu.dosyalar(yol)).get(yol)
    metin = goruntu.metin(nesne) if nesne else None
    yeni = proje_alanini_yaz(pid, metin, alan, deger)
    if yeni == metin:
        return False
    goruntu.degisiklikleri_kaydet({yol: (metin, yeni)}, "Yazım bilgisi güncellendi")
    return True


def _sinavi_bul(ust, tur, tarih):
    sinavlar = ust.get("sinavlar")
    if not isinstance(sinavlar, list):
        return None
    for giris in sinavlar:
        if (
            isinstance(giris, dict)
            and isinstance(giris.get("tur"), str)
            and giris["tur"].strip() == tur
            and tarih_oku(giris.get("tarih")) == tarih
        ):
            return giris
    return None


def _degeri_yaz(vault, baglam, degerler, simdi):
    tur = baglam["tur"]
    if tur == "sinav_ekle":
        pid = baglam["proje_id"]
        tarih = degerler["tarih"]
        if date.fromisoformat(tarih) < simdi.astimezone(ISTANBUL).date():
            raise _gecersiz()

        def degistir(ust, govde):
            sinavlar = ust.get("sinavlar")
            if not isinstance(sinavlar, list):
                sinavlar = []
                ust["sinavlar"] = sinavlar
            sinavlar.append({
                "tur": degerler["tur"],
                "tarih": tarih,
                **{ad: degerler[ad] for ad in ("bicim", "kapsam") if ad in degerler},
            })
            return govde

        _dosyayi_guncelle(
            vault, f"dersler/{pid}/ders.md", simdi, "Sınav bilgisi eklendi", degistir,
            varsayilan_ust={"id": pid, "tip": "ders"},
        )
    elif tur in ("kapsam", "bicim"):
        pid = baglam["proje_id"]

        def degistir(ust, govde):
            giris = _sinavi_bul(ust, baglam["sinav_turu"], baglam["tarih"])
            if giris is None:
                raise Hata(409, "bilgi_dolu", "Bu bilgi zaten tamamlanmış görünüyor.")
            giris[tur] = degerler[tur]
            return govde

        _dosyayi_guncelle(
            vault, f"dersler/{pid}/ders.md", simdi,
            "Sınav kapsamı güncellendi" if tur == "kapsam" else "Sınav biçimi güncellendi",
            degistir, varsayilan_ust={"id": pid, "tip": "ders"},
        )
    elif tur == "hoca-vurgu":
        pid = baglam["proje_id"]
        _dosyayi_guncelle(
            vault, f"dersler/{pid}/ders.md", simdi, "Hocanın vurguları eklendi",
            lambda ust, govde: _bolumu_yaz(govde, HOCA_BASLIGI, degerler["vurgular"]),
            varsayilan_ust={"id": pid, "tip": "ders"},
        )
    elif tur == "teslim":
        _yazim_alanini_yaz(vault, baglam["proje_id"], "teslim", degerler["teslim"])
    elif tur == "soru":
        _yazim_alanini_yaz(vault, baglam["proje_id"], "arastirma_sorusu", degerler["arastirma_sorusu"])
    elif tur == "okul":
        varsayilan_ust = {
            "id": "profil-ben", "tip": "profil", "baslik": "Ben", "esanlamlar": [],
            "etiketler": ["profil"], "durum": "onayli", "olusturan": "kullanici",
            "guncellendi": simdi.astimezone(ISTANBUL).date().isoformat(),
        }

        def degistir(ust, govde):
            if not ust:
                ust.update(varsayilan_ust)
            ust.update(degerler)
            return govde

        _dosyayi_guncelle(
            vault, "profil/ben.md", simdi, "Okul bilgisi eklendi", degistir,
            varsayilan_ust=varsayilan_ust,
            varsayilan_govde="\n# Ben\n",
        )
    elif tur == "calisma-tarzi":
        govde_yeni = (
            "\n# Çalışma tarzım\n"
            f"\n## Günlük süre\n\n{degerler['gunluk_sure']}\n"
            f"\n## En verimli saat\n\n{degerler['verimli_saat']}\n"
            f"\n## Nasıl öğrenirim\n\n{degerler['ogrenme_bicimi']}\n"
        )
        varsayilan_ust = {
            "id": "profil-calisma-tarzi", "tip": "profil", "baslik": "Çalışma tarzım",
            "esanlamlar": [], "etiketler": ["profil"], "durum": "onayli",
            "olusturan": "kullanici",
            "guncellendi": simdi.astimezone(ISTANBUL).date().isoformat(),
        }

        def degistir(ust, govde):
            if not ust:
                ust.update(varsayilan_ust)
            return govde_yeni

        _dosyayi_guncelle(
            vault, "profil/calisma-tarzi.md", simdi, "Çalışma tarzı eklendi", degistir,
            varsayilan_ust=varsayilan_ust,
            varsayilan_govde="\n",
        )
    else:
        raise _gecersiz()


@router.get("/eksik-bilgiler")
def eksik_bilgileri_getir(request: Request, oturum: Oturum):
    vault = request.app.state.vault
    with request.app.state.vt.baglan() as db:
        return _liste_sonucu(db, vault, simdi_utc())


@router.post("/eksik-bilgiler/{anahtar}")
def bilgi_kaydet(anahtar: str, veri: BilgiGuncelle, request: Request, oturum: Oturum):
    _anahtari_dogrula(anahtar)
    vault = request.app.state.vault
    simdi = simdi_utc()
    with vault.kilit(), request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        bulunan = None
        for _, oge, baglam in _ham_ogeler(db, vault, simdi):
            if oge["anahtar"] == anahtar:
                bulunan = (oge, baglam)
                break
        if bulunan is None:
            raise Hata(409, "bilgi_dolu", "Bu bilgi zaten tamamlanmış görünüyor.")
        oge, baglam = bulunan
        if not oge["alanlar"]:
            raise _gecersiz()
        degerler = _degerleri_dogrula(oge["alanlar"], veri.degerler, baglam.get("zorunlu_alanlar"))
        _degeri_yaz(vault, baglam, degerler, simdi)
        db.execute("DELETE FROM eksik_bilgi WHERE anahtar = ?", (anahtar,))
    with request.app.state.vt.baglan() as db:
        return _liste_sonucu(db, vault, simdi_utc())


@router.post("/eksik-bilgiler/{anahtar}/ertele")
def bilgi_ertele(anahtar: str, request: Request, oturum: Oturum):
    _anahtari_dogrula(anahtar)
    vault = request.app.state.vault
    simdi = simdi_utc()
    simdi_ts = int(simdi.timestamp())
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        oge = next((o for _, o, _ in _ham_ogeler(db, vault, simdi) if o["anahtar"] == anahtar), None)
        if oge is None:
            raise Hata(409, "bilgi_dolu", "Bu bilgi zaten tamamlanmış görünüyor.")
        bekleme = 6 * 3600 if oge["onem"] == 1 else 24 * 3600
        db.execute("""
            INSERT INTO eksik_bilgi (anahtar, ertelendi, gecersiz, guncellendi)
            VALUES (?, ?, 0, ?)
            ON CONFLICT(anahtar) DO UPDATE SET ertelendi = excluded.ertelendi,
                guncellendi = excluded.guncellendi
        """, (anahtar, simdi_ts + bekleme, simdi_ts))
    with request.app.state.vt.baglan() as db:
        return _liste_sonucu(db, vault, simdi_utc())


@router.post("/eksik-bilgiler/{anahtar}/bilmiyorum")
def bilgi_bilmiyorum(anahtar: str, request: Request, oturum: Oturum):
    _anahtari_dogrula(anahtar)
    vault = request.app.state.vault
    simdi = simdi_utc()
    simdi_ts = int(simdi.timestamp())
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        oge = next((o for _, o, _ in _ham_ogeler(db, vault, simdi) if o["anahtar"] == anahtar), None)
        if oge is None:
            raise Hata(409, "bilgi_dolu", "Bu bilgi zaten tamamlanmış görünüyor.")
        db.execute("""
            INSERT INTO eksik_bilgi (anahtar, ertelendi, gecersiz, guncellendi)
            VALUES (?, NULL, 1, ?)
            ON CONFLICT(anahtar) DO UPDATE SET ertelendi = NULL, gecersiz = 1,
                guncellendi = excluded.guncellendi
        """, (anahtar, simdi_ts))
    with request.app.state.vt.baglan() as db:
        return _liste_sonucu(db, vault, simdi_utc())
