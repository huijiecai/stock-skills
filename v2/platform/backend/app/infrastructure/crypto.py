"""密码哈希：argon2id。"""
from argon2 import PasswordHasher as _Argon2Hasher
from argon2.exceptions import VerifyMismatchError


class Argon2PasswordHasher:
    def __init__(self) -> None:
        self._hasher = _Argon2Hasher()

    def hash(self, raw: str) -> str:
        return self._hasher.hash(raw)

    def verify(self, credential_hash: str, raw: str) -> None:
        try:
            self._hasher.verify(credential_hash, raw)
        except VerifyMismatchError as exc:
            raise ValueError("password mismatch") from exc
