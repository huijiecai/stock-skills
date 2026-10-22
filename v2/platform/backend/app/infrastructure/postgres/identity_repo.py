"""身份域 SQL：注册与登录解析走 BYPASSRLS 的 auth_resolver 函数。"""
from datetime import datetime

from psycopg.errors import UniqueViolation

from app.domain.identity.errors import EmailTaken


class IdentityRepository:
    def register(self, conn, *, email: str, display_name: str, credential_hash: str) -> str:
        try:
            row = conn.execute(
                "SELECT auth_register(%s, %s, %s) AS user_id",
                (email, display_name, credential_hash),
            ).fetchone()
        except UniqueViolation:
            raise EmailTaken() from None
        return str(row["user_id"])

    def resolve_by_email(self, conn, email: str) -> dict | None:
        return conn.execute(
            "SELECT user_id, credential_hash, status FROM auth_resolve_by_email(%s)",
            (email,),
        ).fetchone()

    def create_session(self, conn, *, user_id: str, token_hash: str, expires_at: datetime) -> str:
        row = conn.execute(
            "SELECT auth_create_session(%s, %s, %s) AS session_id",
            (user_id, token_hash, expires_at),
        ).fetchone()
        return str(row["session_id"])

    def resolve_by_token(self, conn, token_hash: str) -> dict | None:
        return conn.execute(
            "SELECT user_id, session_id, status FROM auth_resolve_by_token(%s)",
            (token_hash,),
        ).fetchone()

    def get_user(self, conn, user_id: str) -> dict | None:
        return conn.execute(
            "SELECT id, email::text AS email, display_name, status, locale, timezone, created_at "
            "FROM users WHERE id = %s",
            (user_id,),
        ).fetchone()

    def revoke_session(self, conn, *, user_id: str, session_id: str) -> None:
        conn.execute(
            "UPDATE sessions SET revoked_at = now() WHERE id = %s AND user_id = %s",
            (session_id, user_id),
        )
