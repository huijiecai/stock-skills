"""API 请求契约：Pydantic 模型，供接口层做请求校验。"""
import re

from pydantic import BaseModel, field_validator

_SHA256_RE = re.compile(r"^[0-9a-f]{64}$")


class RegisterRequest(BaseModel):
    email: str
    password: str
    display_name: str = ""

    @field_validator("email")
    @classmethod
    def email_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("邮箱不能为空")
        return v.strip()
    # 密码强度由领域规则（WeakPassword）负责，这里不重复拦截


class LoginRequest(BaseModel):
    email: str
    password: str


class UploadCreateRequest(BaseModel):
    file_name: str
    mime_type: str
    byte_size: int
    sha256: str

    @field_validator("file_name", "mime_type")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("不能为空")
        return v.strip()

    @field_validator("byte_size")
    @classmethod
    def positive_size(cls, v: int) -> int:
        if v <= 0:
            raise ValueError("文件大小必须为正数")
        return v

    @field_validator("sha256")
    @classmethod
    def sha256_format(cls, v: str) -> str:
        if not _SHA256_RE.match(v.lower()):
            raise ValueError("sha256 必须是 64 位十六进制")
        return v.lower()


class SystemCreateRequest(BaseModel):
    name: str
    code: str = ""
    icon_key: str = "folder"
    description: str = ""
    objective: str = ""
    applicability: str = ""

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("系统名称不能为空")
        return v.strip()

    @field_validator("code")
    @classmethod
    def code_normalized(cls, v: str) -> str:
        code = (v or "").strip().upper()
        if code and not re.match(r"^[A-Z][A-Z0-9]{1,5}$", code):
            raise ValueError("系统短码不合法（2–6 位，大写字母开头，可含数字）")
        return code


class DraftPatchRequest(BaseModel):
    ops: list[dict] = []
    system: dict = {}
    summary: str = ""


class SystemPatchRequest(BaseModel):
    """根生命周期补丁：归档 / 恢复。None = 不变更（返回当前摘要）。"""
    archived: bool | None = None


class RestoreRequest(BaseModel):
    revision_id: str

    @field_validator("revision_id")
    @classmethod
    def uuid_shape(cls, v: str) -> str:
        if not re.match(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", v.lower()):
            raise ValueError("修订 ID 不合法")
        return v.lower()


class ReleaseCreateRequest(BaseModel):
    revision_id: str | None = None
    release_notes: str = ""
    problem_statement: str = ""
    expected_impact: str = ""
    known_side_effects: str = ""
    validation_plan: str = ""
    rollback_condition: str = ""


class MaterialCreateRequest(BaseModel):
    label: str
    text: str

    @field_validator("label", "text")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v or not v.strip():
            raise ValueError("不能为空")
        return v.strip()
