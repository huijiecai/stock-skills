#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""每日决策卡：读 summary.json + theme_matrix.csv，输出状态 / 仓位上限 / 候选题材 / 信号。

用法：
  python3 docs/timeline/daily.py              # 最新一天
  python3 docs/timeline/daily.py --date 2026-11-24
  python3 docs/timeline/daily.py --tail 8     # 附带最近 N 天状态序列
"""
import json, csv, argparse, statistics, io, os

BASE = os.path.dirname(os.path.abspath(__file__))
CAP = {"冰点": "0–10%", "退潮": "0–10%", "混沌": "10%", "分歧": "20%", "修复": "20%", "主升": "30%"}


def load():
    s = json.load(io.open(os.path.join(BASE, "data/summary.json"), encoding="utf-8"))
    rows = list(csv.DictReader(io.open(os.path.join(BASE, "data/theme_matrix.csv"), encoding="utf-8")))
    return s, rows


def themes_on(rows, date):
    """返回当日题材：首板、连板、基线中位数、lift。"""
    out = []
    names = sorted({r["theme"] for r in rows})
    for t in names:
        series = [int(r["fb"]) for r in rows if r["theme"] == t]
        cur = [r for r in rows if r["theme"] == t and r["date"] == date]
        if not cur:
            continue
        cur = cur[0]
        base = max(1, statistics.median(series))
        out.append(dict(theme=t, fb=int(cur["fb"]), zt=int(cur["zt"]), lb=int(cur["lb2"]),
                        base=base, lift=round(int(cur["fb"]) / base, 1)))
    out.sort(key=lambda x: (-(x["lb"] * 2 + x["fb"]), -x["lift"]))
    return out


def classify(row, prev, prev_row, max_fb):
    zt, dt, zbr = row["n_zt"], row["n_dt"], row["zb_rate"]
    mid, pmed = row["mid_chg"] or 0, row["prev_zt_med"]
    h = row["max_streak"]
    if dt > zt * 1.5 and mid < -2:
        return "冰点"
    if (prev in ("冰点", "退潮") and dt <= (prev_row["n_dt"] / 2) and zt > prev_row["n_zt"]
            and max_fb >= 10 and pmed is not None and pmed > 0):
        return "修复"
    if dt > 40 and zt < 60:
        return "退潮"
    if zt >= 80 and dt <= 10 and pmed is not None and pmed > 2:
        return "主升"
    if zbr > 55 and dt < 20 and h >= 3:
        return "分歧"
    # v0.2：高位坍塌（龙头全断）+ 低位批量首板 = 高低切，也归入分歧
    if (prev_row["max_streak"] - h >= 2) and prev_row["max_streak"] >= 5 and row["n_fb"] >= 50:
        return "分歧"
    return "混沌"


def signal(state, cand, row):
    top = cand[0]["theme"] if cand else None
    if state == "冰点":
        return "明日空仓观察。若跌停较今日腰斩 + 出现 ≥3 只首板的抗跌方向 → B3 试错 1 成（只做最先确认那只）。"
    if state == "退潮":
        return "明日空仓。禁止低切、禁止抄高位。"
    if state == "修复":
        t = f"【{top}】" if top else "领涨方向"
        return f"修复已启动（今日）。明日不追首板：等 {t} 核心回封做 B2，或等 2 板 ≥2 只再加。"
    if state == "主升":
        return "明日只做核心分歧回封（B2），不追高；回封加至 2–3 成。"
    if state == "分歧":
        t = f"【{top}】" if top else "核心"
        return f"明日看 {t} 回封 / 竞价：回封→B2 上车；不封→空仓。"
    return "明日只观察，不开新仓。"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--date")
    ap.add_argument("--tail", type=int, default=6)
    a = ap.parse_args()

    summary, rows = load()
    dates = [r["date"] for r in summary]
    target = a.date or dates[-1]
    if target not in dates:
        raise SystemExit(f"{target} 不在数据里（最新 {dates[-1]}）")

    # 顺序判定整段状态
    states = {}
    prev = None
    for i, r in enumerate(summary):
        th = themes_on(rows, r["date"])
        max_fb = th[0]["fb"] if th else 0
        st = classify(r, prev, summary[i - 1] if i else r, max_fb)
        states[r["date"]] = st
        prev = st

    i = dates.index(target)
    row = summary[i]
    prev_row = summary[i - 1] if i else None
    st = states[target]
    cand = [t for t in themes_on(rows, target) if t["fb"] >= 8 or t["lb"] >= 5]
    if st in ("修复", "冰点", "退潮", "混沌") or row["max_streak"] <= 3:
        cand.sort(key=lambda x: (-x["fb"], -x["lift"]))
    else:
        cand.sort(key=lambda x: (-x["lb"], -x["fb"]))
    cand = cand[:4]

    print("━" * 58)
    print(f"  {target}   状态：{st}   仓位上限：{CAP[st]}")
    print("━" * 58)
    print(f"  涨停 {row['n_zt']} / 跌停 {row['n_dt']} / 炸板率 {row['zb_rate']}% / 高度 {row['max_streak']} 板 / 首板 {row['n_fb']}")
    print(f"  成交 {row['amount_yi']:.0f} 亿 / 全市场中位 {row['mid_chg']}% / 昨涨停中位 {row['prev_zt_med']}% / 红盘 {row['prev_zt_red']}%")
    if prev_row:
        print(f"  较前一日：涨停 {prev_row['n_zt']}→{row['n_zt']}，跌停 {prev_row['n_dt']}→{row['n_dt']}，炸板率 {prev_row['zb_rate']}%→{row['zb_rate']}%")
    print("─" * 58)
    print("  候选题材（首板 / ≥2板 / lift）")
    if cand:
        for t in cand:
            print(f"    {t['theme']:<8s} {t['fb']:>3d} / {t['lb']:>3d} / x{t['lift']}")
    else:
        print("    （无：今日没有 ≥8 只首板的题材）")
    print("─" * 58)
    print("  信号：" + signal(st, cand, row))
    print("─" * 58)
    tail = summary[max(0, i - a.tail + 1): i + 1]
    print("  状态序列：" + "  ".join(f"{r['date'][5:]}={states[r['date']]}" for r in tail))
    print("━" * 58)


if __name__ == "__main__":
    main()
