"""系统定义闭环：手动创建/编辑 → AI 提案 → 手动再改 → 回滚。

这是第一里程碑的回归样带：每次修改后都通过真实 API + 真实数据库验证，
保证“手动和 AI 走同一条修订命令链”，而不是只测单个端点。
"""
import uuid

from tests.conftest import authed_client
from tests.test_ai import setup_app_with_stub


def _idem(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex}"


def test_definition_closed_loop_manual_ai_manual_restore(app):
    stub = setup_app_with_stub(app)
    with authed_client(app, "loop@test.io") as (c, _):
        # 1. 手动创建系统
        created = c.post("/api/v1/systems", json={"name": "闭环系统", "code": "LOOP"},
                         headers={"Idempotency-Key": _idem("sys")})
        assert created.status_code == 201, created.text
        system = created.json()["data"]["system"]
        sid = system["id"]

        # 2. 手动添加两个阶段 → 修订 2
        resp = c.patch(f"/api/v1/systems/{sid}/draft", json={
            "ops": [
                {"op": "add", "stage": {"code": "PRE", "name": "盘前",
                                        "strategy_text": "看隔夜消息"}},
                {"op": "add", "stage": {"code": "MID", "name": "盘中",
                                        "strategy_text": "盯板块排名"}},
            ],
            "summary": "手动建两个阶段",
        }, headers={"If-Match": "1"})
        assert resp.status_code == 200, resp.text
        assert resp.json()["data"]["result"]["revisionNo"] == 2

        draft = c.get(f"/api/v1/systems/{sid}/draft").json()["data"]["draft"]
        mid_id = next(s["stage_id"] for s in draft["content"]["stages"] if s["code"] == "MID")

        # 3. AI 修改 → 提案 → 确认 → 修订 3
        stub.turn = {
            "reply": "补充退出条件",
            "make_proposal": True,
            "proposal_summary": "盘中补退出条件",
            "ops": [{"op": "update", "stage_id": mid_id,
                     "fields": {"strategy_text": "盯板块排名；跌出前 8 退出"}}],
            "system_fields": {},
        }
        conv = c.post("/api/v1/ai/conversations", json={},
                      headers={"Idempotency-Key": _idem("conv")}).json()["data"]["conversation"]
        turn = c.post(f"/api/v1/ai/conversations/{conv['id']}/messages", json={
            "parts": [
                {"type": "reference", "refType": "system", "refId": sid, "label": "闭环系统"},
                {"type": "text", "text": "给盘中补退出条件"},
            ],
        }, headers={"Idempotency-Key": _idem("msg")}).json()["data"]
        proposal = turn["proposal"]
        assert proposal is not None
        confirmed = c.post(f"/api/v1/action-proposals/{proposal['id']}:confirm", json={},
                           headers={"If-Match": str(proposal["lockRevision"]),
                                    "Idempotency-Key": _idem("confirm")})
        assert confirmed.status_code == 200, confirmed.text
        assert confirmed.json()["data"]["result"]["revisionNo"] == 3

        draft = c.get(f"/api/v1/systems/{sid}/draft").json()["data"]["draft"]
        mid = next(s for s in draft["content"]["stages"] if s["code"] == "MID")
        assert mid["strategy_text"].endswith("跌出前 8 退出")
        assert draft["lockRevision"] == 3

        # 4. 手动再改 → 修订 4
        resp = c.patch(f"/api/v1/systems/{sid}/draft", json={
            "system": {"description": "AI 改完后再手动补描述"}, "summary": "手动补描述",
        }, headers={"If-Match": "3"})
        assert resp.status_code == 200, resp.text
        assert resp.json()["data"]["result"]["revisionNo"] == 4

        revisions = c.get(f"/api/v1/systems/{sid}/revisions").json()["data"]["revisions"]
        assert [r["revisionNo"] for r in revisions][:4] == [4, 3, 2, 1]
        assert revisions[1]["changeSource"] == "ai_apply"

        # 5. 回滚到没有任何阶段的 v1 → 新修订 5，内容真的回退
        first = next(r for r in revisions if r["revisionNo"] == 1)
        restored = c.post(f"/api/v1/systems/{sid}/draft:restore",
                          json={"revision_id": first["id"]},
                          headers={"If-Match": "4", "Idempotency-Key": _idem("restore")})
        assert restored.status_code == 200, restored.text
        assert restored.json()["data"]["result"]["revisionNo"] == 5
        draft = c.get(f"/api/v1/systems/{sid}/draft").json()["data"]["draft"]
        assert draft["content"]["stages"] == []
        assert draft["content"]["description"] == ""

        # 6. 回滚后还能继续手动编辑 → 修订 6
        resp = c.patch(f"/api/v1/systems/{sid}/draft", json={
            "system": {"description": "回滚后继续"}, "summary": "回滚后编辑",
        }, headers={"If-Match": "5"})
        assert resp.status_code == 200, resp.text
        assert resp.json()["data"]["result"]["revisionNo"] == 6
