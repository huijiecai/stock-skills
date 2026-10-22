"""验收：交接单与业务写入同事务——成功一起提交，失败一起回滚；发送小程序可发布。"""
import psycopg
import pytest
from psycopg.rows import dict_row

from app.infrastructure.postgres.evidence import emit_audit, emit_outbox
from app.workers.outbox_dispatcher import publish_batch

from tests.conftest import ADMIN_DSN, authed_client


@pytest.fixture
def user_a(app):
    with authed_client(app, "outbox-a@test.io") as (_, user):
        return str(user["id"])


def _counts(admin) -> tuple[int, int]:
    outbox = admin.execute("SELECT count(*) AS n FROM outbox_events").fetchone()["n"]
    audit = admin.execute("SELECT count(*) AS n FROM audit_events").fetchone()["n"]
    return outbox, audit


def test_evidence_commits_with_business(user_a):
    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        before = _counts(admin)
        with psycopg.connect(ADMIN_DSN, row_factory=dict_row) as conn:
            with conn.transaction():
                emit_outbox(
                    conn, user_id=user_a, stream_key="test:1", aggregate_type="test",
                    aggregate_id=None, event_type="test.event", payload={"k": "v"},
                )
                emit_audit(
                    conn, actor_type="system", actor_id="pytest", action="test.action",
                    resource_type="test", resource_id="1",
                )
        after = _counts(admin)
        assert after[0] == before[0] + 1 and after[1] == before[1] + 1


def test_evidence_rolls_back_with_business(user_a):
    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        before = _counts(admin)
        with psycopg.connect(ADMIN_DSN, row_factory=dict_row) as conn:
            with pytest.raises(RuntimeError, match="boom"):
                with conn.transaction():
                    emit_outbox(
                        conn, user_id=user_a, stream_key="test:2", aggregate_type="test",
                        aggregate_id=None, event_type="test.event",
                    )
                    raise RuntimeError("boom")
        after = _counts(admin)
        assert after == before, "事务回滚时交接单和录像都不能留下"


def test_dispatcher_publishes(user_a):
    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        pending = admin.execute(
            "SELECT count(*) AS n FROM outbox_events WHERE published_at IS NULL"
        ).fetchone()["n"]
        assert pending > 0, "注册流程应已产生未发布事件"

        published = publish_batch(ADMIN_DSN)
        assert published == pending
        left = admin.execute(
            "SELECT count(*) AS n FROM outbox_events WHERE published_at IS NULL"
        ).fetchone()["n"]
        assert left == 0
        assert publish_batch(ADMIN_DSN) == 0, "再跑一批应为空"
