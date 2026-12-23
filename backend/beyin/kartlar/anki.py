import html
import re
from collections.abc import Sequence

from .ayristir import Kart

KALIN = re.compile(r"\*\*(.+?)\*\*", re.DOTALL)


def anki_kacis(metin: str) -> str:
    return html.escape(metin, quote=True).replace("\t", "&#9;")


def anki_html(metin: str) -> str:
    temiz = metin.replace("\r\n", "\n").replace("\r", "\n")
    kacirilmis = anki_kacis(temiz)
    kacirilmis = KALIN.sub(r"<b>\1</b>", kacirilmis)
    return kacirilmis.replace("\n", "<br>")


def anki_metni_uret(proje_id: str, proje_adi: str, kartlar: Sequence[Kart]) -> str:
    deste = " ".join(proje_adi.splitlines()).replace("\t", " ").strip()
    satirlar = [
        "#separator:tab",
        "#html:true",
        "#notetype:Basic",
        f"#deck:{deste}",
        "#tags column:3",
    ]
    for kart in kartlar:
        on = anki_html(kart.soru)
        arka = anki_html(kart.cevap)
        if kart.kaynak:
            arka += f"<br><i>Kaynak: {anki_kacis(kart.kaynak)}</i>"
        etiketler = [f"ders::{proje_id}"]
        if kart.konu_id:
            konu_etiketi = re.sub(r"\s+", "-", kart.konu_id.strip())
            if konu_etiketi:
                etiketler.append(f"konu::{konu_etiketi}")
        satirlar.append(f"{on}\t{arka}\t{' '.join(etiketler)}")
    return "\n".join(satirlar) + "\n"
