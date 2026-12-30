#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""知识库 v2：两级归类（大类-小类）+ 多归类 + 剔除 ST，输出 MD。

输出：
  docs/kb/个股归类.md
  docs/kb/daily/YYYY-MM-DD.md
  docs/kb/stocks.csv
  docs/kb/review.html
"""
import os, math, subprocess
import pandas as pd

BASE = os.path.dirname(os.path.abspath(__file__))
CH = ["docker", "exec", "astock-clickhouse", "clickhouse-client", "-q"]
DATES = ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]

# 手工身份：code -> [大类-小类, ...]（可多个）
MANUAL = {
    "605488": ["机器人-数据采集"],
    "000678": ["机器人-减速器", "名字辈-羊"],
    "603278": ["机器人-减速器"],
    "603119": ["机器人-热管理"],
    "603626": ["机器人-结构件", "消费电子-苹果链"],
    "601689": ["机器人-整机"],
    "002472": ["机器人-减速器"],
    "002747": ["机器人-整机"],
    "003021": ["机器人-灵巧手"],
    "000700": ["机器人-结构件"],
    "000559": ["机器人-丝杠"],
    "002046": ["机器人-轴承"],
    "301413": ["机器人-传感器"],
    "300007": ["机器人-传感器"],
    "603667": ["机器人-丝杠"],
    "603662": ["机器人-传感器"],
    "300539": ["机器人-结构件"],
    "002611": ["机器人-整机"],
    "300124": ["机器人-电机"],
    "002050": ["机器人-执行器"],
    "002708": ["机器人-轴承", "名字辈-羊"],
    "002086": ["名字辈-羊", "消费-水产品"],
    "600261": ["名字辈-羊", "消费电子-照明"],
    "603703": ["名字辈-羊", "算力-通信"],
    "002172": ["名字辈-羊", "医药-医疗"],
    "002242": ["名字辈-羊", "消费电子-小家电"],
    "002724": ["名字辈-羊", "消费电子-照明"],
    "600327": ["名字辈-东", "独立-零售"],
    "603366": ["名字辈-东", "光伏-热泵"],
    "600189": ["名字辈-羊", "消费-食品"],
    "002696": ["名字辈-羊"],
    "600558": ["名字辈-羊"],
    "002249": ["名字辈-羊", "机器人-电机"],
    "001318": ["名字辈-羊"],
    "001317": ["名字辈-羊"],
    "002579": ["算力-PCB"],
    "002771": ["算力-液冷"],
    "603236": ["算力-端侧AI"],
    "002815": ["算力-PCB"],
    "600487": ["算力-CPO"],
    "300852": ["算力-PCB"],
    "601138": ["算力-服务器"],
    "002384": ["算力-PCB"],
    "600183": ["算力-PCB"],
    "603228": ["算力-PCB"],
    "002913": ["算力-PCB"],
    "002938": ["算力-PCB"],
    "603083": ["算力-CPO"],
    "600410": ["算力-算力租赁"],
    "002642": ["算力-软件"],
    "301316": ["算力-软件"],
    "603341": ["算力-端侧AI"],
    "002851": ["算力-电源"],
    "002655": ["消费电子-耳机"],
    "603893": ["半导体-芯片设计", "算力-端侧AI"],
    "000636": ["半导体-元器件"],
    "002685": ["半导体-光刻机"],
    "603324": ["半导体-光刻机"],
    "603078": ["半导体-光刻机"],
    "002584": ["半导体-光刻机"],
    "002077": ["半导体-芯片设计"],
    "600460": ["半导体-芯片设计"],
    "301313": ["AI应用-AIGC"],
    "603533": ["AI应用-IP"],
    "002343": ["AI应用-传媒"],
    "600715": ["AI应用-传媒"],
    "601599": ["AI应用-传媒"],
    "601595": ["AI应用-传媒"],
    "002131": ["AI应用-广告"],
    "301052": ["AI应用-IP"],
    "688787": ["AI应用-AIGC"],
    "002148": ["AI应用-传媒"],
    "300006": ["医药-创新药"],
    "603127": ["医药-CXO"],
    "002703": ["汽车链-汽零"],
    "603179": ["汽车链-汽零"],
    "301529": ["汽车链-汽零"],
    "002536": ["汽车链-汽零"],
    "300825": ["汽车链-汽车服务"],
    "000530": ["独立-冷链"],
    "688585": ["独立-重组"],
    "600103": ["独立-造纸"],
    "600722": ["独立-化工"],
    "000811": ["独立-冷链"],
    "300986": ["独立-建筑"],
    "600467": ["消费-水产品"],
    "002414": ["商业航天-军工"],
    "603960": ["机器人-其他", "汽车链-汽零"],
    "605018": ["机器人-其他", "汽车链-汽零"],
    "002164": ["机器人-减速器"],
    "002548": ["独立-农业"],
    "603131": ["商业航天-卫星"],
}

BLOCK_CLASS = {
    "人形机器": ("机器人", "其他"), "减速器": ("机器人", "减速器"),
    "智能机器": ("机器人", "其他"), "机器视觉": ("机器人", "传感器"),
    "PCB概念": ("算力", "PCB"), "CPO概念": ("算力", "CPO"),
    "数据中心": ("算力", "数据中心"), "东数西算": ("算力", "算力租赁"),
    "液冷服务": ("算力", "液冷"),
    "光刻机": ("半导体", "光刻机"), "存储芯片": ("半导体", "存储"),
    "芯片": ("半导体", "芯片设计"), "先进封装": ("半导体", "先进封装"),
    "低空经济": ("低空", "其他"), "飞行汽车": ("低空", "飞行汽车"),
    "无人机": ("低空", "无人机"),
    "商业航天": ("商业航天", "卫星"), "卫星导航": ("商业航天", "卫星"),
    "光伏": ("光伏", "组件"), "TOPCon": ("光伏", "电池片"), "HJT电池": ("光伏", "电池片"),
    "固态电池": ("锂电", "固态"), "锂电池": ("锂电", "材料"), "钠电池": ("锂电", "钠电"),
    "AIGC概念": ("AI应用", "AIGC"), "短剧游戏": ("AI应用", "短剧"),
    "IP经济": ("AI应用", "IP"), "AI智能体": ("AI应用", "AIGC"),
    "多模态AI": ("AI应用", "AIGC"),
    "消费电子": ("消费电子", "苹果链"), "AI眼镜": ("消费电子", "AI眼镜"),
    "无线耳机": ("消费电子", "耳机"),
    "汽车电子": ("汽车链", "汽零"), "无人驾驶": ("汽车链", "无人驾驶"),
    "新能源车": ("汽车链", "整车"),
    "新零售": ("消费", "新零售"), "免税": ("消费", "免税"),
    "预制菜": ("消费", "预制菜"), "水产品": ("消费", "水产品"),
}

INDUSTRY_CLASS = {
    "半导体": ("半导体", "其他"), "元器件": ("算力", "PCB"),
    "消费电子": ("消费电子", "苹果链"), "通信设备": ("算力", "CPO"),
    "软件服务": ("AI应用", "其他"), "云服务": ("算力", "算力租赁"),
    "影视院线": ("AI应用", "传媒"), "广告营销": ("AI应用", "广告"),
    "数字媒体": ("AI应用", "传媒"), "出版业": ("AI应用", "IP"),
    "汽车零部件": ("汽车链", "汽零"), "汽车服务": ("汽车链", "汽车服务"),
    "自动化设备": ("机器人", "整机"), "电机制造": ("机器人", "电机"),

    "化学制药": ("医药", "创新药"), "医疗服务": ("医药", "医疗"),
    "中药": ("医药", "中药"), "医药商业": ("医药", "商业"),
    "渔业": ("消费", "水产品"), "一般零售": ("消费", "新零售"),
    "食品": ("消费", "食品"), "文娱用品": ("消费", "文娱"),
    "造纸": ("独立", "造纸"),
    "化学制品": ("独立", "化工"), "塑料": ("独立", "材料"),
    "工业金属": ("独立", "材料"), "环境治理": ("独立", "环保"),
    "公路铁路": ("独立", "交通"), "燃气": ("独立", "公用"),
    "纺织制造": ("消费", "纺织"), "服装家纺": ("消费", "纺织"),
}

CARRIERS = ["机器人", "算力", "半导体", "低空", "商业航天", "光伏", "锂电",
            "AI应用", "消费电子", "汽车链", "名字辈", "医药", "消费", "独立"]

# 当前这一轮的启动日（用于「启动至今涨幅」）
CARRIER_START = {
    "机器人": "2026-10-16", "算力": "2026-11-18", "半导体": "2026-11-17",
    "名字辈": "2026-09-28", "低空": "2026-10-16", "商业航天": "2026-10-29",
    "AI应用": "2026-11-02", "光伏": "2026-11-04", "锂电": "2026-11-03",
    "消费电子": "2026-10-20", "汽车链": "2026-10-16", "医药": "2026-11-24",
    "独立": "2026-11-20", "消费": "2026-11-21",
}

# 手工核心：一只票在某个大类里是「绕不开」的核心
CORE = {
    "002242": "名字辈-羊核心",
    "603278": "机器人-减速器核心",
    "605488": "机器人-数据采集核心",
    "002579": "算力-PCB核心",
    "603324": "半导体-光刻机核心",
}


def q(sql):
    p = subprocess.run(CH + [sql], capture_output=True, text=True)
    if p.returncode:
        raise RuntimeError(p.stderr[:800])
    return p.stdout


def round2(x):
    return math.floor(x * 100 + 0.5) / 100


def lpct(code, name):
    st = "ST" in str(name).upper()
    if code.startswith("920") or code[:2] in ("83", "87", "88", "43") or code[0] in "48":
        return 0.30
    if code[:2] == "30" or code[:3] in ("688", "689"):
        return 0.20
    return 0.05 if st else 0.10


def load():
    sql = f"""
    SELECT k.code, k.trade_date, k.open, k.high, k.low, k.close, k.pre_close,
           k.volume, k.amount, s.name, s.industry, s.list_date
    FROM astock.kline_daily k
    LEFT JOIN astock.securities s ON s.code = k.code
    WHERE k.type = 'stock' AND k.trade_date BETWEEN '2026-09-01' AND '{DATES[-1]}'
      AND k.volume > 0
    FORMAT TSV
    """
    rows = [l.split("\t") for l in q(sql).strip().split("\n")]
    df = pd.DataFrame(rows, columns=["code", "date", "open", "high", "low", "close",
                                     "pre_close", "volume", "amount", "name", "industry", "list_date"])
    for c in ["open", "high", "low", "close", "pre_close", "volume", "amount"]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    df["code"] = df["code"].astype(str).str.zfill(6)
    df["name"] = df["name"].fillna("")
    df["industry"] = df["industry"].fillna("")
    bad = "指数|上证|深证|中证|国证|综指|成指|全指|Ａ股|B股|资源|180|50|300|500|800|1000"
    idx = {"基金指数", "上证国企", "有色金属", "800有色", "180资源", "新综指", "上证医药",
           "上证180", "深证成指", "创业板指", "科创50", "北证50", "中证500", "沪深300"}
    df = df[~df["name"].str.contains(bad, regex=True, na=False) & ~df["name"].isin(idx)]
    df = df[~df["name"].str.upper().str.contains("ST") & ~df["name"].str.contains("退")]
    df["list_date"] = pd.to_datetime(df["list_date"].astype(str), errors="coerce")
    df["date"] = pd.to_datetime(df["date"].astype(str))
    pct = [lpct(c, n) for c, n in zip(df["code"], df["name"])]
    df["lp"] = [round2(p * (1 + x)) for p, x in zip(df["pre_close"], pct)]
    df["dp"] = [round2(p * (1 - x)) for p, x in zip(df["pre_close"], pct)]
    df["chg"] = (df["close"] / df["pre_close"] - 1) * 100
    df["ok"] = [abs(c) <= p * 100 + 0.6 for c, p in zip(df["chg"], pct)]
    df["fresh"] = (df["date"] - df["list_date"]).dt.days.fillna(999) < 6
    df = df.drop_duplicates(["code", "date"]).copy()
    df = df[df["ok"] & ~df["fresh"]].copy()
    df["zt"] = df["close"] >= df["lp"] - 0.004
    df["zb"] = (df["high"] >= df["lp"] - 0.004) & (~df["zt"])
    df = df.sort_values(["code", "date"])
    st, s, prev = [], 0, None
    for c, z in zip(df["code"], df["zt"]):
        if c != prev:
            s, prev = 0, c
        s = s + 1 if z else 0
        st.append(s)
    df["streak"] = st
    df["date_s"] = df["date"].dt.strftime("%Y-%m-%d")
    close_map = {(r.code, r.date): r.close for r in df.itertuples()}
    dates = sorted(df["date"].unique())
    zt_dates = {code: sorted(g[g.zt]["date"].tolist()) for code, g in df.groupby("code")}
    sub = df[(df["zt"] | df["zb"]) & df["date_s"].isin(DATES)].sort_values(["date", "amount"], ascending=[True, False])
    return sub, close_map, dates, zt_dates


def blocks():
    rows = q("SELECT block_code, stock_code FROM astock.block_constituents FORMAT TSV").strip().split("\n")
    mem = pd.DataFrame([r.split("\t") for r in rows], columns=["block_code", "stock_code"])
    b = q("SELECT code, name, type FROM astock.blocks FORMAT TSV").strip().split("\n")
    bl = pd.DataFrame([r.split("\t") for r in b], columns=["block_code", "block_name", "block_type"])
    bl = bl[bl["block_type"] == "concept"]
    m = mem.merge(bl, on="block_code")
    return m.groupby("stock_code")["block_name"].apply(list).to_dict()


def classify(code, name, industry, bl):
    classes = []
    conf = "低"
    why = []
    if code in MANUAL:
        classes = list(MANUAL[code])
        conf = "高"
        why.append("手工")
    if not classes:
        ind = industry.split("-")[-1] if "-" in industry else industry
        ind_cls = INDUSTRY_CLASS.get(ind)
        if ind_cls:
            classes.append(f"{ind_cls[0]}-{ind_cls[1]}")
            why.append(f"行业{ind}")
            if conf == "低":
                conf = "中"
        votes = {}
        for b in bl.get(code, []):
            if b in BLOCK_CLASS:
                cls = BLOCK_CLASS[b]
                votes[cls] = votes.get(cls, 0) + 1
        robot_ind = ("汽车零部件", "通用设备", "专用设备", "自动化设备", "电机制造")
        for cls, n in sorted(votes.items(), key=lambda x: -x[1])[:2]:
            if n >= 2 and (not ind_cls or cls[0] != ind_cls[0]):
                if cls[0] == "机器人" and ind not in robot_ind:
                    continue
                classes.append(f"{cls[0]}-{cls[1]}")
                why.append(f"概念{cls[1]}")
    if not classes:
        ind = industry.split("-")[-1] if "-" in industry else industry
        if ind in INDUSTRY_CLASS:
            cls = INDUSTRY_CLASS[ind]
            classes.append(f"{cls[0]}-{cls[1]}")
            why.append(f"行业{ind}")
    if not classes:
        classes = ["独立-其他"]
        why.append("待确认")
    # 去重保序
    seen = set()
    classes = [c for c in classes if not (c in seen or seen.add(c))]
    return classes, conf, "/".join(why)[:60]


def role_for(df):
    out = []
    for (date, carrier), g in df.groupby(["date", "carrier"]):
        mx = int(g["streak"].max())
        for i, r in g.iterrows():
            s = int(r["streak"])
            if r["status"] == "炸板":
                out.append((i, "炸板"))
            elif mx >= 2 and s == mx:
                out.append((i, "身位"))
            elif s >= 2:
                out.append((i, "中位"))
            elif mx == 1:
                out.append((i, "先锋/首板"))
            else:
                out.append((i, "首板/跟风"))
    return df.index.map(pd.Series(dict(out)))


def main():
    df, close_map, dates, zt_dates = load()
    bl = blocks()
    rows = []
    for r in df.itertuples():
        classes, conf, why = classify(r.code, r.name, r.industry, bl)
        carrier = classes[0].rsplit("-", 1)[0]
        sub = classes[0].rsplit("-", 1)[1] if "-" in classes[0] else ""
        rows.append(dict(date=str(r.date.date()), code=r.code, name=r.name, industry=r.industry,
                         status="涨停" if r.zt else "炸板", streak=int(r.streak),
                         amount_yi=round(r.amount / 1e8, 1), classes=";".join(classes),
                         carrier=carrier, sub=sub, confidence=conf, reason=why, close=r.close))
    out = pd.DataFrame(rows)
    out["role"] = role_for(out)

    exp = []
    for r in out.itertuples():
        for cls in str(r.classes).split(";"):
            if "-" not in cls:
                continue
            carrier, sub = cls.rsplit("-", 1)
            exp.append(dict(date=r.date, code=r.code, name=r.name, industry=r.industry,
                            status=r.status, streak=r.streak, amount_yi=r.amount_yi,
                            classes=r.classes, carrier=carrier, sub=sub,
                            confidence=r.confidence, reason=r.reason, close=r.close))
    exp = pd.DataFrame(exp)

    def start_for(r):
        zts = zt_dates.get(r.code, [])
        cs = pd.Timestamp(CARRIER_START.get(r["carrier"], "2026-09-01"))
        after = [d for d in zts if d >= cs]
        if after:
            return after[0]
        return zts[0] if zts else pd.NaT

    def gain(r):
        if pd.isna(r["start"]):
            return None
        base = close_map.get((r.code, r["start"]))
        cur = close_map.get((r.code, pd.Timestamp(r.date)))
        if base and cur and base > 0:
            return round((cur / base - 1) * 100, 1)
        return None

    exp["start"] = pd.to_datetime(exp.apply(start_for, axis=1))
    exp["start_s"] = exp["start"].dt.strftime("%m-%d")
    exp["cum_gain"] = exp.apply(gain, axis=1)
    exp["role"] = role_for(exp)
    # 每个大类每天只设一个「龙头」：启动最早，若并列取区间涨幅最大
    for _, g in exp.groupby(["date", "carrier"]):
        first = g["start"].min()
        cand = g[g["start"] == first]
        if cand.empty:
            continue
        idx = cand["cum_gain"].idxmax() if cand["cum_gain"].notna().any() else cand.index[0]
        exp.loc[idx, "role"] = "龙头"

    def core_for(r):
        c = CORE.get(r.code)
        if not c:
            return ""
        return c if c.replace("核心", "") == f"{r['carrier']}-{r['sub']}" else ""

    exp["core"] = exp.apply(core_for, axis=1)
    exp.loc[(exp["core"] != "") & (exp["role"] != "龙头"), "role"] = "核心"
    exp.to_csv(os.path.join(BASE, "daily_all.csv"), index=False)

    cum_map = exp.groupby("code")["cum_gain"].max().to_dict()
    start_map = exp.groupby("code")["start"].min().to_dict()

    cards = []
    for code, g in out.groupby("code"):
        r = g.iloc[0]
        classes = sorted(set(";".join(g["classes"]).split(";")))
        cards.append(dict(code=code, name=r["name"], industry=r["industry"],
                          classes="；".join(classes), cum=cum_map.get(code),
                          start=start_map.get(code),
                          note="；".join(sorted(set(g["reason"])))))
    cards = pd.DataFrame(cards)
    lines = ["# 个股归类（大类-小类）", "",
             "> 一只票可以多个归类。归类来自「当天为什么涨」，不是概念标签。",
             "> 「启动」= 该股在对应载体里的第一次涨停日；「累计」= 从启动日收盘到 11-24。个股卡取该股所有归类中最早的启动/最大累计，逐日表按大类分别算。", ""]
    for c in CARRIERS:
        sub = cards[cards["classes"].str.contains(c + "-")]
        if sub.empty:
            continue
        lines.append(f"## {c}")
        lines.append("")
        lines.append("| 代码 | 名称 | 行业 | 归类 | 启动 | 累计 | 备注 |")
        lines.append("|---|---|---|---|---|---|---|")
        for r in sub.sort_values("name").itertuples():
            cum = "—" if pd.isna(r.cum) else f"{r.cum:+.1f}%"
            st = "—" if pd.isna(r.start) else pd.Timestamp(r.start).strftime("%m-%d")
            lines.append(f"| {r.code} | {r.name} | {r.industry} | {r.classes} | {st} | {cum} | {r.note} |")
        lines.append("")
    open(os.path.join(BASE, "个股归类.md"), "w").write("\n".join(lines))

    for d in DATES:
        x = exp[exp["date"] == d]
        y = out[out["date"] == d]
        lines = [f"# {d} 涨停 / 炸板归类", "",
                 f"> 涨停 {len(y[y.status=='涨停'])} · 炸板 {len(y[y.status=='炸板'])}；剔除 ST；一股多归类会出现在多个大类里。",
                 "> 「累计」= 从该股第一次涨停日到当天的涨幅。", ""]
        for c in CARRIERS:
            g = x[x["carrier"] == c]
            if g.empty:
                continue
            lines.append(f"## {c}（{len(g)}）")
            lines.append("")
            lines.append("| 名称 | 代码 | 小类 | 状态 | 板 | 启动 | 累计 | 角色 | 置信 |")
            lines.append("|---|---|---|---|---|---|---|---|---|")
            for r in g.sort_values(["streak", "amount_yi"], ascending=[False, False]).itertuples():
                board = "—" if r.status == "炸板" else r.streak
                cum = "—" if pd.isna(r.cum_gain) else f"{r.cum_gain:+.1f}%"
                st = "—" if pd.isna(r.start) else pd.Timestamp(r.start).strftime("%m-%d")
                lines.append(f"| {r.name} | {r.code} | {r.sub} | {r.status} | {board} | {st} | {cum} | {r.role} | {r.confidence} |")
            lines.append("")
        open(os.path.join(BASE, "daily", f"{d}.md"), "w").write("\n".join(lines))

    cards[["code", "name", "industry", "classes", "cum", "note"]].to_csv(os.path.join(BASE, "stocks.csv"), index=False)

    def table(x):
        x = x.sort_values(["streak", "amount_yi"], ascending=[False, False])
        h = ["<table><thead><tr><th>代码</th><th>名称</th><th>行业</th><th>状态</th><th>板</th><th>成交亿</th><th>小类</th><th>启动</th><th>累计</th><th>角色</th><th>置信</th></tr></thead><tbody>"]
        for r in x.itertuples():
            board = "—" if r.status == "炸板" else r.streak
            cum = "—" if pd.isna(r.cum_gain) else f"{r.cum_gain:+.1f}%"
            st = "—" if pd.isna(r.start) else pd.Timestamp(r.start).strftime("%m-%d")
            h.append(f"<tr><td>{r.code}</td><td><b>{r.name}</b></td><td>{r.industry}</td><td>{r.status}</td>"
                     f"<td>{board}</td><td>{r.amount_yi}</td><td>{r.sub}</td><td>{st}</td><td>{cum}</td><td>{r.role}</td><td>{r.confidence}</td></tr>")
        h.append("</tbody></table>")
        return "".join(h)

    parts = ["""<!doctype html><meta charset="utf-8"><title>知识库 · 两级归类</title>
<style>body{font-family:-apple-system,"PingFang SC",sans-serif;background:#f6f4ee;color:#1b1a16;margin:0;padding:32px}
h1{font-size:28px;margin:0 0 6px}h2{margin-top:40px;border-bottom:2px solid #1b1a16;padding-bottom:6px}
h3{margin:26px 0 8px;font-size:16px;color:#8a2f24}table{border-collapse:collapse;width:100%;font-size:12.5px;margin-bottom:18px}
th{text-align:left;font-size:11px;color:#6f6a5c;border-bottom:1px solid #1b1a16;padding:6px 8px}
td{border-bottom:1px solid #ddd6c6;padding:6px 8px}tr:hover{background:#efe9da}
.meta{color:#6f6a5c;font-size:13px}.pill{display:inline-block;border:1px solid #cfc7b4;border-radius:2px;padding:1px 6px;font-size:11px;color:#6f6a5c}
</style>"""]
    parts.append("<h1>知识库 · 两级归类（大类-小类）</h1>")
    parts.append("<p class='meta'>11-20 / 11-23 / 11-24；剔除 ST；一只票可多个归类；「累计」= 从个股第一次涨停日到当天。</p>")
    for d in DATES:
        x = exp[exp["date"] == d]
        y = out[out["date"] == d]
        parts.append(f"<h2>{d} <span class='pill'>涨停 {len(y[y.status=='涨停'])} · 炸板 {len(y[y.status=='炸板'])}</span></h2>")
        for c in CARRIERS:
            g = x[x["carrier"] == c]
            if g.empty:
                continue
            parts.append(f"<h3>{c} <span class='pill'>{len(g)}</span></h3>")
            parts.append(table(g))
    parts.append("</body>")
    open(os.path.join(BASE, "review.html"), "w").write("\n".join(parts))
    print("done", len(out), "cards", len(cards))


if __name__ == "__main__":
    main()
