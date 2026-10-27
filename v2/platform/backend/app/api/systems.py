"""交易系统接口：目录 / 草稿修订 / 阶段编排 / 回退 / 发布 / 来源材料。"""
import hashlib
import json

from fastapi import APIRouter, Depends, Header, Request
from fastapi.responses import JSONResponse

from app.api.deps import CurrentUser, current_user, db_conn, systems_service
from app.api.envelope import ok
from app.application.systems.service import SystemsService
from app.contracts.schemas import (
    DraftPatchRequest,
    MaterialCreateRequest,
    ReleaseCreateRequest,
    RestoreRequest,
    SystemCreateRequest,
    SystemPatchRequest,
)
from app.domain.common.errors import ValidationFailed
from app.infrastructure.postgres.idempotency import run_idempotent

router = APIRouter(prefix="/api/v1", tags=["systems"])


def _idem(request: Request) -> str:
    key = request.headers.get("Idempotency-Key", "")
    if not key.strip():
        raise ValidationFailed("缺少 Idempotency-Key 请求头", code="MISSING_IDEMPOTENCY_KEY")
    return key.strip()


def _lock(request: Request) -> int:
    raw = request.headers.get("If-Match", "")
    try:
        return int(raw.strip().strip('"'))
    except ValueError:
        raise ValidationFailed("缺少或非法的 If-Match（工作草稿 lockRevision）",
                               code="MISSING_IF_MATCH") from None


def _body_hash(body) -> str:
    return hashlib.sha256(
        json.dumps(body.model_dump(), sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()


@router.post("/systems", status_code=201)
def create_system(
    body: SystemCreateRequest, request: Request,
    user: CurrentUser = Depends(current_user), conn=Depends(db_conn),
):
    service: SystemsService = systems_service(request)
    key = _idem(request)
    body_hash = _body_hash(body)

    def handler(c) -> tuple[int, dict]:
        system = service.create_system(c, user_id=user.id, payload=body.model_dump())
        return 201, {"system": system}

    code, data = run_idempotent(conn, user_id=user.id, scope="systems.create",
                                key=key, request_hash=body_hash, handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.get("/systems")
def list_systems(request: Request, status: str = "active",
                 user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    if status not in ("active", "archived", "all"):
        raise ValidationFailed("status 只支持 active / archived / all", code="INVALID_STATUS")
    return ok(request, {"systems": systems_service(request).list_systems(
        conn, user_id=user.id, status=status)})


@router.get("/systems/code-available")
def code_available(request: Request, code: str, user: CurrentUser = Depends(current_user),
                   conn=Depends(db_conn), exclude_system_id: str | None = None):
    available = systems_service(request).code_available(
        conn, user_id=user.id, code=code, exclude_system_id=exclude_system_id,
    )
    return ok(request, {"code": code.strip().upper(), "available": available})


@router.get("/systems/{system_id}")
def get_system(system_id: str, request: Request, user: CurrentUser = Depends(current_user),
               conn=Depends(db_conn)):
    return ok(request, {"system": systems_service(request).get_system(conn, user.id, system_id)})


@router.patch("/systems/{system_id}")
def patch_system(system_id: str, body: SystemPatchRequest, request: Request,
                 user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    """根生命周期补丁：归档 / 恢复（If-Match = 系统根 lockRevision）。"""
    if body.archived is None:
        return ok(request, {"system": systems_service(request).get_system(conn, user.id, system_id)})
    lock = _lock(request)
    system = systems_service(request).set_archived(
        conn, user_id=user.id, system_id=system_id,
        archived=body.archived, expected_root_lock=lock,
    )
    return ok(request, {"system": system})


@router.get("/systems/{system_id}/draft")
def get_draft(system_id: str, request: Request, user: CurrentUser = Depends(current_user),
              conn=Depends(db_conn)):
    return ok(request, {"draft": systems_service(request).get_draft(conn, user.id, system_id)})


@router.patch("/systems/{system_id}/draft")
def patch_draft(system_id: str, body: DraftPatchRequest, request: Request,
                user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    lock = _lock(request)
    result = systems_service(request).patch_draft(
        conn, user_id=user.id, system_id=system_id, expected_lock=lock,
        ops=body.ops, system_fields=body.system, summary=body.summary,
    )
    return ok(request, {"result": result})


@router.get("/systems/{system_id}/revisions")
def list_revisions(system_id: str, request: Request, user: CurrentUser = Depends(current_user),
                   conn=Depends(db_conn)):
    return ok(request, {"revisions": systems_service(request).list_revisions(conn, user.id, system_id)})


@router.get("/system-revisions/{revision_id}")
def get_revision(revision_id: str, request: Request, user: CurrentUser = Depends(current_user),
                 conn=Depends(db_conn)):
    return ok(request, {"revision": systems_service(request).get_revision(conn, user.id, revision_id)})


@router.post("/systems/{system_id}/draft:restore")
def restore_draft(system_id: str, body: RestoreRequest, request: Request,
                  user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    key = _idem(request)
    lock = _lock(request)
    service = systems_service(request)
    body_hash = _body_hash(body)

    def handler(c) -> tuple[int, dict]:
        result = service.restore_revision(
            c, user_id=user.id, system_id=system_id,
            source_revision_id=body.revision_id, expected_lock=lock,
        )
        return 200, {"result": result}

    code, data = run_idempotent(conn, user_id=user.id, scope="systems.restore",
                                key=key, request_hash=body_hash, handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.post("/systems/{system_id}/releases", status_code=201)
def create_release(system_id: str, body: ReleaseCreateRequest, request: Request,
                   user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    key = _idem(request)
    service = systems_service(request)
    body_hash = _body_hash(body)

    def handler(c) -> tuple[int, dict]:
        release = service.create_release(
            c, user_id=user.id, system_id=system_id,
            revision_id=body.revision_id, payload=body.model_dump(),
        )
        return 201, {"release": release}

    code, data = run_idempotent(conn, user_id=user.id, scope="systems.release",
                                key=key, request_hash=body_hash, handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.get("/systems/{system_id}/releases")
def list_releases(system_id: str, request: Request, user: CurrentUser = Depends(current_user),
                  conn=Depends(db_conn)):
    return ok(request, {"releases": systems_service(request).list_releases(conn, user.id, system_id)})


@router.post("/systems/{system_id}/materials", status_code=201)
def add_material(system_id: str, body: MaterialCreateRequest, request: Request,
                 user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    key = _idem(request)
    service = systems_service(request)
    body_hash = _body_hash(body)

    def handler(c) -> tuple[int, dict]:
        material = service.add_material(
            c, user_id=user.id, system_id=system_id, label=body.label, text=body.text,
        )
        return 201, {"material": material}

    code, data = run_idempotent(conn, user_id=user.id, scope="systems.materials",
                                key=key, request_hash=body_hash, handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.get("/systems/{system_id}/materials")
def list_materials(system_id: str, request: Request, user: CurrentUser = Depends(current_user),
                   conn=Depends(db_conn)):
    return ok(request, {"materials": systems_service(request).list_materials(conn, user.id, system_id)})
