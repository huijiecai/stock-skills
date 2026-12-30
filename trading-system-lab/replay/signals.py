"""Run from the data directory prepared by run.sh."""

import json
from pathlib import Path
import numpy as np
import pandas as pd


def read(file, names):
    return pd.read_csv(
        file, sep="\t", names=names.split(), dtype={"code": str, "theme": str}
    )


daily = read("daily", "day code pre close amount")
daily = daily[daily.pre > 0].sort_values(["code", "day"])
daily["ret"] = (daily.close / daily.pre - 1) * 100
daily["up"] = (
    np.floor(
        daily.pre * np.where(daily.code.str.startswith(("00", "60")), 110, 120)
        + 0.500001
    )
    / 100
)
daily["zt"] = daily.close == daily.up
daily["age"] = daily.groupby("code").cumcount()
daily["liquidity"] = daily.groupby("code").amount.transform(
    lambda x: x.rolling(20).median().shift()
)
daily["five"] = daily.groupby("code").ret.transform(
    lambda x: (1 + x / 100).rolling(5).apply(np.prod, raw=True).shift()
)
daily["recent"] = daily.groupby("code").zt.transform(
    lambda x: x.rolling(5).max().shift()
)
daily["first"] = daily.zt & ~daily.groupby("code").zt.shift(fill_value=False)
daily["streak"] = daily.groupby(["code", (~daily.zt).cumsum()]).zt.cumsum()
days = sorted(daily.day.unique())
byday = {d: x.set_index("code") for d, x in daily.groupby("day")}
themes = {
    k: set(v.code)
    for k, v in read("themes", "theme code").groupby("theme")
    if len(v) >= 20
}
bars = read("bars", "day code time close amount")
bars = bars[bars.time != "13:00"]
times = sorted(bars.time.unique())
assert len(times) == 48
frames = {}
history = {}
for d in days[days.index("2026-09-10") - 5 : days.index("2026-09-30") + 1]:
    stocks = byday[d]
    stocks = stocks[(stocks.age >= 60) & (stocks.index != "INDEX")]
    market = stocks.ret.median()
    history[d] = {}
    for key, members in themes.items():
        group = stocks.loc[stocks.index.intersection(list(members))]
        if len(group) >= 20:
            med = group.ret.median()
            history[d][key] = (
                med - market >= 1 and group.zt.sum() >= 3,
                med,
                (group.ret > 0).mean(),
                med - market,
            )
    if d < "2026-09-10":
        continue
    b = bars[bars.day == d]
    prices = b.pivot(index="time", columns="code", values="close").reindex(index=times)
    ret = (prices / byday[d].pre - 1) * 100
    r = ret.reindex(columns=stocks.index)
    volume = (
        b[b.code.isin(stocks.index)]
        .groupby("time")
        .amount.sum()
        .reindex(times)
        .cumsum()
    )
    frames[d] = (
        r,
        r.median(axis=1).to_numpy(),
        ret["INDEX"].to_numpy(),
        volume.to_numpy(),
    )
    assert r.notna().mean(axis=1).min() >= 0.9 and len(stocks) > 4000, (d, len(stocks))


def active(j):
    return {
        k
        for k in themes
        if sum(history[d].get(k, [False])[0] for d in days[j - 3 : j]) >= 2
    }


def ranking(d, group, repair):
    prev = byday[days[days.index(d) - 1]]
    today = byday[d]
    scores = {}
    for i in sorted(group):
        if i.startswith(("00", "60")) and i in prev.index and i in today.index:
            scores[i] = (
                int(
                    repair is not None
                    and today.at[i, "recent"] == 1
                    and prev.at[i, "ret"] > repair
                ),
                prev.at[i, "streak"],
                today.at[i, "liquidity"],
            )
    return scores


def leaders(scores, values):
    return sorted(
        (i for i in scores if np.isfinite(values.get(i, np.nan))),
        key=lambda i: (-scores[i][0], -scores[i][1], -values[i], -scores[i][2], i),
    )[:2]


def metrics(array, market):
    median = np.nanmedian(array, axis=1)
    valid = np.isfinite(array).sum(axis=1)
    breadth = (array > 0).sum(axis=1) / np.maximum(valid, 1)
    strength = median - market
    ok = valid >= 0.9 * array.shape[1]
    response = ok & (breadth >= 0.6) & (strength >= 1) & ((array >= 5).sum(axis=1) >= 3)
    confirm = response & np.roll(response, 1) & (median >= np.roll(median, 1) - 0.5)
    confirm[0] = False
    return median, breadth, strength, ok, response, confirm


def scan():
    records = []
    for d in sorted(frames)[1:11]:
        j = days.index(d)
        prev = days[j - 1]
        now = active(j)
        known = now | active(j - 1)
        r, market, idx, vol = frames[d]
        groups = {}
        weak = {}
        for k in sorted(history[prev]):
            names = sorted(themes[k] & set(r.columns))
            if len(names) < 20:
                continue
            ordered = (
                byday[d]
                .loc[names]
                .five.sort_values(ascending=False, kind="stable")
                .index
            )
            high = (r[ordered[:3]].values > 0).sum(axis=1)
            if k in now:
                weak[k] = (r[ordered[:3]].values < 0).sum(axis=1) >= 2
            groups[k] = (names, list(ordered[-(len(names) // 2) :]), high)
        for k, (names, low, high) in groups.items():
            prior = history[prev][k]
            med, wide, strength, valid, _, _ = metrics(r[names].values, market)
            first = [
                i
                for i in names
                if i in byday[prev].index and byday[prev].at[i, "first"]
            ]
            feedback = r[first].median(axis=1).to_numpy() > 0 if first else False
            dip = np.r_[
                prior[2] <= 0.35, np.maximum.accumulate((wide <= 0.35) & valid)[:-1]
            ]
            bounce = np.zeros(48, bool)
            for h in range(47):
                if idx[h] <= -1 and strength[h] >= 1 and valid[h]:
                    bounce[h + 1 :] |= (idx[h + 1 :] >= idx[h] + 0.5) & (
                        med[h + 1 :] > med[h]
                    )
            if byday[prev].at["INDEX", "ret"] <= -1 and prior[3] >= 1:
                bounce |= (idx >= 0.5) & (med > 0)
            rise = idx - np.roll(idx, 3)
            rise[:3] = np.nan
            base = {
                "混沌": (not now)
                & (idx > 0)
                & (rise >= 0.3)
                & (vol > frames[prev][3])
                & (strength >= 1),
                "修复": (k in known) & dip & (wide >= 0.55) & ((high >= 2) | feedback),
                "逆势": bounce & (strength >= 1),
            }
            cut = {
                "内部": weak.get(k, np.zeros(48, bool)),
                "跨题材": np.any([x for name, x in weak.items() if name != k], axis=0),
            }
            for target, rules in [(names, base), (low, cut)]:
                arr = r[target].values
                mid, breadth, power, ok, response, confirm = metrics(arr, market)
                mask = np.zeros(48, bool)
                for label, test in rules.items():
                    if target is low:
                        test = test & (breadth >= 0.6) & ((arr >= 5).sum(axis=1) >= 3)
                    triggers = np.flatnonzero((test & ok)[:47])
                    if not len(triggers):
                        continue
                    start = int(triggers[0])
                    end = min(start + 7, 46)
                    mask[start : start + 7] = True
                    options = np.flatnonzero(confirm[start + 1 : end]) + start + 1
                    records.append(
                        (
                            d,
                            k,
                            label,
                            start,
                            int(options[0]) if len(options) else -1,
                            target,
                        )
                    )
                if target is names:
                    controls = np.flatnonzero(
                        (confirm & ~mask & ~np.roll(mask, 1))[:46]
                    )
                    if len(controls):
                        records.append(
                            (
                                d,
                                k,
                                "普通",
                                int(controls[0]) - 1,
                                int(controls[0]),
                                target,
                            )
                        )
    return records


if __name__ == "__main__":
    data = scan()
    Path("windows.json").write_text(json.dumps(data, ensure_ascii=False))
    from collections import Counter

    print(Counter((s, h >= 0) for d, k, s, t, h, g in data))
