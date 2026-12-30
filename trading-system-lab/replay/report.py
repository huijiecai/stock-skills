import pandas as pd
import numpy as np
from pathlib import Path
import json
from math import ceil

out = Path("results")
w = pd.read_csv(out / "windows.csv", dtype={"first": str, "theme": str})
groups = {
    (d, k, label): set(g)
    for d, k, label, s, h, g in json.loads(Path("windows.json").read_text())
}
signals = w[w.status == "信号"].set_index("id").sort_index()
legs = pd.read_csv(out / "legs.csv").set_index(["id", "mode"])
assert not legs.state.str.contains("缺失").any()
dates = sorted(w.day.unique())
ai = (
    pd.read_csv(out / "ai.csv").set_index("id").keep
    if (out / "ai.csv").exists()
    else None
)


def strategy(name, mode, fee):
    active = []
    log = []
    for n, r in signals.iterrows():
        if (name == "普通") != (r.node == "普通"):
            continue
        stamp = r.day + " " + r.time
        active = [a for a in active if a[0] > stamp]
        members = groups[r.day, r.theme, r.node]
        reason = "允许"
        if name == "AI" and not ai.at[n]:
            reason = "放弃"
        elif len(active) >= 4:
            reason = "满额"
        elif any(
            k == r.theme
            or i == r["first"]
            or len(g & members) * 2 >= min(len(g), len(members))
            for _, k, i, g in active
        ):
            reason = "重叠"
        end = ""
        ret = 0
        count = 0
        modes = ["board", "next"] if mode == "split" else [mode]
        if reason == "允许":
            for m in modes:
                x = legs.loc[n, m]
                if pd.isna(x.entry):
                    if m == "board":
                        end = max(end, r.day + " 14:55")
                    continue
                count += 1
                end = max(end, x.end)
                ret += (x.sell * (1 - fee) / (x.price * (1 + fee)) - 1) / len(modes)
            if end:
                active.append((end, r.theme, r["first"], members))
        log.append(
            dict(
                id=int(n),
                sample=name,
                mode=mode,
                bps=round(fee * 10000),
                day=r.day,
                reason=reason,
                filled=count > 0,
                net=ret,
                end=end,
            )
        )
    return pd.DataFrame(log)


tables = []
summary = []
for fee in [0.0015, 0.003]:
    for name in ["节点", "普通"] + (["AI"] if ai is not None else []):
        for mode in ["board", "next", "split"]:
            t = strategy(name, mode, fee)
            tables.append(t)
            v = t.groupby("day").net.mean().reindex(dates, fill_value=0)
            filled = t[t.filled].net
            daily = t.groupby("day").net.sum() * 0.025
            nav = np.r_[1, (1 + daily).cumprod()]
            summary.append(
                [
                    name,
                    mode,
                    round(fee * 10000),
                    len(t),
                    len(filled),
                    sum(t.reason == "允许"),
                    v.mean() * 100,
                    v.drop(v.idxmax()).mean() * 100,
                    filled.mean() * 100,
                    (filled <= -0.08).sum(),
                    filled.nsmallest(ceil(len(filled) * 0.05)).mean() * 100,
                    (nav[-1] - 1) * 100,
                    100 * min(nav / np.maximum.accumulate(nav) - 1),
                ]
            )
trades = pd.concat(tables)
trades.to_csv(out / "accounts.csv", index=False)
stats = pd.DataFrame(
    summary,
    columns="组 模式 单边基点 信号 成交 允许 日等权% 去最佳日% 成交均值% 大亏数 最差5均值% 归属日复合% 归属日回撤%".split(),
)
stats.round(4).to_csv(out / "summary.csv", index=False)
print(stats.iloc[:9].round(3).to_string(index=False))
pairs = []
for mode in ["board", "next", "split"]:
    t = (
        trades[
            (trades.bps == 15) & (trades["mode"] == mode) & (trades["sample"] != "AI")
        ]
        .set_index("id")
        .join(signals[["time", "market", "theme", "first"]])
    )
    base = t[t["sample"] == "普通"]
    for n, r in t[t["sample"] == "节点"].iterrows():
        refs = base[
            (base.theme == r.theme)
            & ((base.time < "12") == (r.time < "12"))
            & (np.sign(base.market) == np.sign(r.market))
            & (base.day != r.day)
        ]
        if not refs.empty:
            pairs.append([mode, n, r.day, len(refs), r.net - refs.net.mean()])
matches = pd.DataFrame(pairs, columns="mode id day controls diff".split())
matches.to_csv(out / "matches.csv", index=False)
print(matches.groupby("mode").size())

# Revalue open positions at each close instead of assigning the whole P&L to entry day.
daily = pd.read_csv(
    "daily",
    sep="\t",
    names=["day", "code", "pre", "close", "amount"],
    dtype={"code": str},
).set_index(["day", "code"])
ledger = []
for (sample, mode, bps), book in trades.groupby(["sample", "mode", "bps"]):
    fee = bps / 10000
    events = []
    for trade in book[book.filled].itertuples():
        signal = signals.loc[trade.id]
        modes = ["board", "next"] if mode == "split" else [mode]
        for m in modes:
            leg = legs.loc[trade.id, m]
            if pd.isna(leg.entry):
                continue
            events.append(
                (
                    trade.day + " " + leg.entry,
                    trade.id,
                    m,
                    signal["first"],
                    leg,
                    len(modes),
                )
            )
    cash = 1.0
    opened = []
    peak = 1.0
    for day in sorted(daily.index.get_level_values(0).unique()):
        if day < dates[0] or day > "2026-09-30":
            continue
        nav = cash + sum(q * daily.at[(day, i), "pre"] for i, q, x in opened)
        for stamp, n, m, i, leg, count in events:
            if stamp[:10] != day:
                continue
            qty = 0.025 * nav / count / leg.price
            cash -= qty * leg.price * (1 + fee)
            opened.append((i, qty, leg))
        for i, q, x in opened:
            if x.end[:10] == day and x.state != "未结":
                cash += q * x.sell * (1 - fee)
        opened = [a for a in opened if a[2].end[:10] > day or a[2].state == "未结"]
        equity = cash + sum(q * daily.at[(day, i), "close"] for i, q, x in opened)
        peak = max(peak, equity)
        ledger.append([sample, mode, bps, day, equity, equity / peak - 1])
pd.DataFrame(ledger, columns="sample mode bps day equity drawdown".split()).to_csv(
    out / "nav.csv", index=False
)
rng = np.random.default_rng(42)
for mode, block in matches.groupby("mode"):
    means = block.groupby("day")["diff"].mean().values
    samples = rng.choice(means, (10000, len(means))).mean(axis=1)
    print(
        mode,
        len(means),
        np.round(100 * np.r_[means.mean(), np.quantile(samples, [0.025, 0.975])], 3),
    )
