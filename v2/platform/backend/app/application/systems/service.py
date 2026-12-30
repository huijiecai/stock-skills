"""Systems 用例：创建系统 / 草稿修订链 / 阶段编排 / 回退 / 发布 / 来源材料。

不变量（后端设计 §5）：
- 工作草稿只存"当前修订指针"；每次实际内容变化的保存创建不可变 System Revision
- no-op 保存返回当前修订，不产生新修订
- 并发编辑以 draft.lock_revision 乐观锁判定，冲突返回 409 DRAFT_REVISION_CONFLICT
- 一个修订最多取得一个发布身份；只有当前草稿修订可发布
"""
import hashlib

from app.application.common.ports import EvidenceRecorder
from app.application.systems.ports import SystemsRepository
from app.domain.systems.content import (
    apply_stage_ops,
    content_hash,
    new_system_content,
    validate_content,
)
from app.domain.systems.errors import (
    AlreadyReleased,
    DraftConflict,
    InvalidPatch,
    RevisionNotFound,
    SystemArchived,
    SystemCodeTaken,
    SystemNotFound,
    SystemRootConflict,
)

SYSTEM_FIELD_KEYS = ("name", "icon_key", "description", "objective", "applicability", "code")


def _derived(row: dict) -> dict:
    released_no = row["released_revision_no"]
    current_no = row["revision_no"]
    unpublished = (current_no - released_no) if released_no else (current_no - 1)
    return {"unpublishedChanges": max(unpublished, 0)}


def _system_summary(row: dict) -> dict:
    data = {
        "id": str(row["id"]) if "id" in row else None,
        "name": row["name"],
        "code": row["code"],
        "iconKey": row["icon_key"],
        "description": row["description"],
        "revisionNo": row["revision_no"],
        "latestReleaseVersion": row["latest_release_version"],
        "stageCount": row["stage_count"],
        "unpublishedChanges": _derived(row)["unpublishedChanges"],
        "lastActivityAt": row["last_activity_at"].isoformat() if row["last_activity_at"] else None,
    }
    data["archivedAt"] = (row["archived_at"].isoformat()
                          if row.get("archived_at") is not None else None)
    if "root_lock" in row:
        data["lockRevision"] = row["root_lock"]
    if row.get("current_revision_id"):
        data["currentRevisionId"] = str(row["current_revision_id"])
    if row.get("objective") is not None and "objective" in row:
        data["objective"] = row["objective"]
    if row.get("applicability") is not None and "applicability" in row:
        data["applicability"] = row["applicability"]
    return data


class SystemsService:
    def __init__(self, repo: SystemsRepository, evidence: EvidenceRecorder):
        self._repo = repo
        self._evidence = evidence

    # ── 创建 ─────────────────────────────────────────────────────────────
    def create_system(self, conn, *, user_id: str, payload: dict) -> dict:
        from app.domain.systems.content import generate_short_code
        content = new_system_content(
            name=payload.get("name", ""), code=(payload.get("code") or "").strip().upper() or generate_short_code(),
            icon_key=payload.get("icon_key", "folder"),
            description=payload.get("description", ""),
            objective=payload.get("objective", ""),
            applicability=payload.get("applicability", ""),
        )
        return self.create_system_content(conn, user_id=user_id, content=content,
                                          summary={"source": "create"}, change_source="create")

    def create_system_content(self, conn, *, user_id: str, content: dict,
                              summary: dict | None = None,
                              change_source: str = "create") -> dict:
        """创建系统和首个修订；内容可以已含阶段（AI 创建提案使用）。"""
        if not (content.get("code") or "").strip():
            from app.domain.systems.content import generate_short_code
            content = {**content, "code": generate_short_code()}
        content = validate_content(content)
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            result = self._repo.create_system(
                conn, user_id=user_id, content=content,
                summary=summary or {"source": change_source},
                change_source=change_source,
            )
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action="system.create",
                resource_type="trading_system", resource_id=result["system_id"],
                metadata={"code": result["code"], "name": content["name"],
                          "revisionNo": result["revision"]["revision_no"]},
            )
            self._evidence.emit_outbox(
                conn, user_id=user_id, stream_key=f"system:{result['system_id']}",
                aggregate_type="trading_system", aggregate_id=result["system_id"],
                event_type="system.created", payload={"name": content["name"], "code": result["code"]},
            )
        system = self._repo.get_system(conn, user_id, result["system_id"])
        data = _system_summary(system)
        data["revisionId"] = str(result["revision"]["id"])
        data["revisionNo"] = result["revision"]["revision_no"]
        return data

    def code_available(self, conn, *, user_id: str, code: str,
                       exclude_system_id: str | None = None) -> bool:
        return self._repo.code_available(conn, user_id, code.strip().upper(), exclude_system_id)

    # ── 查询 ─────────────────────────────────────────────────────────────
    def get_system(self, conn, user_id: str, system_id: str) -> dict:
        row = self._repo.get_system(conn, user_id, system_id)
        if row is None:
            raise SystemNotFound("系统不存在")
        return _system_summary(row)

    def list_systems(self, conn, user_id: str, status: str = "active") -> list[dict]:
        return [_system_summary(row)
                for row in self._repo.list_systems(conn, user_id, status)]

    # ── 归档 / 恢复（只改根生命周期，不动定义与历史）────────────────────────
    def set_archived(self, conn, *, user_id: str, system_id: str,
                     archived: bool, expected_root_lock: int) -> dict:
        """归档语义（后端设计 §8.2/§14.1）：
        - 归档不删除 Revision、Release 或任何证据；恢复只重开定义入口。
        - 归档前须退役全部运行计划（Deployment，M4 落地；当前无计划表恒满足，
          到时在此处补前置检查）。
        - 根生命周期乐观锁：If-Match 不匹配返回 409 SYSTEM_ROOT_CONFLICT。
        - 重复归档/重复恢复是 no-op：直接返回当前状态，不推进根锁。
        """
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            system = self._repo.get_system(conn, user_id, system_id)
            if system is None:
                raise SystemNotFound("系统不存在")
            already = (system["archived_at"] is not None)
            if already == archived:
                return _system_summary(system)
            row = self._repo.set_archived(
                conn, user_id, system_id, archived=archived,
                expected_root_lock=expected_root_lock,
            )
            if row is None:
                current = self._repo.get_system(conn, user_id, system_id)
                raise SystemRootConflict(lock_revision=(
                    current["root_lock"] if current else None))
            action = "system.archive" if archived else "system.restore"
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action=action,
                resource_type="trading_system", resource_id=system_id,
                metadata={"archived": archived},
            )
            self._evidence.emit_outbox(
                conn, user_id=user_id, stream_key=f"system:{system_id}",
                aggregate_type="trading_system", aggregate_id=system_id,
                event_type=action,
                payload={"archived": archived},
            )
            return _system_summary(self._repo.get_system(conn, user_id, system_id))

    def get_draft(self, conn, user_id: str, system_id: str) -> dict:
        draft = self._repo.get_draft(conn, user_id, system_id)
        if draft is None:
            raise SystemNotFound("系统不存在")
        content = self._repo.load_content(conn, user_id, system_id,
                                          str(draft["current_revision_id"]))
        return {
            "draftId": str(draft["id"]),
            "lockRevision": draft["lock_revision"],
            "revisionId": str(draft["current_revision_id"]),
            "revisionNo": draft["revision_no"],
            "content": content,
        }

    def get_revision(self, conn, user_id: str, revision_id: str) -> dict:
        row = self._repo.get_revision(conn, user_id, revision_id)
        if row is None:
            raise RevisionNotFound()
        content = self._repo.load_content(conn, user_id, str(row["system_id"]), str(row["id"]))
        return {
            "id": str(row["id"]), "systemId": str(row["system_id"]),
            "revisionNo": row["revision_no"],
            "parentRevisionId": str(row["parent_revision_id"]) if row["parent_revision_id"] else None,
            "restoredFromRevisionId": (str(row["restored_from_revision_id"])
                                       if row["restored_from_revision_id"] else None),
            "changeSource": row["change_source"],
            "changeSummary": row["change_summary"],
            "contentHash": row["content_hash"],
            "releasedVersion": row["released_version"],
            "createdAt": row["created_at"].isoformat(),
            "content": content,
        }

    def list_revisions(self, conn, user_id: str, system_id: str) -> list[dict]:
        self._require_system(conn, user_id, system_id)
        return [{
            "id": str(r["id"]), "revisionNo": r["revision_no"],
            "changeSource": r["change_source"], "changeSummary": r["change_summary"],
            "name": r["name"],
            "releasedVersion": r["released_version"],
            "createdAt": r["created_at"].isoformat(),
        } for r in self._repo.list_revisions(conn, user_id, system_id)]

    # ── 草稿修订（核心命令）────────────────────────────────────────────────
    def patch_draft(self, conn, *, user_id: str, system_id: str, expected_lock: int,
                    ops: list[dict] | None = None, system_fields: dict | None = None,
                    summary: str = "", change_source: str = "edit") -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            draft = self._repo.lock_draft(conn, user_id, system_id)
            if draft is None:
                raise SystemNotFound("系统不存在")
            if int(expected_lock) != int(draft["lock_revision"]):
                raise DraftConflict(lock_revision=draft["lock_revision"])
            parent_id = str(draft["current_revision_id"])
            self._require_not_archived(conn, user_id, system_id)
            parent = self._repo.get_revision(conn, user_id, parent_id)
            content = self._repo.load_content(conn, user_id, system_id, parent_id)
            if system_fields:
                content.update({k: v for k, v in system_fields.items() if k in SYSTEM_FIELD_KEYS})
            if ops:
                content = apply_stage_ops(content, ops)
            else:
                content = validate_content(content)
            new_hash = content_hash(content)
            if new_hash == parent["content_hash"]:
                return {"changed": False, "revisionId": parent_id,
                        "revisionNo": parent["revision_no"],
                        "lockRevision": draft["lock_revision"]}
            if change_source == "edit":
                change_source = self._infer_change_source(ops)
            revision = self._repo.insert_revision(
                conn, user_id=user_id, system_id=system_id, content=content,
                parent_id=parent_id, restored_from_id=None,
                base_release_id=parent["base_release_id"],
                change_source=change_source, summary={"note": summary}, created_by=user_id,
            )
            new_lock = int(draft["lock_revision"]) + 1
            self._repo.update_draft_pointer(conn, user_id, system_id, revision["id"], new_lock)
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action="draft.update",
                resource_type="system_revision", resource_id=str(revision["id"]),
                before_hash=parent["content_hash"], after_hash=revision["content_hash"],
                metadata={"systemId": system_id, "revisionNo": revision["revision_no"],
                          "note": summary},
            )
            self._evidence.emit_outbox(
                conn, user_id=user_id, stream_key=f"system:{system_id}",
                aggregate_type="system_revision", aggregate_id=str(revision["id"]),
                event_type="draft.revision_created",
                payload={"revisionNo": revision["revision_no"], "note": summary},
            )
            return {"changed": True, "revisionId": str(revision["id"]),
                    "revisionNo": revision["revision_no"], "lockRevision": new_lock}

    # ── 回退：以历史内容创建编号更大的新修订 ────────────────────────────────
    def restore_revision(self, conn, *, user_id: str, system_id: str,
                         source_revision_id: str, expected_lock: int) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            draft = self._repo.lock_draft(conn, user_id, system_id)
            if draft is None:
                raise SystemNotFound("系统不存在")
            if int(expected_lock) != int(draft["lock_revision"]):
                raise DraftConflict(lock_revision=draft["lock_revision"])
            current_id = str(draft["current_revision_id"])
            self._require_not_archived(conn, user_id, system_id)
            parent = self._repo.get_revision(conn, user_id, current_id)
            source = self._repo.get_revision(conn, user_id, source_revision_id)
            if source is None or str(source["system_id"]) != system_id:
                raise RevisionNotFound()
            content = self._repo.load_content(conn, user_id, system_id, source_revision_id)
            # 短码已冻结（首次运行后）时保留当前冻结短码
            system = self._repo.get_system(conn, user_id, system_id)
            if system["code_frozen_at"] and content["code"] != system["code"]:
                content["code"] = system["code"]
            source_release = self._repo.get_release_for_revision(
                conn, user_id, source_revision_id,
            )
            base_release_id = (str(source_release["id"]) if source_release
                               else parent["base_release_id"])
            revision = self._repo.insert_revision(
                conn, user_id=user_id, system_id=system_id, content=content,
                parent_id=current_id, restored_from_id=source_revision_id,
                base_release_id=base_release_id,
                change_source="restore",
                summary={"restoredFrom": source["revision_no"]},
                created_by=user_id,
            )
            new_lock = int(draft["lock_revision"]) + 1
            self._repo.update_draft_pointer(conn, user_id, system_id, revision["id"], new_lock)
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action="draft.restore",
                resource_type="system_revision", resource_id=str(revision["id"]),
                metadata={"restoredFromRevisionNo": source["revision_no"]},
            )
            self._evidence.emit_outbox(
                conn, user_id=user_id, stream_key=f"system:{system_id}",
                aggregate_type="system_revision", aggregate_id=str(revision["id"]),
                event_type="draft.revision_created",
                payload={"restoredFrom": source["revision_no"]},
            )
            return {"revisionId": str(revision["id"]), "revisionNo": revision["revision_no"],
                    "restoredFrom": source["revision_no"], "lockRevision": new_lock}

    # ── 发布 ──────────────────────────────────────────────────────────────
    def create_release(self, conn, *, user_id: str, system_id: str,
                       revision_id: str | None, payload: dict) -> dict:
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            draft = self._repo.lock_draft(conn, user_id, system_id)
            if draft is None:
                raise SystemNotFound("系统不存在")
            target = revision_id or str(draft["current_revision_id"])
            self._require_not_archived(conn, user_id, system_id)
            if str(draft["current_revision_id"]) != str(target):
                raise InvalidPatch("只能发布当前工作草稿指向的修订")
            existing = self._repo.get_release_for_revision(conn, user_id, target)
            if existing is not None:
                raise AlreadyReleased()
            revision = self._repo.get_revision(conn, user_id, target)
            release = self._repo.create_release(
                conn, user_id=user_id, system_id=system_id, revision_id=target,
                payload=payload, published_by=user_id,
            )
            self._evidence.emit_audit(
                conn, actor_type="user", actor_id=user_id, action="release.create",
                resource_type="system_release", resource_id=str(release["id"]),
                metadata={"version": release["version"], "revisionNo": revision["revision_no"]},
            )
            self._evidence.emit_outbox(
                conn, user_id=user_id, stream_key=f"system:{system_id}",
                aggregate_type="system_release", aggregate_id=str(release["id"]),
                event_type="release.created",
                payload={"version": release["version"]},
            )
            return {
                "id": str(release["id"]), "version": release["version"],
                "revisionId": target, "revisionNo": revision["revision_no"],
                "publishedAt": release["published_at"].isoformat(),
            }

    def list_releases(self, conn, user_id: str, system_id: str) -> list[dict]:
        self._require_system(conn, user_id, system_id)
        return [{
            "id": str(r["id"]), "version": r["version"],
            "revisionId": str(r["system_revision_id"]), "revisionNo": r["revision_no"],
            "releaseNotes": r["release_notes"], "problemStatement": r["problem_statement"],
            "publishedAt": r["published_at"].isoformat(),
        } for r in self._repo.list_releases(conn, user_id, system_id)]

    # ── 来源材料（用户原文）─────────────────────────────────────────────────
    def add_material(self, conn, *, user_id: str, system_id: str,
                     label: str, text: str) -> dict:
        material = self._repo.add_material(
            conn, user_id=user_id, system_id=system_id, kind="text",
            label=label, inline_text=text, stored_object_id=None, added_by=user_id,
        )
        revision = self._bump_revision_for_material(
            conn, user_id=user_id, system_id=system_id,
            summary=f"添加来源材料：{label}", change_source="edit",
        )
        self._evidence.emit_audit(
            conn, actor_type="user", actor_id=user_id, action="material.add",
            resource_type="system_source_material", resource_id=str(material["id"]),
            after_hash=hashlib.sha256(text.encode("utf-8")).hexdigest(),
        )
        return {"id": str(material["id"]), "label": material["label"],
                "revisionNo": revision["revisionNo"]}

    def archive_material(self, conn, *, user_id: str, system_id: str, material_id: str) -> dict:
        material = self._repo.archive_material(conn, user_id, system_id, material_id)
        if material is None:
            from app.domain.common.errors import NotFound
            raise NotFound("来源材料不存在")
        revision = self._bump_revision_for_material(
            conn, user_id=user_id, system_id=system_id,
            summary=f"移除来源材料：{material['label']}", change_source="edit",
        )
        return {"archived": True, "revisionNo": revision["revisionNo"]}

    def list_materials(self, conn, user_id: str, system_id: str) -> list[dict]:
        return [{
            "id": str(m["id"]), "label": m["label"], "sourceKind": m["source_kind"],
            "createdAt": m["created_at"].isoformat(),
        } for m in self._repo.list_materials(conn, user_id, system_id)]

    # ── 内部 ─────────────────────────────────────────────────────────────
    def _bump_revision_for_material(self, conn, *, user_id: str, system_id: str,
                                    summary: str, change_source: str) -> dict:
        """材料变化本身构成一次修订：内容哈希包含采用的材料清单。"""
        with conn.transaction():
            self._evidence.set_app_user(conn, user_id)
            draft = self._repo.lock_draft(conn, user_id, system_id)
            self._require_not_archived(conn, user_id, system_id)
            parent_id = str(draft["current_revision_id"])
            parent = self._repo.get_revision(conn, user_id, parent_id)
            content = self._repo.load_content(conn, user_id, system_id, parent_id)
            revision = self._repo.insert_revision(
                conn, user_id=user_id, system_id=system_id, content=content,
                parent_id=parent_id, restored_from_id=None,
                base_release_id=parent["base_release_id"],
                change_source=change_source, summary={"note": summary}, created_by=user_id,
            )
            new_lock = int(draft["lock_revision"]) + 1
            self._repo.update_draft_pointer(conn, user_id, system_id, revision["id"], new_lock)
            return {"revisionId": str(revision["id"]),
                    "revisionNo": revision["revision_no"], "lockRevision": new_lock}

    def _require_system(self, conn, user_id: str, system_id: str) -> None:
        if self._repo.get_system(conn, user_id, system_id) is None:
            raise SystemNotFound("系统不存在")

    def _require_not_archived(self, conn, user_id: str, system_id: str) -> None:
        """归档后的系统拒绝一切定义操作（后端设计 §8.2）。"""
        system = self._repo.get_system(conn, user_id, system_id)
        if system is None:
            raise SystemNotFound("系统不存在")
        if system["archived_at"] is not None:
            raise SystemArchived()

    @staticmethod
    def _infer_change_source(ops: list[dict] | None) -> str:
        if not ops:
            return "edit"
        kinds = {op.get("op") for op in ops}
        if len(kinds) == 1:
            kind = kinds.pop()
            if kind == "add":
                return "stage_add"
            if kind == "update":
                return "stage_update"
            if kind == "remove":
                return "stage_remove"
            if kind == "reorder":
                return "stage_reorder"
        return "edit"


def check_system_code_or_raise(conn, repo: SystemsRepository, *, user_id: str, code: str,
                               exclude_system_id: str | None = None) -> None:
    if not repo.code_available(conn, user_id, code, exclude_system_id):
        raise SystemCodeTaken()
