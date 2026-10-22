"""迁移 runner：按文件名顺序执行 migrations/*.sql，记入 schema_migrations。

可重复执行：已应用的版本跳过。用会话级 advisory lock 防多进程并发跑。
"""
from pathlib import Path

import psycopg

LOCK_KEY = 8601_0001
MIGRATIONS_DIR = Path(__file__).resolve().parents[3] / "migrations"


def migrate(admin_dsn: str, *, app_role_password: str, migrations_dir: Path = MIGRATIONS_DIR) -> list[str]:
    files = sorted(migrations_dir.glob("*.sql"))
    if not files:
        raise RuntimeError(f"no migration files found in {migrations_dir}")

    applied_now: list[str] = []
    with psycopg.connect(admin_dsn, autocommit=True) as conn:
        conn.execute("SELECT pg_advisory_lock(%s)", (LOCK_KEY,))
        try:
            conn.execute(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
            )
            done = {r[0] for r in conn.execute("SELECT version FROM schema_migrations").fetchall()}
            for f in files:
                if f.stem in done:
                    continue
                sql = f.read_text(encoding="utf-8").replace(
                    "{{APP_ROLE_PASSWORD}}", app_role_password.replace("'", "''")
                )
                with conn.transaction():
                    conn.execute(sql)
                    conn.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (f.stem,))
                applied_now.append(f.stem)
        finally:
            conn.execute("SELECT pg_advisory_unlock(%s)", (LOCK_KEY,))
    return applied_now


def main() -> None:
    from app.config import Settings

    settings = Settings()
    applied = migrate(
        settings.admin_database_url,
        app_role_password=settings.app_role_password,
    )
    print(f"applied {len(applied)} migration(s)" + (": " + ", ".join(applied) if applied else ""))


if __name__ == "__main__":
    main()
