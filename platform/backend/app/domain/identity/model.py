"""用户实体与纯业务校验规则（零框架依赖）。"""
import re
from dataclasses import dataclass

from app.domain.identity.errors import WeakPassword

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@dataclass(frozen=True, slots=True)
class User:
    id: str
    email: str
    display_name: str
    status: str
    locale: str
    timezone: str


def normalize_email(raw: str) -> str:
    email = raw.strip().lower()
    if not _EMAIL_RE.match(email):
        raise ValueError("邮箱格式不正确")
    return email


def check_password_policy(raw: str) -> None:
    if len(raw) < 8:
        raise WeakPassword()
