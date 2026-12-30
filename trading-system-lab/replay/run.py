"""Simulate confirmed windows; keep cash for missed orders."""

from signals import byday, days, frames, history, times, ranking, leaders, metrics, scan
import numpy as np
import pandas as pd
import json, subprocess
from pathlib import Path
from functools import lru_cache

out = Path("results")
out.mkdir(exist_ok=True)
windows = scan()
Path("windows.json").write_text(json.dumps(windows, ensure_ascii=False))
log = []
candidates = []
for d, k, label, start, h, g in windows:
    row = dict(day=d, theme=k, node=label, start=times[start], status="未确认")
    log.append(row)
    if h < 0:
        continue
    values = frames[d][0].iloc[h][g]
    repair = history[days[days.index(d) - 1]][k][1] if label == "修复" else None
    top = leaders(ranking(d, g, repair), values)
    row.update(
        time=times[h],
        first=top[0] if top else "",
        second=top[1] if len(top) > 1 else "",
        status="无可选",
    )
    if not top or values[top[0]] <= 0:
        continue
    row.update(
        strength=round(values.median() - frames[d][1][h], 4),
        breadth=round((values > 0).mean(), 3),
        gain=round(values[top[0]], 3),
        market=round(frames[d][1][h], 3),
        index=round(frames[d][2][h], 3),
    )
    candidates.append((row, g))
candidates.sort(
    key=lambda pair: (
        pair[0]["day"],
        pair[0]["time"],
        -pair[0]["strength"],
        pair[0]["theme"],
    )
)
seen = set()
orders = []
for row, g in candidates:
    key = row["day"], row["first"], row["node"] == "普通"
    if key in seen:
        row["status"] = "重复"
        continue
    seen.add(key)
    row["status"] = "信号"
    row["id"] = len(orders)
    orders.append((row, g))
pd.DataFrame(log).to_csv(out / "windows.csv", index=False)
print("Signals", len(orders), flush=True)


@lru_cache(None)
def minutes(i, d):
    path = Path("minute-" + i + "-" + d)
    if not path.exists():
        raw = subprocess.check_output(
            [
                "./astock",
                "query",
                "kline",
                i,
                "--freq",
                "1m",
                "--date",
                d.replace("-", ""),
                "--limit",
                "300",
                "--no-sync",
                "--json",
            ]
        )
        path.write_bytes(raw)
    bars = {
        x["time"][-5:]: x
        for x in json.loads(path.read_bytes() or b"[]")
        if x["time"][-5:] <= "15:00"
    }
    if (
        len(bars) != 240
        or abs(bars["15:00"]["close"] - byday[d].at[i, "close"]) > 0.001
    ):
        return {}
    return bars


def fill(row, mode):
    d, i, t = row["day"], row["first"], row["time"]
    bars = minutes(i, d)
    if not bars:
        return None, "分钟缺失"
    limit = byday[d].at[i, "up"]
    hit = bars[t]["close"] >= limit
    for u, x in bars.items():
        if u <= t:
            continue
        if mode == "next":
            if x["volume"] and x["open"] < limit:
                return (u, x["open"]), "成交"
            return None, "下一分钟不可买"
        if u > "14:55":
            break
        if hit and x["volume"] and x["low"] < limit:
            return (u, limit), "成交"
        hit = hit or x["high"] >= limit
    return None, "排队未证实" if hit else "未触板"


def simulate(row, g, mode):
    fill_info, status = fill(row, mode)
    if not fill_info:
        return dict(state=status)
    time, price = fill_info
    d, i = row["day"], row["first"]
    j = days.index(d)
    reason = ""
    upgraded = False

    def result(day, u, sell):
        follow = byday[days[j + 1]]
        return dict(
            state=reason,
            entry=time,
            price=price,
            end=day + " " + u,
            sell=sell,
            upgraded=int(upgraded),
            next_open=minutes(i, days[j + 1]).get("09:31", {}).get("open", np.nan)
            / price
            - 1,
            next_close=follow.close.get(i, np.nan) / price - 1,
        )

    for age, day in enumerate(days[j : j + 4]):
        bars = minutes(i, day)
        if not bars:
            return dict(state="退出数据缺失", entry=time, price=price)
        floor = np.floor(byday[day].at[i, "pre"] * 90 + 0.500001) / 100
        if age:
            r, market, _, _ = frames[day]
            values = r.reindex(columns=g)
            med, wide, strength, valid, response, _ = metrics(values.values, market)
            old = history[days[j + age - 1]].get(row["theme"])
            scores = ranking(day, g, old[1] if old and row["node"] == "修复" else None)
            weak = lag = 0
        for u, x in bars.items():
            if age == 0 and u < time:
                continue
            if age and reason and x["volume"] and x["open"] > floor:
                return result(day, u, x["open"])
            if x["low"] <= 0.95 * price:
                reason = "风险"
            if not age or reason or u not in times[:-1]:
                continue
            h = times.index(u)
            if age == 3 and u == "14:50":
                reason = "到期"
                continue
            if not valid[h] or (age == 1 and u < "09:45"):
                continue
            current = values.iloc[h].to_dict()
            top = i in leaders(scores, current)
            if age == 1 and not upgraded:
                upgraded = bool(current[i] > 0 and top and response[h])
                if not upgraded:
                    reason = "次日"
            else:
                weak = weak + 1 if strength[h] <= 0 or wide[h] <= 0.35 else 0
                lag = lag + 1 if not top and current[i] < med[h] else 0
                if max(weak, lag) >= 2:
                    reason = "方向" if weak >= 2 else "个股"
    reason = "未结"
    return result(day, "15:00", bars["15:00"]["close"])


legs = {}
for row, g in orders:
    legs[row["id"]] = {mode: simulate(row, g, mode) for mode in ("board", "next")}
pd.DataFrame(
    [dict(id=n, mode=m, **leg) for n, b in legs.items() for m, leg in b.items()]
).to_csv(out / "legs.csv", index=False)
print(pd.read_csv(out / "legs.csv").groupby(["mode", "state"]).size(), flush=True)
