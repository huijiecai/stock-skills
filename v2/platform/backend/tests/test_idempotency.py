"""验收：防手抖——同 key 同请求返回原结果，不同请求拒绝，缺 key 拒绝。"""
import uuid

from tests.conftest import ADMIN_DSN, authed_client

import psycopg
from psycopg.rows import dict_row


def _upload_body(sha: str, size: int = 3) -> dict:
    return {"file_name": "note.txt", "mime_type": "text/plain", "byte_size": size, "sha256": sha}


def test_same_key_same_request_returns_same_result(app):
    sha = "b" * 64
    with authed_client(app, "idem-a@test.io") as (c, _):
        key = f"idem-{uuid.uuid4().hex}"
        first = c.post("/api/v1/uploads", json=_upload_body(sha), headers={"Idempotency-Key": key})
        second = c.post("/api/v1/uploads", json=_upload_body(sha), headers={"Idempotency-Key": key})
        assert first.status_code == 201 and second.status_code == 201
        assert first.json()["data"]["upload"]["id"] == second.json()["data"]["upload"]["id"]

    with psycopg.connect(ADMIN_DSN, row_factory=dict_row) as admin:
        count = admin.execute("SELECT count(*) AS n FROM stored_objects").fetchone()
        assert count["n"] == 1, "同一操作只应产生一行登记"


def test_same_key_different_request_rejected(app):
    with authed_client(app, "idem-b@test.io") as (c, _):
        key = f"idem-{uuid.uuid4().hex}"
        first = c.post("/api/v1/uploads", json=_upload_body("c" * 64), headers={"Idempotency-Key": key})
        assert first.status_code == 201
        second = c.post("/api/v1/uploads", json=_upload_body("d" * 64), headers={"Idempotency-Key": key})
        assert second.status_code == 409
        assert second.json()["error"]["code"] == "IDEMPOTENCY_KEY_REUSED"


def test_missing_key_rejected(client):
    client.post("/api/v1/auth/register", json={
        "email": "idem-c@test.io", "password": "secret123", "display_name": "",
    })
    resp = client.post("/api/v1/uploads", json=_upload_body("e" * 64))
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "MISSING_IDEMPOTENCY_KEY"
