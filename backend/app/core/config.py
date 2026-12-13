from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_ENV = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(_BACKEND_ENV, ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ViBa Nexus"
    APP_ENV: str = "development"
    API_ENVIRONMENT: str = ""
    APP_DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    API_SECRET_KEY: str = "dev-secret-change-in-prod"
    CORS_ORIGINS: str = "http://localhost:3000"
    CORS_ALLOWED_ORIGINS: str = ""

    # Firebase
    FIREBASE_PROJECT_ID: str = "vibanexus"
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_CREDENTIALS_JSON: str = ""
    GOOGLE_APPLICATION_CREDENTIALS: str = ""
    FIRESTORE_DATABASE_ID: str = "(default)"
    FIREBASE_STORAGE_BUCKET: str = "vibanexus.firebasestorage.app"
    STORAGE_BUCKET_NAME: str = ""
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

    # Razorpay Payment Gateway
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    # Document Verification & Authoritative KYC Providers (Privacy & Legal Compliance)
    UIDAI_VERIFICATION_MODE: str = "offline_xml"  # offline_xml | authorized_api
    UIDAI_AUTH_API_URL: str = ""
    UIDAI_AUTH_API_KEY: str = ""
    PAN_VERIFICATION_API_URL: str = ""
    PAN_VERIFICATION_API_KEY: str = ""
    ALLOW_THIRD_PARTY_AI_DOCUMENT_OCR: bool = False
    KYC_RETENTION_DAYS: int = 365

    # Server-side Super Admin Allowlist (never exposed to public frontend)
    SUPER_ADMIN_EMAILS: str = "mudulivishal6@gmail.com"

    @property
    def environment(self) -> str:
        return self.API_ENVIRONMENT or self.APP_ENV

    @property
    def credentials_path(self) -> str:
        return self.GOOGLE_APPLICATION_CREDENTIALS or self.FIREBASE_CREDENTIALS_PATH

    @property
    def storage_bucket(self) -> str:
        return self.STORAGE_BUCKET_NAME or self.FIREBASE_STORAGE_BUCKET

    @property
    def cors_origins_list(self) -> List[str]:
        raw = self.CORS_ALLOWED_ORIGINS or self.CORS_ORIGINS
        return [o.strip() for o in raw.split(",") if o.strip()]

    @property
    def super_admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.SUPER_ADMIN_EMAILS.split(",") if e.strip()}


@lru_cache
def get_settings() -> Settings:
    return Settings()
