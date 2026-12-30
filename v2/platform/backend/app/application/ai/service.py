"""AI 协作用例（M1 最小闭环）：会话 + @ 引用 + 修改草稿提案 + 确认执行。

边界（PRD §8.4 / §14.6）：
- 对话与提案只是过程，确认后由确定性命令（SystemsService.patch_draft）落新修订
- 四类内容分离：用户原文在 ai_messages(user)，AI 归纳在 ai_messages(assistant)，
  待确认修改在 action_proposals，正式定义在 system_revisions
- 模型输出必须先通过草稿补丁的干跑校验，不能通过则降级为纯回复
"""
import json

from app.application.ai.ports import AiRepository, LlmGateway
from app.application.common.ports import EvidenceRecorder
from app.application.systems.service import SystemsService
from app.domain.ai.errors import (
    ConversationNotFound,
    LlmUnavailable,
    ProposalConflict,
    ProposalLockConflict,
    ProposalNotFound,
    ProposalNotReady,
)
from app.domain.systems.content import apply_stage_ops, content_hash, new_system_content, validate_content

_SYSTEM_PROMPT = """你是交易系统工作台里的策略编辑助手。你负责两件事：
A. 用户没有引用系统、但明确要求创建系统时，产出一个“创建系统提案”；
B. 用户引用系统/阶段时，产出修改草稿的结构化提案。

规则：
1. 所有修改/创建/删除都必须以结构化 JSON 给出，格式：
   {"reply": "给用户的中文解释", "make_proposal": true/false,
    "proposal_summary": "提案标题", "create_system": false, "delete_system": false,
    "ops": [...], "system_fields": {...}}
2. 用户明确说“创建/新建一套系统”且没有 @引用系统时，必须 make_proposal=true、create_system=true；
   在 system_fields 提供 name、code、description；在 ops 里用 add 给出阶段。
   系统短码 2–6 位大写字母开头。不要只回复文字，不要反问后才给提案。
3. 用户要求删除/归档整套系统时，必须 make_proposal=true、delete_system=true，ops 留空。
   删除阶段用 ops: [{"op":"remove","stage_id":"..."}]。
4. ops 的合法操作："add"（stage 含 code/name/strategy_text/outputs/inputs/triggers）、
   "update"（按 stage_id 修改 fields，可含 strategy_text/name/description）、
   "remove"、"reorder"；inputs 只能引用更早阶段的 outputs。
   阶段短码必须 2–6 位大写字母开头；用户说“8:30/08:30 执行”时，add 的 triggers 必须写成
   [{"trigger_type":"schedule","schedule_expression":"30 8 * * *","timezone":"Asia/Shanghai"}]。
   outputs 必须写成 [{"output_key":"...","name":"...","artifact_type":"structured"}]，不要写成纯字符串。
5. 只有纯咨询才 make_proposal=false；修改、创建、删除都必须给出提案。
6. 策略指令要可执行、可观察、可证伪：写清楚观察什么、满足什么条件做什么、失效/退出条件。
7. 保持用户自己的语言和判断，不要替用户发明没有依据的规则。
"""

_MAX_STRATEGY_CHARS = 6000


class AiCollabService:
    def __init__(self, repo: AiRepository, systems: SystemsService,
                 llm: LlmGateway, evidence: EvidenceRecorder):
        self._repo = repo
        self._systems = systems
        self._llm = llm
        self._evidence = evidence

    # ── 会话 ─────────────────────────────────────────────────────────────
    def create_conversation(self, conn, *, user_id: str, title: str = "",
                            system_id: str | None = None) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            conv = self._repo.create_conversation(
                conn, user_id=user_id, title=title, context_system_id=system_id,
            )
        return self._conv_payload(conv)

    def archive_conversation(self, conn, user_id: str, conversation_id: str) -> None:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            self._require_conversation(conn, user_id, conversation_id)
            self._repo.archive_conversation(conn, user_id, conversation_id)

    def list_conversations(self, conn, user_id: str) -> list[dict]:
        return [self._conv_payload(c)
                for c in self._repo.list_conversations(conn, user_id)]

    def get_conversation(self, conn, user_id: str, conversation_id: str) -> dict:
        conv = self._require_conversation(conn, user_id, conversation_id)
        messages = [{
            "id": str(m["id"]), "seq": m["seq"], "role": m["role"],
            "parts": m["parts"], "createdAt": m["created_at"].isoformat(),
        } for m in self._repo.list_messages(conn, user_id, conversation_id)]
        proposals = [{
            "id": str(p["id"]), "status": p["status"], "summary": p["summary"],
            "sourceMessageId": str(p["source_message_id"]),
            "targetSystemId": (str(p["target_system_id"]) if p["target_system_id"] else None),
            "baseRevisionId": str(p["base_system_revision_id"]),
            "preview": p["preview"], "lockRevision": p["lock_revision"],
        } for p in self._repo.list_proposals(conn, user_id, conversation_id)]
        return {"conversation": self._conv_payload(conv), "messages": messages,
                "proposals": proposals}

    # ── 发送消息（同步最小闭环；流式/断线续传按设计 §21 后补）────────────────
    def send_message(self, conn, *, user_id: str, conversation_id: str, parts: list[dict], model: str | None = None) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            conv = self._require_conversation(conn, user_id, conversation_id)
            seq = self._repo.next_seq(conn, user_id, conversation_id)
            user_message = self._repo.insert_message(
                conn, user_id=user_id, conversation_id=conversation_id, seq=seq,
                role="user", parts={"items": parts},
            )
            self._auto_title(conn, user_id, conversation_id, parts, seq)
            context_text, context = self._build_context(conn, user_id, parts, conv)
            history_text = self._history_text(
                conn, user_id, conversation_id, context.get("system_id"),
            )

        # 模型调用在事务外（后端设计 §11.5）
        try:
            kwargs = {
                "system_prompt": _SYSTEM_PROMPT,
                "user_prompt": (
                    f"{context_text}\n\n{history_text}\n\n"
                    f"用户消息：{self._texts_of(parts)}"
                ).strip(),
            }
            if model:
                kwargs["model"] = model
            turn = self._llm.complete(**kwargs)
        except Exception as exc:  # noqa: BLE001 —— 模型故障转安全回复，不吞证据
            raise LlmUnavailable(f"模型调用失败：{exc}") from exc

        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            assistant = self._compose_assistant_turn(
                conn, user_id=user_id, conversation_id=conversation_id,
                user_message_id=str(user_message["id"]), turn=turn, context=context,
            )
            self._repo.touch_conversation(conn, user_id, conversation_id)
            self._evidence.emit_audit(
                conn, actor_type="model", actor_id="assistant", action="ai.reply",
                resource_type="ai_message", resource_id=str(assistant["message"]["id"]),
            )
        return {"userMessage": self._msg_payload(user_message),
                "assistantMessage": self._msg_payload(assistant["message"]),
                "proposal": assistant["proposal"]}

    # ── 流式发送（SSE）──────────────────────────────────────────────────
    def prepare_stream(self, conn, *, user_id: str, conversation_id: str,
                       parts: list[dict], model: str | None = None) -> dict:
        """同步阶段：写入用户消息、构建上下文；模型调用在 SSE 生成器里。"""
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            conv = self._require_conversation(conn, user_id, conversation_id)
            seq = self._repo.next_seq(conn, user_id, conversation_id)
            user_message = self._repo.insert_message(
                conn, user_id=user_id, conversation_id=conversation_id, seq=seq,
                role="user", parts={"items": parts},
            )
            self._auto_title(conn, user_id, conversation_id, parts, seq)
            context_text, context = self._build_context(conn, user_id, parts, conv)
            history_text = self._history_text(
                conn, user_id, conversation_id, context.get("system_id"),
            )
        prompt = (
            f"{context_text}\n\n{history_text}\n\n"
            f"用户消息：{self._texts_of(parts)}"
        ).strip()
        return {
            "userMessage": self._msg_payload(user_message),
            "context": context,
            "prompt": prompt,
            "userMessageId": str(user_message["id"]),
            "model": model,
        }

    async def stream_turn(self, prepared: dict):
        kwargs = {"system_prompt": _SYSTEM_PROMPT, "user_prompt": prepared["prompt"]}
        if prepared.get("model"):
            kwargs["model"] = prepared["model"]
        async for event in self._llm.stream(**kwargs):
            yield event

    def finish_stream(self, conn, *, user_id: str, conversation_id: str,
                      prepared: dict, turn: dict) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            assistant = self._compose_assistant_turn(
                conn, user_id=user_id, conversation_id=conversation_id,
                user_message_id=prepared["userMessageId"], turn=turn,
                context=prepared["context"],
            )
            self._repo.touch_conversation(conn, user_id, conversation_id)
            self._evidence.emit_audit(
                conn, actor_type="model", actor_id="assistant", action="ai.reply",
                resource_type="ai_message", resource_id=str(assistant["message"]["id"]),
            )
        return {
            "userMessage": prepared["userMessage"],
            "assistantMessage": self._msg_payload(assistant["message"]),
            "proposal": assistant["proposal"],
        }

    # ── 提案确认 / 拒绝 ───────────────────────────────────────────────────
    def confirm_proposal(self, conn, *, user_id: str, proposal_id: str,
                         expected_lock: int, idempotency_key: str) -> dict:
        """确认提案。返回 {"status": "applied"|"conflict", ...}；
        幂等由调用方（API 层）的 Idempotency-Key 保证，本方法只执行一次。"""
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            proposal = self._repo.lock_proposal(conn, user_id, proposal_id)
            if proposal is None:
                raise ProposalNotFound()
            if int(expected_lock) != int(proposal["lock_revision"]):
                raise ProposalLockConflict(lock_revision=proposal["lock_revision"])
            if proposal["status"] != "ready":
                raise ProposalNotReady()
            if proposal["action_type"] == "create_system":
                payload = proposal["command_payload"]
                content = self._build_create_content(
                    payload.get("system_fields") or {}, payload.get("ops") or [],
                )
                created = self._systems.create_system_content(
                    conn, user_id=user_id, content=content,
                    summary={"note": f"AI 创建：{proposal['summary']}"},
                    change_source="create",
                )
                self._repo.update_proposal_status(
                    conn, user_id, proposal_id, "applied",
                    int(proposal["lock_revision"]), int(proposal["lock_revision"]) + 1,
                )
                execution = self._repo.insert_execution(
                    conn, user_id=user_id, proposal_id=proposal_id,
                    idempotency_key=idempotency_key, status="succeeded",
                    receipt={"systemId": created["id"], "revisionNo": created["revisionNo"]},
                )
                self._repo.insert_execution_result(
                    conn, user_id=user_id, execution_id=str(execution["id"]),
                    trading_system_id=created["id"],
                    system_revision_id=created["revisionId"],
                )
                self._evidence.emit_audit(
                    conn, actor_type="user", actor_id=user_id, action="proposal.confirm",
                    resource_type="action_proposal", resource_id=proposal_id,
                    metadata={"systemId": created["id"], "revisionNo": created["revisionNo"],
                              "actionType": "create_system"},
                )
                return {"status": "applied", "systemId": created["id"],
                        "revisionId": created["revisionId"],
                        "revisionNo": created["revisionNo"], "proposalId": proposal_id}
            if proposal["action_type"] == "archive_system":
                system_id = str(proposal["target_system_id"])
                system = self._systems.get_system(conn, user_id, system_id)
                self._systems.set_archived(
                    conn, user_id=user_id, system_id=system_id, archived=True,
                    expected_root_lock=int(system["lockRevision"]),
                )
                self._repo.update_proposal_status(
                    conn, user_id, proposal_id, "applied",
                    int(proposal["lock_revision"]), int(proposal["lock_revision"]) + 1,
                )
                execution = self._repo.insert_execution(
                    conn, user_id=user_id, proposal_id=proposal_id,
                    idempotency_key=idempotency_key, status="succeeded",
                    receipt={"systemId": system_id, "archived": True},
                )
                self._repo.insert_execution_result(
                    conn, user_id=user_id, execution_id=str(execution["id"]),
                    trading_system_id=system_id, system_revision_id=None,
                )
                self._evidence.emit_audit(
                    conn, actor_type="user", actor_id=user_id, action="proposal.confirm",
                    resource_type="action_proposal", resource_id=proposal_id,
                    metadata={"systemId": system_id, "actionType": "archive_system"},
                )
                return {"status": "applied", "systemId": system_id, "archived": True,
                        "proposalId": proposal_id}
            draft = self._repo.lock_draft_for_proposal(conn, user_id, proposal_id)
            if str(draft["current_revision_id"]) != str(proposal["base_system_revision_id"]):
                # 基线冲突是业务结果（非异常）：标记 conflict 并持久化
                self._repo.update_proposal_status(
                    conn, user_id, proposal_id, "conflict",
                    int(proposal["lock_revision"]), int(proposal["lock_revision"]) + 1,
                )
                self._evidence.emit_audit(
                    conn, actor_type="system", actor_id="platform", action="proposal.conflict",
                    resource_type="action_proposal", resource_id=proposal_id,
                )
                return {"status": "conflict", "proposalId": proposal_id,
                        "baseRevisionId": str(proposal["base_system_revision_id"]),
                        "currentRevisionId": str(draft["current_revision_id"])}
            payload = proposal["command_payload"]
            result = self._systems.patch_draft(
                conn, user_id=user_id, system_id=str(proposal["target_system_id"]),
                expected_lock=int(draft["lock_revision"]),
                ops=payload.get("ops") or [], system_fields=payload.get("system_fields"),
                summary=f"AI 提案：{proposal['summary']}", change_source="ai_apply",
            )
            self._repo.update_proposal_status(
                conn, user_id, proposal_id, "applied",
                int(proposal["lock_revision"]), int(proposal["lock_revision"]) + 1,
            )
            execution = self._repo.insert_execution(
                conn, user_id=user_id, proposal_id=proposal_id,
                idempotency_key=idempotency_key, status="succeeded",
                receipt={"revisionNo": result["revisionNo"]},
            )
            self._repo.insert_execution_result(
                conn, user_id=user_id, execution_id=str(execution["id"]),
                trading_system_id=str(proposal["target_system_id"]),
                system_revision_id=result["revisionId"],
            )
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action="proposal.confirm",
                resource_type="action_proposal", resource_id=proposal_id,
                metadata={"revisionNo": result["revisionNo"]},
            )
            return {"status": "applied", "revisionId": result["revisionId"],
                    "revisionNo": result["revisionNo"], "proposalId": proposal_id}

    def reject_proposal(self, conn, *, user_id: str, proposal_id: str, expected_lock: int) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            proposal = self._repo.lock_proposal(conn, user_id, proposal_id)
            if proposal is None:
                raise ProposalNotFound()
            if int(expected_lock) != int(proposal["lock_revision"]):
                raise ProposalLockConflict(lock_revision=proposal["lock_revision"])
            if proposal["status"] != "ready":
                raise ProposalNotReady()
            self._repo.update_proposal_status(
                conn, user_id, proposal_id, "rejected",
                int(proposal["lock_revision"]), int(proposal["lock_revision"]) + 1,
            )
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action="proposal.reject",
                resource_type="action_proposal", resource_id=proposal_id,
            )
        return {"status": "rejected", "proposalId": proposal_id}

    def list_proposals(self, conn, user_id: str, conversation_id: str | None) -> list[dict]:
        return [{
            "id": str(p["id"]), "status": p["status"], "summary": p["summary"],
            "sourceMessageId": str(p["source_message_id"]),
            "targetSystemId": (str(p["target_system_id"]) if p["target_system_id"] else None),
            "preview": p["preview"], "lockRevision": p["lock_revision"],
        } for p in self._repo.list_proposals(conn, user_id, conversation_id)]

    # ── 内部 ─────────────────────────────────────────────────────────────
    def _compose_assistant_turn(self, conn, *, user_id: str, conversation_id: str,
                                user_message_id: str, turn: dict, context: dict) -> dict:
        ops = turn.get("ops") or []
        system_fields = turn.get("system_fields") or {}
        make_proposal = bool(turn.get("make_proposal")) and (
            ops or system_fields or turn.get("delete_system") or turn.get("create_system")
        )
        proposal_payload = None
        parts: list[dict] = [{"type": "text", "text": turn.get("reply", "")}]

        target_system_id = context.get("system_id")
        if make_proposal and target_system_id and turn.get("delete_system"):
            system = self._systems.get_system(conn, user_id, target_system_id)
            preview = {
                "kind": "deleteSystem",
                "system": {"name": system["name"], "code": system["code"]},
            }
            proposal = self._repo.create_proposal(
                conn, user_id=user_id, conversation_id=conversation_id,
                source_message_id=user_message_id, action_type="archive_system",
                target_system_id=target_system_id,
                target_draft_id=None, base_system_revision_id=None,
                command_payload={}, preview=preview,
                summary=turn.get("proposal_summary", "删除交易系统"),
                created_by=user_id,
            )
            parts.append({"type": "proposal", "proposalId": str(proposal["id"])})
            proposal_payload = {
                "id": str(proposal["id"]), "status": proposal["status"],
                "summary": proposal["summary"], "preview": preview,
                "lockRevision": proposal["lock_revision"],
            }
        elif make_proposal and not target_system_id:
            if turn.get("create_system"):
                try:
                    content = self._build_create_content(system_fields, ops)
                except Exception:  # noqa: BLE001 —— 创建内容干跑失败降级
                    make_proposal = False
                    parts[0]["text"] += "\n\n（生成的系统未通过结构校验，已跳过提案；请补充名称、短码和阶段后重试。）"
                if make_proposal:
                    preview = {
                        "kind": "createSystem",
                        "system": {k: content.get(k, "") for k in
                                   ("name", "code", "description", "objective", "applicability")},
                        "stages": [{"code": stage["code"], "name": stage["name"],
                                    "strategyText": stage.get("strategy_text", "")}
                                   for stage in content.get("stages", [])],
                    }
                    proposal = self._repo.create_proposal(
                        conn, user_id=user_id, conversation_id=conversation_id,
                        source_message_id=user_message_id, action_type="create_system",
                        target_system_id=None, target_draft_id=None,
                        base_system_revision_id=None,
                        command_payload={"ops": ops, "system_fields": system_fields},
                        preview=preview, summary=turn.get("proposal_summary", "创建交易系统"),
                        created_by=user_id,
                    )
                    parts.append({"type": "proposal", "proposalId": str(proposal["id"])})
                    proposal_payload = {
                        "id": str(proposal["id"]), "status": proposal["status"],
                        "summary": proposal["summary"], "preview": preview,
                        "lockRevision": proposal["lock_revision"],
                    }
            else:
                make_proposal = False
                parts[0]["text"] += "\n\n（本次未引用任何系统。如果要新建系统，请直接说“创建一个 XXX 系统”；如果要改已有系统，请用 @ 引用它。）"

        if make_proposal and target_system_id:
            draft = self._systems.get_draft(conn, user_id, target_system_id)
            before = draft["content"]
            try:
                ops = self._sanitize_ops(
                    ops, {s["code"] for s in before.get("stages", [])},
                )
                after = apply_stage_ops(before, ops) if ops else validate_content(before)
            except Exception:  # noqa: BLE001 —— 干跑失败降级为纯回复
                make_proposal = False
                parts[0]["text"] += "\n\n（生成的修改未通过草稿校验，已跳过提案；请调整描述后重试。）"
            if make_proposal and content_hash(before) == content_hash(after) and not system_fields:
                make_proposal = False
            if make_proposal:
                preview = self._preview(before, after)
                proposal = self._repo.create_proposal(
                    conn, user_id=user_id, conversation_id=conversation_id,
                    source_message_id=user_message_id,
                    action_type="patch_system_draft",
                    target_system_id=target_system_id,
                    target_draft_id=draft["draftId"],
                    base_system_revision_id=draft["revisionId"],
                    command_payload={"ops": ops, "system_fields": system_fields},
                    preview=preview, summary=turn.get("proposal_summary", "修改草稿"),
                    created_by=user_id,
                )
                parts.append({"type": "proposal", "proposalId": str(proposal["id"])})
                proposal_payload = {
                    "id": str(proposal["id"]), "status": proposal["status"],
                    "summary": proposal["summary"], "preview": preview,
                    "lockRevision": proposal["lock_revision"],
                }

        seq = self._repo.next_seq(conn, user_id, conversation_id)
        message = self._repo.insert_message(
            conn, user_id=user_id, conversation_id=conversation_id, seq=seq,
            role="assistant", parts={"items": parts},
        )
        return {"message": message, "proposal": proposal_payload}

    @staticmethod
    def _sanitize_ops(ops: list[dict], existing_codes: set[str] | None = None) -> list[dict]:
        """把 LLM 的自由结构收敛成阶段契约允许的形态。

        重点处理模型最常犯的三类错：短码超过 6 位、outputs 写成字符串、
        triggers 用自然语言/时间写成不合法结构。能修的修，不能修的丢弃，
        避免一个展示性字段让整份提案降级。
        """
        import re
        from copy import deepcopy
        existing = {str(code).upper() for code in (existing_codes or set())}
        cleaned: list[dict] = []
        for raw in ops:
            op = deepcopy(raw)
            kind = op.get("op")
            if kind == "add":
                stage = op.get("stage")
                if not isinstance(stage, dict):
                    continue
                raw_code = re.sub(r"[^A-Z0-9]", "", str(stage.get("code") or "").upper())
                if len(raw_code) > 6:
                    # 模型倾向把 MREVIEW 这类名字直接当短码；保留后 6 位更可读（REVIEW）。
                    raw_code = raw_code[-6:]
                if len(raw_code) < 2 or not re.match(r"^[A-Z][A-Z0-9]{1,5}$", raw_code):
                    raw_code = ""
                code = raw_code
                suffix = 1
                while code and code in existing:
                    code = (raw_code[:5] + str(suffix))[:6]
                    suffix += 1
                    if suffix > 9:
                        break
                if code:
                    existing.add(code)
                name = str(stage.get("name") or "").strip()
                if not name:
                    continue
                target = {
                    "code": code, "name": name,
                    "description": str(stage.get("description") or ""),
                    "strategy_text": str(stage.get("strategy_text") or ""),
                    "icon_key": str(stage.get("icon_key") or "stage"),
                    "outputs": [], "inputs": [], "triggers": [], "run_fields": [],
                }
                outputs = stage.get("outputs")
                if isinstance(outputs, list):
                    normalized = []
                    for index, output in enumerate(outputs, start=1):
                        if isinstance(output, str):
                            normalized.append({"output_key": f"out_{index}", "name": output,
                                               "artifact_type": "structured"})
                        elif isinstance(output, dict):
                            item = dict(output)
                            item.setdefault("output_key", f"out_{index}")
                            item.setdefault("name", item.get("label") or item["output_key"])
                            item.setdefault("artifact_type", "structured")
                            normalized.append(item)
                    target["outputs"] = normalized
                # 保留模型给出的合法定时/事件/条件触发；自然语言字段不传。
                triggers = stage.get("triggers")
                if isinstance(triggers, list):
                    normalized_triggers = []
                    for trig in triggers:
                        if not isinstance(trig, dict):
                            continue
                        kind_t = str(trig.get("trigger_type") or "").strip()
                        if kind_t in ("time", "定时"):
                            kind_t = "schedule"
                        if kind_t not in ("schedule", "event", "condition"):
                            continue
                        item = {"trigger_type": kind_t,
                                "schedule_expression": trig.get("schedule_expression"),
                                "timezone": trig.get("timezone") or "Asia/Shanghai"}
                        # 模型常写 time="08:30"：转成 cron。
                        raw_time = trig.get("time")
                        if kind_t == "schedule":
                            expr = item["schedule_expression"] or raw_time
                            m = re.match(r"^(\d{1,2}):(\d{2})$", str(expr or "").strip())
                            if m:
                                expr = f"{int(m.group(2))} {int(m.group(1))} * * *"
                            item["schedule_expression"] = expr
                        if kind_t == "event":
                            item["source_stage_code"] = trig.get("source_stage_code")
                            item["platform_event_key"] = trig.get("platform_event_key")
                        if kind_t == "condition":
                            item["condition_expression"] = trig.get("condition_expression")
                        if kind_t == "schedule" and not item["schedule_expression"]:
                            continue
                        normalized_triggers.append(item)
                    target["triggers"] = normalized_triggers
                # 模型输出的 inputs 先置空：自然语言引用无法可靠映射到修订内输出身份。
                op["stage"] = target
                if "position" in stage:
                    op["position"] = stage.get("position")
                cleaned.append(op)
            elif kind == "update":
                fields = op.get("fields")
                if not isinstance(fields, dict):
                    continue
                safe = {k: fields[k] for k in ("name", "icon_key", "description", "strategy_text")
                        if k in fields}
                permissions = fields.get("permissions")
                if isinstance(permissions, dict):
                    safe["permissions"] = {
                        "buy": permissions.get("buy") if permissions.get("buy") in ("confirm", "auto") else "confirm",
                        "sell": permissions.get("sell") if permissions.get("sell") in ("confirm", "auto") else "confirm",
                    }
                for list_key in ("outputs", "inputs", "triggers", "run_fields", "rules"):
                    value = fields.get(list_key)
                    if isinstance(value, list) and all(isinstance(v, dict) for v in value):
                        safe[list_key] = value
                op["fields"] = safe
                cleaned.append(op)
            elif kind in ("remove", "reorder"):
                cleaned.append(op)
        return cleaned

    @staticmethod
    def _build_create_content(system_fields: dict, ops: list[dict]) -> dict:
        fields = system_fields or {}
        content = new_system_content(
            name=(fields.get("name") or "").strip(),
            code=(fields.get("code") or "").strip().upper(),
            icon_key=fields.get("icon_key") or "folder",
            description=fields.get("description") or "",
            objective=fields.get("objective") or "",
            applicability=fields.get("applicability") or "",
        )
        if ops:
            content = apply_stage_ops(content, AiCollabService._sanitize_ops(ops, set()))
        return validate_content(content)

    def _preview(self, before: dict, after: dict) -> dict:
        def strategy_map(content):
            return {s["code"]: s.get("strategy_text", "") for s in content.get("stages", [])}
        b, a = strategy_map(before), strategy_map(after)
        before_stages = {s["code"]: s for s in before.get("stages", [])}
        after_stages = {s["code"]: s for s in after.get("stages", [])}
        changes = [{"stageCode": code,
                    "stageName": (after_stages.get(code) or before_stages.get(code) or {}).get("name", ""),
                    "before": b.get(code, ""), "after": a.get(code, "")}
                   for code in dict.fromkeys([*b.keys(), *a.keys()])
                   if b.get(code, "") != a.get(code, "")]
        default_perms = {"buy": "confirm", "sell": "confirm"}
        permissions_changes = []
        for code in before_stages.keys() & after_stages.keys():
            old = before_stages[code].get("permissions") or default_perms
            new = after_stages[code].get("permissions") or default_perms
            if old != new:
                permissions_changes.append({
                    "stageCode": code,
                    "stageName": (after_stages.get(code) or before_stages.get(code) or {}).get("name", ""),
                    "before": old, "after": new,
                })
        return {"strategyChanges": changes,
                "permissionsChanges": permissions_changes,
                "stageChanges": {
                    "added": [{"code": c, "name": s["name"]}
                              for c, s in after_stages.items() if c not in before_stages],
                    "removed": [{"code": c, "name": s["name"]}
                                for c, s in before_stages.items() if c not in after_stages],
                },
                "systemFields": {k: (before.get(k), after.get(k))
                                 for k in ("name", "description", "objective")
                                 if before.get(k) != after.get(k)}}

    def _history_text(self, conn, user_id: str, conversation_id: str,
                      system_id: str | None) -> str:
        """把本会话与同系统的近期对话带回模型，保证追问有连续性。

        只带文本，不带 proposal 结构；每条限长，避免把旧提案/大段表格塞进上下文。
        """
        def text_of(message: dict) -> str:
            items = (message.get("parts") or {}).get("items") or []
            return "\n".join(str(i.get("text") or "") for i in items
                              if i.get("type") == "text").strip()

        blocks: list[str] = []
        messages = self._repo.list_messages(conn, user_id, conversation_id)
        prior = messages[:-1][-12:]  # 当前用户消息已插入，排除它
        prior_lines = [f"{'用户' if m['role'] == 'user' else 'AI'}：{text_of(m)[:800]}"
                       for m in prior if text_of(m)]
        if prior_lines:
            blocks.append("【本会话最近对话】\n" + "\n".join(prior_lines))

        if system_id:
            other = self._repo.list_system_messages(
                conn, user_id, system_id, conversation_id, limit=10,
            )
            other_lines = [f"{'用户' if m['role'] == 'user' else 'AI'}：{text_of(m)[:500]}"
                           for m in other if text_of(m)]
            if other_lines:
                blocks.append("【本系统其他对话的近期记录（供连续理解，不要逐字复述）】\n"
                              + "\n".join(other_lines))
        return "\n\n".join(blocks)

    def _build_context(self, conn, user_id: str, parts: list[dict], conv: dict) -> tuple[str, dict]:
        blocks: list[str] = []
        context: dict = {"system_id": None}
        for part in parts:
            if part.get("type") != "reference":
                continue
            ref_type, ref_id = part.get("refType"), part.get("refId")
            try:
                if ref_type == "system":
                    system = self._systems.get_system(conn, user_id, ref_id)
                    draft = self._systems.get_draft(conn, user_id, ref_id)
                    blocks.append(self._system_block(system, draft["content"]))
                    context["system_id"] = ref_id
                elif ref_type == "stage":
                    sid = self._repo.stage_system_id(conn, user_id, ref_id)
                    if sid:
                        draft = self._systems.get_draft(conn, user_id, sid)
                        stage = next((s for s in draft["content"]["stages"]
                                      if s["stage_id"] == ref_id), None)
                        if stage:
                            blocks.append(self._stage_block(stage))
                            context["system_id"] = sid
                elif ref_type == "system_revision":
                    revision = self._systems.get_revision(conn, user_id, ref_id)
                    blocks.append("【引用的发布修订（冻结）】\n"
                                  + json.dumps(revision["content"], ensure_ascii=False)[:_MAX_STRATEGY_CHARS])
                    context["system_id"] = revision["systemId"]
            except Exception:  # noqa: BLE001 —— 单个引用失效不阻塞对话
                blocks.append(f"（引用 {ref_type}:{ref_id} 无法解析，可能已被删除）")
        if not blocks and conv.get("context_system_id"):
            context["system_id"] = str(conv["context_system_id"])
            try:
                draft = self._systems.get_draft(conn, user_id, str(conv["context_system_id"]))
                blocks.append(self._system_block(
                    self._systems.get_system(conn, user_id, str(conv["context_system_id"])),
                    draft["content"]))
            except Exception:  # noqa: BLE001
                pass
        context_text = "【当前上下文】\n" + ("\n\n".join(blocks) if blocks else "（无引用）")
        return context_text, context

    @staticmethod
    def _system_block(system: dict, content: dict) -> str:
        lines = [f"【交易系统】{system['name']}（{system['code']}）",
                 f"目标：{system.get('objective', '')}"]
        for s in content.get("stages", []):
            text = (s.get("strategy_text") or "")[:_MAX_STRATEGY_CHARS]
            lines.append(f"- 阶段 {s['name']}（{s['code']}，stage_id={s['stage_id']}）：{text}")
        return "\n".join(lines)

    @staticmethod
    def _stage_block(stage: dict) -> str:
        return (f"【阶段】{stage['name']}（{stage['code']}，stage_id={stage['stage_id']}）\n"
                f"策略指令：\n{stage.get('strategy_text', '')[:_MAX_STRATEGY_CHARS]}")

    def _auto_title(self, conn, user_id: str, conversation_id: str, parts: list[dict], seq: int) -> None:
        if seq != 1:
            return
        text = self._texts_of(parts).strip().replace("\n", " ")
        if text:
            self._repo.set_title(conn, user_id, conversation_id, text[:26])

    @staticmethod
    def _texts_of(parts: list[dict]) -> str:
        return "\n".join(p.get("text", "") for p in parts if p.get("type") == "text")

    def _require_conversation(self, conn, user_id: str, conversation_id: str) -> dict:
        conv = self._repo.get_conversation(conn, user_id, conversation_id)
        if conv is None:
            raise ConversationNotFound()
        return conv

    @staticmethod
    def _conv_payload(conv: dict) -> dict:
        return {
            "id": str(conv["id"]), "title": conv["title"],
            "contextSystemId": (str(conv["context_system_id"])
                                if conv["context_system_id"] else None),
            "lastMessageAt": (conv["last_message_at"].isoformat()
                              if conv["last_message_at"] else None),
        }

    @staticmethod
    def _msg_payload(message: dict) -> dict:
        return {"id": str(message["id"]), "seq": message["seq"], "role": message["role"],
                "parts": message["parts"],
                "createdAt": message["created_at"].isoformat()}
