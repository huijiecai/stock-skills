"""文件储物间 SQL。"""
from datetime import datetime


class UploadsRepository:
    def insert_pending(self, conn, *, user_id: str, storage_key: str, file_name: str,
                       mime_type: str, byte_size: int, sha256: str, expires_at: datetime) -> dict:
        return conn.execute(
            "INSERT INTO stored_objects "
            "(user_id, storage_key, file_name, mime_type, byte_size, sha256, "
            " upload_status, upload_expires_at) "
            "VALUES (%s, %s, %s, %s, %s, %s, 'pending', %s) RETURNING *",
            (user_id, storage_key, file_name, mime_type, byte_size, sha256, expires_at),
        ).fetchone()

    def get(self, conn, user_id: str, upload_id: str) -> dict | None:
        return conn.execute(
            "SELECT * FROM stored_objects WHERE id = %s",
            (upload_id,),
        ).fetchone()

    def seal(self, conn, *, user_id: str, upload_id: str) -> dict | None:
        return conn.execute(
            "UPDATE stored_objects SET upload_status = 'sealed' "
            "WHERE id = %s AND upload_status = 'pending' RETURNING *",
            (upload_id,),
        ).fetchone()

    def expired_pending(self, conn, before: datetime) -> list[dict]:
        return conn.execute(
            "SELECT id, storage_key FROM stored_objects "
            "WHERE upload_status = 'pending' AND upload_expires_at < %s",
            (before,),
        ).fetchall()

    def delete(self, conn, upload_id: str) -> None:
        conn.execute("DELETE FROM stored_objects WHERE id = %s", (upload_id,))
