#!/usr/bin/env python3
"""11-18 验证：11-17 的 9 只光刻机首板，次日活下来几只？B1 是否成立。"""
import sys, pandas as pd
sys.path.insert(0, "docs/timeline")
import build

df = build.load_kline()
df["pct"] = [build.limit_pct(c, n) for c, n in zip(df.code, df.name)]
df["lp"] = [build.round2(p * (1 + q)) for p, q in zip(df.pre_close, df.pct)]
df["dp"] = [build.round2(p * (1 - q)) for p, q in zip(df.pre_close, df.pct)]
df["fresh"] = df["age"].fillna(999) < 6
df["zt"] = (~df.fresh) & (df.close >= df.lp - 0.004) & (df.chg >= df.pct * 100 - 0.4) & (df.chg <= df.pct * 100 + 3.5)
df["dt"] = (~df.fresh) & (df.close <= df.dp + 0.004) & (df.chg <= -(df.pct * 100 - 0.4))
df = df.sort_values(["code", "date"])
st = []
for c, g in df.groupby("code", sort=False):
    s = 0
    for z in g["zt"]:
        s = s + 1 if z else 0
        st.append(s)
df = df.sort_values(["code", "date"]).copy()
df["streak"] = st
df = df.sort_values(["date", "code"])

D0, D1 = pd.Timestamp("2026-11-17"), pd.Timestamp("2026-11-18")
blocks = build.load_blocks()
mem = set(blocks[blocks.block_name == "光刻机"]["code"])

fb = df[(df.date == D0) & df.zt & (df.streak == 1) & df.code.isin(mem)]
print("11-17 光刻机首板:", len(fb))
for r in fb.itertuples():
    n = df[(df.date == D1) & (df.code == r.code)]
    if not len(n):
        print(f"  {r.name:8s} 11-18 无数据"); continue
    n = n.iloc[0]
    tag = f"{n.streak}板" if n["zt"] else ("跌停" if n["dt"] else f"{n.chg:+.1f}%")
    print(f"  {r.name:8s} → {tag}  (开{n.open} 高{n.high} 低{n.low} 收{n.close})")

print("\n关键个股 11-18:")
for code in ["002685", "002148", "002578", "002242", "600178", "603278", "000678"]:
    n = df[(df.date == D1) & (df.code == code)]
    if len(n):
        n = n.iloc[0]
        print(f"  {n['name']:8s} 开{n.open} 高{n.high} 低{n.low} 收{n.close} {n.chg:+.2f}% streak={n.streak}")

print("\n11-18 题材首板Top:")
day = df[(df.date == D1) & df.zt & (df.streak == 1)]
from collections import Counter
cnt = Counter()
for r in day.itertuples():
    for b in blocks[blocks.code == r.code]["block_name"]:
        if not any(k in b for k in ["昨日", "近期", "最近", "微盘", "小盘", "低价", "百元", "连续", "预盈", "预亏", "融资", "深股通", "沪股通", "含H", "含B", "参股"]):
            cnt[b] += 1
for b, c in cnt.most_common(10):
    print(f"  {b}: {c}")
