import argparse
import csv
import json
import sqlite3
from collections import Counter
from pathlib import Path

from display import five
from facts import digest, export, med, read, snapshots
from model import MODEL, PROMPT, Reviewer

WATCH = ["G" + digest(k)[:6] for k in ["880550", "880703"]]


def candidates(s):
    f = s["facts"]
    ranked = sorted(
        s["cohorts"], key=lambda k: (-f[k]["first"] - f[k]["chain"], -f[k]["edge"], k)
    )
    return list(
        dict.fromkeys([k for k in WATCH if k in f] + s["active"][:3] + ranked[:4])
    )


def settle(plan, s):
    if s["as_of"] <= plan["day"]:
        raise ValueError("结算日期")
    ids = plan["members"]
    observed = [s["returns"][i] for i in ids if i in s["returns"]]
    base = s["facts"]["M"]["mid"]
    gap = None
    if not ids or len(observed) < 0.9 * len(ids):
        label = "缺数据"
    elif plan["when"] == "市场上涨" and base <= 0:
        label = "未触发"
    else:
        gap = round(med(observed) - base, 3)
        label = "支持" if gap > 0 else "反驳"
    return {
        "id": plan["id"],
        "day": s["as_of"],
        "theme": plan["theme"],
        "kind": plan["when"],
        "selected": plan["selected"],
        "count": len(observed),
        "market": base,
        "edge": gap,
        "label": label,
    }


def baseline(f, active):
    groups = sorted(set(f) - {"M"}, key=lambda k: (-f[k]["edge"], k))
    strong = [k for k in groups if f[k]["edge"] >= 1 and f[k]["red"] >= 0.6]
    leader = next((k for k in groups if k in active), None)
    high = leader and f[leader]["high_red"] < 2
    choice = "重选" if high and strong else "延续" if leader else "未知"
    best = groups[0] if groups else "M"
    feedback = f["M"].get("first_feedback")
    reward = (
        [
            "昨日首板今日中位为正" if feedback > 0 else "昨日首板今日未普遍获利",
            "M",
            "first_feedback",
            feedback,
        ]
        if feedback is not None
        else ["首板反馈缺失", "M", "mid", f["M"]["mid"]]
    )
    weak = groups[-1] if groups else "M"
    return {
        "answers": [
            reward,
            ["候选中位最低，需检查昨日持有人", weak, "mid", f[weak]["mid"]],
            [
                "过去三日活跃" if leader else "暂无连续活跃组",
                leader or "M",
                "mid",
                f[leader or "M"]["mid"],
            ],
            ["当日相对最强候选", best, "mid", f[best]["mid"]],
            [
                "活跃高位承压且有扩散" if choice == "重选" else "未满足重选条件",
                best,
                "mid",
                f[best]["mid"],
            ],
        ],
        "choice": choice,
        "picks": strong[:2],
        "main": leader,
        "alternative": "普涨与题材重叠",
        "gap": "缺少消息与真实资金流向",
    }


def event(previous, s, answer, branch):
    prev = previous[-1] if previous else {}
    old = prev.get("event")
    source = (
        old["source"]
        if old and old["status"] == "待检验"
        else prev.get("answer", {}).get("main")
    )
    if not source:
        return None
    if source not in s["facts"]:
        if old and old["status"] == "待检验":
            return dict(old, status="缺数据")
        return None
    high = s["facts"][source]["high_red"]
    if old and old["status"] == "待检验":
        if any(i not in s["returns"] for i in old["anchors"]):
            return dict(old, status="缺数据")
        high = sum(s["returns"].get(i, 0) > 0 for i in old["anchors"])
        item = dict(old)
        item["age"] += 1
        if high >= 2 or item["age"] >= 3:
            winners = [
                k
                for k in old["targets"]
                if k in s["facts"] and s["facts"][k]["edge"] > 0
            ]
            item.update(
                status=("获支持" if winners else "受挑战") if high >= 2 else "到期",
                winners=winners,
            )
            return item
    elif (
        source in s["prior_anchors"]
        and all(i in s["returns"] for i in s["prior_anchors"][source])
        and high < 2
        and answer["choice"] == "重选"
    ):
        item = {
            "id": branch + "-" + s["as_of"] + "-" + source,
            "source": source,
            "targets": [],
            "age": 0,
            "status": "待检验",
            "anchors": s["prior_anchors"].get(source, []),
            "prior": prev["answer"]["choice"],
            "challenge": high,
        }
    else:
        return None
    item["targets"] = sorted(set(item["targets"] + answer["picks"]) - {source})
    return item


def step(s, branch, previous, reviewer):
    if s["available_at"] > s["as_of"] or any(p["day"] >= s["as_of"] for p in previous):
        raise ValueError("未来信息")
    verdicts = [settle(plan, s) for plan in previous[-1]["plans"]] if previous else []
    keys = candidates(s)
    f = {k: dict(s["facts"][k]) for k in ["M"] + keys}
    packet = {"facts": f}
    if branch in ("C", "D"):
        packet["memory"] = [
            {k: p["answer"][k] for k in ("main", "picks", "choice")}
            for p in previous[-5:]
        ]
        packet["checked"] = [
            [v["theme"], v["label"]]
            for v in verdicts
            if v["selected"] and v["kind"] == "无条件"
        ]
        old = previous[-1]["event"] if previous else None
        if old and old["status"] == "待检验":
            packet["open"] = {k: old[k] for k in ["source", "targets", "age"]}
        packet["active"] = s["active"]
        packet["trend"] = [
            {key: obj["mid"] for key, obj in day["packet"]["facts"].items()}
            for day in previous[-5:]
        ]
    if branch == "D":
        packet.pop("active")
        packet.pop("open", None)
        for day in packet["memory"]:
            day.pop("main")
        for item in f.values():
            item.pop("old_high", None)
            item.pop("high_red", None)
    answer = (
        baseline(f, s["active"]) if branch == "A" else reviewer.review(branch, packet)
    )
    if answer is None:
        answer = {
            "main": None,
            "picks": [],
            "choice": "未知",
            "answers": [],
            "alternative": "校验失败",
            "gap": "未知",
        }
    ev = event(previous, s, answer, branch)
    plans = []
    for k in keys:
        for when in ["无条件", "市场上涨"]:
            members = s["cohorts"][k]
            if when == "市场上涨":
                members = [i for i in members if s["returns"][i] < 0]
            plans.append(
                {
                    "id": f"{branch}-{s['as_of']}-{k}-{when}",
                    "day": s["as_of"],
                    "theme": k,
                    "event_id": ev["id"] if ev else None,
                    "when": when,
                    "due": "下一交易日收盘",
                    "test": "群体涨幅中位数大于市场",
                    "members": members,
                    "selected": k in answer["picks"],
                }
            )
    return {
        "day": s["as_of"],
        "answer": answer,
        "event": ev,
        "plans": plans,
        "verdicts": verdicts,
        "packet": packet,
    }


def report(out, branch, rows):
    lines = [
        "# " + branch + " · 收盘回放",
        "仅回溯。G 为匿名题材代号，预测目标为下一交易日相对市场走强。",
    ]
    checks = []
    for i, r in enumerate(rows):
        lines += ["", "## " + r["day"], ""] + five(r, rows[i - 1] if i else None)
        checks.extend(r["verdicts"])
    for suffix, data in [
        ("events", [dict(day=r["day"], **r["event"]) for r in rows if r["event"]]),
        ("checks", checks),
        ("pending", [p for p in rows[-1]["plans"] if p["selected"]]),
    ]:
        (out / (branch + "-" + suffix + ".json")).write_text(
            json.dumps(data, ensure_ascii=False, indent=1)
        )
    (out / (branch + ".md")).write_text("\n".join(lines) + "\n")
    (out / (branch + ".json")).write_text(
        json.dumps(rows, ensure_ascii=False, indent=1)
    )
    valid = [v for v in checks if v["kind"] == "无条件" and v["edge"] is not None]
    counts = Counter((v["selected"], v["label"] == "支持") for v in valid)
    tp, fp, fn = counts[True, True], counts[True, False], counts[False, True]
    return [
        branch,
        len(rows),
        len(valid),
        tp + fp,
        tp,
        fp,
        fn,
        len(rows[-1]["answer"]["picks"]),
        sum(v["selected"] and v["label"] == "未触发" for v in checks),
        len({r["event"]["id"] for r in rows if r["event"]}),
        sum(not r["answer"]["answers"] for r in rows),
        round((tp + fp) / len(valid), 3) if valid else "",
        round(tp / (tp + fp), 3) if tp + fp else "",
        sum(not r["answer"]["picks"] for r in rows),
        sum(v["label"] == "缺数据" for v in checks),
    ]


def run(db, out, series, branches, reviewer):
    db.execute(
        "CREATE TABLE IF NOT EXISTS states (branch TEXT,day TEXT,hash TEXT,result TEXT,PRIMARY KEY(branch,day))"
    )
    db.execute("CREATE TABLE IF NOT EXISTS facts (hash TEXT PRIMARY KEY, packet TEXT)")
    histories = {b: [] for b in branches}
    for snap in series:
        if snap["available_at"] > snap["as_of"]:
            raise ValueError("未来信息")
        with db:
            db.execute(
                "INSERT OR IGNORE INTO facts VALUES(?,?)",
                (digest(snap), json.dumps(snap, ensure_ascii=False)),
            )
        for b in branches:
            key = digest(snap)
            saved = db.execute(
                "SELECT hash,result FROM states WHERE branch=? AND day=?",
                (b, snap["as_of"]),
            ).fetchone()
            if saved:
                if saved[0] != key:
                    raise ValueError("输入变化，请新建运行目录")
                row = json.loads(saved[1])
            else:
                row = step(snap, b, histories[b], reviewer)
                with db:
                    db.execute(
                        "INSERT INTO states VALUES(?,?,?,?)",
                        (b, row["day"], key, json.dumps(row, ensure_ascii=False)),
                    )
            histories[b].append(row)
        print(snap["as_of"], flush=True)
    with (out / "summary.csv").open("w") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            [
                "分支",
                "天数",
                "可判题材日",
                "已结选择",
                "支持",
                "假阳性",
                "漏报",
                "末日未决",
                "条件未触发",
                "事件数",
                "未知日",
                "选择覆盖",
                "支持率",
                "空选日",
                "缺失项",
            ]
        )
        for b, rows in histories.items():
            writer.writerow(report(out, b, rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--start", default="2026-09-15")
    parser.add_argument("--end", default="2026-09-17")
    parser.add_argument("--export", action="store_true")
    parser.add_argument("--ai", action="store_true")
    parser.add_argument(
        "--memory-only", action="store_true", help="仅跑A和C，需显式 --ai"
    )
    parser.add_argument("--calls", type=int, default=18)
    parser.add_argument("--tokens", type=int, default=120000)
    args = parser.parse_args()
    if args.memory_only and not args.ai:
        parser.error("--memory-only 需要 --ai")
    branches = ("AC" if args.memory_only else "ABCD") if args.ai else "A"
    if args.export:
        export(args.data, "2026-05-01", args.end)
    groups, bars = read(args.data, args.end)
    if args.start not in bars or args.end not in bars or args.start > args.end:
        parser.error("日期必须为可用交易日")
    args.out.mkdir(exist_ok=True, parents=True)
    meta = {
        "start": args.start,
        "end": args.end,
        "model": MODEL,
        "prompt": digest(PROMPT),
        "snapshot": digest(groups),
        "scope": "回溯",
        "code": digest(
            [x.read_text() for x in sorted(Path(__file__).parent.glob("*.py"))]
        ),
    }
    manifest = args.out / "run.json"
    meta["branches"] = branches
    meta["calendar"] = sorted(d for d in bars if args.start <= d <= args.end)
    if manifest.exists() and json.loads(manifest.read_text()) != meta:
        parser.error("版本不符，请新建输出目录")
    manifest.write_text(json.dumps(meta, ensure_ascii=False, indent=2))
    (args.out / "themes.json").write_text(
        json.dumps(
            {
                key: "G" + digest(key)[:6]
                for key in sorted(
                    {
                        line.split("\t")[0]
                        for line in (args.data / "themes").read_text().splitlines()
                    }
                )
            },
            indent=2,
        )
    )
    db = sqlite3.connect(args.out / "state.sqlite")
    run(
        db,
        args.out,
        snapshots(groups, bars, args.start),
        branches,
        Reviewer(db, args.calls, args.tokens),
    )
