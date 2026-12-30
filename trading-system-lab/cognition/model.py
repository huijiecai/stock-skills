import json
import urllib.request
from pathlib import Path

from facts import digest

PROMPT = """你是市场收盘研究员。仅利用输入，不猜题材真实身份、消息或资金迁移。M全市场，G题材，mid涨幅中位%、red红盘比例、edge相对市场百分点、first首板、chain连板、old_high昨日锁定高位三股今日中位、yesterday_first昨日首板今日中位。回答奖励什么、惩罚什么、主线、规律变化、是否需重新选择。仅输出JSON：{"answers":[["短句","M","mid",0.0]],"alternative":"竞争解释","gap":"证据缺口","main":null,"choice":"延续","picks":[]}。answers必须五行按顺序，每行引用今日facts一个实际存在的数值，原值照抄。main限今日G编号或null。choice限延续、重选、未知。picks是预期下一交易日收盘中位涨幅超过市场的题材编号数组，最多两个，可空。另行判断是否重选，局部扩散不自动代表切换。文字只用中文，不含数字和代号，单句不超过40字。"""
MODEL = "deepseek-v4-flash"


def validate(answer, facts):
    if not isinstance(answer, dict) or set(answer) != {
        "answers",
        "main",
        "alternative",
        "gap",
        "choice",
        "picks",
    }:
        raise ValueError("字段")
    if answer["choice"] not in ["延续", "重选", "未知"]:
        raise ValueError("判断")
    allowed = set(facts) - {"M"}
    picks = answer["picks"]
    if (
        not isinstance(picks, list)
        or len(picks) > 2
        or len(set(picks)) != len(picks)
        or not set(picks) <= allowed
    ):
        raise ValueError("候选")
    if answer["main"] not in allowed | {None}:
        raise ValueError("主线")
    if len(answer["answers"]) != 5:
        raise ValueError("五问")
    for text, key, metric, value in answer["answers"]:
        if (
            not isinstance(text, str)
            or not text
            or type(value) not in [float, int]
            or facts[key][metric] != value
        ):
            raise ValueError("引用")
    for k in ["gap", "alternative"]:
        if not isinstance(answer[k], str) or not answer[k]:
            raise ValueError(k)
    return answer


def request(prompt):
    env = json.loads((Path.home() / ".claude/settings.json").read_text())["env"]
    if env["ANTHROPIC_BASE_URL"] != "https://api.deepseek.com/anthropic":
        raise ValueError("API endpoint")
    data = {
        "model": MODEL,
        "max_tokens": 650,
        "temperature": 0,
        "thinking": {"type": "disabled"},
        "messages": [{"role": "user", "content": prompt}],
    }
    req = urllib.request.Request(
        env["ANTHROPIC_BASE_URL"] + "/v1/messages",
        data=json.dumps(data).encode(),
        headers={
            "Authorization": "Bearer " + env["ANTHROPIC_AUTH_TOKEN"],
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=45) as res:
        return json.load(res)


class Reviewer:
    def __init__(self, db, calls, tokens, send=request):
        self.db = db
        self.calls = calls
        self.tokens = tokens
        self.send = send
        db.execute(
            "CREATE TABLE IF NOT EXISTS calls (key TEXT,attempt INTEGER,raw TEXT,status TEXT,usage TEXT,primary key(key,attempt))"
        )

    def review(self, branch, packet):
        prompt = PROMPT + json.dumps(
            packet, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        )
        key = digest([branch, MODEL, prompt])
        for attempt in range(2):
            row = self.db.execute(
                "SELECT raw,status FROM calls WHERE key=? AND attempt=?", (key, attempt)
            ).fetchone()
            if row:
                raw, status = row
                if status in ("invalid", "network"):
                    continue
            else:
                if attempt:
                    prompt += " 请严格检查字段和事实引用，输出无代码块的JSON。"
                reserve = len(prompt.encode()) + 900
                if self.calls < 1 or self.tokens < reserve:
                    raise RuntimeError("调用预算用尽，重新启动可续跑")
                self.calls -= 1
                self.tokens -= reserve
                try:
                    result = self.send(prompt)
                    raw = result["content"][-1]["text"]
                    status = "raw"
                except (OSError, ValueError, KeyError, IndexError):
                    raw, status, result = "", "network", {}
                usage = result.get("usage", {})
                with self.db:
                    self.db.execute(
                        "INSERT INTO calls VALUES(?,?,?,?,?)",
                        (key, attempt, raw, status, json.dumps(usage)),
                    )
                if status == "network":
                    continue
            try:
                ans = validate(
                    json.loads(raw[raw.index("{") : raw.rindex("}") + 1]),
                    packet["facts"],
                )
            except (ValueError, TypeError, KeyError):
                ans = None
            with self.db:
                self.db.execute(
                    "UPDATE calls SET status=? WHERE key=? AND attempt=?",
                    ("valid" if ans else "invalid", key, attempt),
                )
            if ans:
                return ans
        return None
