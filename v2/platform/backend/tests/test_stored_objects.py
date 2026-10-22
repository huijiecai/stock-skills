"""验收：储物间——封存后不可改不可删；过期未完成上传可清理。"""
import hashlib
import uuid

import psycopg
import pytest
from psycopg.rows import dict_row

from app.application.identity.ports import EvidenceRecorder
from app.application.uploads.service import UploadsService
from app.domain.uploads.errors import AlreadySealed, HashMismatch, SizeMismatch
from app.infrastructure.objects.local import LocalObjectStore
from app.infrastructure.postgres.uploads_repo import UploadsRepository

from tests.conftest import ADMIN_DSN, APP_DSN, authed_client, set_app_user


class _Recorder(EvidenceRecorder):
    """测试用空录像器：本文件聚焦封存与清理语义。"""

    def set_app_user(self, conn, user_id):
        set_app_user(conn, user_id)

    def emit_audit(self, conn, **kwargs):
        return None

    def emit_outbox(self, conn, **kwargs):
        return 0


def make_service(object_root) -> UploadsService:
    return UploadsService(UploadsRepository(), LocalObjectStore(object_root), _Recorder())


def _app_conn(user_id: str):
    """声明租户身份的应用连接上下文（RLS 需要每事务设置）。"""
    from contextlib import contextmanager

    @contextmanager
    def cm():
        with psycopg.connect(APP_DSN, row_factory=dict_row) as conn:
            set_app_user(conn, user_id)
            with conn.transaction():
                yield conn
    return cm()


def test_sealed_object_is_immutable(client, object_root):
    client.post("/api/v1/auth/register", json={
        "email": "seal@test.io", "password": "secret123", "display_name": "",
    })
    data = "hello".encode()
    sha = hashlib.sha256(data).hexdigest()
    created = client.post(
        "/api/v1/uploads",
        json={"file_name": "hi.txt", "mime_type": "text/plain", "byte_size": len(data), "sha256": sha},
        headers={"Idempotency-Key": f"seal-{uuid.uuid4().hex}"},
    )
    assert created.status_code == 201, created.text
    upload_id = created.json()["data"]["upload"]["id"]
    uid = _user_id(client)

    # 错哈希（同长不同内容）、错大小都拒绝（savepoint 包住探针，不中止外层事务）
    service = make_service(object_root)
    with _app_conn(uid) as conn:
        with pytest.raises(HashMismatch):
            with conn.transaction():
                service.put_content(conn, user_id=uid, upload_id=upload_id, data=b"olleh")
        with pytest.raises(SizeMismatch):
            with conn.transaction():
                service.put_content(conn, user_id=uid, upload_id=upload_id, data=data[:-1])

    # 正确上传 → 封存
    sealed = client.put(f"/api/v1/uploads/{upload_id}/content", content=data)
    assert sealed.status_code == 200, sealed.text
    assert sealed.json()["data"]["upload"]["status"] == "sealed"

    # 重复封存拒绝
    with pytest.raises(AlreadySealed):
        with _app_conn(uid) as conn:
            with conn.transaction():
                service.put_content(conn, user_id=uid, upload_id=upload_id, data=data)

    # 封存后：应用角色改不动（触发器拒绝）、删不掉（连 DELETE 权限都没给，清理由 admin 做）
    with _app_conn(uid) as conn:
        with pytest.raises(psycopg.errors.RaiseException):
            with conn.transaction():
                conn.execute(
                    "UPDATE stored_objects SET mime_type = 'hacked' WHERE id = %s",
                    (uuid.UUID(upload_id),),
                )
        with pytest.raises((psycopg.errors.RaiseException, psycopg.errors.InsufficientPrivilege)):
            with conn.transaction():
                conn.execute("DELETE FROM stored_objects WHERE id = %s", (uuid.UUID(upload_id),))

    # 内容可读回
    fetched = client.get(f"/api/v1/uploads/{upload_id}/content")
    assert fetched.status_code == 200
    assert fetched.content == data


def test_expired_pending_cleanup(app, client, object_root):
    sha = "f" * 64
    data = b"abc"
    with authed_client(app, "cleanup@test.io") as (c, _):
        created = c.post(
            "/api/v1/uploads",
            json={"file_name": "gone.txt", "mime_type": "text/plain", "byte_size": 3, "sha256": sha},
            headers={"Idempotency-Key": f"cleanup-{uuid.uuid4().hex}"},
        )
        assert created.status_code == 201
        upload_id = created.json()["data"]["upload"]["id"]

    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        row = admin.execute(
            "SELECT storage_key FROM stored_objects WHERE id = %s", (uuid.UUID(upload_id),)
        ).fetchone()
        storage_key = row["storage_key"]
        # 弄成过期
        admin.execute(
            "UPDATE stored_objects SET upload_expires_at = now() - interval '1 second' "
            "WHERE id = %s",
            (uuid.UUID(upload_id),),
        )

    store = LocalObjectStore(object_root)
    store.write(storage_key, data)

    service = make_service(object_root)
    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        removed = service.cleanup_expired(admin)
    assert removed == 1
    assert not store.exists(storage_key)

    # 封存的文件不受清理影响：清表后无残留行即可
    with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
        remaining = admin.execute("SELECT count(*) AS n FROM stored_objects").fetchone()["n"]
    assert remaining == 0


def _user_id(client) -> str:
    return client.get("/api/v1/auth/me").json()["data"]["user"]["id"]
