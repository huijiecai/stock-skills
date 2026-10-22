"""AI 工作台接口（M1 最小闭环，同步回复；流式按设计 §21 后补）。"""
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, field_validator
from fastapi.responses import JSONResponse

from app.api.deps import CurrentUser, ai_service, current_user, db_conn
from app.api.envelope import ok
from app.domain.common.errors import ValidationFailed
from app.infrastructure.postgres.idempotency import run_idempotent

router = APIRouter(prefix="/api/v1", tags=["ai"])


class ConversationCreateRequest(BaseModel):
    title: str = ""
    system_id: str | None = None


class SendMessageRequest(BaseModel):
    parts: list[dict]

    @field_validator("parts")
    @classmethod
    def has_text(cls, v: list[dict]) -> list[dict]:
        if not v or not any(p.get("type") == "text" for p in v):
            raise ValueError("消息至少包含一段文本")
        return v


def _idem(request: Request) -> str:
    key = request.headers.get("Idempotency-Key", "")
    if not key.strip():
        raise ValidationFailed("缺少 Idempotency-Key 请求头", code="MISSING_IDEMPOTENCY_KEY")
    return key.strip()


@router.post("/ai/conversations", status_code=201)
def create_conversation(body: ConversationCreateRequest, request: Request,
                        user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    key = _idem(request)

    def handler(c) -> tuple[int, dict]:
        conv = ai_service(request).create_conversation(
            c, user_id=user.id, title=body.title, system_id=body.system_id,
        )
        return 201, {"conversation": conv}

    code, data = run_idempotent(conn, user_id=user.id, scope="ai.conversation",
                                key=key, request_hash=_hash(body), handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.get("/ai/conversations")
def list_conversations(request: Request, user: CurrentUser = Depends(current_user),
                       conn=Depends(db_conn)):
    return ok(request, {"conversations": ai_service(request).list_conversations(conn, user.id)})


@router.get("/ai/conversations/{conversation_id}")
def get_conversation(conversation_id: str, request: Request,
                     user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    return ok(request, ai_service(request).get_conversation(conn, user.id, conversation_id))


@router.post("/ai/conversations/{conversation_id}/messages")
def send_message(conversation_id: str, body: SendMessageRequest, request: Request,
                 user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    key = _idem(request)
    service = ai_service(request)
    body_hash = _hash(body)

    def handler(c) -> tuple[int, dict]:
        result = service.send_message(
            c, user_id=user.id, conversation_id=conversation_id, parts=body.parts,
        )
        return 200, result | {"idempotencyKey": key}

    # 注：M1 简化——模型调用发生在幂等事务内（连接被占用数秒）；
    # 异步 ai_message_jobs + SSE 按后端设计 §8.7 在后续里程碑替换。
    code, data = run_idempotent(conn, user_id=user.id, scope="ai.message",
                                key=key, request_hash=body_hash, handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.post("/action-proposals/{proposal_id}:confirm")
def confirm_proposal(proposal_id: str, request: Request,
                     user: CurrentUser = Depends(current_user), conn=Depends(db_conn),
                     if_match: str = Header(default="")):
    key = _idem(request)
    lock = _parse_lock(if_match)
    service = ai_service(request)
    body_hash = hashlib_short(proposal_id)

    def handler(c) -> tuple[int, dict]:
        result = service.confirm_proposal(
            c, user_id=user.id, proposal_id=proposal_id, expected_lock=lock,
            idempotency_key=key,
        )
        if result["status"] == "conflict":
            # 基线冲突是业务结果：幂等存储并按错误封套返回
            return 409, {"error": {
                "code": "PROPOSAL_BASE_CONFLICT",
                "message": "草稿已更新，提案基于旧修订",
                "details": {k: result[k] for k in ("baseRevisionId", "currentRevisionId")},
            }}
        return 200, {"result": result}

    code, data = run_idempotent(conn, user_id=user.id, scope="ai.proposal_confirm",
                                key=key, request_hash=body_hash, handler=handler)
    content = ok(request, data) if code < 400 else {
        "status": "error", "error": data["error"],
        "traceId": getattr(request.state, "trace_id", ""),
    }
    return JSONResponse(status_code=code, content=content)


@router.post("/action-proposals/{proposal_id}:reject")
def reject_proposal(proposal_id: str, request: Request,
                    user: CurrentUser = Depends(current_user), conn=Depends(db_conn),
                    if_match: str = Header(default="")):
    lock = _parse_lock(if_match)
    result = ai_service(request).reject_proposal(
        conn, user_id=user.id, proposal_id=proposal_id, expected_lock=lock,
    )
    return ok(request, {"result": result})


@router.get("/action-proposals")
def list_proposals(request: Request, user: CurrentUser = Depends(current_user),
                   conn=Depends(db_conn), conversation_id: str | None = None):
    return ok(request, {"proposals": ai_service(request).list_proposals(
        conn, user.id, conversation_id)})


def _parse_lock(raw: str) -> int:
    try:
        return int(raw.strip().strip('"'))
    except ValueError:
        raise ValidationFailed("缺少或非法的 If-Match（提案 lockRevision）",
                               code="MISSING_IF_MATCH") from None


def _hash(body) -> str:
    import hashlib
    import json as _json
    return hashlib.sha256(
        _json.dumps(body.model_dump(), sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()


def hashlib_short(text: str) -> str:
    import hashlib
    return hashlib.sha256(text.encode("utf-8")).hexdigest()
