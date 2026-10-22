from app.domain.common.errors import Conflict, DomainError, ValidationFailed


class EmailTaken(Conflict):
    code = "EMAIL_TAKEN"

    def __init__(self, message: str = "该邮箱已注册"):
        super().__init__(message)


class InvalidCredentials(DomainError):
    http_status = 401
    code = "INVALID_CREDENTIALS"

    def __init__(self, message: str = "邮箱或密码不正确"):
        super().__init__(message)


class WeakPassword(ValidationFailed):
    code = "WEAK_PASSWORD"

    def __init__(self, message: str = "密码至少需要 8 个字符"):
        super().__init__(message)
