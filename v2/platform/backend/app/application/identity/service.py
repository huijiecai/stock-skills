"""身份用例：注册 / 登录 / 当前用户 / 登出。

事务边界在这里；录像（audit）与业务写入同事务落库。
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from app.application.identity.ports import EvidenceRecorder, IdentityRepository, PasswordHasher
from app.domain.common.errors import AuthRequired
from app.domain.identity.errors import EmailTaken, InvalidCredentials
from app.domain.identity.model import check_password_policy, normalize_email


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class IdentityService:
    def __init__(
        self,
        repo: IdentityRepository,
        hasher: PasswordHasher,
        evidence: EvidenceRecorder,
        *,
        session_ttl_days: int = 30,
    ):
        self._repo = repo
        self._hasher = hasher
        self._evidence = evidence
        self._session_ttl = timedelta(days=session_ttl_days)

    def register(self, conn, *, email: str, password: str, display_name: str) -> tuple[dict, str]:
        email = normalize_email(email)
        check_password_policy(password)
        display_name = display_name.strip() or email.split("@")[0]
        credential_hash = self._hasher.hash(password)
        try:
            with conn.transaction():
                user_id = self._repo.register(
                    conn, email=email, display_name=display_name, credential_hash=credential_hash
                )
                self._evidence.set_app_user(conn, user_id)
                token = self._start_session(conn, user_id)
                self._evidence.emit_audit(
                    conn,
                    actor_type="user", actor_id=user_id, action="auth.register",
                    resource_type="user", resource_id=user_id,
                    metadata={"email": email},
                )
                self._evidence.emit_outbox(
                    conn,
                    user_id=user_id, stream_key=f"user:{user_id}",
                    aggregate_type="user", aggregate_id=user_id,
                    event_type="user.created",
                    payload={"email": email, "displayName": display_name},
                )
                user = self._repo.get_user(conn, user_id)  # 事务内读取，RLS 放行
        except EmailTaken:
            raise
        return user, token

    def login(self, conn, *, email: str, password: str) -> tuple[dict, str]:
        email = normalize_email(email)
        row = self._repo.resolve_by_email(conn, email)
        if row is None:
            raise InvalidCredentials()
        try:
            self._hasher.verify(row["credential_hash"], password)
        except Exception:
            raise InvalidCredentials() from None
        if row["status"] != "active":
            raise InvalidCredentials("账号已被禁用")
        user_id = str(row["user_id"])
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            token = self._start_session(conn, user_id)
            self._evidence.emit_audit(
                conn,
                actor_type="user", actor_id=user_id, action="auth.login",
                resource_type="user", resource_id=user_id,
            )
            user = self._repo.get_user(conn, user_id)
        return user, token

    def authenticate(self, conn, token: str) -> dict:
        """按 cookie 里的 token 还原当前用户；解析后的业务访问全部走 RLS。"""
        row = self._repo.resolve_by_token(conn, hash_token(token))
        if row is None:
            raise AuthRequired()
        self._evidence.set_app_user(conn, str(row["user_id"]))
        user = self._repo.get_user(conn, str(row["user_id"]))
        if user is None or user["status"] != "active":
            raise AuthRequired()
        return {"user": user, "session_id": str(row["session_id"])}

    def logout(self, conn, *, user_id: str, session_id: str) -> None:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            self._repo.revoke_session(conn, user_id=user_id, session_id=session_id)
            self._evidence.emit_audit(
                conn,
                actor_type="user", actor_id=user_id, action="auth.logout",
                resource_type="user", resource_id=user_id,
            )

    def _start_session(self, conn, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        expires_at = datetime.now(timezone.utc) + self._session_ttl
        self._repo.create_session(conn, user_id=user_id, token_hash=hash_token(token), expires_at=expires_at)
        return token
