"""公共写入助手：业务事务内顺手带上交接单（outbox）和录像（audit）。

约束：调用方必须已在一个事务里；这些 INSERT 与业务写入同事务提交或回滚。
"""
import uuid

from psycopg.types.json import Json


def set_app_user(conn, user_id: str) -> None:
    """声明本事务的租户身份，RLS 据此放行。"""
    conn.execute("SELECT set_config('app.user_id', %s, true)", (str(user_id),))


def next_stream_seq(conn, user_id: str, stream_key: str) -> int:
    row = conn.execute(
        "SELECT coalesce(max(stream_seq), 0) + 1 AS seq FROM outbox_events "
        "WHERE user_id = %s AND stream_key = %s",
        (user_id, stream_key),
    ).fetchone()
    return row["seq"]


def emit_outbox(
    conn,
    *,
    user_id: str,
    stream_key: str,
    aggregate_type: str,
    aggregate_id: str | None,
    event_type: str,
    payload: dict | None = None,
) -> int:
    seq = next_stream_seq(conn, user_id, stream_key)
    conn.execute(
        "INSERT INTO outbox_events "
        "(user_id, stream_key, stream_seq, aggregate_type, aggregate_id, event_type, payload) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s)",
        (user_id, stream_key, seq, aggregate_type,
         aggregate_id and str(aggregate_id), event_type, Json(payload or {})),
    )
    return seq


def emit_audit(
    conn,
    *,
    actor_type: str,
    actor_id: str,
    action: str,
    resource_type: str,
    resource_id: str,
    before_hash: str | None = None,
    after_hash: str | None = None,
    metadata: dict | None = None,
    trace_id: str | None = None,
) -> None:
    # 注意：不用 INSERT..RETURNING——它需要 SELECT 权限，而应用角色对录像表只有追加权
    conn.execute(
        "INSERT INTO audit_events "
        "(actor_type, actor_id, action, resource_type, resource_id, "
        " before_hash, after_hash, metadata, trace_id) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (actor_type, actor_id, action, resource_type, resource_id,
         before_hash, after_hash, Json(metadata or {}), trace_id),
    )


class PgEvidenceRecorder:
    """EvidenceRecorder 端口的 psycopg 实现，供用例层注入。"""

    def set_app_user(self, conn, user_id: str) -> None:
        set_app_user(conn, user_id)

    def emit_audit(self, conn, **kwargs) -> None:
        emit_audit(conn, **kwargs)

    def emit_outbox(self, conn, **kwargs) -> int:
        return emit_outbox(conn, **kwargs)
