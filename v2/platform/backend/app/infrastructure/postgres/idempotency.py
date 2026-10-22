"""防手抖：幂等执行助手。

同一 (user_id, scope, key)：同请求返回原结果；不同请求拒绝；首个请求未完成时拒绝重入。
handler 在与幂等记录相同的事务里执行，失败即整体回滚，可安全重试。
"""
import psycopg
from psycopg.errors import UniqueViolation
from psycopg.types.json import Json

from app.domain.common.errors import IdempotencyInProgress, IdempotencyKeyReused


def run_idempotent(conn, *, user_id: str, scope: str, key: str, request_hash: str,
                   handler) -> tuple[int, dict]:
    """handler(conn) -> (status_code, response_dict)，在当前连接事务内执行。"""
    with conn.transaction():
        try:
            with conn.transaction():  # savepoint：主键冲突不炸外层事务
                conn.execute(
                    "INSERT INTO idempotency_records "
                    "(user_id, scope, idempotency_key, request_hash, expires_at) "
                    "VALUES (%s, %s, %s, %s, now() + interval '1 day')",
                    (user_id, scope, key, request_hash),
                )
        except UniqueViolation:
            row = conn.execute(
                "SELECT request_hash, response_code, response_body "
                "FROM idempotency_records WHERE user_id = %s AND scope = %s AND idempotency_key = %s",
                (user_id, scope, key),
            ).fetchone()
            if row["request_hash"] != request_hash:
                raise IdempotencyKeyReused() from None
            if row["response_code"] is None:
                raise IdempotencyInProgress() from None
            return row["response_code"], row["response_body"]
        code, body = handler(conn)
        conn.execute(
            "UPDATE idempotency_records SET response_code = %s, response_body = %s "
            "WHERE user_id = %s AND scope = %s AND idempotency_key = %s",
            (code, Json(body) if body is not None else None,
             user_id, scope, key),
        )
        return code, body
