"""文件储物间用例：登记 → 上传内容（校验后封存）→ 过期清理。"""
import hashlib
import uuid as uuid_mod
from datetime import datetime, timedelta, timezone

from app.application.identity.ports import EvidenceRecorder
from app.application.uploads.ports import ObjectStore, UploadsRepository
from app.domain.uploads.errors import AlreadySealed, HashMismatch, SizeMismatch, UploadNotFound


class UploadsService:
    def __init__(self, repo: UploadsRepository, store: ObjectStore, evidence: EvidenceRecorder,
                 *, upload_ttl_minutes: int = 60):
        self._repo = repo
        self._store = store
        self._evidence = evidence
        self._ttl = timedelta(minutes=upload_ttl_minutes)

    def create(self, conn, *, user_id: str, file_name: str, mime_type: str,
               byte_size: int, sha256: str) -> dict:
        storage_key = f"{user_id}/{uuid_mod.uuid4()}"
        expires_at = datetime.now(timezone.utc) + self._ttl
        row = self._repo.insert_pending(
            conn, user_id=user_id, storage_key=storage_key, file_name=file_name,
            mime_type=mime_type, byte_size=byte_size, sha256=sha256, expires_at=expires_at,
        )
        self._evidence.emit_audit(
            conn,
            actor_type="user", actor_id=user_id, action="upload.created",
            resource_type="stored_object", resource_id=str(row["id"]),
            metadata={"file_name": file_name, "byte_size": byte_size},
        )
        return dict(row)

    def put_content(self, conn, *, user_id: str, upload_id: str, data: bytes) -> dict:
        row = self._repo.get(conn, user_id, upload_id)
        if row is None:
            raise UploadNotFound("上传不存在")
        if row["upload_status"] == "sealed":
            raise AlreadySealed()
        if len(data) != row["byte_size"]:
            raise SizeMismatch(f"登记大小 {row['byte_size']}，实际 {len(data)}")
        actual_sha = hashlib.sha256(data).hexdigest()
        if actual_sha != row["sha256"]:
            raise HashMismatch()
        with conn.transaction():
            self._store.write(row["storage_key"], data)
            sealed = self._repo.seal(conn, user_id=user_id, upload_id=upload_id)
            if sealed is None:  # 并发下已被抢先封存
                raise AlreadySealed()
            self._evidence.emit_audit(
                conn,
                actor_type="user", actor_id=user_id, action="upload.sealed",
                resource_type="stored_object", resource_id=upload_id,
                after_hash=row["sha256"],
                metadata={"file_name": row["file_name"], "byte_size": row["byte_size"]},
            )
            self._evidence.emit_outbox(
                conn,
                user_id=user_id, stream_key=f"upload:{upload_id}",
                aggregate_type="stored_object", aggregate_id=upload_id,
                event_type="upload.sealed",
                payload={"sha256": row["sha256"], "byte_size": row["byte_size"]},
            )
        return dict(sealed)

    def get(self, conn, *, user_id: str, upload_id: str) -> dict:
        row = self._repo.get(conn, user_id, upload_id)
        if row is None:
            raise UploadNotFound("上传不存在")
        return dict(row)

    def read_content(self, conn, *, user_id: str, upload_id: str) -> tuple[dict, bytes]:
        row = self._repo.get(conn, user_id, upload_id)
        if row is None:
            raise UploadNotFound("上传不存在")
        return dict(row), self._store.read(row["storage_key"])

    def cleanup_expired(self, conn, *, now: datetime | None = None) -> int:
        """清理过期未完成上传（含文件）。跨租户维护操作，用管理连接执行。"""
        now = now or datetime.now(timezone.utc)
        removed = 0
        for row in self._repo.expired_pending(conn, now):
            self._store.delete(row["storage_key"])
            self._repo.delete(conn, str(row["id"]))
            removed += 1
        return removed
