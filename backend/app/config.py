from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AI Virtual Dress Try-On API"
    vton_provider: str = "auto"

    # Cloud Generative VTON keys
    fal_key: str = ""
    fal_model: str = "fal-ai/cat-vton"
    replicate_api_token: str = ""
    replicate_model_version: str = (
        "c871bb9b046607b680449ecbae55fd8c6d945e0a1948644bf2361b3d021d3ff4"
    )
    hf_token: str = ""
    hf_vton_space: str = "yisol/IDM-VTON"

    # Local GPU CatVTON
    local_catvton_path: str = "zhengchong/CatVTON"

    # Image & privacy settings
    target_width: int = 768
    target_height: int = 1024
    session_ttl_minutes: int = 30
    storage_dir: Path = BACKEND_ROOT / "storage"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def garments_dir(self) -> Path:
        return self.storage_dir / "garments"

    @property
    def samples_dir(self) -> Path:
        return self.storage_dir / "samples"

    @property
    def uploads_dir(self) -> Path:
        return self.storage_dir / "uploads"

    @property
    def outputs_dir(self) -> Path:
        return self.storage_dir / "outputs"


settings = Settings()
