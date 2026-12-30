"""配置：环境变量前缀 PLATFORM_，本地可用 .env 覆盖默认值。"""
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PLATFORM_", env_file=".env", extra="ignore")

    admin_database_url: str = "postgresql://platform:platform_dev@localhost:5433/platform"
    app_database_url: str = "postgresql://platform_app:platform_app_dev@localhost:5433/platform"
    app_role_password: str = "platform_app_dev"
    object_root: Path = Path("./data/objects")
    session_ttl_days: int = 30
    upload_ttl_minutes: int = 60
    cookie_secure: bool = False
    llm_base_url: str = "https://open.bigmodel.cn/api/paas/v4"
    llm_api_key: str = ""
    llm_model: str = "deepseek-chat"
    llm_models: str = "deepseek-chat,deepseek-flash"
