"""Configuração da aplicação, lida de variáveis de ambiente / arquivo .env."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configurações com valores padrão seguros apenas para desenvolvimento."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    app_name: str = "Job Tracker API"
    # Em produção (docker compose) aponta para o PostgreSQL.
    # Localmente, sem .env, cai para um SQLite descartável.
    database_url: str = "sqlite:///./job_tracker.db"
    # Troque em qualquer ambiente real: API_KEY no .env.
    api_key: str = "dev-api-key-change-me"
    log_level: str = "INFO"


@lru_cache
def get_settings() -> Settings:
    return Settings()
