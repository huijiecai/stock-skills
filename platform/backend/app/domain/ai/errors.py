"""AI 协作域错误。"""
from app.domain.common.errors import Conflict, DomainError, NotFound


class ConversationNotFound(NotFound):
    pass


class ProposalNotFound(NotFound):
    pass


class ProposalNotReady(Conflict):
    code = "PROPOSAL_NOT_READY"

    def __init__(self, message: str = "提案已被处理，不能重复确认"):
        super().__init__(message)


class ProposalConflict(Conflict):
    code = "PROPOSAL_BASE_CONFLICT"

    def __init__(self, message: str = "草稿已更新，提案基于旧修订", *, details: dict | None = None):
        super().__init__(message, details=details)


class ProposalLockConflict(DomainError):
    http_status = 409
    code = "PROPOSAL_LOCK_CONFLICT"

    def __init__(self, message: str = "提案已被其他人更新", *, lock_revision: int | None = None):
        super().__init__(message, details={"lockRevision": lock_revision})


class LlmUnavailable(DomainError):
    http_status = 503
    code = "LLM_UNAVAILABLE"

    def __init__(self, message: str = "模型服务暂不可用"):
        super().__init__(message)
