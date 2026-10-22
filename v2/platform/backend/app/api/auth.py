"""认证接口：注册 / 登录 / 当前用户 / 登出。"""
from fastapi import APIRouter, Depends, Request, Response

from app.api.deps import (
    SESSION_COOKIE,
    CurrentUser,
    current_user,
    db_conn,
    get_settings,
    identity_service,
)
from app.api.envelope import ok
from app.contracts.schemas import LoginRequest, RegisterRequest

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _set_session_cookie(response: Response, request: Request, token: str) -> None:
    settings = get_settings(request)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=settings.session_ttl_days * 86400,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def _user_payload(user: dict) -> dict:
    return {
        "id": str(user["id"]),
        "email": user["email"],
        "displayName": user["display_name"],
        "status": user["status"],
        "locale": user["locale"],
        "timezone": user["timezone"],
    }


@router.post("/register", status_code=201)
def register(body: RegisterRequest, request: Request, response: Response, conn=Depends(db_conn)):
    service = identity_service(request)
    user, token = service.register(
        conn, email=body.email, password=body.password, display_name=body.display_name
    )
    _set_session_cookie(response, request, token)
    return ok(request, {"user": _user_payload(user)})


@router.post("/login")
def login(body: LoginRequest, request: Request, response: Response, conn=Depends(db_conn)):
    service = identity_service(request)
    user, token = service.login(conn, email=body.email, password=body.password)
    _set_session_cookie(response, request, token)
    return ok(request, {"user": _user_payload(user)})


@router.get("/me")
def me(request: Request, user: CurrentUser = Depends(current_user)):
    return ok(request, {
        "user": {
            "id": user.id,
            "email": user.email,
            "displayName": user.display_name,
        }
    })


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    user: CurrentUser = Depends(current_user),
    conn=Depends(db_conn),
):
    identity_service(request).logout(conn, user_id=user.id, session_id=user.session_id)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return ok(request, {"loggedOut": True})
