"""Generate human-readable checks from source numbers, not model prose."""


def five(row, previous):
    f = row["packet"]["facts"]
    answer = row["answer"]
    edges = [
        (o["yesterday_first"], k)
        for k, o in f.items()
        if o.get("yesterday_first") is not None
    ]
    lines = []
    for title, sign in [("奖励", 1), ("惩罚", -1)]:
        subset = sorted(edges, reverse=sign > 0)
        if subset and subset[0][0] * sign > 0:
            val, k = subset[0]
            text = f"{k} 昨日首板组今日涨幅中位 {val:+.2f}%"
        else:
            text = "候选内没有对应方向的昨日首板反馈"
        lines.append(f"- {title}观察 · {text}")
    main = answer["main"]
    lines.append(
        "- 主线假设 · "
        + (f"{main}，相对市场 {f[main]['edge']:+.2f} 个百分点" if main else "未定")
    )
    if previous:
        before = previous["packet"]["facts"]
        common = (set(f) & set(before)) - {"M"}
        if common:
            key = max(
                sorted(common), key=lambda k: abs(f[k]["edge"] - before[k]["edge"])
            )
            lines.append(
                f"- 变化 · 共有候选中 {key} 的相对强度变动最大，从 {before[key]['edge']:+.2f} 到 {f[key]['edge']:+.2f} 个百分点"
            )
        else:
            lines.append("- 变化 · 缺少连续可比组")
    else:
        lines.append("- 变化 · 回放首日")
    lines.append(
        f"- 是否重选 · {answer['choice']}。次日相对市场走强候选 {'、'.join(answer['picks']) or '空'}"
    )
    lines += [
        "",
        "替代解释与缺口：" + answer["alternative"].rstrip("。") + "；" + answer["gap"],
    ]
    if row["event"]:
        e = row["event"]
        lines += [
            "",
            f"事件 {e['id']} · {e['status']}，候选 {'、'.join(e['targets']) or '空'}",
        ]
    for v in row["verdicts"]:
        if v["selected"]:
            gap = "" if v["edge"] is None else f"，超额 {v['edge']:+.2f} 个百分点"
            lines += ["", f"昨日 {v['theme']} · {v['kind']} · {v['label']}{gap}"]
    return lines
