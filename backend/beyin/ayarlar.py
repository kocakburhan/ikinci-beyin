from ipaddress import IPv4Address
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from beyin.arama.model_dosyalari import BGE_M3_MODELI


class Ayarlar(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BEYIN_", env_file=".env")

    veri_dizini: Path = Path(".veri")
    vault_dizini: Path = Path(".vault")
    vault_sablon_dizini: Path = Path(__file__).resolve().parents[2] / "vault-sablonu"
    rp_id: str = "example.com"
    origin: str = "https://beyin.example.com"
    gelistirme_modu: bool = False
    e2e_sahte_model: Literal["1"] | None = None
    sahte_senaryo: Path | None = None
    ana_harness: Literal["codex", "claude", "opencode"] = "codex"
    yedek_harness: Literal["codex", "claude", "opencode"] | None = "opencode"
    codex_baslatici: list[str] = []
    codex_ikili: str = "codex"
    icerik_ajan_adresi: str | None = None
    codex_ortam: dict[str, str] = {}
    codex_luna_yedek_modeli: str = "gpt-6-luna"
    codex_sol_yedek_modeli: str = "gpt-6.2-sol"
    codex_astra_yedek_modeli: str = "gpt-6.2-astra"
    opencode_adresi: str = ""
    opencode_model: str = ""
    opencode_parola: SecretStr = SecretStr("")
    # Arka plan işleri (okuma, kaynak işleme, araştırma, bakım) OpenCode'da bu modelle çalışır.
    # Boşsa OpenCode'un varsayılan modeli kullanılır. Sohbetin model listesinden bağımsızdır.
    opencode_arka_plan_modeli: str = ""
    opencode_arka_plan_effort: str = "max"
    ajan_vault_dizini: Path = Path("/vault")
    arka_plan_ajan_koku: Path | None = None
    arka_plan_codex_baslatici: list[str] | None = None
    arka_plan_opencode_adresi: str | None = None
    kaynak_yukleme_bayt: int = Field(default=500_000_000, gt=0)
    kaynak_sayfa_siniri: int = Field(default=2500, gt=0)
    kaynak_ag_bayt: int = Field(default=12_000_000, gt=0)
    kaynak_ag_saniye: float = Field(default=25, gt=0)
    anlam_modeli: str = BGE_M3_MODELI
    anlam_onbellegi: Path | None = None
    http_api_ip: IPv4Address | None = None
    ic_arama_anahtari: SecretStr = SecretStr("")
    # YouTube sunucuya altyazı vermezse kullanılan transkript servisi (Supadata) anahtarı.
    youtube_transkript_anahtari: SecretStr = SecretStr("")
    ic_arama_api_ip: IPv4Address | None = None
    ic_arama_ajan_ip: IPv4Address | None = None
    ic_arama_icerik_ajan_ip: IPv4Address | None = None
    ic_arama_arka_plan_ajan_ip: IPv4Address | None = None
    gunluk_yeni_kart: int = Field(default=20, ge=0)
    # Tekrar zamanlama politikası (docs/TEKRAR-SOZLESME.md §2). Geri dönüş için v1.
    tekrar_politikasi: Literal["v1", "v2"] = "v2"
    wiki_bakim_gun: int = Field(default=6, ge=0, le=6)
    wiki_bakim_saat: int = Field(default=3, ge=0, le=23)
    wiki_bakim_dakika: int = Field(default=0, ge=0, le=59)
    vapid_acik_anahtar: str = ""
    vapid_ozel_anahtar: SecretStr = SecretStr("")
    vapid_iletisim: str = ""

    @model_validator(mode="after")
    def dizinleri_ve_origin_dogrula(self):
        origin = urlsplit(self.origin)
        host = origin.hostname or ""
        port = origin.port
        sahte = self.e2e_sahte_model == "1"
        if sahte and not (origin.scheme == "http" and host in {"localhost", "127.0.0.1"}):
            raise ValueError("Sahte model yalnızca HTTP üzerinden yerel test adresinde kullanılabilir.")
        if self.sahte_senaryo is not None and not sahte:
            raise ValueError("Sahte senaryo için BEYIN_E2E_SAHTE_MODEL=1 gereklidir.")
        yerel_host = host == "localhost" or (sahte and host == "127.0.0.1")
        yerel = self.gelistirme_modu and yerel_host and self.rp_id == host
        beklenen_origin = f"{origin.scheme}://{host}" + (f":{port}" if port else "")
        if self.origin != beklenen_origin or (
            not yerel and (origin.scheme != "https" or self.rp_id == "localhost"
                           or "." not in self.rp_id or not host
                           or not (host == self.rp_id or host.endswith("." + self.rp_id)))
        ) or (yerel and origin.scheme not in {"http", "https"}):
            raise ValueError("Uygulama adresi ve geçiş anahtarı alan adı uyumlu olmalı.")
        if self.gelistirme_modu and not yerel:
            raise ValueError("Geliştirme modu yalnızca localhost için kullanılabilir.")

        self.veri_dizini = self.veri_dizini.resolve()
        if self.sahte_senaryo is not None:
            self.sahte_senaryo = self.sahte_senaryo.resolve()
        self.anlam_onbellegi = (self.anlam_onbellegi or self.veri_dizini / "anlam-onbellegi").resolve()
        self.vault_dizini = self.vault_dizini.absolute()
        self.vault_sablon_dizini = self.vault_sablon_dizini.resolve()
        vault = self.vault_dizini.resolve()
        for dizin in (self.veri_dizini, self.vault_sablon_dizini):
            if dizin.is_relative_to(vault) or vault.is_relative_to(dizin):
                raise ValueError("Çalışma kasası, şablon ve uygulama verilerinden ayrı olmalı.")
        return self

    @property
    def db_yolu(self) -> Path:
        return self.veri_dizini / "app.db"
