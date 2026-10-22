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
from app.domain.systems.content import apply_stage_ops, content_hash, validate_content

_SYSTEM_PROMPT = """你是交易系统工作台里的策略编辑助手。用户会引用自己的交易系统和阶段，请你协助把模糊的交易经验整理成可执行的阶段策略指令。

规则：
1. 修改必须以结构化补丁给出，格式（JSON）：
   {"reply": "给用户的中文解释", "make_proposal": true/false,
    "proposal_summary": "提案标题", "ops": [...], "system_fields": {...}}
2. ops 的合法操作："add"（新增阶段，stage 含 code/name/strategy_text/outputs/inputs）、
   "update"（按 stage_id 修改 fields，可含 strategy_text/name/description）、
   "remove"、"reorder"。inputs 引用更早阶段的 outputs。
3. 只有在用户明确表达修改意图时才 make_proposal=true；纯提问请直接回答。
4. 策略指令要可执行、可观察、可证伪：写清楚观察什么、满足什么条件做什么、失效/退出条件。
5. 保持用户自己的语言和判断，不要替用户发明没有依据的规则。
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
            "targetSystemId": str(p["target_system_id"]),
            "baseRevisionId": str(p["base_system_revision_id"]),
            "preview": p["preview"], "lockRevision": p["lock_revision"],
        } for p in self._repo.list_proposals(conn, user_id, conversation_id)]
        return {"conversation": self._conv_payload(conv), "messages": messages,
                "proposals": proposals}

    # ── 发送消息（同步最小闭环；流式/断线续传按设计 §21 后补）────────────────
    def send_message(self, conn, *, user_id: str, conversation_id: str, parts: list[dict]) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            conv = self._require_conversation(conn, user_id, conversation_id)
            seq = self._repo.next_seq(conn, user_id, conversation_id)
            user_message = self._repo.insert_message(
                conn, user_id=user_id, conversation_id=conversation_id, seq=seq,
                role="user", parts={"items": parts},
            )
            context_text, context = self._build_context(conn, user_id, parts, conv)

        # 模型调用在事务外（后端设计 §11.5）
        try:
            turn = self._llm.complete(
                system_prompt=_SYSTEM_PROMPT,
                user_prompt=f"{context_text}\n\n用户消息：{self._texts_of(parts)}",
            )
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
            "targetSystemId": str(p["target_system_id"]),
            "preview": p["preview"], "lockRevision": p["lock_revision"],
        } for p in self._repo.list_proposals(conn, user_id, conversation_id)]

    # ── 内部 ─────────────────────────────────────────────────────────────
    def _compose_assistant_turn(self, conn, *, user_id: str, conversation_id: str,
                                user_message_id: str, turn: dict, context: dict) -> dict:
        ops = turn.get("ops") or []
        system_fields = turn.get("system_fields") or {}
        make_proposal = bool(turn.get("make_proposal")) and (ops or system_fields)
        proposal_payload = None
        parts: list[dict] = [{"type": "text", "text": turn.get("reply", "")}]

        target_system_id = context.get("system_id")
        if make_proposal and not target_system_id:
            make_proposal = False
            parts[0]["text"] += "\n\n（本次未引用任何系统，无法生成提案；请用 @ 引用系统或阶段。）"

        if make_proposal:
            draft = self._systems.get_draft(conn, user_id, target_system_id)
            before = draft["content"]
            try:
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

    def _preview(self, before: dict, after: dict) -> dict:
        def strategy_map(content):
            return {s["code"]: s.get("strategy_text", "") for s in content.get("stages", [])}
        b, a = strategy_map(before), strategy_map(after)
        changes = [{"stageCode": code, "before": b.get(code, ""),
                    "after": a.get(code, "")}
                   for code in dict.fromkeys([*b.keys(), *a.keys()])
                   if b.get(code, "") != a.get(code, "")]
        return {"strategyChanges": changes,
                "systemFields": {k: (before.get(k), after.get(k))
                                 for k in ("name", "description", "objective")
                                 if before.get(k) != after.get(k)}}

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
