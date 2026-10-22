"""FastAPI 依赖：连接、服务装配、当前用户。"""
from dataclasses import dataclass

from fastapi import Depends, Request
from psycopg_pool import ConnectionPool

from app.application.ai.service import AiCollabService
from app.application.identity.service import IdentityService
from app.application.systems.service import SystemsService
from app.application.uploads.service import UploadsService
from app.domain.common.errors import AuthRequired
from app.infrastructure.crypto import Argon2PasswordHasher
from app.infrastructure.llm.gateway import PydanticLlmGateway, UnconfiguredLlmGateway
from app.infrastructure.objects.local import LocalObjectStore
from app.infrastructure.postgres.ai_repo import AiRepository
from app.infrastructure.postgres.evidence import PgEvidenceRecorder
from app.infrastructure.postgres.identity_repo import IdentityRepository
from app.infrastructure.postgres.systems_repo import SystemsRepository
from app.infrastructure.postgres.uploads_repo import UploadsRepository

SESSION_COOKIE = "platform_session"


@dataclass(slots=True)
class CurrentUser:
    id: str
    email: str
    display_name: str
    session_id: str


def get_settings(request: Request):
    return request.app.state.settings


def db_conn(request: Request):
    pool: ConnectionPool = request.app.state.app_pool
    with pool.connection() as conn:
        yield conn


def identity_service(request: Request) -> IdentityService:
    settings = request.app.state.settings
    return IdentityService(
        IdentityRepository(),
        Argon2PasswordHasher(),
        PgEvidenceRecorder(),
        session_ttl_days=settings.session_ttl_days,
    )


def uploads_service(request: Request) -> UploadsService:
    settings = request.app.state.settings
    return UploadsService(
        UploadsRepository(),
        LocalObjectStore(settings.object_root),
        PgEvidenceRecorder(),
        upload_ttl_minutes=settings.upload_ttl_minutes,
    )


def systems_service(request: Request) -> SystemsService:
    return SystemsService(SystemsRepository(), PgEvidenceRecorder())


def ai_service(request: Request) -> AiCollabService:
    settings = request.app.state.settings
    if getattr(request.app.state, "llm_gateway", None) is None:
        request.app.state.llm_gateway = (
            PydanticLlmGateway(base_url=settings.llm_base_url, api_key=settings.llm_api_key,
                               model_name=settings.llm_model)
            if settings.llm_api_key else UnconfiguredLlmGateway()
        )
    return AiCollabService(
        AiRepository(),
        systems_service(request),
        request.app.state.llm_gateway,
        PgEvidenceRecorder(),
    )


def current_user(request: Request, conn=Depends(db_conn)) -> CurrentUser:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise AuthRequired()
    try:
        auth = identity_service(request).authenticate(conn, token)
    except PermissionError:
        raise AuthRequired() from None
    user = auth["user"]
    return CurrentUser(
        id=str(user["id"]),
        email=user["email"],
        display_name=user["display_name"],
        session_id=auth["session_id"],
    )
