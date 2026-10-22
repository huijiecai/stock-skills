"""文件储物间接口：登记（幂等）→ 上传内容（校验封存）→ 读取。

注意：/content 直接读取是 M0 的开发便利入口；M1 起文件下载改经各业务资源授权。
"""
import hashlib

from fastapi import APIRouter, Body, Depends, Request
from fastapi.responses import JSONResponse, Response

from app.api.deps import CurrentUser, current_user, db_conn, uploads_service
from app.api.envelope import ok
from app.contracts.schemas import UploadCreateRequest
from app.domain.common.errors import ValidationFailed
from app.infrastructure.postgres.idempotency import run_idempotent

router = APIRouter(prefix="/api/v1/uploads", tags=["uploads"])


def _upload_payload(row: dict) -> dict:
    return {
        "id": str(row["id"]),
        "fileName": row["file_name"],
        "mimeType": row["mime_type"],
        "byteSize": row["byte_size"],
        "sha256": row["sha256"],
        "status": row["upload_status"],
        "uploadExpiresAt": row["upload_expires_at"].isoformat(),
    }


@router.post("", status_code=201)
def create_upload(
    body: UploadCreateRequest,
    request: Request,
    user: CurrentUser = Depends(current_user),
    conn=Depends(db_conn),
):
    idem_key = request.headers.get("Idempotency-Key", "")
    if not idem_key.strip():
        raise ValidationFailed("缺少 Idempotency-Key 请求头", code="MISSING_IDEMPOTENCY_KEY")
    request_hash = hashlib.sha256(body.model_dump_json().encode("utf-8")).hexdigest()
    service = uploads_service(request)

    def handler(c) -> tuple[int, dict]:
        row = service.create(
            c, user_id=user.id, file_name=body.file_name, mime_type=body.mime_type,
            byte_size=body.byte_size, sha256=body.sha256,
        )
        return 201, {"upload": _upload_payload(row)}

    code, data = run_idempotent(
        conn, user_id=user.id, scope="uploads.create",
        key=idem_key.strip(), request_hash=request_hash, handler=handler,
    )
    return JSONResponse(status_code=code, content=ok(request, data))


@router.put("/{upload_id}/content")
def put_content(
    upload_id: str,
    request: Request,
    data: bytes = Body(..., media_type="application/octet-stream"),
    user: CurrentUser = Depends(current_user),
    conn=Depends(db_conn),
):
    row = uploads_service(request).put_content(
        conn, user_id=user.id, upload_id=upload_id, data=data
    )
    return ok(request, {"upload": _upload_payload(row)})


@router.get("/{upload_id}")
def get_upload(
    upload_id: str,
    request: Request,
    user: CurrentUser = Depends(current_user),
    conn=Depends(db_conn),
):
    row = uploads_service(request).get(conn, user_id=user.id, upload_id=upload_id)
    return ok(request, {"upload": _upload_payload(row)})


@router.get("/{upload_id}/content")
def get_upload_content(
    upload_id: str,
    request: Request,
    user: CurrentUser = Depends(current_user),
    conn=Depends(db_conn),
):
    row, content = uploads_service(request).read_content(conn, user_id=user.id, upload_id=upload_id)
    return Response(content=content, media_type=row["mime_type"])
