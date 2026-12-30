"""M1 Systems 域验收：短码防撞 / 修订链 / 并发 409 / no-op / 回退 / 发布不可变。"""
import uuid

from tests.conftest import ADMIN_DSN, authed_client

import psycopg
from psycopg.rows import dict_row


def create_system(c, name="趋势跟随", code="TREND", **extra):
    resp = c.post("/api/v1/systems", json={
        "name": name, "code": code, "icon_key": "trend",
        "description": extra.get("description", ""),
        "objective": extra.get("objective", ""),
        "applicability": extra.get("applicability", ""),
    }, headers={"Idempotency-Key": f"create-{code}-{uuid.uuid4().hex}"})
    assert resp.status_code == 201, resp.text
    return resp.json()["data"]["system"]


def get_draft(c, system_id):
    resp = c.get(f"/api/v1/systems/{system_id}/draft")
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]["draft"]


def patch_draft(c, system_id, lock, ops=None, system=None, summary=""):
    return c.patch(f"/api/v1/systems/{system_id}/draft", json={
        "ops": ops or [], "system": system or {}, "summary": summary,
    }, headers={"If-Match": str(lock)})


def add_stage_op(code="SIG", name="信号", position=0, strategy="", outputs=None, inputs=None,
                 triggers=None):
    stage = {"op": "add", "stage": {"code": code, "name": name, "position": position,
                                    "strategy_text": strategy,
                                    "outputs": outputs or [], "inputs": inputs or [],
                                    "triggers": triggers or []}}
    return stage


def test_create_system_and_catalog(app):
    with authed_client(app, "sys-a@test.io") as (c, _):
        system = create_system(c)
        assert system["code"] == "TREND"
        assert system["revisionNo"] == 1 and system["stageCount"] == 0
        assert system["unpublishedChanges"] == 0

        listed = c.get("/api/v1/systems").json()["data"]["systems"]
        assert len(listed) == 1 and listed[0]["code"] == "TREND"
        assert listed[0]["latestReleaseVersion"] is None

        # 同用户同短码 → 409
        dup = c.post("/api/v1/systems", json={"name": "另一个", "code": "TREND"},
                     headers={"Idempotency-Key": f"dup-{uuid.uuid4().hex}"})
        assert dup.status_code == 409
        assert dup.json()["error"]["code"] == "SYSTEM_CODE_TAKEN"


def test_same_code_across_users_ok(app):
    with authed_client(app, "sys-u1@test.io") as (c1, _):
        create_system(c1, code="MOMO")
    with authed_client(app, "sys-u2@test.io") as (c2, _):
        create_system(c2, name="动量", code="MOMO")  # 不同用户同短码合法
        listed = c2.get("/api/v1/systems").json()["data"]["systems"]
        assert listed[0]["code"] == "MOMO"


def test_code_available_endpoint(app):
    with authed_client(app, "sys-av@test.io") as (c, _):
        create_system(c, code="AAA1")
        free = c.get("/api/v1/systems/code-available", params={"code": "BBB2"})
        taken = c.get("/api/v1/systems/code-available", params={"code": "AAA1"})
        assert free.json()["data"]["available"] is True
        assert taken.json()["data"]["available"] is False


def test_draft_patch_creates_revision_and_noop(app):
    with authed_client(app, "sys-draft@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]

        draft = get_draft(c, sid)
        assert draft["lockRevision"] == 1 and draft["revisionNo"] == 1

        result = patch_draft(c, sid, 1, ops=[add_stage_op(code="SCAN", name="扫描")],
                             summary="加扫描阶段").json()["data"]["result"]
        assert result["changed"] is True
        assert result["revisionNo"] == 2 and result["lockRevision"] == 2

        draft = get_draft(c, sid)
        assert [s["code"] for s in draft["content"]["stages"]] == ["SCAN"]

        # no-op 1：空补丁 → 不产生新修订
        again = patch_draft(c, sid, 2).json()["data"]["result"]
        assert again["changed"] is False and again["revisionNo"] == 2

        # no-op 2：同内容更新 → 不产生新修订
        scan_id = draft["content"]["stages"][0]["stage_id"]
        same = patch_draft(c, sid, 2, ops=[{"op": "update", "stage_id": scan_id,
                                            "fields": {"name": "扫描"}}]).json()["data"]["result"]
        assert same["changed"] is False and same["revisionNo"] == 2

        # 纯系统字段修改产生新修订
        renamed = patch_draft(c, sid, 2, system={"description": "趋势跟踪 v2"},
                              summary="改描述").json()["data"]["result"]
        assert renamed["changed"] is True and renamed["revisionNo"] == 3


def test_draft_conflict_409(app):
    with authed_client(app, "sys-conf@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        # 声明旧锁 → 409 并返回当前锁
        resp = c.patch(f"/api/v1/systems/{sid}/draft", json={"ops": []},
                       headers={"If-Match": "99"})
        assert resp.status_code == 409
        body = resp.json()
        assert body["error"]["code"] == "DRAFT_REVISION_CONFLICT"
        assert body["error"]["details"]["lockRevision"] == 1


def test_stage_inputs_must_reference_earlier_stage(app):
    with authed_client(app, "sys- inputs@test.io".replace(" ", "")) as (c, _):
        system = create_system(c)
        sid = system["id"]
        ok = patch_draft(c, sid, 1, ops=[
            add_stage_op(code="SCAN", name="扫描",
                         outputs=[{"output_key": "candidates", "name": "候选池"}]),
            add_stage_op(code="SIG", name="信号",
                         inputs=[{"input_key": "pool", "source_stage_code": "SCAN",
                                  "source_output_key": "candidates"}]),
        ])
        assert ok.status_code == 200, ok.text

        # 引用更晚阶段 → 422
        bad = patch_draft(c, sid, 2, ops=[
            add_stage_op(code="RISK", name="风控",
                         inputs=[{"input_key": "pool", "source_stage_code": "SIG",
                                  "source_output_key": "candidates"}]),
        ])
        assert bad.status_code == 422
        assert bad.json()["error"]["code"] == "INVALID_PATCH"


def test_stage_code_retired_not_reusable(app):
    with authed_client(app, "sys-retire@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        r1 = patch_draft(c, sid, 1, ops=[add_stage_op(code="OLD1", name="旧阶段")])
        assert r1.status_code == 200
        lock = r1.json()["data"]["result"]["lockRevision"]
        # 找到 stage_id 删除
        stages = get_draft(c, sid)["content"]["stages"]
        r2 = patch_draft(c, sid, lock, ops=[{"op": "remove", "stage_id": stages[0]["stage_id"]}])
        assert r2.status_code == 200
        # 退役短码不可复用
        r3 = patch_draft(c, sid, r2.json()["data"]["result"]["lockRevision"],
                         ops=[add_stage_op(code="OLD1", name="新阶段")])
        assert r3.status_code == 409
        assert r3.json()["error"]["code"] == "STAGE_CODE_TAKEN"


def test_remove_stage_blocked_by_downstream(app):
    with authed_client(app, "sys-down@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        patch_draft(c, sid, 1, ops=[
            add_stage_op(code="SCAN", name="扫描",
                         outputs=[{"output_key": "candidates", "name": "候选"}]),
            add_stage_op(code="SIG", name="信号",
                         inputs=[{"input_key": "pool", "source_stage_code": "SCAN",
                                  "source_output_key": "candidates"}]),
        ])
        stages = get_draft(c, sid)["content"]["stages"]
        scan_id = next(s["stage_id"] for s in stages if s["code"] == "SCAN")
        resp = patch_draft(c, sid, 2, ops=[{"op": "remove", "stage_id": scan_id}])
        assert resp.status_code == 409
        assert resp.json()["error"]["code"] == "DOWNSTREAM_REFERENCE"


def test_restore_creates_new_revision(app):
    with authed_client(app, "sys-restore@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        # rev1 → 加 SCAN (rev2) → 加 SIG (rev3)
        patch_draft(c, sid, 1, ops=[add_stage_op(code="SCAN", name="扫描")])
        r3 = patch_draft(c, sid, 2, ops=[add_stage_op(code="SIG", name="信号")])
        lock = r3.json()["data"]["result"]["lockRevision"]
        revisions = c.get(f"/api/v1/systems/{sid}/revisions").json()["data"]["revisions"]
        rev2 = next(r for r in revisions if r["revisionNo"] == 2)

        restored = c.post(f"/api/v1/systems/{sid}/draft:restore",
                          json={"revision_id": rev2["id"]},
                          headers={"If-Match": str(lock),
                                   "Idempotency-Key": f"restore-{uuid.uuid4().hex}"})
        assert restored.status_code == 200, restored.text
        result = restored.json()["data"]["result"]
        assert result["revisionNo"] == 4 and result["restoredFrom"] == 2

        draft = get_draft(c, sid)
        assert [s["code"] for s in draft["content"]["stages"]] == ["SCAN"]

        # 修订历史：rev4 记录了 restore 来源，rev2 未被改动
        detail = c.get(f"/api/v1/system-revisions/{result['revisionId']}").json()["data"]["revision"]
        assert detail["changeSource"] == "restore"
        assert detail["restoredFromRevisionId"] == rev2["id"]


def test_release_flow_and_immutability(app):
    with authed_client(app, "sys-release@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        patch_draft(c, sid, 1, ops=[add_stage_op(code="SCAN", name="扫描",
                                                 strategy="观察涨停家数")])
        draft = get_draft(c, sid)

        # 发布当前修订 → v1
        rel = c.post(f"/api/v1/systems/{sid}/releases", json={
            "problem_statement": "方法从未被验证",
            "expected_impact": "建立基线",
        }, headers={"Idempotency-Key": f"rel-{uuid.uuid4().hex}"})
        assert rel.status_code == 201, rel.text
        v1 = rel.json()["data"]["release"]
        assert v1["version"] == 1 and v1["revisionNo"] == 2

        # 同修订重复发布 → 409
        again = c.post(f"/api/v1/systems/{sid}/releases", json={},
                       headers={"Idempotency-Key": f"rel-{uuid.uuid4().hex}"})
        assert again.status_code == 409
        assert again.json()["error"]["code"] == "REVISION_ALREADY_RELEASED"

        # 修订本身不可变：直接 UPDATE 数据库被拒绝
        with psycopg.connect(ADMIN_DSN, row_factory=dict_row, autocommit=True) as admin:
            with pytest_raises():
                admin.execute(
                    "UPDATE system_revisions SET name = 'hacked' WHERE id = %s",
                    (uuid.UUID(v1["revisionId"]),),
                )

        # 修改后发布 → v2
        r = patch_draft(c, sid, draft["lockRevision"],
                        ops=[{"op": "update", "stage_id": draft["content"]["stages"][0]["stage_id"],
                              "fields": {"strategy_text": "观察涨停家数 + 炸板率"}}])
        assert r.status_code == 200
        rel2 = c.post(f"/api/v1/systems/{sid}/releases", json={},
                      headers={"Idempotency-Key": f"rel-{uuid.uuid4().hex}"})
        assert rel2.status_code == 201
        assert rel2.json()["data"]["release"]["version"] == 2

        releases = c.get(f"/api/v1/systems/{sid}/releases").json()["data"]["releases"]
        assert [r["version"] for r in releases] == [2, 1]

        # 目录派生状态：发布后未发布修改归零
        listed = c.get("/api/v1/systems").json()["data"]["systems"]
        assert listed[0]["unpublishedChanges"] == 0
        assert listed[0]["latestReleaseVersion"] == 2


def test_materials_create_revisions(app):
    with authed_client(app, "sys-mat@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        m = c.post(f"/api/v1/systems/{sid}/materials", json={
            "label": "我的复盘笔记", "text": "我总是在放量突破时进场……",
        }, headers={"Idempotency-Key": f"mat-{uuid.uuid4().hex}"})
        assert m.status_code == 201, m.text
        assert m.json()["data"]["material"]["revisionNo"] == 2

        listed = c.get(f"/api/v1/systems/{sid}/materials").json()["data"]["materials"]
        assert len(listed) == 1 and listed[0]["label"] == "我的复盘笔记"


def pytest_raises():
    import pytest
    return pytest.raises(psycopg.errors.RaiseException)


# ── 归档 / 恢复（第 1 步 CRUD 补全）─────────────────────────────────────────
def test_archive_blocks_definitions_and_restore_reopens(app):
    with authed_client(app, "sys-archive@test.io") as (c, _):
        system = create_system(c, name="归档测试", code="ARCV")
        sid, root_lock = system["id"], system["lockRevision"]
        draft = get_draft(c, sid)
        assert patch_draft(c, sid, draft["lockRevision"],
                           ops=[add_stage_op()]).status_code == 200

        # 归档（If-Match = 根 lockRevision）
        resp = c.patch(f"/api/v1/systems/{sid}", json={"archived": True},
                       headers={"If-Match": str(root_lock)})
        assert resp.status_code == 200, resp.text
        archived = resp.json()["data"]["system"]
        assert archived["archivedAt"] is not None
        assert archived["lockRevision"] == root_lock + 1

        # 归档后：修订 / 回退 / 发布 / 加材料全部拒绝
        draft2 = get_draft(c, sid)
        r1 = patch_draft(c, sid, draft2["lockRevision"], system={"name": "改名"})
        assert r1.status_code == 409 and r1.json()["error"]["code"] == "SYSTEM_ARCHIVED"
        r2 = c.post(f"/api/v1/systems/{sid}/draft:restore",
                    json={"revision_id": draft2["revisionId"]},
                    headers={"Idempotency-Key": f"rs-{uuid.uuid4().hex}",
                             "If-Match": str(draft2["lockRevision"])})
        assert r2.status_code == 409 and r2.json()["error"]["code"] == "SYSTEM_ARCHIVED"
        r3 = c.post(f"/api/v1/systems/{sid}/releases", json={},
                    headers={"Idempotency-Key": f"rl-{uuid.uuid4().hex}"})
        assert r3.status_code == 409 and r3.json()["error"]["code"] == "SYSTEM_ARCHIVED"
        r4 = c.post(f"/api/v1/systems/{sid}/materials",
                    json={"label": "x", "text": "y"},
                    headers={"Idempotency-Key": f"mt-{uuid.uuid4().hex}"})
        assert r4.status_code == 409 and r4.json()["error"]["code"] == "SYSTEM_ARCHIVED"

        # 读取不受限：草稿 / 修订史 / 发布史仍可读（归档不删历史）
        assert c.get(f"/api/v1/systems/{sid}/draft").status_code == 200
        assert len(c.get(f"/api/v1/systems/{sid}/revisions").json()["data"]["revisions"]) >= 1

        # 恢复（用归档时推进后的根锁）
        resp = c.patch(f"/api/v1/systems/{sid}", json={"archived": False},
                       headers={"If-Match": str(root_lock + 1)})
        assert resp.status_code == 200
        assert resp.json()["data"]["system"]["archivedAt"] is None

        # 恢复后修订重新可用
        draft3 = get_draft(c, sid)
        ok = patch_draft(c, sid, draft3["lockRevision"], system={"name": "恢复后改名"})
        assert ok.status_code == 200 and ok.json()["data"]["result"]["changed"] is True


def test_archive_root_lock_conflict_and_noop(app):
    with authed_client(app, "sys-lock@test.io") as (c, _):
        system = create_system(c, name="根锁测试", code="LOCK")
        sid = system["id"]

        # 根锁不匹配 → 409 SYSTEM_ROOT_CONFLICT
        bad = c.patch(f"/api/v1/systems/{sid}", json={"archived": True},
                      headers={"If-Match": "999"})
        assert bad.status_code == 409
        assert bad.json()["error"]["code"] == "SYSTEM_ROOT_CONFLICT"

        # 重复归档 / 重复恢复是 no-op，不推进根锁
        first = c.patch(f"/api/v1/systems/{sid}", json={"archived": True},
                        headers={"If-Match": str(system["lockRevision"])})
        assert first.status_code == 200
        again = c.patch(f"/api/v1/systems/{sid}", json={"archived": True},
                        headers={"If-Match": str(system["lockRevision"])})
        assert again.status_code == 200
        assert again.json()["data"]["system"]["lockRevision"] == system["lockRevision"] + 1

        # archived: null → 返回当前摘要，不动状态
        none_resp = c.patch(f"/api/v1/systems/{sid}", json={})
        assert none_resp.status_code == 200
        assert none_resp.json()["data"]["system"]["archivedAt"] is not None


def test_list_filter_by_archive_status(app):
    with authed_client(app, "sys-filter@test.io") as (c, _):
        active = create_system(c, name="活跃", code="ACTV")
        to_archive = create_system(c, name="待归档", code="GONE")
        c.patch(f"/api/v1/systems/{to_archive['id']}", json={"archived": True},
                headers={"If-Match": str(to_archive["lockRevision"])})

        default = c.get("/api/v1/systems").json()["data"]["systems"]
        assert [s["code"] for s in default] == ["ACTV"]
        archived = c.get("/api/v1/systems?status=archived").json()["data"]["systems"]
        assert [s["code"] for s in archived] == ["GONE"]
        assert archived[0]["archivedAt"] is not None
        all_sys = c.get("/api/v1/systems?status=all").json()["data"]["systems"]
        assert {s["code"] for s in all_sys} == {"ACTV", "GONE"}
        assert c.get("/api/v1/systems?status=bogus").status_code == 422


def test_stage_triggers_persist_all_three_types(app):
    """schedule/condition 必带时区（DB 约束），event 来源必须更早——全链路落库。"""
    with authed_client(app, "sys-trigger@test.io") as (c, _):
        system = create_system(c, name="触发链路", code="TRGL")
        sid = system["id"]
        lock = get_draft(c, sid)["lockRevision"]
        ops = [
            add_stage_op(code="SCN", name="扫描", position=0,
                         outputs=[{"output_key": "notes", "name": "笔记", "artifact_type": "structured"}],
                         triggers=[{"trigger_type": "schedule", "schedule_expression": "0 9 * * 1-5"}]),
            {"op": "add", "stage": {"code": "SIG", "name": "信号", "position": 1,
                                    "outputs": [], "inputs": [], "strategy_text": "",
                                    "triggers": [
                                        {"trigger_type": "event", "source_stage_code": "SCN"},
                                        {"trigger_type": "condition", "schedule_expression": "0 15 * * 1-5",
                                         "condition_expression": "index_chg > 0.01"},
                                    ]}},
        ]
        resp = patch_draft(c, sid, lock, ops=ops)
        assert resp.status_code == 200, resp.text

        draft = get_draft(c, sid)
        stages = {s["code"]: s for s in draft["content"]["stages"]}
        assert stages["SCN"]["triggers"][0]["timezone"] == "Asia/Shanghai"
        sig_triggers = {t["trigger_type"]: t for t in stages["SIG"]["triggers"]}
        assert sig_triggers["event"]["source_stage_code"] == "SCN"
        assert sig_triggers["condition"]["condition_expression"] == "index_chg > 0.01"
        assert sig_triggers["condition"]["timezone"] == "Asia/Shanghai"


def test_stage_reorder_writes_new_revision_and_order(app):
    """reorder 必须真正改变 position，否则内容 hash 不变，保存会变成 no-op。"""
    with authed_client(app, "sys-reorder@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        add = patch_draft(c, sid, 1, ops=[
            add_stage_op(code="AAA", name="第一步", position=0),
            add_stage_op(code="BBB", name="第二步", position=0),
        ])
        assert add.status_code == 200, add.text
        draft = get_draft(c, sid)
        ids = [s["stage_id"] for s in draft["content"]["stages"]]
        assert [s["code"] for s in draft["content"]["stages"]] == ["AAA", "BBB"]

        resp = patch_draft(c, sid, draft["lockRevision"], ops=[
            {"op": "reorder", "stage_ids": [ids[1], ids[0]]},
        ])
        assert resp.status_code == 200, resp.text
        assert resp.json()["data"]["result"]["changed"] is True
        draft = get_draft(c, sid)
        assert [s["code"] for s in draft["content"]["stages"]] == ["BBB", "AAA"]
        assert [s["position"] for s in draft["content"]["stages"]] == [1, 2]


def test_stage_permissions_persist_across_revision(app):
    with authed_client(app, "sys-perm@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        patch_draft(c, sid, 1, ops=[add_stage_op(code="BUY", name="买入")])
        draft = get_draft(c, sid)
        stage = draft["content"]["stages"][0]
        assert stage["permissions"] == {"buy": "confirm", "sell": "confirm"}
        resp = patch_draft(c, sid, draft["lockRevision"], ops=[{
            "op": "update", "stage_id": stage["stage_id"],
            "fields": {"permissions": {"buy": "auto", "sell": "confirm"}},
        }])
        assert resp.status_code == 200, resp.text
        draft = get_draft(c, sid)
        assert draft["content"]["stages"][0]["permissions"] == {"buy": "auto", "sell": "confirm"}


def test_stage_without_code_gets_internal_unique_code(app):
    with authed_client(app, "sys-autocode@test.io") as (c, _):
        system = create_system(c)
        sid = system["id"]
        patch_draft(c, sid, 1, ops=[add_stage_op(code="", name="无短码阶段")])
        draft = get_draft(c, sid)
        stages = draft["content"]["stages"]
        assert len(stages[0]["code"]) == 6
        first = stages[0]["code"]
        patch_draft(c, sid, draft["lockRevision"], ops=[add_stage_op(code="", name="第二个阶段")])
        draft = get_draft(c, sid)
        assert draft["content"]["stages"][1]["code"] != first


def test_system_can_be_created_without_code(app):
    with authed_client(app, "sys-code-hidden@test.io") as (c, _):
        resp = c.post("/api/v1/systems", json={"name": "无短码系统"},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"})
        assert resp.status_code == 201, resp.text
        system = resp.json()["data"]["system"]
        assert len(system["code"]) == 6
