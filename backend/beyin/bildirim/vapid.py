import base64
import re
from urllib.parse import urlsplit

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

PUSH_SUNUCULARI = {
    "android.googleapis.com", "fcm.googleapis.com", "updates.push.services.mozilla.com",
}


def kodla(veri: bytes) -> str:
    return base64.urlsafe_b64encode(veri).decode().rstrip("=")


def anahtar_coz(deger: str, boyut: int) -> bytes:
    if not re.fullmatch(r"[A-Za-z0-9_-]+={0,2}", deger):
        raise ValueError("Geçersiz anahtar.")
    sade = deger.rstrip("=")
    veri = base64.urlsafe_b64decode(sade + "=" * (-len(sade) % 4))
    if len(veri) != boyut or kodla(veri) != sade:
        raise ValueError("Geçersiz anahtar.")
    return veri


def acik_anahtar(anahtar: ec.EllipticCurvePrivateKey) -> str:
    return kodla(anahtar.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))


def anahtar_uret() -> tuple[str, str]:
    anahtar = ec.generate_private_key(ec.SECP256R1())
    ozel = anahtar.private_numbers().private_value.to_bytes(32, "big")
    return acik_anahtar(anahtar), kodla(ozel)


def endpoint_gecerli(endpoint: str) -> bool:
    if any(not 33 <= ord(karakter) <= 126 for karakter in endpoint) or "\\" in endpoint:
        return False
    try:
        url = urlsplit(endpoint)
        host = url.hostname or ""
        if url.scheme != "https" or url.netloc not in {host, f"{host}:443"}:
            return False
        return bool(url.path.strip("/") and not url.fragment and (
            host in PUSH_SUNUCULARI
            or host.endswith((".push.apple.com", ".notify.windows.com"))
        ))
    except ValueError:
        return False
