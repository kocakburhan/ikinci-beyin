import json
import secrets
from hashlib import sha256
from sqlite3 import Connection, Row
from time import time
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, Path, Request, Response
from pydantic import BaseModel, Field, StringConstraints
from webauthn import (
    base64url_to_bytes,
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import (
    parse_authentication_credential_json,
    parse_client_data_json,
)
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from beyin.db import Veritabani
from beyin.http import Hata, SayisalKimlik

router = APIRouter()
CEREZ = "beyin_oturum"
YIL = 365 * 24 * 60 * 60
PENCERE = 15 * 60
CHALLENGE_OMRU = 5 * 60
ESLESTIRME_OMRU = 30 * 60
ESLESTIRME_URETIM_PENCERESI = 60 * 60
ESLESTIRME_URETIM_SINIRI = 10
HASHER = PasswordHasher()
CihazAdi = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


def simdi() -> int:
    return int(time())


def ozet(deger: str) -> bytes:
    return sha256(deger.encode("utf-8")).digest()


def eslestirme_kodu_kaydet(
    db: Connection, cihaz_adi: str | None, bitis: int, ureten_cihaz_id: int | None = None,
) -> str:
    kod = secrets.token_urlsafe(32)
    db.execute("""
        INSERT INTO eslestirme (kod_ozeti, cihaz_adi, bitis, ureten_cihaz_id)
        VALUES (?, ?, ?, ?)
    """, (ozet(kod), cihaz_adi, bitis, ureten_cihaz_id))
    return kod


def eslestirme_kodu_uret(vt: Veritabani, cihaz_adi: str | None = None) -> str:
    with vt.baglan(yaz=True) as db:
        return eslestirme_kodu_kaydet(db, cihaz_adi, simdi() + 86400)


def cihaz_olustur(db: Connection, ad: str, zaman: int) -> tuple[int, str]:
    belirtec = secrets.token_urlsafe(32)
    cihaz_id = db.execute(
        "INSERT INTO cihaz (ad, olusturuldu) VALUES (?, ?)", (ad, zaman)
    ).lastrowid
    db.execute("INSERT INTO oturum VALUES (?, ?, ?, ?)",
               (ozet(belirtec), cihaz_id, zaman, zaman + YIL))
    return cihaz_id, belirtec


def oturum_cerezi(request: Request, response: Response, belirtec: str | None) -> None:
    ortak = dict(path="/api", httponly=True, secure=not request.app.state.ayarlar.gelistirme_modu,
                 samesite="strict")
    if belirtec is None:
        response.delete_cookie(CEREZ, **ortak)
    else:
        response.set_cookie(CEREZ, belirtec, max_age=YIL, **ortak)


def gerekli_oturum(request: Request) -> Row:
    belirtec = request.cookies.get(CEREZ, "")
    if len(belirtec) != 43:
        raise Hata(401, "oturum_gerekli", "Devam etmek için giriş yapın.")
    zaman = simdi()
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum = db.execute("""
            UPDATE oturum SET son_kullanim = ?, bitis = ?
            WHERE belirtec_ozeti = ? AND bitis > ?
            RETURNING cihaz_id, belirtec_ozeti, son_kullanim, bitis
        """, (zaman, zaman + YIL, ozet(belirtec), zaman)).fetchone()
    if oturum is None:
        raise Hata(401, "oturum_gerekli", "Devam etmek için giriş yapın.")
    request.state.oturum_yenile = belirtec
    return oturum


Oturum = Annotated[Row, Depends(gerekli_oturum)]


def istemci_ip(request: Request) -> str:
    # Ters vekil başlıklarına güvenme kararı ASGI sunucusunun yapılandırmasındadır.
    return request.client.host if request.client else "bilinmiyor"


def olay(db: Connection, ip: str, tur: str, sonuc: str, zaman: int) -> None:
    db.execute("INSERT INTO giris_olayi (ip, tur, sonuc, zaman) VALUES (?, ?, ?, ?)",
               (ip, tur, sonuc, zaman))


def kilit_hatasi(bekleme: int) -> Hata:
    return Hata(429, "giris_kilitli", "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin.",
                {"Retry-After": str(bekleme)})


def sinirli_giris(request: Request, response: Response, tur: str, dogrula) -> dict:
    ip = istemci_ip(request)
    vt = request.app.state.vt
    hata = None
    with vt.baglan(yaz=True) as db:
        zaman = simdi()
        sinir = db.execute("SELECT * FROM giris_siniri WHERE ip = ?", (ip,)).fetchone()
        if sinir and sinir["kilit_bitis"] > zaman:
            olay(db, ip, tur, "kilitli", zaman)
            hata = kilit_hatasi(sinir["kilit_bitis"] - zaman)
        else:
            ad = dogrula(db, zaman)
            if ad is not None:
                cihaz_id, belirtec = cihaz_olustur(db, ad, zaman)
                olay(db, ip, tur, "basarili", zaman)
            else:
                olay(db, ip, tur, "basarisiz", zaman)
                son_kilit = sinir["kilit_bitis"] if sinir else 0
                kilit_sayisi = sinir["kilit_sayisi"] if son_kilit > zaman - 86400 else 0
                deneme = db.execute("""
                    SELECT count(*) FROM giris_olayi
                    WHERE ip = ? AND tur IN ('eslestirme', 'sifre') AND sonuc = 'basarisiz'
                        AND zaman > ? AND zaman >= ?
                """, (ip, zaman - PENCERE, son_kilit)).fetchone()[0]
                hata = Hata(401, "giris_basarisiz", "Kod veya şifre geçersiz.")
                if deneme >= 5:
                    kilit_sayisi += 1
                    bekleme = PENCERE * (2 ** min(kilit_sayisi - 1, 5))
                    db.execute("""
                        INSERT INTO giris_siniri (ip, kilit_bitis, kilit_sayisi) VALUES (?, ?, ?)
                        ON CONFLICT(ip) DO UPDATE SET kilit_bitis = excluded.kilit_bitis,
                                                      kilit_sayisi = excluded.kilit_sayisi
                    """, (ip, zaman + bekleme, kilit_sayisi))
                    hata = kilit_hatasi(bekleme)
    if hata:
        raise hata
    oturum_cerezi(request, response, belirtec)
    return {"id": cihaz_id, "ad": ad}


class EslestirmeKodu(BaseModel):
    kod: Annotated[str, Field(min_length=1, max_length=256)]


class CihazEkleIstegi(BaseModel):
    cihaz_adi: CihazAdi | None = None


class EslestirmeIstegi(EslestirmeKodu, CihazEkleIstegi):
    pass


@router.post("/giris/eslestirme-baglantisi", status_code=201)
def eslestirme_baglantisi_uret(veri: CihazEkleIstegi, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        zaman = simdi()
        bitis = zaman + ESLESTIRME_OMRU
        sayi, ilk_bitis = db.execute("""
            SELECT count(*), min(bitis) FROM eslestirme
            WHERE ureten_cihaz_id IS NOT NULL AND bitis > ?
        """, (bitis - ESLESTIRME_URETIM_PENCERESI,)).fetchone()
        if sayi >= ESLESTIRME_URETIM_SINIRI:
            bekleme = ilk_bitis + ESLESTIRME_URETIM_PENCERESI - bitis
            raise Hata(429, "eslestirme_uretim_siniri",
                       "Çok fazla bağlantı oluşturdun. Biraz sonra tekrar dene.",
                       {"Retry-After": str(bekleme)})
        kod = eslestirme_kodu_kaydet(db, veri.cihaz_adi, bitis, oturum["cihaz_id"])
    return {"baglanti": f"{request.app.state.ayarlar.origin}/eslestir#{kod}", "bitis": bitis}


@router.post("/giris/eslestirme-baglantisi/iptal", status_code=204)
def eslestirme_baglantisini_iptal_et(veri: EslestirmeKodu, request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        zaman = simdi()
        sonuc = db.execute("""
            UPDATE eslestirme SET kullanildi = ?
            WHERE kod_ozeti = ? AND ureten_cihaz_id = ? AND kullanildi IS NULL AND bitis > ?
        """, (zaman, ozet(veri.kod), oturum["cihaz_id"], zaman))
        if not sonuc.rowcount:
            raise Hata(404, "etkin_baglanti_bulunamadi",
                       "Bağlantı artık etkin değil. Kullanılmış veya süresi dolmuş olabilir.")
    return Response(status_code=204)


@router.post("/giris/eslestir")
def eslestir(veri: EslestirmeIstegi, request: Request, response: Response):
    def dogrula(db, zaman):
        kayit = db.execute("""
            UPDATE eslestirme SET kullanildi = ?
            WHERE kod_ozeti = ? AND kullanildi IS NULL AND bitis > ?
            RETURNING cihaz_adi, ureten_cihaz_id
        """, (zaman, ozet(veri.kod), zaman)).fetchone()
        if kayit is not None:
            if kayit["ureten_cihaz_id"] is not None and kayit["cihaz_adi"]:
                return kayit["cihaz_adi"]
            return veri.cihaz_adi or kayit["cihaz_adi"] or "Yeni cihaz"
        return None

    return sinirli_giris(request, response, "eslestirme", dogrula)


class YedekSifre(BaseModel):
    sifre: Annotated[str, Field(min_length=10, max_length=1024)]


class SifreIstegi(BaseModel):
    sifre: Annotated[str, Field(min_length=1, max_length=1024)]
    cihaz_adi: CihazAdi


@router.put("/giris/yedek-sifre", status_code=204)
def yedek_sifre_ayarla(veri: YedekSifre, request: Request, oturum: Oturum):
    sifre_ozeti = HASHER.hash(veri.sifre)
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        db.execute("""
            INSERT INTO yedek_sifre VALUES (1, ?)
            ON CONFLICT(id) DO UPDATE SET ozet = excluded.ozet
        """, (sifre_ozeti,))
    return Response(status_code=204)


@router.delete("/giris/yedek-sifre", status_code=204)
def yedek_sifre_kaldir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        if (db.execute("SELECT 1 FROM yedek_sifre").fetchone()
                and not db.execute("SELECT 1 FROM passkey LIMIT 1").fetchone()):
            raise Hata(409, "son_giris_yontemi",
                       "Yedek şifreyi kaldırmadan önce bir giriş anahtarı ekle.")
        db.execute("DELETE FROM yedek_sifre")
    return Response(status_code=204)


@router.post("/giris/sifre")
def sifreyle_gir(veri: SifreIstegi, request: Request, response: Response):
    def dogrula(db, _zaman):
        kayit = db.execute("SELECT ozet FROM yedek_sifre").fetchone()
        if kayit is None:
            return None
        try:
            HASHER.verify(kayit["ozet"], veri.sifre)
        except VerifyMismatchError:
            return None
        return veri.cihaz_adi

    return sinirli_giris(request, response, "sifre", dogrula)


def oturum_kontrol(db: Connection, oturum: Row) -> None:
    if db.execute("SELECT 1 FROM oturum WHERE belirtec_ozeti = ? AND bitis > ?",
                  (oturum["belirtec_ozeti"], simdi())).fetchone() is None:
        raise Hata(401, "oturum_gerekli", "Devam etmek için giriş yapın.")


def aktif_cihazlar(db: Connection, cihaz_id: int | None = None):
    return db.execute("""
        SELECT c.id, c.ad, c.olusturuldu, o.son_kullanim, o.bitis
        FROM cihaz c JOIN oturum o ON o.cihaz_id = c.id
        WHERE c.iptal_edildi IS NULL AND o.bitis > ? AND (? IS NULL OR c.id = ?)
        ORDER BY o.son_kullanim DESC, c.id DESC
    """, (simdi(), cihaz_id, cihaz_id))


@router.get("/oturum")
def oturumu_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        cihaz = aktif_cihazlar(db, oturum["cihaz_id"]).fetchone()
        if cihaz is None:
            raise Hata(401, "oturum_gerekli", "Devam etmek için giriş yapın.")
        return dict(cihaz)


@router.get("/oturumlar")
def oturumlari_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return [
            dict(cihaz, bu_cihaz=cihaz["id"] == oturum["cihaz_id"])
            for cihaz in aktif_cihazlar(db)
        ]


def cihaz_iptal(request: Request, oturum: Row, cihaz_id: int):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        sonuc = db.execute("""
            UPDATE cihaz SET iptal_edildi = ? WHERE id = ? AND iptal_edildi IS NULL
        """, (simdi(), cihaz_id))
        if not sonuc.rowcount:
            raise Hata(404, "cihaz_bulunamadi", "Cihaz bulunamadı.")
        db.execute("DELETE FROM oturum WHERE cihaz_id = ?", (cihaz_id,))
        olay(db, istemci_ip(request), "cikis" if cihaz_id == oturum["cihaz_id"] else "iptal",
             "basarili", simdi())
    response = Response(status_code=204)
    if cihaz_id == oturum["cihaz_id"]:
        request.state.oturum_yenile = None
        oturum_cerezi(request, response, None)
    return response


@router.delete("/oturumlar/{id}", status_code=204)
def oturumu_iptal_et(id: SayisalKimlik, request: Request, oturum: Oturum):
    return cihaz_iptal(request, oturum, id)


@router.post("/cikis", status_code=204)
def cikis(request: Request, oturum: Oturum):
    return cihaz_iptal(request, oturum, oturum["cihaz_id"])


AnahtarKimligi = Annotated[str, Path(pattern=r"^(?:[0-9a-f]{2})+$")]


class AnahtarAdiIstegi(BaseModel):
    ad: CihazAdi


@router.get("/giris/anahtarlar")
def giris_anahtarlarini_getir(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan() as db:
        return [dict(anahtar, id=anahtar["id"].hex()) for anahtar in db.execute("""
            SELECT id, ad, olusturuldu, son_kullanim FROM passkey
            ORDER BY olusturuldu DESC, id
        """)]


@router.patch("/giris/anahtarlar/{id}", status_code=204)
def giris_anahtarini_adlandir(id: AnahtarKimligi, veri: AnahtarAdiIstegi, request: Request,
                            oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        sonuc = db.execute("UPDATE passkey SET ad = ? WHERE id = ?", (veri.ad, bytes.fromhex(id)))
        if not sonuc.rowcount:
            raise Hata(404, "anahtar_bulunamadi", "Giriş anahtarı bulunamadı.")
    return Response(status_code=204)


@router.delete("/giris/anahtarlar/{id}", status_code=204)
def giris_anahtarini_sil(id: AnahtarKimligi, request: Request, oturum: Oturum):
    kimlik = bytes.fromhex(id)
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        if not db.execute("SELECT 1 FROM passkey WHERE id = ?", (kimlik,)).fetchone():
            raise Hata(404, "anahtar_bulunamadi", "Giriş anahtarı bulunamadı.")
        if (not db.execute("SELECT 1 FROM passkey WHERE id <> ? LIMIT 1", (kimlik,)).fetchone()
                and not db.execute("SELECT 1 FROM yedek_sifre").fetchone()):
            raise Hata(409, "son_giris_yontemi",
                       "Son giriş anahtarını silersen tekrar giriş yapamazsın. "
                       "Önce başka bir anahtar ekle ya da yedek şifre belirle.")
        db.execute("DELETE FROM passkey WHERE id = ?", (kimlik,))
    return Response(status_code=204)


def challenge_kaydet(db: Connection, challenge: bytes, amac: str, oturum_ozeti=None):
    zaman = simdi()
    db.execute("DELETE FROM passkey_challenge WHERE bitis <= ?", (zaman,))
    db.execute("INSERT INTO passkey_challenge VALUES (?, ?, ?, ?)",
               (challenge, amac, oturum_ozeti, zaman + CHALLENGE_OMRU))


@router.post("/giris/passkey/kayit/baslat")
def passkey_kayit_baslat(request: Request, oturum: Oturum):
    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        kullanici = db.execute("SELECT tutamac FROM passkey_kullanici").fetchone()
        mevcut = [PublicKeyCredentialDescriptor(id=k["id"]) for k in db.execute("SELECT id FROM passkey")]
        secenekler = generate_registration_options(
            rp_id=request.app.state.ayarlar.rp_id, rp_name="İkinci Beyin",
            user_id=kullanici["tutamac"], user_name="kullanici", user_display_name="İkinci Beyin",
            authenticator_selection=AuthenticatorSelectionCriteria(
                resident_key=ResidentKeyRequirement.PREFERRED,
                user_verification=UserVerificationRequirement.PREFERRED,
            ),
            exclude_credentials=mevcut, timeout=CHALLENGE_OMRU * 1000,
        )
        challenge_kaydet(db, secenekler.challenge, "kayit", oturum["belirtec_ozeti"])
    return json.loads(options_to_json(secenekler))


@router.post("/giris/passkey/baslat")
def passkey_giris_baslat(request: Request):
    secenekler = generate_authentication_options(
        rp_id=request.app.state.ayarlar.rp_id, timeout=CHALLENGE_OMRU * 1000,
        user_verification=UserVerificationRequirement.PREFERRED,
    )
    with request.app.state.vt.baglan(yaz=True) as db:
        challenge_kaydet(db, secenekler.challenge, "giris")
    return json.loads(options_to_json(secenekler))


def challenge_tuket(request: Request, credential: dict, amac: str, oturum_ozeti=None) -> bytes:
    veri = credential["response"]["clientDataJSON"]
    if not isinstance(veri, str) or len(veri) > 8192:
        raise ValueError("Geçersiz doğrulama verisi.")
    client_data = parse_client_data_json(base64url_to_bytes(veri))
    with request.app.state.vt.baglan(yaz=True) as db:
        sonuc = db.execute("""
            DELETE FROM passkey_challenge
            WHERE challenge = ? AND amac = ? AND oturum_ozeti IS ? AND bitis > ?
        """, (client_data.challenge, amac, oturum_ozeti, simdi()))
    if not sonuc.rowcount or client_data.cross_origin:
        raise ValueError("Doğrulama isteği geçersiz.")
    return client_data.challenge


def passkey_hatasi(request: Request, tur: str) -> Hata:
    with request.app.state.vt.baglan(yaz=True) as db:
        olay(db, istemci_ip(request), tur, "basarisiz", simdi())
    return Hata(400 if tur == "passkey_kayit" else 401, "passkey_basarisiz",
                "Geçiş anahtarı doğrulanamadı. Lütfen tekrar deneyin.")


class PasskeyKayit(BaseModel):
    credential: dict


class PasskeyGiris(PasskeyKayit):
    cihaz_adi: CihazAdi


PASSKEY_HATALARI = (WebAuthnException, ValueError, TypeError, KeyError, IndexError, OverflowError)


@router.post("/giris/passkey/kayit/bitir", status_code=204)
def passkey_kayit_bitir(veri: PasskeyKayit, request: Request, oturum: Oturum):
    ayarlar = request.app.state.ayarlar
    try:
        challenge = challenge_tuket(request, veri.credential, "kayit", oturum["belirtec_ozeti"])
        sonuc = verify_registration_response(
            credential=veri.credential, expected_challenge=challenge,
            expected_origin=ayarlar.origin, expected_rp_id=ayarlar.rp_id,
        )
    except PASSKEY_HATALARI:
        raise passkey_hatasi(request, "passkey_kayit") from None

    with request.app.state.vt.baglan(yaz=True) as db:
        oturum_kontrol(db, oturum)
        cihaz = db.execute("SELECT ad FROM cihaz WHERE id = ?", (oturum["cihaz_id"],)).fetchone()
        eklendi = db.execute("""
            INSERT INTO passkey (id, acik_anahtar, sayac, olusturuldu, ad)
            VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
        """, (sonuc.credential_id, sonuc.credential_public_key, sonuc.sign_count,
              simdi(), cihaz["ad"])).rowcount
        if eklendi:
            olay(db, istemci_ip(request), "passkey_kayit", "basarili", simdi())
    if not eklendi:
        raise passkey_hatasi(request, "passkey_kayit")
    return Response(status_code=204)


@router.post("/giris/passkey/bitir")
def passkey_giris_bitir(veri: PasskeyGiris, request: Request, response: Response):
    ayarlar = request.app.state.ayarlar
    vt = request.app.state.vt
    try:
        challenge = challenge_tuket(request, veri.credential, "giris")
        credential = parse_authentication_credential_json(veri.credential)
        with vt.baglan(yaz=True) as db:
            anahtar = db.execute("SELECT * FROM passkey WHERE id = ?", (credential.raw_id,)).fetchone()
            kullanici = db.execute("SELECT tutamac FROM passkey_kullanici").fetchone()
            if anahtar is None or credential.response.user_handle != kullanici["tutamac"]:
                raise ValueError("Geçiş anahtarı bulunamadı.")
            sonuc = verify_authentication_response(
                credential=credential, expected_challenge=challenge,
                expected_origin=ayarlar.origin, expected_rp_id=ayarlar.rp_id,
                credential_public_key=anahtar["acik_anahtar"],
                credential_current_sign_count=anahtar["sayac"],
            )
            zaman = simdi()
            db.execute("UPDATE passkey SET sayac = ?, son_kullanim = ? WHERE id = ?",
                       (sonuc.new_sign_count, zaman, sonuc.credential_id))
            cihaz_id, belirtec = cihaz_olustur(db, veri.cihaz_adi, zaman)
            olay(db, istemci_ip(request), "passkey", "basarili", zaman)
    except PASSKEY_HATALARI:
        raise passkey_hatasi(request, "passkey") from None
    oturum_cerezi(request, response, belirtec)
    return {"id": cihaz_id, "ad": veri.cihaz_adi}
