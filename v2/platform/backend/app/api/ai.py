"""AI 工作台接口（M1 最小闭环，同步回复；流式按设计 §21 后补）。"""
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, field_validator
from fastapi.responses import JSONResponse, StreamingResponse

from app.api.deps import CurrentUser, ai_service, current_user, db_conn
from app.api.envelope import ok
from app.domain.common.errors import ValidationFailed
from app.infrastructure.postgres.idempotency import run_idempotent
import json

router = APIRouter(prefix="/api/v1", tags=["ai"])


class ConversationCreateRequest(BaseModel):
    title: str = ""
    system_id: str | None = None


class SendMessageRequest(BaseModel):
    parts: list[dict]
    model: str | None = None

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


@router.get("/ai/models")
def list_models(request: Request):
    settings = request.app.state.settings
    models = [item.strip() for item in settings.llm_models.split(",") if item.strip()]
    if settings.llm_model not in models:
        models.insert(0, settings.llm_model)
    return ok(request, {"models": models, "default": settings.llm_model})


@router.get("/ai/conversations")
def list_conversations(request: Request, user: CurrentUser = Depends(current_user),
                       conn=Depends(db_conn)):
    return ok(request, {"conversations": ai_service(request).list_conversations(conn, user.id)})


@router.post("/ai/conversations/{conversation_id}:archive")
def archive_conversation(conversation_id: str, request: Request,
                         user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    ai_service(request).archive_conversation(conn, user.id, conversation_id)
    return ok(request, {"archived": True})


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
            c, user_id=user.id, conversation_id=conversation_id, parts=body.parts, model=body.model,
        )
        return 200, result | {"idempotencyKey": key}

    # 注：M1 简化——模型调用发生在幂等事务内（连接被占用数秒）；
    # 异步 ai_message_jobs + SSE 按后端设计 §8.7 在后续里程碑替换。
    code, data = run_idempotent(conn, user_id=user.id, scope="ai.message",
                                key=key, request_hash=body_hash, handler=handler)
    return JSONResponse(status_code=code, content=ok(request, data))


@router.post("/ai/conversations/{conversation_id}/messages:stream")
async def stream_message(conversation_id: str, body: SendMessageRequest, request: Request,
                         user: CurrentUser = Depends(current_user), conn=Depends(db_conn)):
    """SSE：状态 → 用户消息 → 模型增量 → 校验 → 最终消息/提案。

    注意：当前流式请求不做幂等重放（同步 /messages 才做）；前端每次发送生成新 key。
    """
    _idem(request)
    service = ai_service(request)

    def event(name: str, payload: dict) -> str:
        return f"event: {name}\ndata: {json.dumps(payload, ensure_ascii=False, default=str)}\n\n"

    async def generate():
        yield event("status", {"stage": "prepare", "label": "读取当前系统与最近对话"})
        try:
            prepared = service.prepare_stream(
                conn, user_id=user.id, conversation_id=conversation_id, parts=body.parts, model=body.model,
            )
        except Exception as exc:  # noqa: BLE001
            yield event("error", {"message": str(exc)})
            return

        yield event("user", {"message": prepared["userMessage"]})
        yield event("status", {"stage": "model", "label": "模型正在生成回复"})
        turn = None
        try:
            async for item in service.stream_turn(prepared):
                if item.get("type") == "delta":
                    yield event("delta", {"text": item.get("text", "")})
                elif item.get("type") == "final":
                    turn = item.get("turn")
            if turn is None:
                raise RuntimeError("模型没有返回完整结果")
            yield event("status", {"stage": "validate", "label": "校验提案与草稿"})
            result = service.finish_stream(
                conn, user_id=user.id, conversation_id=conversation_id,
                prepared=prepared, turn=turn,
            )
            yield event("status", {"stage": "done", "label": "完成"})
            yield event("final", result)
        except Exception as exc:  # noqa: BLE001
            yield event("error", {"message": str(exc)})

    return StreamingResponse(generate(), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
    })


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
