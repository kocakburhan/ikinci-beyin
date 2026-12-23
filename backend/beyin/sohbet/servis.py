import asyncio
import json
import logging
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass, field
from datetime import datetime
from sqlite3 import Row

from beyin import baglam
from beyin.arama.anlam import YerelGomucu
from beyin.db import Veritabani
from beyin.giris import oturum_kontrol, simdi
from beyin.harness import BaglantiHazirDegil, HarnessHatasi, Kota, KotaDoldu, OturumBulunamadi, Tur, TurDurumu
from beyin.harness.yonetim import BAGLANTI_ADLARI, HarnessYoneticisi, kota_uyarisi
from beyin.takvim.baglam import takvim_metni
from beyin.yazim.koruma import kullanici_alanlarini_koru
from beyin.http import Hata
from beyin.projeler import GORUNUR_PROJE, Harness
from beyin.tarih.ayristir import MILADI_AY_ADLARI
from beyin.vault import Vault
from beyin.zamanlayici import ISTANBUL

from .gorseller import mesaja_bagla, modele_hazirla
from .kartlar import Kartlar, kart_kaydet, kart_verisi, yalnizca_takvim
from .kopya import SohbetKopyasi, sohbet_ajan_dizini

logger = logging.getLogger(__name__)
KESILDI = "Cevap hazırlanırken çalışma kesildi."
TUR_HATASI = "Cevap hazırlanırken bir sorun oluştu."
CAKISMA_MESAJI = "Sen de aynı dosyayı düzenlediğin için senin sürümün korundu; asistanın değişiklikleri uygulanmadı."
BAGLANTI_YENILENIYOR = "Beyin bağlantısı yenilenemedi. Biraz sonra yeniden deneyin."
SUREN_OTURUM_NOTU = "[Not: Dosyalar yenilenmiş olabilir, yazmadan önce güncel hâlini oku.]"
SIRADA = "Beyin başka bir cevap hazırlıyor. Bu sohbet sırada."
GORSEL_ISTEMI = "Ekteki görsele bak."
TUR_SURESI = 900
# Sohbet turu süre ile değil sessizlikle kesilir: ajan ilerleme gösterdiği sürece çalışır,
# bu kadar süre hiçbir olay gelmezse takılmış sayılır. Üst sınır yalnızca kaçak turlara karşıdır.
SESSIZLIK_SURESI = 900
SOHBET_TUR_UST_SINIRI = 3 * 3600
# Arka plan turları (kaynak işleme, görsel okuma, bakım) en yüksek düşünme düzeyinde çalışır;
# owner kararı: kalite süreden önemli. Sınır yalnızca takılan bir turun kuyruğu sonsuza dek tutmasını önler.
ARKA_PLAN_TUR_SURESI = 6 * 3600
EN_FAZLA_ADIM = 50
GUN_ADLARI = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")
SAAT_EKLERI = ("da", "de", "de", "te", "te", "te", "da", "de", "de", "da")
ONLUK_EKLERI = ("da", "da", "de", "da", "ta", "de")


def _kota_doldu_metni(harness: Harness, yenilenme: int | None, zaman: int) -> str:
    metin = f"{BAGLANTI_ADLARI[harness]} kotası doldu."
    if yenilenme is None:
        return metin
    yerel = datetime.fromtimestamp(yenilenme, ISTANBUL)
    bugun = datetime.fromtimestamp(zaman, ISTANBUL).date()
    gun = ("Bugün" if yerel.date() == bugun else
           f"{yerel.day} {MILADI_AY_ADLARI[yerel.month]} {GUN_ADLARI[yerel.weekday()]}")
    onluk, birlik = divmod(yerel.minute or yerel.hour, 10)
    ek = SAAT_EKLERI[birlik] if birlik else ONLUK_EKLERI[onluk]
    return f"{metin} {gun} {yerel:%H:%M}'{ek} yenilenecek."



def sohbet_kayitlarini_sil(db, id):
    db.execute("""
        DELETE FROM degisiklik_karti WHERE mesaj_id IN (SELECT id FROM mesaj WHERE sohbet_id = ?)
    """, (id,))
    db.execute("DELETE FROM sohbet_turu WHERE sohbet_id = ?", (id,))
    # Dosyalar, kayıt silindikten sonra görsel eklenirken temizlenir (gorseller.yetimleri_sil).
    db.execute("DELETE FROM sohbet_gorseli WHERE sohbet_id = ?", (id,))
    db.execute("DELETE FROM mesaj WHERE sohbet_id = ?", (id,))
    db.execute("DELETE FROM sohbet WHERE id = ?", (id,))


@dataclass
class CanliTur:
    id: int
    sohbet_id: int
    mesaj_id: int
    parcalar: list[str] = field(default_factory=list)
    adimlar: list[str] = field(default_factory=list)
    durum: str = "sirada"
    kesme: asyncio.Event = field(default_factory=asyncio.Event)
    gorev: asyncio.Task | None = None
    gorsel_var: bool = False

    def adim_ekle(self, metin: str | None) -> None:
        adim = (metin or "").strip()
        if (
            adim
            and len(self.adimlar) < EN_FAZLA_ADIM
            and (not self.adimlar or self.adimlar[-1] != adim)
        ):
            self.adimlar.append(adim)


class Sohbetler:
    def __init__(self, vt: Veritabani, vault: Vault, harness: HarnessYoneticisi, ayarlar=None):
        self.ayarlar = ayarlar
        self.vt = vt
        self.vault = vault
        self.harness = harness
        self.kartlar = Kartlar(vt, vault)
        self.kopya = SohbetKopyasi(vault)
        self.harness.kasa_ayarla(
            self.kopya.kok,
            sohbet_ajan_dizini(ayarlar, self.kopya.kok),
            surdurme_notu=SUREN_OTURUM_NOTU,
        )
        self.kilit = asyncio.Lock()
        self.silme_kilidi = asyncio.Lock()
        self.aktif: dict[int, CanliTur] = {}
        self.aboneler: dict[int, set[asyncio.Queue]] = {}
        self.kapaniyor = False
        # Durduğu doğrulanamayan ajan: (harness, oturum).
        self._ajan_belirsiz: tuple[Harness, str | None] | None = None

    def _sohbet(self, id: int) -> Row:
        with self.vt.baglan() as db:
            sohbet = db.execute("""
                SELECT s.*, p.ad AS proje_adi, p.tur AS proje_turu,
                    (SELECT count(*) FROM proje WHERE ad = p.ad) = 1 AS proje_adi_tekil
                FROM sohbet s LEFT JOIN proje p ON p.id = s.proje_id WHERE s.id = ?
            """, (id,)).fetchone()
        if sohbet is None:
            raise Hata(404, "sohbet_bulunamadi", "Sohbet bulunamadı.")
        return sohbet

    def _son_tur(self, sohbet_id: int) -> dict | None:
        self._sohbet(sohbet_id)
        with self.vt.baglan() as db:
            kayit = db.execute(
                "SELECT * FROM sohbet_turu WHERE sohbet_id = ? ORDER BY id DESC LIMIT 1",
                (sohbet_id,),
            ).fetchone()
        return dict(kayit) if kayit is not None else None

    async def son_tur(self, sohbet_id: int) -> dict | None:
        return await asyncio.to_thread(self._son_tur, sohbet_id)

    def _tur_olustur(self, sohbet_id: int, icerik: str, oturum: Row, gorseller: list[int] = ()) -> CanliTur:
        zaman = simdi()
        with self.vt.baglan(yaz=True) as db:
            oturum_kontrol(db, oturum)
            if db.execute("SELECT 1 FROM sohbet WHERE id = ?", (sohbet_id,)).fetchone() is None:
                raise Hata(404, "sohbet_bulunamadi", "Sohbet bulunamadı.")
            if db.execute("""
                SELECT 1 FROM sohbet_turu WHERE sohbet_id = ? AND durum IN ('sirada', 'suruyor')
            """, (sohbet_id,)).fetchone() is not None:
                raise Hata(409, "tur_suruyor", "Bu sohbette bir cevap hazırlanıyor.")
            mesaj_id = db.execute("""
                INSERT INTO mesaj (sohbet_id, icerik, rol, zaman) VALUES (?, ?, 'kullanici', ?)
            """, (sohbet_id, icerik, zaman)).lastrowid
            mesaja_bagla(db, sohbet_id, mesaj_id, list(gorseller))
            id = db.execute("""
                INSERT INTO sohbet_turu (sohbet_id, kullanici_mesaj_id, durum, olusturuldu)
                VALUES (?, ?, 'sirada', ?)
            """, (sohbet_id, mesaj_id, zaman)).lastrowid
        return CanliTur(id, sohbet_id, mesaj_id, gorsel_var=bool(gorseller))

    async def baslat(self) -> None:
        self.kapaniyor = False
        await asyncio.to_thread(self._yarim_kalanlari_isle)
        await asyncio.to_thread(self.kopya.kok_hazirla)
        await self.harness.baslat()

    async def kapat(self) -> None:
        self.kapaniyor = True
        turlar = list(self.aktif.values())
        for tur in turlar:
            tur.kesme.set()
        try:
            await asyncio.wait_for(asyncio.gather(*(asyncio.shield(t.gorev) for t in turlar)), 20)
        except TimeoutError:
            logger.warning("Sohbetler kapanış süresi içinde durmadı.")
        finally:
            await self.harness.kapat()
            await asyncio.gather(*(tur.gorev for tur in turlar))

    async def gonder(self, sohbet_id: int, icerik: str, oturum: Row, gorseller: list[int] = ()) -> CanliTur:
        async with self.silme_kilidi:
            if self.kapaniyor:
                raise Hata(503, "beyin_kapaniyor", "Beyin yeniden başlatılıyor.")
            tur = await asyncio.to_thread(self._tur_olustur, sohbet_id, icerik, oturum, gorseller)
            self.aktif[sohbet_id] = tur
            if self.kilit.locked() or len(self.aktif) > 1:
                self._yayinla(tur, "sirada", metin=SIRADA)
            tur.gorev = asyncio.create_task(self._calistir(tur, icerik))
            return tur

    async def durdur(self, sohbet_id: int) -> None:
        await asyncio.to_thread(self._sohbet, sohbet_id)
        tur = self.aktif.get(sohbet_id)
        if tur is not None:
            tur.kesme.set()

    async def silme_icin_durdur(self, sohbetler):
        turlar = [self.aktif[id] for id in sohbetler if id in self.aktif]
        for tur in turlar:
            tur.kesme.set()
        if turlar:
            await asyncio.gather(*(asyncio.shield(tur.gorev) for tur in turlar))

    def silinenleri_kapat(self, sohbetler):
        for id in sohbetler:
            for kuyruk in self.aboneler.pop(id, ()):
                while not kuyruk.empty():
                    kuyruk.get_nowait()
                kuyruk.put_nowait(None)

    async def sil(self, id, oturum):
        async with self.silme_kilidi:
            with self.vt.baglan() as db:
                oturum_kontrol(db, oturum)
            sohbet = await asyncio.to_thread(self._sohbet, id)
            if sohbet["ozel"] == "takvim":
                raise Hata(409, "ozel_sohbet", "Takvim sohbeti silinemez.")
            await self.silme_icin_durdur([id])
            await asyncio.to_thread(self._sil, id, oturum)
            self.silinenleri_kapat([id])

    def _sil(self, id, oturum):
        with self.vault.kilit(), self.vt.baglan(yaz=True) as db:
            oturum_kontrol(db, oturum)
            sohbet_kayitlarini_sil(db, id)

    def _yayinla(self, tur: CanliTur, olay: str, **veri) -> None:
        ileti = {"tur": olay, "tur_id": tur.id, **veri}
        for kuyruk in tuple(self.aboneler.get(tur.sohbet_id, ())):
            if kuyruk.full():
                # Yavaş istemci yeniden bağlanıp anlık metni alabilir.
                while not kuyruk.empty():
                    kuyruk.get_nowait()
                kuyruk.put_nowait(None)
                self.aboneligi_bitir(tur.sohbet_id, kuyruk)
            else:
                kuyruk.put_nowait(ileti)

    def abone_ol(self, sohbet_id: int) -> asyncio.Queue:
        kuyruk: asyncio.Queue = asyncio.Queue(maxsize=256)
        self.aboneler.setdefault(sohbet_id, set()).add(kuyruk)
        return kuyruk

    def aboneligi_bitir(self, sohbet_id: int, kuyruk: asyncio.Queue) -> None:
        aboneler = self.aboneler.get(sohbet_id)
        if aboneler is not None:
            aboneler.discard(kuyruk)
            if not aboneler:
                del self.aboneler[sohbet_id]

    @asynccontextmanager
    async def _tur_sirasi(self, tur: CanliTur):
        if tur.kesme.is_set():
            yield False
            return
        kilit = asyncio.create_task(self.kilit.acquire())
        kesme = asyncio.create_task(tur.kesme.wait())
        try:
            await asyncio.wait((kilit, kesme), return_when=asyncio.FIRST_COMPLETED)
            yield kilit.done() and not tur.kesme.is_set()
        finally:
            kilit.cancel()
            kesme.cancel()
            await asyncio.gather(kilit, kesme, return_exceptions=True)
            if not kilit.cancelled() and kilit.result():
                self.kilit.release()

    def _gecmis(self, tur: CanliTur):
        with self.vt.baglan() as db:
            return db.execute("""
                SELECT rol, icerik FROM mesaj WHERE sohbet_id = ? AND id < ?
                ORDER BY id DESC LIMIT ?
            """, (tur.sohbet_id, tur.mesaj_id, baglam.GECMIS_ADEDI)).fetchall()

    def _suruyor(self, tur: CanliTur) -> None:
        with self.vt.baglan(yaz=True) as db:
            db.execute("UPDATE sohbet_turu SET durum = 'suruyor', baslangic = ? WHERE id = ?",
                       (simdi(), tur.id))

    @staticmethod
    def _commit_mesaji(id: int) -> str:
        return f"Sohbet değişiklikleri [Tur #{id}]"

    def _kopya_commiti(self, tur: CanliTur, sohbet: Row) -> str | None:
        kullanici_alanlarini_koru(self.kopya.vault)
        mesaj = self._commit_mesaji(tur.id)
        if sohbet["proje_id"] is None:
            mesaj += " (genel sohbet)"
        return self.kopya.vault._commit(mesaj, "ajan")

    def _kopyayi_yayimla(self, tur: CanliTur, sohbet: Row, bas: str) -> tuple[dict | None, bool]:
        self._kopya_commiti(tur, sohbet)
        yayim = self.kopya.yayimla(tur.id, bas)
        if yayim.cakisma:
            return None, True
        if yayim.commit is None:
            return None, False
        with self.vault.kilit():
            return kart_verisi(self.vault, yayim.commit), False

    def _paket(self, tur: CanliTur, sohbet: Row, icerik: str) -> str:
        gecmis = self._gecmis(tur)
        takvim_sohbeti = sohbet["ozel"] == "takvim"
        takvim = takvim_metni(self.vt, self.kopya.vault, genis=takvim_sohbeti)
        gomucu = YerelGomucu(self.ayarlar) if self.ayarlar is not None else None
        if sohbet["proje_id"] is not None:
            return baglam.paket(
                self.kopya.vault, sohbet, icerik, gecmis,
                harita=sohbet["harita"], takvim=takvim, vt=self.vt, gomucu=gomucu,
            )
        with self.vt.baglan() as db:
            projeler = db.execute(
                GORUNUR_PROJE + " AND p.arsivli = 0 ORDER BY p.id"
            ).fetchall()
        return baglam.genel_paket(
            self.kopya.vault, projeler, icerik, gecmis,
            takvim=takvim, takvim_sohbeti=takvim_sohbeti, vt=self.vt, gomucu=gomucu,
        )

    def _baglam_kaydet(self, sohbet_id: int, harness: Harness, yuzde: int | None) -> None:
        with self.vt.baglan(yaz=True) as db:
            db.execute("UPDATE sohbet SET baglam_yuzde = ? WHERE id = ? AND harness = ?",
                       (yuzde, sohbet_id, harness))

    def _kotayi_yayinla(self, tur: CanliTur, secim: Harness, kota: Kota) -> None:
        self._yayinla(tur, "kota", kota=asdict(kota), metin=kota_uyarisi(secim, kota))

    async def _ajanla_konus(
        self, tur: CanliTur, sohbet: Row, icerik: str, sonuc: dict,
        sessizlik: asyncio.Timeout | None = None,
    ):
        secim = sohbet["harness"]
        if tur.kesme.is_set():
            return
        adaptor = self.harness.adaptorler[secim]
        model_ayarlari = {}
        if secim == "codex":
            model_ayarlari = await self.harness.modeller.ayarlar(
                model=sohbet["model"], effort=sohbet["effort"],
            )
        elif secim == "opencode":
            model_ayarlari = self.harness.opencode.sohbet_ayarlari(sohbet["model"], sohbet["effort"])
        gorseller = []
        if tur.gorsel_var:
            gorseller = await asyncio.to_thread(modele_hazirla, self.ayarlar, self.vt, tur.mesaj_id)
            model_ayarlari = {**model_ayarlari, "gorseller": gorseller}
            if not icerik.strip():
                icerik = GORSEL_ISTEMI
        if tur.kesme.is_set():
            return
        thread_id = sohbet["harness_thread_id"] if sohbet["thread_harness"] == secim else None
        if thread_id is not None:
            try:
                surdurme_ayarlari = (
                    {k: v for k, v in model_ayarlari.items() if k != "gorseller"} if secim == "opencode" else {}
                )
                thread_id = await adaptor.oturum_surdur(thread_id, **surdurme_ayarlari)
            except OturumBulunamadi:
                thread_id = None
        ajan_turu = None
        if thread_id is not None and not tur.kesme.is_set():
            try:
                ajan_turu = await adaptor.mesaj_gonder(thread_id, icerik, **model_ayarlari)
            except OturumBulunamadi:
                # Oturum, sürdürme yanıtından sonra da silinmiş olabilir.
                pass
        if ajan_turu is None:
            if tur.kesme.is_set():
                return
            paket = await asyncio.to_thread(self._paket, tur, sohbet, icerik)
            if tur.kesme.is_set():
                return
            thread_id = await adaptor.oturum_ac(
                paket, **{k: v for k, v in model_ayarlari.items() if k != "gorseller"})
            if tur.kesme.is_set():
                return
            ajan_turu = await adaptor.mesaj_gonder(thread_id, icerik, **model_ayarlari)
        sonuc["thread"] = (secim, thread_id)
        kesme = asyncio.create_task(self._kesme_bekle(tur, ajan_turu))
        try:
            if sohbet["baglam_yuzde"] is not None and (
                secim != "codex" or thread_id != sohbet["harness_thread_id"]
            ):
                await asyncio.to_thread(self._baglam_kaydet, tur.sohbet_id, secim, None)
                self._yayinla(tur, "baglam", yuzde=None)
            async for olay in ajan_turu.akisi_dinle():
                if sessizlik is not None:
                    sessizlik.reschedule(asyncio.get_running_loop().time() + SESSIZLIK_SURESI)
                if olay.tur == "tur_bitti":
                    sonuc["metin"] = olay.metin or "".join(tur.parcalar)
                    sonuc["durum"] = olay.durum or "hata"
                elif olay.tur == "metin_parcasi":
                    tur.parcalar.append(olay.metin or "")
                    self._yayinla(tur, olay.tur, metin=olay.metin)
                elif olay.tur == "kota" and olay.kota is not None:
                    self._kotayi_yayinla(tur, secim, olay.kota)
                elif olay.tur == "arac_adimi":
                    tur.adim_ekle(olay.metin)
                    self._yayinla(tur, olay.tur, metin=olay.metin)
                elif olay.tur == "baglam":
                    await asyncio.to_thread(self._baglam_kaydet, tur.sohbet_id, secim, olay.yuzde)
                    self._yayinla(tur, olay.tur, yuzde=olay.yuzde)
                elif olay.tur == "hata":
                    sonuc["hata"] = olay.metin
        finally:
            kesme.cancel()
            await asyncio.gather(kesme, return_exceptions=True)
            await ajan_turu.kapat()
            sonuc["ajan_durdu"] = getattr(ajan_turu, "durdu_mu", True)

    @staticmethod
    async def _kesme_bekle(tur: CanliTur, ajan_turu: Tur) -> None:
        await tur.kesme.wait()
        await ajan_turu.durdur()

    async def _calistir(self, tur: CanliTur, icerik: str) -> None:
        sonuc = {"durum": "kesildi", "metin": "", "hata": KESILDI, "kart": None, "thread": None}
        try:
            async with self._tur_sirasi(tur) as sira_geldi:
                if sira_geldi:
                    await self._vaultta_calistir(tur, icerik, sonuc)
                kota_doldu = sonuc.pop("kota_doldu", None)
                sonuc.pop("ajan_durdu", None)
                sonuc.pop("cakisma", None)
                yayimlandi = sonuc.pop("yayimlandi", False)
                mesaj_id = await asyncio.to_thread(self._bitir, tur, **sonuc)
                # Yayımlanamayan turun kaydı kalır; sonraki tur kopyayı yenilemeden önce onu saklar.
                if yayimlandi:
                    await asyncio.to_thread(self.kopya.tur_bitir, tur.id)
                if kota_doldu is not None:
                    self._yayinla(tur, "kota_doldu", **kota_doldu)
                self._terminal_yayinla(tur, sonuc, mesaj_id, kota_doldu=kota_doldu is not None)
        except Exception:
            logger.exception("Sohbet turu kaydedilemedi.")
            self._yayinla(tur, "hata", metin=TUR_HATASI)
            self._yayinla(tur, "tur_bitti", durum="hata", metin="".join(tur.parcalar))
        finally:
            if self.aktif.get(tur.sohbet_id) is tur:
                del self.aktif[tur.sohbet_id]

    async def _vaultta_calistir(self, tur: CanliTur, icerik: str, sonuc: dict) -> None:
        secim: Harness | None = None
        try:
            if self._ajan_belirsiz is not None:
                if not await self.harness.yeniden_baglan(*self._ajan_belirsiz):
                    raise BaglantiHazirDegil(BAGLANTI_YENILENIYOR)
                self._ajan_belirsiz = None
            sohbet = await asyncio.to_thread(self._sohbet, tur.sohbet_id)
            secim = sohbet["harness"]
            kota = await self.harness.hazir_kota(secim)
            if tur.kesme.is_set():
                return
            if kota.bes_saatlik is not None or kota.haftalik is not None:
                self._kotayi_yayinla(tur, secim, kota)
            if kota.dolu_pencereler():
                raise KotaDoldu(kota)
            await asyncio.to_thread(self._suruyor, tur)
            bas = await asyncio.to_thread(self.kopya.hazirla, tur.id)
            tur.durum = "suruyor"
            self._yayinla(tur, "tur_basladi", durum=tur.durum)
            sonuc["hata"] = None
            try:
                async with asyncio.timeout(SOHBET_TUR_UST_SINIRI):
                    async with asyncio.timeout(SESSIZLIK_SURESI) as sessizlik:
                        await self._ajanla_konus(tur, sohbet, icerik, sonuc, sessizlik)
            finally:
                if not sonuc.get("ajan_durdu", True):
                    thread = sonuc.get("thread")
                    self._ajan_belirsiz = (secim, thread[1] if thread else None)
                    if await self.harness.yeniden_baglan(*self._ajan_belirsiz):
                        self._ajan_belirsiz = None
                if self._ajan_belirsiz is None:
                    kart, cakisma = await asyncio.to_thread(self._kopyayi_yayimla, tur, sohbet, bas)
                    sonuc["kart"] = kart
                    sonuc["yayimlandi"] = True
                    if cakisma:
                        sonuc["cakisma"] = True
        except KotaDoldu as hata:
            zaman = simdi()
            yenilenme = hata.kota.yenilenme(zaman)
            metin = _kota_doldu_metni(secim, yenilenme, zaman)
            sonuc.update(
                durum="hata", metin=metin, hata=metin,
                kota_doldu={"harness": secim, "yenilenme": yenilenme},
            )
        except BaglantiHazirDegil as hata:
            if not tur.kesme.is_set():
                sonuc.update(durum="hata", metin=str(hata), hata=str(hata))
        except HarnessHatasi as hata:
            durum = "kesildi" if tur.kesme.is_set() else "hata"
            sonuc.update(durum=durum, hata=KESILDI if durum == "kesildi" else str(hata))
        except TimeoutError:
            sonuc.update(durum="kesildi", hata=KESILDI)
        except Exception:
            logger.exception("Sohbet turunda beklenmeyen hata.")
            sonuc.update(durum="hata", hata=TUR_HATASI)
        sonuc["metin"] = sonuc["metin"] or "".join(tur.parcalar)
        if sonuc["durum"] == "kesildi":
            sonuc["hata"] = KESILDI
        elif sonuc["durum"] == "hata":
            sonuc["hata"] = sonuc["hata"] or TUR_HATASI
        elif sonuc.get("cakisma"):
            sonuc["hata"] = CAKISMA_MESAJI

    def _terminal_yayinla(
        self, tur: CanliTur, sonuc: dict, mesaj_id: int | None, *, kota_doldu: bool,
    ) -> None:
        if sonuc["hata"] and not kota_doldu:
            self._yayinla(tur, "hata", metin=sonuc["hata"])
        self._yayinla(
            tur, "tur_bitti", durum=sonuc["durum"], metin=sonuc["metin"],
            mesaj_id=mesaj_id, degisiklik=sonuc["kart"],
        )

    def _bitir(
        self, tur: CanliTur, durum: TurDurumu, metin: str, hata: str | None,
        kart: dict | None, thread: tuple[Harness, str] | None,
    ) -> int | None:
        zaman = simdi()
        ek: dict[str, object] = {"tur_id": tur.id, "durum": durum}
        if tur.adimlar:
            ek["adimlar"] = list(tur.adimlar)
        kart_durumu = "bekliyor"
        if kart is not None:
            if yalnizca_takvim(kart):
                kart_durumu = kart["durum"] = "onaylandi"
            ek["degisiklik"] = kart
        if hata is not None:
            ek["hata"] = hata
        with self.vt.baglan(yaz=True) as db:
            mesaj_id = db.execute("""
                INSERT INTO mesaj (sohbet_id, rol, icerik, ek_veriler, zaman)
                VALUES (?, 'asistan', ?, ?, ?)
            """, (tur.sohbet_id, metin or hata or "", json.dumps(ek, ensure_ascii=False), zaman)).lastrowid
            if kart is not None:
                kart_kaydet(db, kart["commit"], mesaj_id, zaman, durum=kart_durumu)
            if thread is not None:
                db.execute("""
                    UPDATE sohbet SET thread_harness = ?, harness_thread_id = ?
                    WHERE id = ? AND harness = ?
                """, (*thread, tur.sohbet_id, thread[0]))
            db.execute("""
                UPDATE sohbet_turu SET durum = ?, asistan_mesaj_id = ?, bitis = ?, hata = ? WHERE id = ?
            """, (durum, mesaj_id, zaman, hata, tur.id))
            return mesaj_id

    def _yarim_kalanlari_isle(self) -> None:
        with self.vt.baglan() as db:
            kayitlar = db.execute("""
                SELECT id, sohbet_id, kullanici_mesaj_id, durum FROM sohbet_turu
                WHERE durum IN ('sirada', 'suruyor') ORDER BY id
            """).fetchall()
        for kayit in kayitlar:
            tur = CanliTur(kayit["id"], kayit["sohbet_id"], kayit["kullanici_mesaj_id"])
            kart = None
            hata = KESILDI
            if kayit["durum"] == "suruyor":
                try:
                    yayimlandi = False
                    with self.vault.kilit():
                        self.vault._hazirlik_kontrolu()
                        commit = self.vault._git(
                            self.vault.dizin, "log", "-1", "--format=%H", "--fixed-strings",
                            "--author=ajan@ikinci-beyin.local",
                            f"--grep={self._commit_mesaji(tur.id)}",
                        ).stdout.decode().strip()
                        if commit:
                            kart = kart_verisi(self.vault, commit)
                            yayimlandi = True
                        elif self.kopya.kurtarma_var_mi(tur.id):
                            hata = CAKISMA_MESAJI
                            yayimlandi = True
                    if not yayimlandi:
                        bilgi = self.kopya.tur_bilgisi()
                        if bilgi is not None and bilgi["tur_id"] == tur.id:
                            kart, cakisma = self._kopyayi_yayimla(
                                tur, self._sohbet(tur.sohbet_id), bilgi["bas"],
                            )
                            if cakisma:
                                hata = CAKISMA_MESAJI
                except (Hata, OSError):
                    logger.warning("Yarım kalan turun kasa değişiklikleri okunamadı.")
                    self._bitir(tur, "kesildi", "", hata, kart, None)
                    continue
            self._bitir(tur, "kesildi", "", hata, kart, None)
            self.kopya.tur_bitir(tur.id)
