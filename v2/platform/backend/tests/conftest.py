"""测试环境：独立测试库 + 每测试清表。

环境变量（本地默认值已对齐 docker-compose.yml）：
    PLATFORM_CLUSTER_DATABASE_URL  超级用户、建/删测试库用
    PLATFORM_ADMIN_DATABASE_URL    跑迁移与维护
    PLATFORM_APP_DATABASE_URL      应用角色（RLS 约束）
"""
import os
from contextlib import contextmanager
from pathlib import Path

import psycopg
import pytest
from starlette.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS_DIR = BACKEND_ROOT / "migrations"

CLUSTER_DSN = os.environ.get(
    "PLATFORM_CLUSTER_DATABASE_URL",
    "postgresql://platform:platform_dev@localhost:5433/postgres",
)
ADMIN_DSN = os.environ.get(
    "PLATFORM_ADMIN_DATABASE_URL",
    "postgresql://platform:platform_dev@localhost:5433/platform_test",
)
APP_DSN = os.environ.get(
    "PLATFORM_APP_DATABASE_URL",
    "postgresql://platform_app:platform_app_dev@localhost:5433/platform_test",
)
APP_ROLE_PASSWORD = os.environ.get("PLATFORM_APP_ROLE_PASSWORD", "platform_app_dev")

from app.api.main import create_app  # noqa: E402
from app.config import Settings  # noqa: E402
from app.infrastructure.postgres.migrations import migrate  # noqa: E402


@pytest.fixture(scope="session")
def object_root(tmp_path_factory) -> Path:
    return tmp_path_factory.mktemp("objects")


@pytest.fixture(scope="session")
def migrated_db(object_root):
    with psycopg.connect(CLUSTER_DSN, autocommit=True) as conn:
        conn.execute("DROP DATABASE IF EXISTS platform_test WITH (FORCE)")
        conn.execute("CREATE DATABASE platform_test")
    applied = migrate(ADMIN_DSN, app_role_password=APP_ROLE_PASSWORD, migrations_dir=MIGRATIONS_DIR)
    assert applied, "迁移应至少应用一个文件"
    yield


@pytest.fixture(autouse=True)
def clean_tables(migrated_db):
    with psycopg.connect(ADMIN_DSN, autocommit=True) as conn:
        conn.execute(
            "TRUNCATE users, identities, sessions, stored_objects, "
            "outbox_events, idempotency_records CASCADE"
        )
    yield


@pytest.fixture(scope="session")
def settings(object_root) -> Settings:
    return Settings(
        admin_database_url=ADMIN_DSN,
        app_database_url=APP_DSN,
        app_role_password=APP_ROLE_PASSWORD,
        object_root=object_root,
        _env_file=None,
    )


@pytest.fixture(scope="session")
def app(settings):
    return create_app(settings)


@pytest.fixture(scope="session")
def client(app):
    with TestClient(app) as c:
        yield c


@contextmanager
def authed_client(app, email: str, password: str = "secret123", display_name: str = "测试用户"):
    """注册并登录好的独立客户端（独立 cookie jar）。"""
    with TestClient(app) as c:
        resp = c.post(
            "/api/v1/auth/register",
            json={"email": email, "password": password, "display_name": display_name},
        )
        assert resp.status_code == 201, resp.text
        yield c, resp.json()["data"]["user"]


def set_app_user(conn, user_id: str) -> None:
    conn.execute("SELECT set_config('app.user_id', %s, true)", (str(user_id),))
