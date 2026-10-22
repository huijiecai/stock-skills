from app.domain.common.errors import Conflict, NotFound, ValidationFailed


class UploadNotFound(NotFound):
    pass


class AlreadySealed(Conflict):
    code = "ALREADY_SEALED"

    def __init__(self, message: str = "文件已封存，不能重复上传"):
        super().__init__(message)


class SizeMismatch(ValidationFailed):
    code = "SIZE_MISMATCH"

    def __init__(self, message: str = "文件大小与登记不符"):
        super().__init__(message)


class HashMismatch(ValidationFailed):
    code = "HASH_MISMATCH"

    def __init__(self, message: str = "文件内容哈希与登记不符"):
        super().__init__(message)
