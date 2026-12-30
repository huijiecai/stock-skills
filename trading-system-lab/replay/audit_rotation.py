"""Audit frozen cross-theme labels without using subsequent returns."""

import pandas as pd
import numpy as np
from signals import active, frames, byday, days, themes, times, metrics

log = pd.read_csv("results/windows.csv", dtype={"theme": str, "first": str})
cross = log[log.node == "跨题材"]
records = []
for day, rows in cross[cross.status == "信号"].groupby("day"):
    prices, market, _, _ = frames[day]
    ranks = byday[day].five

    def ordered(key):
        names = sorted(themes[key].intersection(prices.columns))
        return list(ranks.loc[names].sort_values(ascending=False, kind="stable").index)

    high = {k: ordered(k)[:3] for k in active(days.index(day)) if len(ordered(k)) >= 20}
    weak = {k: (prices[g].values < 0).sum(axis=1) >= 2 for k, g in high.items()}
    for _, row in rows.iterrows():
        start, end = times.index(row.start), times.index(row.time)
        target = ordered(row.theme)
        low = target[-(len(target) // 2) :]
        source = [k for k in weak if k != row.theme and weak[k][start]]
        still = [k for k in source if weak[k][end]]
        # Negative control: ignore the source entirely, retain the first target window.
        arr = prices[low].values
        med, wide, power, ok, _, confirmed = metrics(arr, market)
        begin = np.flatnonzero(ok & (wide >= 0.6) & ((arr >= 5).sum(axis=1) >= 3))[0]
        hits = np.flatnonzero(confirmed[begin + 1 : min(begin + 7, 46)]) + begin + 1
        records.append(
            dict(
                day=day,
                theme=row.theme,
                start=row.start,
                time=row.time,
                sources="|".join(sorted(source)),
                count=len(source),
                still=len(still),
                active=len(high),
                without_source=times[hits[0]] if len(hits) else "",
                same=bool(len(hits) and hits[0] == end),
                overlap=max(
                    len(themes[k] & themes[row.theme])
                    / min(len(themes[k]), len(themes[row.theme]))
                    for k in source
                ),
            )
        )
audit = pd.DataFrame(records)
audit.to_csv("results/rotation.csv", index=False)
print(
    audit.groupby("day").agg(
        {"theme": "size", "active": "first", "count": ["min", "max"], "same": "sum"}
    )
)
print(
    len(audit),
    audit.same.sum(),
    (audit.still == 0).sum(),
    (audit.overlap >= 0.5).sum(),
    (audit["count"] > 1).sum(),
)
