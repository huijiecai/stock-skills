"""Optional blinded DeepSeek review of price-only node snapshots."""

import json, csv, urllib.request
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

settings = json.loads((Path.home() / ".claude/settings.json").read_text())["env"]
assert settings["ANTHROPIC_BASE_URL"] == "https://api.deepseek.com/anthropic"


def review(row):
    fields = "node time strength breadth gain market index".split()
    prompt = (
        "仅为模拟研究，输入为节点、时刻、题材中位涨幅减市场中位（百分点）、上涨比例、第一候选涨幅%、市场中位%、指数涨幅%。依据当时数据独立决定是否保留信号。缺乏消息与重叠题材材料，动因未知。只输出JSON，keep为布尔值，why为一句中文，含反向解释和推翻条件。"
        + str({k: row[k] for k in fields})
    )
    request = urllib.request.Request(
        "https://api.deepseek.com/anthropic/v1/messages",
        data=json.dumps(
            dict(
                model="deepseek-v4-flash",
                max_tokens=350,
                thinking={"type": "disabled"},
                messages=[dict(role="user", content=prompt)],
            )
        ).encode(),
        headers={
            "Authorization": "Bearer " + settings["ANTHROPIC_AUTH_TOKEN"],
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        },
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=45) as response:
                raw = json.load(response)["content"][-1]["text"]
            result = json.loads(raw[raw.index("{") : raw.rindex("}") + 1])
            if isinstance(result["keep"], bool):
                return row["id"], int(result["keep"]), result["why"]
        except (ValueError, KeyError, OSError):
            pass
    raise RuntimeError(row["id"])


if __name__ == "__main__":
    with open("results/windows.csv") as f:
        rows = [
            r
            for r in csv.DictReader(f)
            if r["status"] == "信号" and r["node"] != "普通"
        ]
    with ThreadPoolExecutor(4) as pool, open("results/ai.csv", "w") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "keep", "why"])
        writer.writerows(pool.map(review, rows))
