"""验收 ④：迁移可重复执行，换库能从零重建。"""
import psycopg

from app.infrastructure.postgres.migrations import migrate

from tests.conftest import ADMIN_DSN, APP_ROLE_PASSWORD, CLUSTER_DSN, MIGRATIONS_DIR

MIGRATE_DB = "platform_migrate_test"


def test_migrations_rerunnable():
    with psycopg.connect(CLUSTER_DSN, autocommit=True) as conn:
        conn.execute(f"DROP DATABASE IF EXISTS {MIGRATE_DB} WITH (FORCE)")
        conn.execute(f"CREATE DATABASE {MIGRATE_DB}")
    dsn = ADMIN_DSN.rsplit("/", 1)[0] + f"/{MIGRATE_DB}"
    try:
        first = migrate(dsn, app_role_password=APP_ROLE_PASSWORD, migrations_dir=MIGRATIONS_DIR)
        second = migrate(dsn, app_role_password=APP_ROLE_PASSWORD, migrations_dir=MIGRATIONS_DIR)
        assert len(first) >= 2
        assert second == [], "第二次执行应为空（全部跳过）"
        with psycopg.connect(dsn) as conn:
            tables = {
                r[0]
                for r in conn.execute(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
                ).fetchall()
            }
            assert {
                "users", "identities", "sessions",
                "stored_objects", "outbox_events", "idempotency_records",
                "audit_events", "schema_migrations",
            } <= tables
    finally:
        with psycopg.connect(CLUSTER_DSN, autocommit=True) as conn:
            conn.execute(f"DROP DATABASE IF EXISTS {MIGRATE_DB} WITH (FORCE)")
