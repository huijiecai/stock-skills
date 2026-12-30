#!/usr/bin/env python3
"""从本地 astock ClickHouse 重建 2026-10-08 ~ 2026-11-17 的涨停/连板/题材扩散时间线。

数据：astock.kline_daily（type='stock'）+ securities + blocks/block_constituents
输出：docs/timeline/data/*.csv, summary.json
"""
import subprocess, json, math
from collections import defaultdict, Counter
import pandas as pd

CH = ["docker", "exec", "astock-clickhouse", "clickhouse-client", "-q"]
START, END = "2026-10-08", "2026-12-11"

INDEX_NAMES = {"基金指数", "上证国企", "有色金属", "800有色", "180资源", "新综指", "上证医药",
               "上证180", "深证成指", "创业板指", "科创50", "北证50", "中证500", "沪深300"}
BAD_NAME = "指数|上证|深证|中证|国证|综指|成指|全指|Ａ股|B股"


def ch(sql):
    p = subprocess.run(CH + [sql], capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(p.stderr[:2000])
    return p.stdout


def load_kline():
    sql = f"""
    SELECT k.code, k.trade_date, k.open, k.high, k.low, k.close, k.pre_close,
           k.volume, k.amount, k.turnover, k.change_pct, s.name, s.list_date, s.industry
    FROM astock.kline_daily AS k
    LEFT JOIN astock.securities AS s ON s.code = k.code
    WHERE k.type = 'stock' AND k.trade_date BETWEEN '{START}' AND '{END}' AND k.volume > 0
    FORMAT TSV
    """
    rows = [l.split("\t") for l in ch(sql).strip().split("\n")]
    df = pd.DataFrame(rows, columns=["code", "date", "open", "high", "low", "close", "pre_close",
                                     "volume", "amount", "turnover", "chg", "name", "list_date",
                                     "industry"])
    for c in ["open", "high", "low", "close", "pre_close", "volume", "amount", "turnover", "chg"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["name"] = df["name"].fillna("")
    df = df.drop_duplicates(["code", "date"])
    df = df[~df["name"].str.contains(BAD_NAME, regex=True, na=False)]
    df = df[~df["name"].isin(INDEX_NAMES)]
    df["date"] = pd.to_datetime(df["date"].astype(str))
    df["list_date"] = pd.to_datetime(df["list_date"].astype(str), errors="coerce")
    df["age"] = (df["date"] - df["list_date"]).dt.days
    # 最后一天日线未同步完成 → 用分钟线合成
    last = pd.Timestamp(END)
    n_last = df[df["date"] == last]["code"].nunique()
    if n_last < 3000:
        df = df[df["date"] != last]
        add = derive_daily_from_minute(END, df)
        df = pd.concat([df, add], ignore_index=True)
        print(f"[warn] {END} 日线仅 {n_last} 只，已用分钟线合成 {len(add)} 只", file=__import__("sys").stderr)
    return df


def load_blocks():
    b = ch("SELECT code, name, type FROM astock.blocks FORMAT TSV").strip().split("\n")
    blocks = pd.DataFrame([l.split("\t") for l in b], columns=["block_code", "block_name", "block_type"])
    m = ch("SELECT block_code, stock_code FROM astock.block_constituents FORMAT TSV").strip().split("\n")
    mem = pd.DataFrame([l.split("\t") for l in m], columns=["block_code", "code"]).drop_duplicates()
    blocks = blocks[blocks["block_type"] == "concept"]
    return blocks.merge(mem, on="block_code").drop_duplicates(["block_name", "code"])


NOISE = ("含H股|含B股|融资融券|深股通|沪股通|标普|MSCI|富时|转融券|通达信88|ST板块|预盈预增|"
         "预亏预减|破净|高送转|次新股|注册制|创业板综|央视50|基金重仓|QFII|社保|券商重仓|"
         "信托重仓|保险重仓|参股|近期强势|近期弱势|近期新低|近期新高|昨日涨停|昨日振荡|"
         "昨日较弱|最近情绪|微小盘|微盘|小盘非融|低价股|百元股|高价股|非周期|高分红|高股息|"
         "连续亏损|扭亏|业绩预|举牌|股权转让|重组|定增|回购|增持|员工持股|解禁|送转|壳资源|"
         "含可转债|同花顺|东方财富|百度|阿里|腾讯|华为|小米|苹果|特斯拉|深圳国资|上海国资|"
         "小盘国企|中盘|大盘|久不分红|高负债|低安全分|亏损股|微利股|高市盈率|高市净率|"
         "破发行价|破增发价|拟减持|股东减持|控制变更|主营变更|要约收购|摘帽|商誉|专项贷款|"
         "昨日较强|昨日弱势|昨曾|昨高换手|最近多板|最近异动|活跃股|不活跃|户数|业绩|预增|"
         "高送转|股权激励|科创板|沪企改革|粤港自贸|雄安|一带一路|乡村振兴|新零售|智能家居|"
         "创投概念|融资|大宗|龙虎榜|机构|游资|北向|陆股通|央企|国企改革")



def derive_daily_from_minute(date_str, df):
    """日线尚未同步完成时，用 1 分钟线合成当日日线（open/high/low/close/amount）。"""
    sql = f"""
    SELECT code, argMin(open, dt), max(high), min(low), argMax(close, dt), sum(amount), sum(volume)
    FROM astock.kline_minute
    WHERE freq = '1m' AND type = 'stock' AND dt >= '{date_str} 00:00:00' AND dt < toDate('{date_str}') + 1
    GROUP BY code
    FORMAT TSV
    """
    rows = [l.split("\t") for l in ch(sql).strip().split("\n") if l]
    m = pd.DataFrame(rows, columns=["code", "open", "high", "low", "close", "amount", "volume"])
    for c in ["open", "high", "low", "close", "amount", "volume"]:
        m[c] = pd.to_numeric(m[c], errors="coerce")
    prev = df[df["date"] < pd.Timestamp(date_str)].sort_values("date").groupby("code").tail(1)
    prev = prev.set_index("code")["close"]
    m["pre_close"] = m["code"].map(prev)
    meta = df.drop_duplicates("code").set_index("code")[["name", "list_date", "industry"]]
    m = m.join(meta, on="code")
    m["date"] = pd.Timestamp(date_str)
    m["turnover"] = 0.0
    m["chg"] = (m["close"] / m["pre_close"] - 1) * 100
    return m.dropna(subset=["pre_close"])


def round2(x):
    return math.floor(x * 100 + 0.5) / 100


def limit_pct(code, name):
    is_st = "ST" in name.upper()
    if code.startswith("920") or code[:2] in ("83", "87", "88", "43") or code[0] in "48":
        return 0.30
    if code[:2] == "30" or code[:3] in ("688", "689"):
        return 0.20
    return 0.05 if is_st else 0.10


def main():
    df = load_kline()
    df["pct"] = [limit_pct(c, n) for c, n in zip(df["code"], df["name"])]
    df["lp"] = [round2(p * (1 + q)) for p, q in zip(df["pre_close"], df["pct"])]
    df["dp"] = [round2(p * (1 - q)) for p, q in zip(df["pre_close"], df["pct"])]
    # 数据一致性：涨跌幅不能超过板幅（否则是除权/坏数据）
    df["ok"] = df["chg"].abs() <= df["pct"] * 100 + 0.6
    df["fresh"] = df["age"].fillna(999) < 6
    df["zt"] = df["ok"] & (~df["fresh"]) & (df["close"] >= df["lp"] - 0.004)
    df["dt"] = df["ok"] & (~df["fresh"]) & (df["close"] <= df["dp"] + 0.004)
    df["zb"] = df["ok"] & (~df["fresh"]) & (df["high"] >= df["lp"] - 0.004) & (df["close"] < df["lp"] - 0.004)
    df = df[df["ok"]]

    df = df.sort_values(["code", "date"])
    st = []
    for code, g in df.groupby("code", sort=False):
        s = 0
        for z in g["zt"]:
            s = s + 1 if z else 0
            st.append(s)
    df = df.sort_values(["code", "date"]).copy()
    df["streak"] = st
    df = df.sort_values(["date", "code"]).reset_index(drop=True)

    days = sorted(df["date"].unique())
    prev = {d: set(df[(df["date"] == d) & df["zt"]]["code"]) for d in days}

    blocks = load_blocks()
    blocks = blocks[~blocks["block_name"].str.contains(NOISE, regex=True, na=False)]
    code2blocks = defaultdict(list)
    for r in blocks.itertuples():
        code2blocks[r.code].append(r.block_name)
    block_members = blocks.groupby("block_name")["code"].apply(set).to_dict()

    # 每个概念块在窗口内的"自然首板数"基线（中位数），用于算扩散 lift
    fb_by_day = {d: set(df[(df["date"] == d) & df["zt"] & (df["streak"] == 1)]["code"]) for d in days}
    block_series = {}
    for bn, members in block_members.items():
        block_series[bn] = [len(fb_by_day[d] & members) for d in days]

    summary = []
    for i, d in enumerate(days):
        day = df[df["date"] == d]
        zt, dt_, zb_ = day[day["zt"]], day[day["dt"]], day[day["zb"]]
        pz = prev[days[i - 1]] if i > 0 else set()
        prev_rows = day[day["code"].isin(pz)]
        fb = zt[zt["streak"] == 1]
        lb = zt[zt["streak"] >= 2]

        themes = []
        for bn, members in block_members.items():
            hit = fb[fb["code"].isin(members)]
            if len(hit) >= 4:
                base = sorted(block_series[bn])[len(days) // 2]
                themes.append((bn, len(hit), round(len(hit) / max(1, base), 1),
                               float(round(hit["amount"].sum() / 1e8, 0)),
                               [r.name for r in hit.itertuples()][:6]))
        themes.sort(key=lambda x: (-x[1], -x[2]))

        summary.append(dict(
            date=str(d.date()),
            n_zt=len(zt), n_dt=len(dt_), n_zb=len(zb_),
            zb_rate=round(100 * len(zb_) / max(1, len(zt) + len(zb_)), 1),
            max_streak=int(lb["streak"].max()) if len(lb) else 0,
            n_lb=len(lb), n_fb=len(fb),
            amount_yi=round(day["amount"].sum() / 1e8, 0),
            mid_chg=round(day["chg"].median(), 2),
            prev_zt_mean=round(prev_rows["chg"].mean(), 2) if len(prev_rows) else None,
            prev_zt_med=round(prev_rows["chg"].median(), 2) if len(prev_rows) else None,
            prev_zt_red=round(100 * (prev_rows["chg"] > 0).mean(), 0) if len(prev_rows) else None,
            ladder={k: sorted(n for n, s in zip(lb["name"], lb["streak"]) if s == k)
                    for k in range(2, int(lb["streak"].max()) + 1)} if len(lb) else {},
            first_boards=[(r.name, r.code, round(r.amount / 1e8, 1)) for r in fb.itertuples()],
            themes=themes[:6],
        ))

    with open("docs/timeline/data/summary.json", "w") as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)

    # 点名个股状态矩阵
    WATCH = ["新华传媒", "新华文轩", "东安动力", "大业股份", "福莱新材", "海洋王", "东方海洋",
             "光洋股份", "阳光乳业", "大西洋", "大洋电机", "襄阳轴承", "上海沪工", "澳洋健康",
             "阳光照明", "盛洋科技", "闽发铝业", "日出东方", "文投控股", "北纬科技", "凯撒文化",
             "金逸影视", "九阳股份", "华东重机", "赛福天", "多伦科技", "锋龙股份", "大东方",
             "浙文影业", "天普股份", "金辰股份", "通化金马", "东百集团"]
    rows = []
    for n in WATCH:
        sub = df[df["name"] == n]
        rec = {"name": n, "code": sub["code"].iloc[0] if len(sub) else ""}
        for d in days:
            r = sub[sub["date"] == d]
            if not len(r):
                rec[str(d.date())] = "—"
                continue
            r = r.iloc[0]
            if r["zt"]:
                rec[str(d.date())] = f"{r['streak']}板" if r["streak"] > 1 else "首"
            elif r["dt"]:
                rec[str(d.date())] = "跌停"
            elif r["zb"]:
                rec[str(d.date())] = "炸"
            else:
                rec[str(d.date())] = f"{r['chg']:+.1f}"
        rows.append(rec)
    pd.DataFrame(rows).to_csv("docs/timeline/data/watch_matrix.csv", index=False)

    det = df[df["zt"] | df["dt"]][["date", "code", "name", "close", "chg", "amount", "streak",
                                    "zt", "dt"]].copy()
    det["date"] = det["date"].dt.strftime("%Y-%m-%d")
    det["amount_yi"] = (det["amount"] / 1e8).round(2)
    det.to_csv("docs/timeline/data/marks.csv", index=False)


    # 题材×日期矩阵（供看板热力用）
    CORE = ["低空经济", "飞行汽车", "人形机器", "智能机器", "减速器", "商业航天", "卫星导航",
            "光伏", "光刻机", "存储芯片", "芯片", "短剧游戏", "AIGC概念", "IP经济", "固态电池",
            "锂电池", "储能", "CPO概念", "黄金概念", "东数西算", "算力租赁", "数据中心", "云计算"]
    # 自动发现：①最后一日新冒头（首板≥8 且 lift≥3）②窗口内爆发过（单日≥10）
    last = days[-1]
    recent, ranked = [], []
    for bn, members in block_members.items():
        series = block_series[bn]
        med = max(1, sorted(series)[len(series) // 2])
        last_cnt = len(fb_by_day[last] & members)
        if last_cnt >= 8 and last_cnt / med >= 3:
            recent.append((last_cnt * last_cnt / med, bn))
        mx = max(series)
        if mx >= 10:
            ranked.append((mx, bn))
    recent.sort(reverse=True)
    ranked.sort(reverse=True)
    extra = [bn for _, bn in recent][:12] + [bn for _, bn in ranked][:8]
    THEMES = CORE + [bn for bn in dict.fromkeys(extra) if bn not in CORE]

    trows = []
    for t in THEMES:
        members = set(blocks[blocks.block_name == t]["code"])
        for d in days:
            sub = df[(df.date == d) & (df.code.isin(members))]
            z = sub[sub.zt]
            trows.append(dict(theme=t, date=str(d.date()), zt=len(z),
                              fb=int((z.streak == 1).sum()), lb2=int((z.streak >= 2).sum())))
    pd.DataFrame(trows).to_csv("docs/timeline/data/theme_matrix.csv", index=False)

    for s in summary:
        print(f"\n=== {s['date']} 涨{s['n_zt']} 跌{s['n_dt']} 炸{s['n_zb']}({s['zb_rate']}%) "
              f"高{s['max_streak']}板 首板{s['n_fb']} 量{s['amount_yi']:.0f}亿 中位{s['mid_chg']}% "
              f"昨涨停均{s['prev_zt_mean']}/中{s['prev_zt_med']}/红{s['prev_zt_red']}%")
        for k, v in s["ladder"].items():
            print(f"  {k}: {', '.join(v)}")
        print("  题材爆发: " + "; ".join(f"{n}={c}(x{l})" for n, c, l, a, e in s["themes"][:5]))


if __name__ == "__main__":
    main()
