"""Systems 域错误。"""
from app.domain.common.errors import Conflict, DomainError, NotFound, ValidationFailed


class SystemNotFound(NotFound):
    pass


class RevisionNotFound(NotFound):
    pass


class DraftConflict(DomainError):
    http_status = 409
    code = "DRAFT_REVISION_CONFLICT"

    def __init__(self, message: str = "工作草稿已被更新", *, lock_revision: int | None = None):
        super().__init__(message)
        self.details = {"lockRevision": lock_revision}


class SystemCodeTaken(Conflict):
    code = "SYSTEM_CODE_TAKEN"

    def __init__(self, message: str = "该系统短码已被占用"):
        super().__init__(message)


class StageCodeTaken(Conflict):
    code = "STAGE_CODE_TAKEN"

    def __init__(self, message: str = "该阶段短码已被占用"):
        super().__init__(message)


class AlreadyReleased(Conflict):
    code = "REVISION_ALREADY_RELEASED"

    def __init__(self, message: str = "该修订已发布，不能重复发布"):
        super().__init__(message)


class DownstreamReference(Conflict):
    code = "DOWNSTREAM_REFERENCE"

    def __init__(self, message: str = "存在下游阶段引用该阶段的输出"):
        super().__init__(message)


class SystemArchived(Conflict):
    """归档后的系统拒绝一切定义操作（修订/发布/回退/试跑/计划）。"""

    code = "SYSTEM_ARCHIVED"

    def __init__(self, message: str = "系统已归档，不能修改定义；可先恢复系统"):
        super().__init__(message)


class SystemRootConflict(DomainError):
    """根生命周期乐观锁冲突（PATCH /systems 的 If-Match）。"""

    http_status = 409
    code = "SYSTEM_ROOT_CONFLICT"

    def __init__(self, message: str = "系统已被其他操作更新", *, lock_revision: int | None = None):
        super().__init__(message)
        self.details = {"lockRevision": lock_revision}


class InvalidPatch(ValidationFailed):
    code = "INVALID_PATCH"
