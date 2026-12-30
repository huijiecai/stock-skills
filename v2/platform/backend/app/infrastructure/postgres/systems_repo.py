"""Systems 域 SQL 仓库。所有方法假定 app.user_id 已在当前事务声明。"""
import hashlib
import json
import uuid

from psycopg.errors import UniqueViolation
from psycopg.rows import dict_row
from psycopg.types.json import Json

from app.domain.common.errors import ValidationFailed
from app.domain.systems.content import content_hash
from app.domain.systems.errors import StageCodeTaken, SystemCodeTaken


class SystemsRepository:
    # ── 创建系统（含初始修订与草稿，同一事务内完成）────────────────────────
    def create_system(self, conn, *, user_id: str, content: dict, summary: dict, change_source: str = 'create') -> dict:
        try:
            system = conn.execute(
                "INSERT INTO trading_systems (user_id) VALUES (%s) RETURNING *",
                (user_id,),
            ).fetchone()
            sid = system["id"]
            reg = conn.execute(
                "INSERT INTO system_code_registry (user_id, system_id, code) "
                "VALUES (%s, %s, %s) RETURNING id",
                (user_id, sid, content["code"]),
            ).fetchone()
        except UniqueViolation:
            raise SystemCodeTaken() from None
        conn.execute(
            "UPDATE trading_systems SET current_code_id = %s WHERE id = %s", (reg["id"], sid)
        )
        revision = self.insert_revision(
            conn, user_id=user_id, system_id=sid, content=content,
            parent_id=None, restored_from_id=None, base_release_id=None,
            change_source=change_source, summary=summary, created_by=user_id,
        )
        conn.execute(
            "INSERT INTO system_drafts (user_id, system_id, current_revision_id) "
            "VALUES (%s, %s, %s)",
            (user_id, sid, revision["id"]),
        )
        return {"system_id": str(sid), "revision": revision, "code": content["code"]}

    # ── 查询 ─────────────────────────────────────────────────────────────
    def get_system(self, conn, user_id: str, system_id: str) -> dict | None:
        return conn.execute(
            """
            SELECT s.id, s.user_id, s.lock_revision AS root_lock, s.archived_at, s.code_frozen_at,
                   r.id AS current_revision_id, r.revision_no,
                   r.name, r.icon_key, r.description, r.objective, r.applicability,
                   r.created_at AS current_revision_at,
                   reg.code,
                   d.lock_revision AS draft_lock_revision,
                   (SELECT max(version) FROM system_releases WHERE system_id = s.id)
                       AS latest_release_version,
                   (SELECT rev.revision_no FROM system_releases rel
                      JOIN system_revisions rev ON rev.id = rel.system_revision_id
                     WHERE rel.system_id = s.id ORDER BY rel.version DESC LIMIT 1)
                       AS released_revision_no,
                   (SELECT count(*) FROM revision_stages rs
                     WHERE rs.system_revision_id = r.id) AS stage_count,
                   (SELECT max(created_at) FROM system_revisions
                     WHERE system_id = s.id) AS last_activity_at
            FROM trading_systems s
            JOIN system_drafts d ON d.system_id = s.id AND d.user_id = s.user_id
            JOIN system_revisions r ON r.id = d.current_revision_id
            JOIN system_code_registry reg ON reg.id = r.system_code_id
            WHERE s.id = %s AND s.user_id = %s
            """,
            (system_id, user_id),
        ).fetchone()

    def list_systems(self, conn, user_id: str, status: str = "active") -> list[dict]:
        """status: active（默认，未归档）| archived | all。"""
        archive_clause = {
            "active": "s.archived_at IS NULL",
            "archived": "s.archived_at IS NOT NULL",
            "all": "TRUE",
        }[status]
        return conn.execute(
            f"""
            SELECT s.id, r.name, r.icon_key, r.description, reg.code, r.revision_no,
                   r.created_at AS current_revision_at,
                   s.archived_at,
                   (SELECT max(version) FROM system_releases WHERE system_id = s.id)
                       AS latest_release_version,
                   (SELECT rev.revision_no FROM system_releases rel
                      JOIN system_revisions rev ON rev.id = rel.system_revision_id
                     WHERE rel.system_id = s.id ORDER BY rel.version DESC LIMIT 1)
                       AS released_revision_no,
                   (SELECT count(*) FROM revision_stages rs
                     WHERE rs.system_revision_id = r.id) AS stage_count,
                   (SELECT max(created_at) FROM system_revisions
                     WHERE system_id = s.id) AS last_activity_at
            FROM trading_systems s
            JOIN system_drafts d ON d.system_id = s.id AND d.user_id = s.user_id
            JOIN system_revisions r ON r.id = d.current_revision_id
            JOIN system_code_registry reg ON reg.id = r.system_code_id
            WHERE s.user_id = %s AND {archive_clause}
            ORDER BY last_activity_at DESC
            """,
            (user_id,),
        ).fetchall()

    def set_archived(self, conn, user_id: str, system_id: str, *, archived: bool,
                     expected_root_lock: int) -> dict | None:
        """归档/恢复只改根生命周期并推进根乐观锁；0 行命中=系统不存在或根锁冲突。"""
        set_clause = "archived_at = now()" if archived else "archived_at = NULL"
        row = conn.execute(
            f"""
            UPDATE trading_systems
               SET {set_clause}, lock_revision = lock_revision + 1
             WHERE id = %(sid)s AND user_id = %(uid)s AND lock_revision = %(lock)s
            RETURNING id, lock_revision, archived_at
            """,
            {"sid": system_id, "uid": user_id, "lock": expected_root_lock},
        ).fetchone()
        return dict(row) if row else None

    def code_available(self, conn, user_id: str, code: str, exclude_system_id: str | None) -> bool:
        row = conn.execute(
            "SELECT NOT EXISTS (SELECT 1 FROM system_code_registry "
            "WHERE user_id = %s AND code = %s "
            "AND (%s::uuid IS NULL OR system_id <> %s::uuid)) AS available",
            (user_id, code, exclude_system_id, exclude_system_id),
        ).fetchone()
        return row["available"]

    def stage_code_available(self, conn, user_id: str, system_id: str, code: str) -> bool:
        row = conn.execute(
            "SELECT NOT EXISTS (SELECT 1 FROM stage_code_registry "
            "WHERE user_id = %s AND system_id = %s AND code = %s) AS available",
            (user_id, system_id, code),
        ).fetchone()
        return row["available"]

    # ── 草稿与修订 ────────────────────────────────────────────────────────
    def lock_draft(self, conn, user_id: str, system_id: str) -> dict | None:
        return conn.execute(
            "SELECT * FROM system_drafts WHERE system_id = %s AND user_id = %s FOR UPDATE",
            (system_id, user_id),
        ).fetchone()

    def get_draft(self, conn, user_id: str, system_id: str) -> dict | None:
        return conn.execute(
            "SELECT d.id, d.system_id, d.current_revision_id, d.lock_revision, d.updated_at, "
            "r.revision_no FROM system_drafts d "
            "JOIN system_revisions r ON r.id = d.current_revision_id "
            "WHERE d.system_id = %s AND d.user_id = %s",
            (system_id, user_id),
        ).fetchone()

    def get_revision(self, conn, user_id: str, revision_id: str) -> dict | None:
        return conn.execute(
            "SELECT r.*, reg.code AS system_code, "
            "(SELECT rel.version FROM system_releases rel "
            " WHERE rel.system_revision_id = r.id) AS released_version "
            "FROM system_revisions r "
            "JOIN system_code_registry reg ON reg.id = r.system_code_id "
            "WHERE r.id = %s AND r.user_id = %s",
            (revision_id, user_id),
        ).fetchone()

    def list_revisions(self, conn, user_id: str, system_id: str) -> list[dict]:
        return conn.execute(
            "SELECT r.id, r.revision_no, r.parent_revision_id, r.restored_from_revision_id, "
            "r.change_source, r.change_summary, r.name, r.created_at, "
            "(SELECT rel.version FROM system_releases rel "
            " WHERE rel.system_revision_id = r.id) AS released_version "
            "FROM system_revisions r WHERE r.system_id = %s AND r.user_id = %s "
            "ORDER BY r.revision_no DESC",
            (system_id, user_id),
        ).fetchall()

    def next_revision_no(self, conn, user_id: str, system_id: str) -> int:
        row = conn.execute(
            "SELECT coalesce(max(revision_no), 0) + 1 AS no FROM system_revisions "
            "WHERE system_id = %s AND user_id = %s",
            (system_id, user_id),
        ).fetchone()
        return row["no"]

    def update_draft_pointer(self, conn, user_id: str, system_id: str,
                             revision_id: str, new_lock: int) -> None:
        conn.execute(
            "UPDATE system_drafts SET current_revision_id = %s, lock_revision = %s, "
            "updated_at = now() WHERE system_id = %s AND user_id = %s",
            (revision_id, new_lock, system_id, user_id),
        )

    # ── 修订内容装载与写入 ────────────────────────────────────────────────
    def load_content(self, conn, user_id: str, system_id: str, revision_id: str) -> dict:
        rev = self.get_revision(conn, user_id, revision_id)
        if rev is None or str(rev["system_id"]) != str(system_id):
            return None
        stages = conn.execute(
            "SELECT rs.*, reg.code FROM revision_stages rs "
            "JOIN stage_code_registry reg ON reg.id = rs.stage_code_id "
            "WHERE rs.system_revision_id = %s ORDER BY rs.position",
            (revision_id,),
        ).fetchall()
        outputs = conn.execute(
            "SELECT ro.*, so.output_key, so.stage_id AS identity_stage_id "
            "FROM revision_stage_outputs ro "
            "JOIN stage_outputs so ON so.id = ro.stage_output_id "
            "WHERE ro.system_revision_id = %s",
            (revision_id,),
        ).fetchall()
        inputs = conn.execute(
            "SELECT i.input_key, i.stage_id, i.required, i.fallback_policy, "
            "       so.output_key AS source_output_key, ro.stage_id AS source_stage_id "
            "FROM revision_stage_inputs i "
            "JOIN revision_stage_outputs ro ON ro.id = i.source_stage_output_id "
            "JOIN stage_outputs so ON so.id = ro.stage_output_id "
            "WHERE i.system_revision_id = %s",
            (revision_id,),
        ).fetchall()
        triggers = conn.execute(
            "SELECT t.*, scode.code AS stage_code, sscode.code AS source_stage_code "
            "FROM revision_stage_triggers t "
            "JOIN revision_stages rs ON rs.system_revision_id = t.system_revision_id "
            " AND rs.stage_id = t.stage_id "
            "JOIN stage_code_registry scode ON scode.id = rs.stage_code_id "
            "LEFT JOIN stages srcstage ON srcstage.id = t.source_stage_id "
            "LEFT JOIN stage_code_registry sscode ON sscode.id = srcstage.current_code_id "
            "WHERE t.system_revision_id = %s ORDER BY t.id",
            (revision_id,),
        ).fetchall()
        run_fields = conn.execute(
            "SELECT * FROM revision_stage_run_fields WHERE system_revision_id = %s "
            "ORDER BY stage_id, position",
            (revision_id,),
        ).fetchall()
        rules = conn.execute(
            "SELECT * FROM revision_discipline_rules WHERE system_revision_id = %s",
            (revision_id,),
        ).fetchall()
        materials = conn.execute(
            "SELECT rm.ordinal, m.id, m.label, m.source_kind, m.inline_text "
            "FROM revision_source_materials rm "
            "JOIN system_source_materials m ON m.id = rm.system_source_material_id "
            "WHERE rm.system_revision_id = %s ORDER BY rm.ordinal",
            (revision_id,),
        ).fetchall()

        stage_ids = {str(s["stage_id"]) for s in stages}
        code_by_stage = {str(x["stage_id"]): x["code"] for x in stages}
        content = {
            "name": rev["name"], "code": rev["system_code"],
            "icon_key": rev["icon_key"], "description": rev["description"],
            "objective": rev["objective"], "applicability": rev["applicability"],
            "materials": [
                {"label": m["label"], "source_kind": m["source_kind"],
                 "text_hash": hashlib.sha256((m["inline_text"] or "").encode("utf-8")).hexdigest()}
                for m in materials
            ],
            "stages": [],
        }
        for s in stages:
            sid = str(s["stage_id"])
            stage_outputs = [
                {"output_key": o["output_key"], "name": o["name"],
                 "artifact_type": o["artifact_type"]}
                for o in outputs if str(o["identity_stage_id"]) == sid
            ]
            out_keys = {o["output_key"] for o in stage_outputs}
            stage_inputs = [
                {"input_key": i["input_key"],
                 "source_stage_code": code_by_stage.get(str(i["source_stage_id"]), ""),
                 "source_output_key": i["source_output_key"],
                 "required": i["required"],
                 "fallback_policy": i["fallback_policy"]}
                for i in inputs if str(i["stage_id"]) == sid
            ]
            content["stages"].append({
                "stage_id": sid,
                "code": s["code"],
                "name": s["name"], "icon_key": s["icon_key"],
                "description": s["description"], "position": s["position"],
                "strategy_text": s["strategy_text"],
                "permissions": s.get("tool_permission_policy") or {"buy": "confirm", "sell": "confirm"},
                "outputs": stage_outputs,
                "inputs": stage_inputs,
                "triggers": [
                    {"trigger_type": t["trigger_type"],
                     "schedule_expression": t["schedule_expression"],
                     "timezone": t["timezone"],
                     "source_stage_code": t["source_stage_code"],
                     "platform_event_key": t["platform_event_key"],
                     "condition_expression": t["condition_expression"]}
                    for t in triggers if str(t["stage_id"]) == sid
                ],
                "run_fields": [
                    {"field_key": f["field_key"], "label": f["label"],
                     "field_type": f["field_type"], "required": f["required"]}
                    for f in run_fields if str(f["stage_id"]) == sid
                ],
                "rules": [
                    {"rule_key": rl["rule_key"], "name": rl["name"],
                     "expression": rl["expression"], "severity": rl["severity"]}
                    for rl in rules if rl["scope"] == "stage" and str(rl["stage_id"]) == sid
                ],
            })
        return content

    def insert_revision(self, conn, *, user_id: str, system_id: str, content: dict,
                        parent_id: str | None, restored_from_id: str | None,
                        base_release_id: str | None, change_source: str,
                        summary: dict, created_by: str) -> dict:
        system_code_id = self._resolve_system_code_id(conn, user_id, system_id, content["code"])
        revision_no = self.next_revision_no(conn, user_id, system_id)
        revision = conn.execute(
            "INSERT INTO system_revisions (user_id, system_id, system_code_id, revision_no, "
            " parent_revision_id, restored_from_revision_id, base_release_id, "
            " name, icon_key, description, objective, applicability, schema_version, "
            " content_hash, change_source, change_summary, created_by_user_id) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,1,%s,%s,%s,%s) RETURNING *",
            (user_id, system_id, system_code_id, revision_no,
             parent_id, restored_from_id, base_release_id,
             content["name"], content["icon_key"], content["description"],
             content["objective"], content["applicability"],
             content_hash(content), change_source,
             json.dumps(summary), created_by),
        ).fetchone()
        rid = revision["id"]

        code_by_sid: dict[str, str] = {}
        out_id_by_key: dict[tuple[str, str], str] = {}
        for s in content["stages"]:
            stage_id, stage_code_id = self._ensure_stage(
                conn, user_id, system_id, s["stage_id"], s["code"],
            )
            code_by_sid[str(stage_id)] = s["code"]
            conn.execute(
                "INSERT INTO revision_stages (user_id, system_revision_id, stage_id, "
                " stage_code_id, name, icon_key, description, position, strategy_text, "
                " tool_permission_policy) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (user_id, rid, stage_id, stage_code_id, s["name"], s["icon_key"],
                 s["description"], s["position"], s["strategy_text"],
                 Json(s.get("permissions") or {"buy": "confirm", "sell": "confirm"})),
            )
            for o in s["outputs"]:
                out_id = self._ensure_output(
                    conn, user_id, system_id, stage_id, o["output_key"],
                )
                ro = conn.execute(
                    "INSERT INTO revision_stage_outputs (user_id, system_revision_id, "
                    " stage_output_id, stage_id, name, artifact_type) "
                    "VALUES (%s,%s,%s,%s,%s,%s) RETURNING id",
                    (user_id, rid, out_id, stage_id, o["name"], o["artifact_type"]),
                ).fetchone()
                # 输入引用的是"修订内输出行"的 id，不是输出身份表
                out_id_by_key[(s["code"], o["output_key"])] = str(ro["id"])
            for t in s["triggers"]:
                source_stage_id = None
                if t["source_stage_code"]:
                    source_stage_id = self._stage_id_by_code(
                        conn, user_id, system_id, t["source_stage_code"],
                    )
                trig = conn.execute(
                    "INSERT INTO stage_triggers (user_id, system_id, stage_id) "
                    "VALUES (%s,%s,%s) RETURNING id",
                    (user_id, system_id, stage_id),
                ).fetchone()
                conn.execute(
                    "INSERT INTO revision_stage_triggers (user_id, system_revision_id, "
                    " stage_trigger_id, stage_id, trigger_type, schedule_expression, timezone, "
                    " source_stage_id, platform_event_key, condition_expression, "
                    " expression_version) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                    (user_id, rid, trig["id"], stage_id, t["trigger_type"],
                     t["schedule_expression"], t["timezone"], source_stage_id,
                     t["platform_event_key"], t["condition_expression"],
                     1 if t["condition_expression"] else None),
                )
            for f in s["run_fields"]:
                conn.execute(
                    "INSERT INTO revision_stage_run_fields (user_id, system_revision_id, "
                    " stage_id, field_key, label, field_type, required, position) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s,0)",
                    (user_id, rid, stage_id, f["field_key"], f["label"],
                     f["field_type"], f["required"]),
                )
            for idx, rl in enumerate(s["rules"]):
                conn.execute(
                    "INSERT INTO revision_discipline_rules (user_id, system_revision_id, "
                    " scope, stage_id, rule_key, name, expression, position) "
                    "VALUES (%s,%s,'stage',%s,%s,%s,%s,%s)",
                    (user_id, rid, stage_id, rl["rule_key"], rl["name"],
                     rl["expression"], idx),
                )
        for s in content["stages"]:
            for i in s["inputs"]:
                source_output_id = out_id_by_key[(i["source_stage_code"], i["source_output_key"])]
                stage_id = self._stage_id_by_code(conn, user_id, system_id, s["code"])
                conn.execute(
                    "INSERT INTO revision_stage_inputs (user_id, system_revision_id, "
                    " stage_id, input_key, source_stage_output_id, required, fallback_policy) "
                    "VALUES (%s,%s,%s,%s,%s,%s,%s)",
                    (user_id, rid, stage_id, i["input_key"], uuid.UUID(source_output_id),
                     i["required"], i["fallback_policy"]),
                )
        conn.execute(
            "INSERT INTO revision_source_materials "
            "(user_id, system_revision_id, system_source_material_id, ordinal) "
            "SELECT %s, %s, m.id, row_number() OVER (ORDER BY m.created_at) "
            "FROM system_source_materials m "
            "WHERE m.system_id = %s AND m.user_id = %s AND m.archived_at IS NULL",
            (user_id, rid, system_id, user_id),
        )
        return revision

    def _insert_revision_row(self, conn, *, user_id, system_id, system_code_id, content,
                             parent_id, restored_from_id, base_release_id, change_source,
                             summary, created_by) -> dict:
        return conn.execute(
            "INSERT INTO system_revisions (user_id, system_id, system_code_id, revision_no, "
            " parent_revision_id, restored_from_revision_id, base_release_id, "
            " name, icon_key, description, objective, applicability, schema_version, "
            " content_hash, change_source, change_summary, created_by_user_id) "
            "VALUES (%s,%s,%s,1,%s,%s,%s,%s,%s,%s,%s,%s,1,%s,%s,%s,%s) RETURNING *",
            (user_id, system_id, system_code_id, parent_id, restored_from_id, base_release_id,
             content["name"], content["icon_key"], content["description"],
             content["objective"], content["applicability"],
             content_hash(content), change_source,
             json.dumps(summary), created_by),
        ).fetchone()

    def _resolve_system_code_id(self, conn, user_id: str, system_id: str, code: str) -> str:
        row = conn.execute(
            "SELECT reg.id FROM trading_systems s "
            "JOIN system_code_registry reg ON reg.id = s.current_code_id "
            "WHERE s.id = %s AND s.user_id = %s",
            (system_id, user_id),
        ).fetchone()
        if row is not None:
            current = conn.execute(
                "SELECT code FROM system_code_registry WHERE id = %s", (row["id"],)
            ).fetchone()
            if current["code"] == code:
                return row["id"]
        try:
            reg = conn.execute(
                "INSERT INTO system_code_registry (user_id, system_id, code) "
                "VALUES (%s,%s,%s) RETURNING id",
                (user_id, system_id, code),
            ).fetchone()
        except UniqueViolation:
            raise SystemCodeTaken() from None
        conn.execute(
            "UPDATE trading_systems SET current_code_id = %s "
            "WHERE id = %s AND user_id = %s",
            (reg["id"], system_id, user_id),
        )
        return reg["id"]

    def _ensure_stage(self, conn, user_id: str, system_id: str, stage_id, code: str):
        if stage_id:
            row = conn.execute(
                "SELECT s.id AS stage_id, reg.id AS code_id "
                "FROM stages s JOIN stage_code_registry reg ON reg.id = s.current_code_id "
                "WHERE s.id = %s AND s.user_id = %s",
                (uuid.UUID(str(stage_id)), user_id),
            ).fetchone()
            if row is None:
                raise ValidationFailed("阶段身份不存在")
            if row["code_id"] and code:
                current_code = conn.execute(
                    "SELECT code FROM stage_code_registry WHERE id = %s", (row["code_id"],)
                ).fetchone()
                if current_code and current_code["code"] != code:
                    row = self._repoint_stage_code(
                        conn, user_id, system_id, row["stage_id"], code,
                    )
            return row["stage_id"], row["code_id"]
        # 新阶段：短码历史上存在即退役不可复用
        existing = conn.execute(
            "SELECT stage_id, id FROM stage_code_registry "
            "WHERE user_id = %s AND system_id = %s AND code = %s",
            (user_id, system_id, code),
        ).fetchone()
        if existing is not None:
            raise StageCodeTaken("该阶段短码已退役，不可复用")
        try:
            stage = conn.execute(
                "INSERT INTO stages (user_id, system_id) VALUES (%s,%s) RETURNING id",
                (user_id, system_id),
            ).fetchone()
            reg = conn.execute(
                "INSERT INTO stage_code_registry (user_id, system_id, stage_id, code) "
                "VALUES (%s,%s,%s,%s) RETURNING id",
                (user_id, system_id, stage["id"], code),
            ).fetchone()
        except UniqueViolation:
            raise StageCodeTaken() from None
        conn.execute(
            "UPDATE stages SET current_code_id = %s WHERE id = %s", (reg["id"], stage["id"])
        )
        return stage["id"], reg["id"]

    def _repoint_stage_code(self, conn, user_id: str, system_id: str, stage_id, code: str) -> dict:
        try:
            reg = conn.execute(
                "INSERT INTO stage_code_registry (user_id, system_id, stage_id, code) "
                "VALUES (%s,%s,%s,%s) RETURNING *",
                (user_id, system_id, stage_id, code),
            ).fetchone()
        except UniqueViolation:
            raise StageCodeTaken() from None
        conn.execute(
            "UPDATE stages SET current_code_id = %s WHERE id = %s", (reg["id"], stage_id)
        )
        return {"stage_id": stage_id, "code_id": reg["id"]}

    def _stage_id_by_code(self, conn, user_id: str, system_id: str, code: str):
        row = conn.execute(
            "SELECT s.id FROM stages s "
            "JOIN stage_code_registry reg ON reg.id = s.current_code_id "
            "WHERE s.system_id = %s AND s.user_id = %s AND reg.code = %s",
            (system_id, user_id, code),
        ).fetchone()
        return row["id"] if row else None

    def _ensure_output(self, conn, user_id: str, system_id: str, stage_id, output_key: str):
        row = conn.execute(
            "SELECT id FROM stage_outputs WHERE stage_id = %s AND output_key = %s",
            (stage_id, output_key),
        ).fetchone()
        if row is not None:
            return row["id"]
        return conn.execute(
            "INSERT INTO stage_outputs (user_id, system_id, stage_id, output_key) "
            "VALUES (%s,%s,%s,%s) RETURNING id",
            (user_id, system_id, stage_id, output_key),
        ).fetchone()["id"]

    # ── 发布 ──────────────────────────────────────────────────────────────
    def get_release_for_revision(self, conn, user_id: str, revision_id: str) -> dict | None:
        return conn.execute(
            "SELECT * FROM system_releases WHERE system_revision_id = %s AND user_id = %s",
            (revision_id, user_id),
        ).fetchone()

    def create_release(self, conn, *, user_id: str, system_id: str, revision_id: str,
                       payload: dict, published_by: str) -> dict:
        row = conn.execute(
            "SELECT coalesce(max(version), 0) + 1 AS v FROM system_releases "
            "WHERE system_id = %s AND user_id = %s",
            (system_id, user_id),
        ).fetchone()
        try:
            return conn.execute(
                "INSERT INTO system_releases (user_id, system_id, system_revision_id, version, "
                " release_notes, problem_statement, expected_impact, known_side_effects, "
                " validation_plan, rollback_condition, published_by_user_id) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *",
                (user_id, system_id, revision_id, row["v"], payload.get("release_notes", ""),
                 payload.get("problem_statement", ""), payload.get("expected_impact", ""),
                 payload.get("known_side_effects", ""), payload.get("validation_plan", ""),
                 payload.get("rollback_condition", ""), published_by),
            ).fetchone()
        except UniqueViolation:
            from app.domain.systems.errors import AlreadyReleased
            raise AlreadyReleased() from None

    def list_releases(self, conn, user_id: str, system_id: str) -> list[dict]:
        return conn.execute(
            "SELECT rel.*, r.revision_no FROM system_releases rel "
            "JOIN system_revisions r ON r.id = rel.system_revision_id "
            "WHERE rel.system_id = %s AND rel.user_id = %s ORDER BY rel.version DESC",
            (system_id, user_id),
        ).fetchall()

    # ── 来源材料 ──────────────────────────────────────────────────────────
    def add_material(self, conn, *, user_id: str, system_id: str, kind: str,
                     label: str, inline_text: str | None,
                     stored_object_id, added_by: str) -> dict:
        return conn.execute(
            "INSERT INTO system_source_materials (user_id, system_id, source_kind, label, "
            " inline_text, stored_object_id, added_by_user_id) "
            "VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING *",
            (user_id, system_id, kind, label, inline_text, stored_object_id, added_by),
        ).fetchone()

    def list_materials(self, conn, user_id: str, system_id: str) -> list[dict]:
        return conn.execute(
            "SELECT id, source_kind, label, inline_text, stored_object_id, archived_at, "
            "created_at FROM system_source_materials "
            "WHERE system_id = %s AND user_id = %s AND archived_at IS NULL "
            "ORDER BY created_at",
            (system_id, user_id),
        ).fetchall()

    def archive_material(self, conn, user_id: str, system_id: str, material_id: str) -> dict | None:
        return conn.execute(
            "UPDATE system_source_materials SET archived_at = now() "
            "WHERE id = %s AND user_id = %s AND system_id = %s AND archived_at IS NULL "
            "RETURNING *",
            (material_id, user_id, system_id),
        ).fetchone()
