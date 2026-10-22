"""验收 ①（核心）：RLS 跨租户矩阵——B 看不到、改不了、删不了 A 的任何行。

两类隔离都算通过：
- 行级隔离：RLS 让语句影响 0 行；
- 权限级隔离：应用角色根本没有该表权限（如 identities，只经函数访问），直接 InsufficientPrivilege。
"""
import uuid

import psycopg
import pytest
from psycopg.rows import dict_row

from tests.conftest import ADMIN_DSN, APP_DSN, authed_client, set_app_user

# 用户域表 → 为用户 A 造一行的方法（admin 连接，绕过 RLS；stored_objects 由 A 走 API 创建）
SEED_SQL = {
    "identities": (
        "INSERT INTO identities (user_id, provider, subject, credential_hash) "
        "VALUES (%s, 'password', 'seed-a', 'x') RETURNING id"
    ),
    "sessions": (
        "INSERT INTO sessions (user_id, token_hash, expires_at) "
        "VALUES (%s, 'seed-token', now() + interval '1 day') RETURNING id"
    ),
    "outbox_events": (
        "INSERT INTO outbox_events (user_id, stream_key, stream_seq, aggregate_type, event_type) "
        "VALUES (%s, 'seed', 1, 'seed', 'seed.event') RETURNING id"
    ),
    "idempotency_records": (
        "INSERT INTO idempotency_records (user_id, scope, idempotency_key, request_hash, expires_at) "
        "VALUES (%s, 'seed', 'seed-key', 'seed-hash', now() + interval '1 day') RETURNING id"
    ),
}

TAMPER_SQL = {
    "identities":      "UPDATE identities SET credential_hash = 'tampered' WHERE id = {id}",
    "sessions":        "UPDATE sessions SET revoked_at = now() WHERE id = {id}",
    "stored_objects":  "UPDATE stored_objects SET mime_type = 'tampered' WHERE id = {id}",
    "outbox_events":   "UPDATE outbox_events SET event_type = 'tampered' WHERE id = {id}",
    "idempotency_records": "UPDATE idempotency_records SET request_hash = 'tampered' WHERE id = {id}",
}


def assert_blocked(conn, sql: str, params: tuple) -> str:
    """断言语句被隔离挡住：空结果/0 行受影响，或权限级拒绝。

    用 savepoint 包住探针：权限拒绝会中止事务，必须回滚到探针前。
    """
    try:
        with conn.transaction():  # 嵌套事务 = SAVEPOINT
            cur = conn.execute(sql, params)
            if sql.lstrip().upper().startswith("SELECT"):
                empty = cur.fetchall() == []
            else:
                empty = cur.rowcount == 0
    except psycopg.errors.InsufficientPrivilege:
        return "privilege"
    assert empty, "语句未被隔离"
    return "rls"


def test_cross_tenant_matrix(app):
    sha = "a" * 64
    # A 注册，并通过 API 建一个文件登记（走 RLS 正常路径）
    with authed_client(app, "matrix-a@test.io", display_name="甲") as (client_a, user_a):
        a_id = str(user_a["id"])
        resp = client_a.post(
            "/api/v1/uploads",
            json={"file_name": "a.txt", "mime_type": "text/plain", "byte_size": 3, "sha256": sha},
            headers={"Idempotency-Key": "matrix-a-upload"},
        )
        assert resp.status_code == 201, resp.text
        a_upload_id = resp.json()["data"]["upload"]["id"]

    with authed_client(app, "matrix-b@test.io", display_name="乙") as (_, user_b):
        b_id = str(user_b["id"])

    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        seeded = {}
        for table, sql in SEED_SQL.items():
            row = admin.execute(sql, (uuid.UUID(a_id),)).fetchone()
            seeded[table] = str(row["id"])
        seeded["stored_objects"] = a_upload_id

        # B 的应用连接：声明自己身份后，所有断言在同一个事务里完成
        with psycopg.connect(APP_DSN, row_factory=dict_row) as conn:
            with conn.transaction():
                set_app_user(conn, b_id)

                # 1) 看不到 A 的任何行；users 只看到自己
                for table, row_id in seeded.items():
                    assert_blocked(
                        conn, f"SELECT id FROM {table} WHERE id = %s", (uuid.UUID(row_id),)
                    )
                rows = conn.execute("SELECT id FROM users").fetchall()
                assert [str(r["id"]) for r in rows] == [b_id]

                # 2) 改不动 A 的行
                for table, row_id in seeded.items():
                    assert_blocked(
                        conn, TAMPER_SQL[table].replace("{id}", "%s"), (uuid.UUID(row_id),)
                    )

                # 3) 删不掉 A 的行
                for table, row_id in seeded.items():
                    assert_blocked(conn, f"DELETE FROM {table} WHERE id = %s", (uuid.UUID(row_id),))

        # 4) 管理连接确认 A 的行全部完好
        for table, row_id in seeded.items():
            rows = admin.execute(
                f"SELECT id FROM {table} WHERE id = %s", (uuid.UUID(row_id),)
            ).fetchall()
            assert rows, f"{table}: A 的行不应被动过"

        # 5) 未声明身份的应用连接什么都看不到
        with psycopg.connect(APP_DSN, row_factory=dict_row) as anon:
            count = anon.execute("SELECT count(*) AS n FROM users").fetchone()
            assert count["n"] == 0
