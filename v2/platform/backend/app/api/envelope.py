"""统一响应封套：成功 {data,status,traceId}；失败 {status,error,traceId}。"""
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.domain.common.errors import DomainError


def new_trace_id() -> str:
    return uuid.uuid4().hex


def ok(request: Request, data) -> dict:
    return {"data": data, "status": "ok", "traceId": getattr(request.state, "trace_id", "")}


def error_payload(request: Request, code: str, message: str, details: dict | None = None) -> dict:
    payload = {
        "status": "error",
        "error": {"code": code, "message": message},
        "traceId": getattr(request.state, "trace_id", ""),
    }
    if details:
        payload["error"]["details"] = details
    return payload


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(DomainError)
    async def domain_error_handler(request: Request, exc: DomainError):
        return JSONResponse(
            status_code=exc.http_status,
            content=error_payload(request, exc.code, exc.message, getattr(exc, "details", None)),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content=error_payload(request, "VALIDATION_FAILED", "请求参数不正确"),
        )
