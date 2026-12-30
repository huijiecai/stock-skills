"""AI 协作域 SQL 仓库。"""
import uuid

from psycopg.types.json import Json


class AiRepository:
    def create_conversation(self, conn, *, user_id: str, title: str,
                            context_system_id: str | None) -> dict:
        return conn.execute(
            "INSERT INTO ai_conversations (user_id, title, context_system_id) "
            "VALUES (%s,%s,%s) RETURNING *",
            (user_id, title, context_system_id),
        ).fetchone()

    def get_conversation(self, conn, user_id: str, conversation_id: str) -> dict | None:
        return conn.execute(
            "SELECT * FROM ai_conversations WHERE id = %s AND user_id = %s "
            "AND archived_at IS NULL",
            (conversation_id, user_id),
        ).fetchone()

    def list_conversations(self, conn, user_id: str) -> list[dict]:
        return conn.execute(
            "SELECT * FROM ai_conversations WHERE user_id = %s AND archived_at IS NULL "
            "ORDER BY last_message_at DESC NULLS LAST, created_at DESC",
            (user_id,),
        ).fetchall()

    def archive_conversation(self, conn, user_id: str, conversation_id: str) -> bool:
        row = conn.execute(
            "UPDATE ai_conversations SET archived_at = now() "
            "WHERE id = %s AND user_id = %s AND archived_at IS NULL RETURNING id",
            (conversation_id, user_id),
        ).fetchone()
        return row is not None

    def set_title(self, conn, user_id: str, conversation_id: str, title: str) -> None:
        conn.execute(
            "UPDATE ai_conversations SET title = %s WHERE id = %s AND user_id = %s",
            (title, conversation_id, user_id),
        )

    def touch_conversation(self, conn, user_id: str, conversation_id: str) -> None:
        conn.execute(
            "UPDATE ai_conversations SET last_message_at = now() "
            "WHERE id = %s AND user_id = %s",
            (conversation_id, user_id),
        )

    def next_seq(self, conn, user_id: str, conversation_id: str) -> int:
        row = conn.execute(
            "SELECT coalesce(max(seq), 0) + 1 AS seq FROM ai_messages "
            "WHERE conversation_id = %s AND user_id = %s",
            (conversation_id, user_id),
        ).fetchone()
        return row["seq"]

    def insert_message(self, conn, *, user_id: str, conversation_id: str, seq: int,
                       role: str, parts: dict) -> dict:
        return conn.execute(
            "INSERT INTO ai_messages (user_id, conversation_id, seq, role, parts, "
            " status, completed_at) VALUES (%s,%s,%s,%s,%s,'completed',now()) RETURNING *",
            (user_id, conversation_id, seq, role, Json(parts)),
        ).fetchone()

    def list_messages(self, conn, user_id: str, conversation_id: str) -> list[dict]:
        return conn.execute(
            "SELECT * FROM ai_messages WHERE conversation_id = %s AND user_id = %s "
            "ORDER BY seq",
            (conversation_id, user_id),
        ).fetchall()

    def list_system_messages(self, conn, user_id: str, system_id: str,
                             exclude_conversation_id: str, limit: int = 10) -> list[dict]:
        rows = conn.execute(
            "SELECT m.* FROM ai_messages m "
            "JOIN ai_conversations c ON c.id = m.conversation_id "
            "WHERE m.user_id = %s AND c.user_id = %s AND c.context_system_id = %s "
            "AND c.archived_at IS NULL AND c.id <> %s "
            "ORDER BY m.created_at DESC LIMIT %s",
            (user_id, user_id, system_id, exclude_conversation_id, limit),
        ).fetchall()
        return list(reversed(rows))

    def create_proposal(self, conn, *, user_id: str, conversation_id: str | None,
                        source_message_id: str | None, action_type: str = 'patch_system_draft',
                        target_system_id: str | None = None,
                        target_draft_id: str | None = None,
                        base_system_revision_id: str | None = None,
                        command_payload: dict, preview: dict, summary: str,
                        created_by: str) -> dict:
        return conn.execute(
            "INSERT INTO action_proposals (user_id, conversation_id, source_message_id, "
            " action_type, target_system_id, target_draft_id, base_system_revision_id, "
            " command_payload, preview, summary, created_by_user_id) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *",
            (user_id, conversation_id, source_message_id, action_type,
             target_system_id, target_draft_id, base_system_revision_id,
             Json(command_payload), Json(preview), summary, created_by),
        ).fetchone()

    def get_proposal(self, conn, user_id: str, proposal_id: str) -> dict | None:
        return conn.execute(
            "SELECT * FROM action_proposals WHERE id = %s AND user_id = %s",
            (proposal_id, user_id),
        ).fetchone()

    def lock_proposal(self, conn, user_id: str, proposal_id: str) -> dict | None:
        return conn.execute(
            "SELECT * FROM action_proposals WHERE id = %s AND user_id = %s FOR UPDATE",
            (proposal_id, user_id),
        ).fetchone()

    def update_proposal_status(self, conn, user_id: str, proposal_id: str, status: str,
                               expected_lock: int, next_lock: int) -> None:
        conn.execute(
            "UPDATE action_proposals SET status = %s, lock_revision = %s, "
            " confirmed_at = CASE WHEN %s = 'applied' THEN now() ELSE confirmed_at END, "
            " closed_at = CASE WHEN %s IN ('applied','rejected','conflict','expired')"
            " THEN now() ELSE closed_at END "
            "WHERE id = %s AND user_id = %s AND lock_revision = %s",
            (status, next_lock, status, status, proposal_id, user_id, expected_lock),
        )

    def list_proposals(self, conn, user_id: str, conversation_id: str | None) -> list[dict]:
        if conversation_id:
            return conn.execute(
                "SELECT * FROM action_proposals WHERE user_id = %s AND conversation_id = %s "
                "ORDER BY created_at DESC",
                (user_id, conversation_id),
            ).fetchall()
        return conn.execute(
            "SELECT * FROM action_proposals WHERE user_id = %s ORDER BY created_at DESC",
            (user_id,),
        ).fetchall()

    def insert_execution(self, conn, *, user_id: str, proposal_id: str,
                         idempotency_key: str, status: str, receipt: dict,
                         error_code: str | None = None) -> dict:
        return conn.execute(
            "INSERT INTO action_executions (user_id, proposal_id, idempotency_key, "
            " status, receipt, finished_at) VALUES (%s,%s,%s,%s,%s,now()) RETURNING *",
            (user_id, proposal_id, idempotency_key, status, Json(receipt)),
        ).fetchone()

    def insert_execution_result(self, conn, *, user_id: str, execution_id: str,
                                trading_system_id: str | None,
                                system_revision_id: str | None) -> None:
        conn.execute(
            "INSERT INTO action_execution_results (user_id, action_execution_id, "
            " trading_system_id, system_revision_id) VALUES (%s,%s,%s,%s)",
            (user_id, execution_id,
             trading_system_id and uuid.UUID(trading_system_id),
             system_revision_id and uuid.UUID(system_revision_id)),
        )

    def stage_system_id(self, conn, user_id: str, stage_id: str) -> str | None:
        row = conn.execute(
            "SELECT system_id FROM stages WHERE id = %s AND user_id = %s",
            (stage_id, user_id),
        ).fetchone()
        return str(row["system_id"]) if row else None

    def lock_draft_for_proposal(self, conn, user_id: str, proposal_id: str) -> dict | None:
        return conn.execute(
            "SELECT d.* FROM action_proposals p "
            "JOIN system_drafts d ON d.id = p.target_draft_id AND d.user_id = p.user_id "
            "WHERE p.id = %s AND p.user_id = %s FOR UPDATE OF d",
            (proposal_id, user_id),
        ).fetchone()
