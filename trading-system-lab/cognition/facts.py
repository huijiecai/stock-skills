"""Close-only feature builder. No outcome columns or later bars in snapshots."""

import csv
import hashlib
import json
import statistics
import subprocess
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path


def digest(obj):
    return hashlib.sha256(
        json.dumps(obj, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


def med(seq):
    vals = list(seq)
    return round(statistics.median(vals), 3) if vals else None


def export(folder, start, end):
    folder.mkdir(parents=True, exist_ok=True)
    root = Path(__file__).resolve().parents[2]
    exe = folder.resolve() / "astock"
    subprocess.run(
        ["go", "build", "-o", str(exe), "./cmd/astock"], cwd=root / "astock", check=True
    )
    for name in ["daily", "themes"]:
        tmp = folder / (name + ".tmp")
        with tmp.open("w") as stream:
            subprocess.run(
                [str(exe), "replay-export", name, start, end], stdout=stream, check=True
            )
        tmp.replace(folder / name)


def read(folder, end):
    members = defaultdict(set)
    with (folder / "themes").open() as f:
        for k, i in csv.reader(f, delimiter="\t"):
            members[k].add(i)
    groups = {
        "G" + digest(k)[:6]: sorted(v)
        for k, v in sorted(members.items())
        if len(v) >= 20
    }
    bars = defaultdict(dict)
    with (folder / "daily").open() as f:
        for d, i, pre, close, amount in csv.reader(f, delimiter="\t"):
            if d > end or i == "INDEX" or float(pre) <= 0:
                continue
            factor = Decimal("1.10" if i.startswith(("00", "60")) else "1.20")
            limit = (Decimal(pre) * factor).quantize(
                Decimal(".01"), rounding=ROUND_HALF_UP
            )
            bars[d][i] = (
                100 * (float(close) / float(pre) - 1),
                Decimal(close) == limit,
                float(amount),
            )
    return groups, bars


def snapshots(groups, bars, start):
    ages = Counter()
    previous = {}
    prior_limit = set()
    yesterday = set()
    last_first = set()
    history = []
    recent = []
    for d, day in sorted(bars.items()):
        ret = {i: round(day[i][0], 5) for i in sorted(day) if ages[i] >= 60}
        ages.update(day.keys())
        if len(ret) < 1000:
            if d >= start:
                raise ValueError("市场覆盖或预热不足 " + d)
            continue
        limits = {i for i in ret if day[i][1]}
        first = limits - yesterday
        market = med(ret.values())
        facts = {
            "M": {
                "n": len(ret),
                "mid": market,
                "red": round(sum(x > 0 for x in ret.values()) / len(ret), 3),
                "amount_yi": round(sum(day[i][2] for i in ret) / 1e8),
                "first": len(first),
                "chain": len(limits - first),
                "first_feedback": med(ret[i] for i in last_first if i in ret),
            }
        }
        cohorts = {}
        anchors = {}
        qualified = set()
        for key, pool in groups.items():
            present = [i for i in pool if i in ret]
            if len(present) < max(20, len(pool) * 0.9):
                continue
            mid = med(ret[i] for i in present)
            frozen = previous.get(key, [])
            feedback = med(ret[i] for i in frozen if i in ret)
            facts[key] = {
                "n": len(present),
                "mid": mid,
                "edge": round(mid - market, 3),
                "red": round(sum(ret[i] > 0 for i in present) / len(present), 3),
                "first": len(first.intersection(present)),
                "chain": len((limits - first).intersection(present)),
                "old_high": feedback,
                "high_red": sum(ret.get(i, 0) > 0 for i in frozen),
                "yesterday_first": med(
                    ret[i] for i in last_first.intersection(present)
                ),
            }
            cohorts[key] = present
            if len(history) >= 5:
                anchors[key] = sorted(
                    present, key=lambda i: (-compound(history[-5:], i), i)
                )[:3]
            if mid - market >= 1 and len(limits.intersection(present)) >= 3:
                qualified.add(key)
        if d >= start:
            if len(history) < 5:
                raise ValueError("需额外五日预热")
            yield {
                "as_of": d,
                "available_at": d,
                "source": "astock replay-export / retrospective",
                "facts": facts,
                "cohorts": cohorts,
                "returns": ret,
                "anchors": anchors,
                "prior_anchors": previous,
                "active": sorted(k for k in prior_limit if k in cohorts),
            }
        history.append(ret)
        previous = anchors
        yesterday = limits
        last_first = first
        recent = (recent + [qualified])[-3:]
        prior_limit = {
            k
            for k, n in Counter(k for dayset in recent for k in dayset).items()
            if n >= 2
        }


def compound(history, i):
    v = 1.0
    for r in history:
        if i not in r:
            return -10
        v *= 1 + r[i] / 100
    return v - 1
