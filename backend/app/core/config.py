from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ViBa Nexus"
    APP_ENV: str = "development"
    APP_DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = "http://localhost:3000"

    # Firebase
    FIREBASE_PROJECT_ID: str = "viba-nexus-dev"
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_STORAGE_BUCKET: str = "viba-nexus-dev.appspot.com"
    FIRESTORE_EMULATOR_HOST: str = ""
    FIREBASE_AUTH_EMULATOR_HOST: str = ""

    # AI / LLM (Provider-Independent)
    AI_PROVIDER: str = "fallback"  # gemini | openai_compatible | ollama | fallback
    AI_MODEL: str = "gemini-2.0-flash"
    AI_API_KEY: str = ""
    AI_BASE_URL: str = "http://localhost:11434/v1"

    # GIS Engine
    GIS_MAX_UPLOAD_MB: int = 50
    GIS_TEMP_DIR: str = "/tmp/viba_gis"

    # Optional Connector Keys
    DATA_GOV_IN_API_KEY: str = ""

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
