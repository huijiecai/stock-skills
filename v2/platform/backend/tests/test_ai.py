"""M1 AI 最小闭环验收：会话 / @ 引用 / 提案 / 确认执行 / 幂等 / 冲突。"""
import uuid

from starlette.testclient import TestClient

from tests.conftest import authed_client


class StubLlm:
    """可编程桩：不联网，按测试预设返回结构化回合。"""

    def __init__(self):
        self.turn = {"reply": "好的。", "make_proposal": False,
                     "proposal_summary": "", "ops": [], "system_fields": {}}
        self.prompts: list[str] = []

    def complete(self, *, system_prompt: str, user_prompt: str) -> dict:
        self.prompts.append(user_prompt)
        return dict(self.turn)

    async def stream(self, *, system_prompt: str, user_prompt: str):
        self.prompts.append(user_prompt)
        reply = str(self.turn.get("reply") or "")
        if reply:
            yield {"type": "delta", "text": reply[:max(1, len(reply) // 2)]}
            yield {"type": "delta", "text": reply[max(1, len(reply) // 2):]}
        yield {"type": "final", "turn": dict(self.turn)}


def setup_app_with_stub(app):
    stub = StubLlm()
    app.state.llm_gateway = stub
    return stub


def create_system_with_stage(c):
    system = c.post("/api/v1/systems", json={"name": "趋势跟随", "code": "TREND"},
                    headers={"Idempotency-Key": f"s-{uuid.uuid4().hex}"}).json()["data"]["system"]
    r = c.patch(f"/api/v1/systems/{system['id']}/draft", json={
        "ops": [{"op": "add", "stage": {"code": "SIG", "name": "信号",
                                        "strategy_text": "放量突破时进场"}}],
        "summary": "初始阶段",
    }, headers={"If-Match": "1"})
    assert r.status_code == 200, r.text
    draft = c.get(f"/api/v1/systems/{system['id']}/draft").json()["data"]["draft"]
    stage_id = draft["content"]["stages"][0]["stage_id"]
    return system, stage_id, draft["lockRevision"]


def test_conversation_and_plain_reply(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-a@test.io") as (c, _):
        conv = c.post("/api/v1/ai/conversations", json={"title": "咨询"},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        assert conv["id"]

        result = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages",
                        json={"parts": [{"type": "text", "text": "什么是失效条件？"}]},
                        headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        assert result["assistantMessage"]["parts"]["items"][0]["text"] == "好的。"
        assert result["proposal"] is None
        assert "什么是失效条件" in stub.prompts[-1]

        messages = c.get(f"/api/v1/ai/conversations/{conv['id']}").json()["data"]["messages"]
        assert [m["role"] for m in messages] == ["user", "assistant"]


def test_proposal_confirm_applies_revision(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-b@test.io") as (c, _):
        system, stage_id, lock = create_system_with_stage(c)

        stub.turn = {
            "reply": "我补了失效分支",
            "make_proposal": True,
            "proposal_summary": "信号阶段补充失效分支",
            "ops": [{"op": "update", "stage_id": stage_id,
                     "fields": {"strategy_text": "放量突破时进场；跌破突破位 3% 即失效离场"}}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        result = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [
                {"type": "reference", "refType": "stage", "refId": stage_id, "label": "信号"},
                {"type": "text", "text": "帮我补充失效分支"},
            ]},
            headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = result["proposal"]
        assert proposal is not None and proposal["status"] == "ready"
        assert proposal["preview"]["strategyChanges"][0]["after"].startswith("放量突破")

        # 确认 → 新修订（ai_apply 来源）
        confirm_key = f"cf-{uuid.uuid4().hex}"
        confirmed = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                           headers={"If-Match": str(proposal["lockRevision"]),
                                    "Idempotency-Key": confirm_key})
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["data"]["result"]["revisionNo"] >= 3

        draft = c.get(f"/api/v1/systems/{system['id']}/draft").json()["data"]["draft"]
        assert draft["content"]["stages"][0]["strategy_text"].endswith("失效离场")

        revisions = c.get(f"/api/v1/systems/{system['id']}/revisions").json()["data"]["revisions"]
        assert revisions[0]["changeSource"] == "ai_apply"

        # 重复确认（同一 key 重放）→ 同一结果，不产生新修订
        again = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                       headers={"If-Match": str(proposal["lockRevision"]),
                                "Idempotency-Key": confirm_key})
        assert again.status_code == 200
        revs2 = c.get(f"/api/v1/systems/{system['id']}/revisions").json()["data"]["revisions"]
        assert len(revs2) == len(revisions)

        # 再确认（新 key + 当前锁）→ 提案已应用，409 NOT_READY；用旧锁则先命中锁冲突
        stale = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                       headers={"If-Match": str(proposal["lockRevision"]),
                                "Idempotency-Key": f"cf-{uuid.uuid4().hex}"})
        assert stale.status_code == 409
        assert stale.json()["error"]["code"] == "PROPOSAL_LOCK_CONFLICT"

        third = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                       headers={"If-Match": "2",
                                "Idempotency-Key": f"cf-{uuid.uuid4().hex}"})
        assert third.status_code == 409
        assert third.json()["error"]["code"] == "PROPOSAL_NOT_READY"


def test_proposal_base_conflict(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-c@test.io") as (c, _):
        system, stage_id, lock = create_system_with_stage(c)
        stub.turn = {
            "reply": "改策略", "make_proposal": True, "proposal_summary": "改策略",
            "ops": [{"op": "update", "stage_id": stage_id,
                     "fields": {"strategy_text": "新策略文本"}}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "reference", "refType": "stage", "refId": stage_id},
                      {"type": "text", "text": "改一下"}]},
            headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = data["proposal"]

        # 提案生成后用户自己改了草稿 → base 落后
        r = c.patch(f"/api/v1/systems/{system['id']}/draft", json={
            "system": {"description": "用户手动改过"}, "summary": "手动改"},
            headers={"If-Match": str(lock)})
        assert r.status_code == 200

        resp = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                      headers={"If-Match": str(proposal["lockRevision"]),
                               "Idempotency-Key": f"cf-{uuid.uuid4().hex}"})
        assert resp.status_code == 409
        assert resp.json()["error"]["code"] == "PROPOSAL_BASE_CONFLICT"

        detail = c.get(f"/api/v1/ai/conversations/{conv['id']}").json()["data"]["proposals"]
        assert detail[0]["status"] == "conflict"
        assert detail[0]["sourceMessageId"]


def test_reject_proposal(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-d@test.io") as (c, _):
        system, stage_id, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "改名字", "make_proposal": True, "proposal_summary": "改系统名",
            "ops": [], "system_fields": {"name": "趋势跟随 v2"},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "reference", "refType": "system",
                       "refId": system["id"], "label": "趋势跟随"},
                      {"type": "text", "text": "改个名字"}]},
            headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = data["proposal"]
        assert proposal is not None

        rejected = c.post(f"/api/v1/action-proposals/{proposal['id']}:reject", json={},
                          headers={"If-Match": str(proposal["lockRevision"])})
        assert rejected.status_code == 200
        assert rejected.json()["data"]["result"]["status"] == "rejected"

        # 用户原文（AI 归纳/提案/定义分离）：确认拒绝始终不产生新修订
        revisions = c.get(f"/api/v1/systems/{system['id']}/revisions").json()["data"]["revisions"]
        assert all(r["changeSource"] != "ai_apply" for r in revisions)


def test_invalid_llm_ops_degrade_to_reply(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-e@test.io") as (c, _):
        system, stage_id, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "我加了个新阶段", "make_proposal": True, "proposal_summary": "x",
            "ops": [{"op": "update", "stage_id": "00000000-0000-0000-0000-000000000000",
                     "fields": {"strategy_text": "不存在"}}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "reference", "refType": "stage", "refId": stage_id},
                      {"type": "text", "text": "随便改改"}]},
            headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        assert data["proposal"] is None
        assert "未通过草稿校验" in data["assistantMessage"]["parts"]["items"][0]["text"]


def test_repeat_proposals_not_piled_up(app):
    """PRD §25 系统 AI 入口分工：打开入口不堆积重复提案会话。"""
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-f@test.io") as (c, _):
        system, stage_id, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "改", "make_proposal": True, "proposal_summary": "改",
            "ops": [{"op": "update", "stage_id": stage_id,
                     "fields": {"strategy_text": "abc"}}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": "conv-fixed"})
        conv2 = c.post("/api/v1/ai/conversations", json={},
                       headers={"Idempotency-Key": "conv-fixed"})
        assert (conv.json()["data"]["conversation"]["id"]
                == conv2.json()["data"]["conversation"]["id"]), "同 key 重复创建返回原会话"


def test_ai_can_create_system_from_conversation(app):
    """AI 创建系统：无系统上下文 → 结构化提案 → 确认后原子创建系统和阶段。"""
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-create@test.io") as (c, _):
        stub.turn = {
            "reply": "我整理成了三步首板接力系统。",
            "make_proposal": True,
            "create_system": True,
            "proposal_summary": "创建首板接力系统",
            "system_fields": {
                "name": "首板接力", "code": "FBL", "description": "盘前定方向，盘中执行",
                "objective": "做首板接力", "applicability": "A股短线",
            },
            "ops": [
                {"op": "add", "stage": {"code": "PRE", "name": "盘前定方向",
                                        "strategy_text": "看隔夜消息和昨日涨停梯队"}},
                {"op": "add", "stage": {"code": "MID", "name": "盘中执行",
                                        "strategy_text": "盯板块排名和龙头封单"}},
                {"op": "add", "stage": {"code": "POST", "name": "盘后复盘",
                                        "strategy_text": "复盘成交和明日预案"}},
            ],
        }
        conv = c.post("/api/v1/ai/conversations", json={"title": "新建系统"},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "text", "text": "帮我创建一个首板接力系统，三步"}],
        }, headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = data["proposal"]
        assert proposal is not None
        assert proposal["preview"]["kind"] == "createSystem"
        assert proposal["preview"]["system"]["code"] == "FBL"
        assert len(proposal["preview"]["stages"]) == 3
        detail = c.get(f"/api/v1/ai/conversations/{conv['id']}").json()["data"]["proposals"]
        assert detail[0]["targetSystemId"] is None

        key = f"cf-{uuid.uuid4().hex}"
        confirmed = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                           headers={"If-Match": str(proposal["lockRevision"]),
                                    "Idempotency-Key": key})
        assert confirmed.status_code == 200, confirmed.text
        result = confirmed.json()["data"]["result"]
        assert result["status"] == "applied"
        assert result["revisionNo"] == 1
        system_id = result["systemId"]

        systems = c.get("/api/v1/systems").json()["data"]["systems"]
        assert any(s["id"] == system_id and s["stageCount"] == 3 for s in systems)
        draft = c.get(f"/api/v1/systems/{system_id}/draft").json()["data"]["draft"]
        assert [s["code"] for s in draft["content"]["stages"]] == ["PRE", "MID", "POST"]

        # 重放确认：同 key 返回同一系统，不重复创建
        replay = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                        headers={"If-Match": str(proposal["lockRevision"]),
                                 "Idempotency-Key": key})
        assert replay.status_code == 200
        assert replay.json()["data"]["result"]["systemId"] == system_id
        systems2 = c.get("/api/v1/systems").json()["data"]["systems"]
        assert len([s for s in systems2 if s["id"] == system_id]) == 1


def test_ai_can_archive_system_from_conversation(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-delete@test.io") as (c, _):
        system, _, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "这套系统可以归档，历史会保留。",
            "make_proposal": True,
            "delete_system": True,
            "proposal_summary": "归档系统",
            "ops": [], "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [
                {"type": "reference", "refType": "system", "refId": system["id"], "label": system["name"]},
                {"type": "text", "text": "把这套系统删掉"},
            ],
        }, headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = data["proposal"]
        assert proposal is not None
        assert proposal["preview"]["kind"] == "deleteSystem"
        confirmed = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                           headers={"If-Match": str(proposal["lockRevision"]),
                                    "Idempotency-Key": f"d-{uuid.uuid4().hex}"})
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["data"]["result"]["archived"] is True
        active = c.get("/api/v1/systems").json()["data"]["systems"]
        assert all(s["id"] != system["id"] for s in active)
        archived = c.get("/api/v1/systems?status=archived").json()["data"]["systems"]
        assert any(s["id"] == system["id"] for s in archived)


def test_ai_can_delete_stage_from_conversation(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-del-stage@test.io") as (c, _):
        system, stage_id, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "可以删掉这个阶段。",
            "make_proposal": True,
            "proposal_summary": "删除阶段",
            "ops": [{"op": "remove", "stage_id": stage_id}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [
                {"type": "reference", "refType": "system", "refId": system["id"], "label": system["name"]},
                {"type": "text", "text": "删掉这个阶段"},
            ],
        }, headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = data["proposal"]
        assert proposal is not None
        # 预览必须明确列出被删除的阶段，而不是空 diff
        assert [s["code"] for s in proposal["preview"]["stageChanges"]["removed"]] == ["SIG"]
        confirmed = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                           headers={"If-Match": str(proposal["lockRevision"]),
                                    "Idempotency-Key": f"x-{uuid.uuid4().hex}"})
        assert confirmed.status_code == 200, confirmed.text
        draft = c.get(f"/api/v1/systems/{system['id']}/draft").json()["data"]["draft"]
        assert draft["content"]["stages"] == []


def test_ai_receives_prior_messages_in_same_conversation(app):
    stub = setup_app_with_stub(app)
    stub.turn = {"reply": "收到。", "make_proposal": False, "ops": [], "system_fields": {}}
    with authed_client(app, "ai-memory@test.io") as (c, _):
        conv = c.post("/api/v1/ai/conversations", json={"title": "记忆测试"},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "text", "text": "记住：我的退出线是跌出板块前八"}],
        }, headers={"Idempotency-Key": f"m1-{uuid.uuid4().hex}"})
        c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "text", "text": "刚才说的退出线是什么？"}],
        }, headers={"Idempotency-Key": f"m2-{uuid.uuid4().hex}"})
        assert "跌出板块前八" in stub.prompts[-1]
        assert "本会话最近对话" in stub.prompts[-1]


def test_ai_receives_prior_conversation_for_same_system(app):
    stub = setup_app_with_stub(app)
    stub.turn = {"reply": "收到。", "make_proposal": False, "ops": [], "system_fields": {}}
    with authed_client(app, "ai-memory2@test.io") as (c, _):
        system, _, _ = create_system_with_stage(c)
        conv1 = c.post("/api/v1/ai/conversations", json={"title": "旧对话", "system_id": system["id"]},
                       headers={"Idempotency-Key": f"c1-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        c.post(f"/api/v1/ai/conversations/{conv1['id']}/messages", json={
            "parts": [{"type": "reference", "refType": "system", "refId": system["id"], "label": system["name"]},
                      {"type": "text", "text": "旧对话里约定：只在板块前三时接力"}],
        }, headers={"Idempotency-Key": f"m1-{uuid.uuid4().hex}"})
        conv2 = c.post("/api/v1/ai/conversations", json={"title": "新对话", "system_id": system["id"]},
                       headers={"Idempotency-Key": f"c2-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        c.post(f"/api/v1/ai/conversations/{conv2['id']}/messages", json={
            "parts": [{"type": "reference", "refType": "system", "refId": system["id"], "label": system["name"]},
                      {"type": "text", "text": "接着之前的约定改"}],
        }, headers={"Idempotency-Key": f"m2-{uuid.uuid4().hex}"})
        assert "只在板块前三时接力" in stub.prompts[-1]
        assert "本系统其他对话" in stub.prompts[-1]


def test_ai_add_stage_normalizes_long_code_and_time_trigger(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-stage-create@test.io") as (c, _):
        system, stage_id, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "加一个 8:30 复盘阶段。",
            "make_proposal": True,
            "proposal_summary": "新增复盘阶段",
            "ops": [{"op": "add", "stage": {
                "code": "MREVIEW", "name": "复盘",
                "strategy_text": "08:30 检查隔夜消息",
                "outputs": ["盘前清单"],
                "triggers": [{"trigger_type": "time", "time": "08:30"}],
            }}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [
                {"type": "reference", "refType": "system", "refId": system["id"], "label": system["name"]},
                {"type": "text", "text": "创建一个复盘阶段，早上8点半执行"},
            ],
        }, headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        proposal = data["proposal"]
        assert proposal is not None
        confirmed = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                           headers={"If-Match": str(proposal["lockRevision"]),
                                    "Idempotency-Key": f"x-{uuid.uuid4().hex}"})
        assert confirmed.status_code == 200, confirmed.text
        draft = c.get(f"/api/v1/systems/{system['id']}/draft").json()["data"]["draft"]
        review = next(s for s in draft["content"]["stages"] if s["name"] == "复盘")
        assert len(review["code"]) <= 6
        assert review["triggers"][0]["trigger_type"] == "schedule"
        assert review["triggers"][0]["schedule_expression"] == "30 8 * * *"


def test_stream_message_emits_deltas_and_final(app):
    stub = setup_app_with_stub(app)
    stub.turn = {"reply": "流式回复", "make_proposal": False,
                 "proposal_summary": "", "ops": [], "system_fields": {}}
    with authed_client(app, "ai-stream@test.io") as (c, _):
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        resp = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages:stream", json={
            "parts": [{"type": "text", "text": "流式测试"}],
        }, headers={"Idempotency-Key": f"s-{uuid.uuid4().hex}"})
        assert resp.status_code == 200, resp.text
        assert "event: delta" in resp.text
        assert "event: final" in resp.text
        assert "流式回复" in resp.text
        messages = c.get(f"/api/v1/ai/conversations/{conv['id']}").json()["data"]["messages"]
        assert [m["role"] for m in messages] == ["user", "assistant"]
        assert messages[-1]["parts"]["items"][0]["text"] == "流式回复"


def test_proposal_preview_includes_permission_changes(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "ai-perm-preview@test.io") as (c, _):
        system, stage_id, _ = create_system_with_stage(c)
        stub.turn = {
            "reply": "把买入权限改为自动", "make_proposal": True,
            "proposal_summary": "调整执行权限",
            "ops": [{"op": "update", "stage_id": stage_id,
                     "fields": {"permissions": {"buy": "auto", "sell": "confirm"}}}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": f"c-{uuid.uuid4().hex}"}).json()["data"]["conversation"]
        data = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [{"type": "reference", "refType": "system", "refId": system["id"], "label": system["name"]},
                      {"type": "text", "text": "买入权限改成自动"}],
        }, headers={"Idempotency-Key": f"m-{uuid.uuid4().hex}"}).json()["data"]
        changes = data["proposal"]["preview"]["permissionsChanges"]
        assert changes[0]["stageCode"] == "SIG"
        assert changes[0]["after"]["buy"] == "auto"
