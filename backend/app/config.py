"""
Deep Stock Insights - Application Configuration
Reads settings from environment variables / .env file.
"""

import logging
import os
import re
from secrets import token_urlsafe
from typing import List

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings

logger = logging.getLogger(__name__)
_INLINE_COMMENT_RE = re.compile(r"\s+#.*$")

# Values published in this repository's templates. Anyone can read them, so they
# must never protect a running site.
_PLACEHOLDER_SECRETS = {
    "replace-with-a-random-secret",
    "replace-with-a-strong-password",
    "your-secret",
    "your-secret-key",
    "changeme",
    "secret",
}
MIN_SECRET_KEY_LENGTH = 32


class Settings(BaseSettings):
    # App
    APP_NAME: str = "Deep Stock Insights"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True
    ENVIRONMENT: str = "development"

    # Security
    SECRET_KEY: str | None = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440  # 24 hours

    # Database — SQLite file next to the backend by default; its folder is created
    # on startup. Use a postgresql:// URL to run against PostgreSQL instead.
    DATABASE_URL: str = "sqlite:///./data/deep_stock_insights.db"
    DB_ECHO: bool = False

    # Machine access for the AI agent. Comma-separated keys, each at least 32
    # characters (generate with: python -c "import secrets; print(secrets.token_urlsafe(32))").
    # A key authenticates as a non-admin service account, via the X-API-Key
    # header or "Authorization: Bearer <key>".
    AGENT_API_KEYS: str = ""
    AGENT_SERVICE_EMAIL: str = "ai-agent@service.local"
    AGENT_SERVICE_USERNAME: str = "ai-agent"

    @property
    def agent_api_keys(self) -> List[str]:
        keys = [key.strip() for key in (self.AGENT_API_KEYS or "").split(",") if key.strip()]
        short = [key for key in keys if len(key) < 32]
        if short:
            logger.warning("Ignoring %d AGENT_API_KEYS shorter than 32 characters.", len(short))
        return [key for key in keys if len(key) >= 32]

    # Default admin (created on first startup)
    ADMIN_EMAIL: str = "admin@deepstockinsights.com"
    ADMIN_PASSWORD: str | None = None
    ADMIN_USERNAME: str = "admin"

    # Market Data
    GOLD_API_KEY: str = ""          # Optional — goldapi.io
    FRED_API_KEY: str = ""          # Optional — register free at fred.stlouisfed.org
    FINNHUB_API_KEY: str = ""       # Optional — finnhub.io (news, company profiles, earnings)
    TWELVE_DATA_API_KEY: str = ""   # Optional — twelvedata.com (time series, indicators, forex)

    # Rate limiting (per client address). Login and registration are stricter.
    RATE_LIMIT_DEFAULT: str = "240/minute"
    # Header holding the visitor's address when a trusted proxy sits in front,
    # e.g. X-Real-IP (bundled nginx) or CF-Connecting-IP (Cloudflare Tunnel).
    TRUSTED_CLIENT_IP_HEADER: str = ""

    # Built frontend. When this folder exists the backend serves the whole site.
    FRONTEND_DIST: str = "../frontend/dist"

    # CORS
    ALLOWED_ORIGINS: str = "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000"
    # Production domain — set via DOMAIN env var in docker-compose
    DOMAIN: str = ""

    @property
    def cors_origins(self) -> List[str]:
        origins = [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]
        if self.DOMAIN:
            origins.append(f"https://{self.DOMAIN}")
            origins.append(f"http://{self.DOMAIN}")
        return origins

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug_flag(cls, value):
        """Tolerate common environment strings such as DEBUG=release."""
        if isinstance(value, bool) or value is None:
            return value
        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"1", "true", "yes", "on", "debug", "development", "dev"}:
                return True
            if normalized in {"0", "false", "no", "off", "release", "production", "prod"}:
                return False
        return value

    @field_validator("SECRET_KEY", "ADMIN_PASSWORD", mode="before")
    @classmethod
    def blank_strings_to_none(cls, value):
        if value is None:
            return None
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("GOLD_API_KEY", "FRED_API_KEY", "FINNHUB_API_KEY", "TWELVE_DATA_API_KEY", mode="before")
    @classmethod
    def normalize_optional_api_keys(cls, value):
        """
        Treat blank values, comment-only values, and placeholder strings as unset.
        This makes `.env` lines such as `API_KEY=  # optional` behave as intended.
        """
        if value is None:
            return ""
        if not isinstance(value, str):
            return value

        cleaned = _INLINE_COMMENT_RE.sub("", value).strip()
        if not cleaned or cleaned.startswith("#"):
            return ""

        lowered = cleaned.lower()
        if lowered in {
            "your-api-key-here",
            "your-fred-api-key-here",
            "your-finnhub-api-key-here",
            "your-twelve-data-api-key-here",
            "your-gold-api-key-here",
            "replace-with-a-real-api-key",
            "replace-me",
            "changeme",
        }:
            return ""

        return cleaned

    @model_validator(mode="after")
    def apply_security_defaults(self):
        environment = (self.ENVIRONMENT or "").strip().lower()
        is_development = self.DEBUG or environment in {"development", "dev", "local", "test"}

        if (self.SECRET_KEY or "").lower() in _PLACEHOLDER_SECRETS:
            if not is_development:
                raise ValueError(
                    "SECRET_KEY is still the public example value, which lets anyone sign in as "
                    "admin. Generate one with: python -c \"import secrets; print(secrets.token_urlsafe(48))\""
                )
            self.SECRET_KEY = None
        if self.SECRET_KEY and not is_development and len(self.SECRET_KEY) < MIN_SECRET_KEY_LENGTH:
            raise ValueError(f"SECRET_KEY must be at least {MIN_SECRET_KEY_LENGTH} characters.")
        if (self.ADMIN_PASSWORD or "").lower() in _PLACEHOLDER_SECRETS:
            if not is_development:
                raise ValueError("ADMIN_PASSWORD is still the public example value. Choose a real password.")
            logger.warning("ADMIN_PASSWORD is the example value; no admin account will be created.")
            self.ADMIN_PASSWORD = None

        if not self.SECRET_KEY:
            if not is_development:
                raise ValueError("SECRET_KEY must be set when DEBUG is disabled.")
            self.SECRET_KEY = token_urlsafe(48)
            logger.warning(
                "SECRET_KEY is not set; generated an ephemeral development secret. "
                "Set SECRET_KEY explicitly to keep sessions valid across restarts."
            )

        return self

    # ML Model
    # The N-HiTS and TFT price models are off by default: they need TensorFlow (about 2 GB)
    # and long training, and did not beat "the price stays the same" in testing. To use
    # them, install requirements-deep.txt and set this to true.
    DEEP_MODELS_ENABLED: bool = False
    MODEL_LOOKBACK_WINDOW: int = 50
    MODEL_NHITS_HIDDEN_DIM: int = 256
    MODEL_NHITS_MLP_LAYERS: int = 3
    MODEL_NHITS_POOLING: str = "1,2,5"
    MODEL_TFT_HIDDEN_DIM: int = 128
    MODEL_TFT_HEADS: int = 4
    MODEL_TFT_FF_DIM: int = 256
    MODEL_TFT_BLOCKS: int = 2
    MODEL_DROPOUT: float = 0.2
    MODEL_BATCH_SIZE: int = 32
    MODEL_LEARNING_RATE: float = 0.0012
    MODEL_EPOCHS: int = 100
    MODEL_EVAL_EPOCHS: int = 12
    MODEL_EVAL_TEST_WINDOW: int = 30
    MODEL_EVAL_RETRAIN_EVERY: int = 5
    MODEL_RETRAIN_ON_STARTUP: bool = False
    MODEL_SAVE_PATH: str = "./models"
    INFERENCE_WORKER_COUNT: int = 1
    INFERENCE_REQUEST_TIMEOUT_SECONDS: int = 45
    PREDICTION_PRIORITY_ASSETS: str = "BTC,SOL,AAPL,GOLD"
    PREDICTION_REFRESH_MINUTES: int = 15
    PREDICTION_MAX_AGE_MINUTES: int = 30
    STARTUP_WARM_DELAY_SECONDS: int = 30
    ANALYTICS_MAX_AGE_MINUTES: int = 60
    WALK_FORWARD_CACHE_TTL_SECONDS: int = 1800
    # LightGBM models older than this are retrained on their next use (a few seconds each).
    LIGHTGBM_MAX_MODEL_AGE_DAYS: int = 7
    # Scheduled sequence-model upkeep: retrain at most this many legacy or stale
    # N-HiTS/TFT models per run (0 disables). Training is CPU-heavy, so keep it small.
    SEQUENCE_RETRAIN_PER_RUN: int = 1
    SEQUENCE_MAX_MODEL_AGE_DAYS: int = 14
    SEQUENCE_RETRAIN_INTERVAL_HOURS: int = 6
    SCANNER_CACHE_MINUTES: int = 15
    # Threads model training may use. 0 means half the CPU, which keeps the site responsive
    # while models train on the same machine.
    ML_CPU_THREADS: int = 0
    # The background refresh stores a forecast every few minutes. Once a day is over,
    # only its last forecast per asset, model and horizon is kept.
    PREDICTION_PRUNE_DUPLICATES: bool = True

    @property
    def ml_threads(self) -> int:
        return self.ML_CPU_THREADS if self.ML_CPU_THREADS > 0 else max(1, (os.cpu_count() or 2) // 2)

    class Config:
        env_file = ".env"
        case_sensitive = True


# Singleton settings object used across the app
settings = Settings()
