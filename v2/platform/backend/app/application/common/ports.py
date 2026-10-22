"""跨领域共享的应用层端口。"""
from typing import Protocol


class EvidenceRecorder(Protocol):
    """录像与租户声明：应用层决定"记什么"，基础设施决定"怎么写"。"""

    def set_app_user(self, conn, user_id: str) -> None: ...

    def emit_audit(self, conn, **kwargs) -> None: ...

    def emit_outbox(self, conn, **kwargs) -> int: ...
