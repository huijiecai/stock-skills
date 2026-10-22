"""领域错误基类：API 层统一映射为稳定错误码。"""


class DomainError(Exception):
    http_status = 400
    code = "VALIDATION_FAILED"

    def __init__(self, message: str = "", *, code: str | None = None, http_status: int | None = None,
                 details: dict | None = None):
        super().__init__(message or self.code)
        self.message = message or self.code
        self.details = details
        if code is not None:
            self.code = code
        if http_status is not None:
            self.http_status = http_status


class ValidationFailed(DomainError):
    http_status = 422
    code = "VALIDATION_FAILED"


class NotFound(DomainError):
    http_status = 404
    code = "RESOURCE_NOT_FOUND"

    def __init__(self, message: str = "资源不存在"):
        super().__init__(message)


class Conflict(DomainError):
    http_status = 409
    code = "CONFLICT"


class AuthRequired(DomainError):
    http_status = 401
    code = "AUTH_REQUIRED"

    def __init__(self, message: str = "请先登录"):
        super().__init__(message)


class IdempotencyKeyReused(DomainError):
    http_status = 409
    code = "IDEMPOTENCY_KEY_REUSED"

    def __init__(self, message: str = "同一幂等键对应了不同请求"):
        super().__init__(message)


class IdempotencyInProgress(DomainError):
    http_status = 409
    code = "IDEMPOTENCY_IN_PROGRESS"

    def __init__(self, message: str = "同一幂等键的请求仍在处理中"):
        super().__init__(message)
