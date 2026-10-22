"""身份域端口：用例层依赖的抽象，基础设施负责实现。"""
from datetime import datetime
from typing import Protocol

from app.application.common.ports import EvidenceRecorder  # noqa: F401  (共享端口再导出)


class PasswordHasher(Protocol):
    def hash(self, raw: str) -> str: ...

    def verify(self, credential_hash: str, raw: str) -> None:
        """校验失败时抛异常。"""


class IdentityRepository(Protocol):
    def register(self, conn, *, email: str, display_name: str, credential_hash: str) -> str: ...

    def resolve_by_email(self, conn, email: str) -> dict | None: ...

    def create_session(self, conn, *, user_id: str, token_hash: str, expires_at: datetime) -> str: ...

    def resolve_by_token(self, conn, token_hash: str) -> dict | None: ...

    def get_user(self, conn, user_id: str) -> dict | None: ...

    def revoke_session(self, conn, *, user_id: str, session_id: str) -> None: ...
