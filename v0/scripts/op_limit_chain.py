#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""op_limit_chain — 涨停全链路复盘（竞价 → 上板 → 炸板 → 回封 → 收盘 → 明日锚点）

对指定交易日所有触过涨停价的个股（收盘封住 + 炸板）重建分钟级链路：
竞价缺口、首封时间、开板次数、回封结构、收盘形态，逐股给出形态分类与解读，
聚合成当日叙事链、方向合力、情绪定位与明日观察锚点，输出单文件 HTML。

数据全部经 astock 获取（唯一行情数据入口）：
  - astock query limit <date> [--side fried] --json   涨停/炸板清单（含连板数、概念标签）
  - astock query market <date> --json                 市场全景
  - astock query kline <code> --json --adjust none    单股日K（竞价缺口、换手）
  - astock fetch minute <code> --date <date> --all    单股分钟分时（TDX 直连）

用法（从项目根目录运行）:
  python3 skills/trading-system/scripts/op_limit_chain.py                # 最近交易日
  python3 skills/trading-system/scripts/op_limit_chain.py 20261013      # 指定日期
  python3 skills/trading-system/scripts/op_limit_chain.py 20261013 --open   # 生成后打开浏览器
  python3 skills/trading-system/scripts/op_limit_chain.py --refresh     # 忽略分钟缓存重拉

输出:
  skills/trading-system/reports/limitchain/<date>.html

精度说明:
  - 封板/开板判定基于分钟收盘价 == 涨停价：分钟内瞬间触板后回落可能漏计（在个股卡片上
    标注"瞬时触板"）；收盘状态与连板数 100% 精确（来自日K派生）。
  - 概念标签只是归因线索（核心框架 §4.4），HTML 中的方向聚类是候选方向，不是归因结论。
"""

import argparse
import html as html_mod
import json
import subprocess
import sys
import time
from collections import defaultdict
from datetime import date as date_cls, timedelta
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parents[1]
ASTOCK = str(PROJECT_ROOT / "astock" / "astock")
REPORT_DIR = SCRIPT_DIR.parent / "reports" / "limitchain"
CACHE_DIR = REPORT_DIR / ".cache"

MINUTES_PER_DAY = 240


# ----------------------------------------------------------------------------
# 基础设施
# ----------------------------------------------------------------------------

def run_astock(args, as_json=False):
    """运行 astock 命令，返回 stdout 文本；失败抛异常。"""
    cmd = [ASTOCK] + args
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"astock 超时: {' '.join(args)}")
    if r.returncode != 0:
        raise RuntimeError(f"astock 失败({r.returncode}): {' '.join(args)}\n{r.stderr.strip()[:300]}")
    out = r.stdout.strip()
    if as_json:
        if not out:
            return []
        return json.loads(out)
    return out


def e(text):
    return html_mod.escape(str(text))


def fmt_amount(v):
    if v is None:
        return "-"
    if v >= 1e12:
        return f"{v/1e12:.2f}万亿"
    if v >= 1e8:
        return f"{v/1e8:.1f}亿"
    if v >= 1e4:
        return f"{v/1e4:.0f}万"
    return f"{v:.0f}"


def fmt_pct(v, sign=True):
    if v is None:
        return "-"
    return f"{v:+.1f}%" if sign else f"{v:.1f}%"


def round_price(p):
    """交易所规则：四舍五入到分。"""
    return int(p * 100 + 0.5) / 100


# ----------------------------------------------------------------------------
# 数据加载
# ----------------------------------------------------------------------------

def resolve_date(arg_date):
    if arg_date:
        return arg_date
    m = run_astock(["query", "market", "--json"], as_json=True)
    return m["date"].replace("-", "")


def iso(d):
    return f"{d[:4]}-{d[4:6]}-{d[6:]}" if len(d) == 8 else d


def compact(d):
    return d.replace("-", "") if "-" in d else d


def load_recent_trading_days(d, max_days=6, lookback=15):
    """从 d 往前找最近 max_days 个交易日（含 d），返回日期列表（升序）与各自 market JSON。"""
    days = []
    cur = date_cls(int(d[:4]), int(d[4:6]), int(d[6:]))
    for _ in range(lookback):
        ds = cur.strftime("%Y%m%d")
        try:
            m = run_astock(["query", "market", ds, "--json"], as_json=True)
        except RuntimeError:
            m = None
        if m and m.get("up_count", 0) + m.get("down_count", 0) > 0:
            days.append((ds, m))
            if len(days) >= max_days:
                break
        cur -= timedelta(days=1)
    days.reverse()
    return days


def load_limit_lists(d):
    sealed = run_astock(["query", "limit", d, "--json"], as_json=True)
    fried = run_astock(["query", "limit", d, "--side", "fried", "--json"], as_json=True)
    return sealed, fried


def load_prev_sealed(d, recent_days):
    """前一交易日的涨停清单（用于晋级率、高度对比）。recent_days 已含交易日序列。"""
    compacts = [compact(ds) for ds, _ in recent_days]
    if d not in compacts or compacts.index(d) == 0:
        # 从 recent_days 之外再找一天
        for ds, m in reversed(recent_days):
            if compact(ds) < d:
                return run_astock(["query", "limit", ds, "--json"], as_json=True), compact(ds)
        return [], None
    prev = compacts[compacts.index(d) - 1]
    return run_astock(["query", "limit", prev, "--json"], as_json=True), prev


def load_daily_kline(code, d):
    """单股日 K（不复权），返回目标日行与数据是否完整。"""
    rows = run_astock(["query", "kline", code, "--limit", "5", "--adjust", "none",
                       "--no-sync", "--json"], as_json=True)
    if not isinstance(rows, list):
        return None
    for r in rows:
        if compact(r.get("trade_date", "")) == d:
            return r
    return None


def load_minutes(code, d, use_cache=True, refresh=False):
    """单股分钟分时，返回 [(time_str, price, vol)]；带本地缓存。"""
    cache_file = CACHE_DIR / d / f"{code}.json"
    if use_cache and not refresh and cache_file.exists():
        try:
            return json.loads(cache_file.read_text())
        except (json.JSONDecodeError, OSError):
            pass
    out = run_astock(["fetch", "minute", code, "--date", iso(d), "--all", "--format", "csv"])
    rows = []
    for i, line in enumerate(out.splitlines()):
        if i == 0 or not line.strip():
            continue
        parts = line.split(",")
        if len(parts) < 7:
            continue
        try:
            rows.append([parts[4], float(parts[5]), int(float(parts[6]))])
        except ValueError:
            continue
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(rows, ensure_ascii=False))
    return rows


# ----------------------------------------------------------------------------
# 个股链路分析与形态分类
# ----------------------------------------------------------------------------

def minute_index(tstr):
    """'09:31'->0 ... '15:00'->239"""
    hh, mm = int(tstr[:2]), int(tstr[3:5])
    if hh < 12:
        return (hh - 9) * 60 + (mm - 31)
    return 120 + (hh - 13) * 60 + mm


def idx_time(idx):
    if idx < 120:
        m = 31 + idx
        return f"{9 + m//60:02d}:{m%60:02d}"
    m = idx - 120
    return f"{13 + m//60:02d}:{m%60:02d}"


def analyze_stock(s, daily, minutes, sealed_final):
    """s: limit JSON 条目；daily: 日K行；minutes: 分钟序列；sealed_final: 是否收盘封住。"""
    code = s["code"]
    limit_price = s["limit_price"]
    pct_limit = s.get("pct_limit") or 0.10
    out = {
        "code": code, "name": s["name"], "board": s["board"],
        "concepts": s.get("concepts") or [], "industry": s.get("industry") or "",
        "sector": s.get("sector") or "",
        "consec": s.get("consecutive_days") or 0,
        "sealed_final": sealed_final,
        "change_pct": s.get("change_pct"), "close": s.get("close"),
        "limit_price": limit_price, "pct_limit": pct_limit,
        "amount": s.get("amount"),
        "open_gap": None, "turnover": None, "low": None,
        "first_seal": None, "first_seal_idx": None,
        "breaks": 0, "first_break": None, "last_break": None,
        "seal_span_pct": 0.0, "m1_vol_pct": None,
        "ever_sealed": False, "minute_missing": False,
        "max_run_pct": None,
    }
    if daily:
        pc = daily.get("pre_close") or 0
        if pc > 0:
            out["open_gap"] = (daily["open"] / pc - 1) * 100
        out["turnover"] = daily.get("turnover")
        out["low"] = daily.get("low")

    if not minutes:
        out["minute_missing"] = True
        return out

    flags = [abs(p - limit_price) <= 0.005 for _, p, _ in minutes]
    total_vol = sum(v for _, _, v in minutes) or 1
    out["m1_vol_pct"] = minutes[0][2] / total_vol * 100 if minutes else None

    # 封住区间统计
    sealed_count = sum(flags)
    out["seal_span_pct"] = sealed_count / len(flags) * 100 if flags else 0
    # 最大连续回撤前的最高涨幅（分钟级最高价相对昨收——用日线 high 替代更准，略）
    out["ever_sealed"] = any(flags)
    for i, f in enumerate(flags):
        if f:
            out["first_seal_idx"] = i
            out["first_seal"] = minutes[i][0]
            break
    prev_flag = False
    for i, f in enumerate(flags):
        if prev_flag and not f:
            out["breaks"] += 1
            if out["first_break"] is None:
                out["first_break"] = minutes[i][0]
            out["last_break"] = minutes[i][0]
        prev_flag = f
    # 盘中最大涨幅（近似，相对昨收）
    pc = (daily or {}).get("pre_close") or 0
    if pc > 0:
        out["max_run_pct"] = (max(p for _, p, _ in minutes) / pc - 1) * 100
    return out


def classify(a):
    """形态分类：返回 (pattern_key, label, badge_class, 解读, 强度分0-100)。"""
    consec = a["consec"] + (0 if a["sealed_final"] else 1)  # 炸板按"当日冲第N板"计
    tier = "high" if consec >= 4 else ("mid" if consec >= 2 else "first")

    if a["minute_missing"]:
        return ("nodata", "分钟缺失", "b-grey", "分钟数据缺失，仅日线判定触板；形态未知。", 0)

    if not a["sealed_final"]:
        # ---- 炸板族 ----
        if not a["ever_sealed"]:
            return ("touch", "触板未封", "b-amber",
                    f"盘中最高触及涨停即被打回，收 {fmt_pct(a['change_pct'])}。进攻资金存在但共识不足，"
                    "属于分歧最大的形态：次日若竞价强势高开可直接转一致，低开则确认回落。", 25)
        fb = a["first_break"] or "15:00"
        hh = int(fb[:2])
        when = "早盘" if hh < 10 else ("午前" if hh < 12 else ("午后" if hh < 14 else "尾盘"))
        base = {
            "high": "高位板开板未回封——承接失败的信号，资金在兑现。这是退潮传导的候选起点："
                    "明日若不能快速反包，确认该位置资金撤离；反包则分歧转一致，空间重开。",
            "mid": "中位板开板未回封——接力资金被套，明日按低开预期对待；若竞价放量高开抢筹，"
                   "则当日分歧被证明是洗盘。",
            "first": "首板开板未回封——当日进攻失败，次日常态低预期；除非有明确消息催化。",
        }[tier]
        if a["breaks"] >= 2:
            base += " 盘中多次反复（回封后再炸），分歧极其剧烈，短线谨慎。"
        return ("fried_" + when, f"{when}炸板未回", "b-red", base, 20)

    # ---- 收盘封住族 ----
    if a["low"] is not None and a["limit_price"] is not None and a["low"] >= a["limit_price"] - 0.005:
        return ("yizi", "一字板", "b-gold",
                "全天一字未开：隔夜一致性投票的结果，筹码锁死。注意——买不到的板生产的是辨识度，"
                "其价值在首次开板换手那天才兑现；连续一字后首次开板的承接质量是关键观察点。", 95)

    fs = a["first_seal_idx"]
    if fs is None:
        return ("nodata", "瞬时触板", "b-grey",
                "日线触板但分钟收盘未封过（分钟内瞬时触板）——极弱形态，按冲高回落对待。", 15)

    n_breaks = a["breaks"]
    if fs >= 210:
        return ("weipan", "尾盘板", "b-purple",
                "14:00 后才首封：尾盘定性偷袭，走的是当日尾声情绪，隔夜不确定性最高，"
                "次日溢价通常偏弱；若次日竞价超预期强，反而说明有备而来。", 45)
    if n_breaks == 0:
        if fs <= 1:
            return ("miao", "秒板", "b-gold",
                    "开盘即封且全天未开：抢筹式一致加速。秒板次日溢价大概率，但连续秒板后"
                    "的首次开板日是分歧检验点，届时看回封速度。", 90)
        if fs <= 15:
            return ("yibo", "早盘一波板", "b-red",
                    "开盘一刻钟内一波封死未开：主力资金当日目标明确，属于强确定形态。", 80)
        return ("zhongpan", "盘中一波板", "b-red",
                "盘中一波封死未开：走势从容，未经历大分歧。", 70)
    if n_breaks <= 2:
        return ("huanshou", "换手回封板", "b-green",
                "经历开板分歧后重新封住：空头被释放、筹码完成交换、承接被验证——"
                "打板体系里质量最好的板型，次日的溢价与空间都建立在这次换手上。", 75)
    return ("lanban", "烂板回封", "b-amber",
            "反复开板（≥3次）后尾盘仍封住：多空拉锯极剧烈、筹码大换手。次日波动放大，"
            "竞价定方向：高开则分歧转一致，平开以下则分歧延续。", 55)


PATTERN_ORDER = ["yizi", "miao", "yibo", "zhongpan", "huanshou", "lanban",
                 "weipan", "fried_早盘", "fried_午前", "fried_午后", "fried_尾盘",
                 "touch", "nodata"]


# ----------------------------------------------------------------------------
# 聚合：叙事链 / 方向聚类 / 情绪定位 / 明日锚点
# ----------------------------------------------------------------------------

def aggregate(stocks, market, recent, prev_sealed, prev_date):
    sealed = [s for s in stocks if s["sealed_final"]]
    fried = [s for s in stocks if not s["sealed_final"]]
    n_sealed, n_fried = len(sealed), len(fried)
    seal_rate = n_sealed / max(1, n_sealed + n_fried) * 100

    max_board = max((s["consec"] for s in sealed), default=0)
    top_stocks = sorted(sealed, key=lambda x: -x["consec"])[:3]

    # 晋级率：昨日涨停今日仍涨停
    promo = None
    prev_max = None
    if prev_sealed:
        prev_codes = {p["code"] for p in prev_sealed}
        promo = sum(1 for s in sealed if s["code"] in prev_codes) / len(prev_codes) * 100
        prev_max = max((p.get("consecutive_days") or 0 for p in prev_sealed), default=0)

    # 高位股（昨日≥2连板今日表现）
    high_prev = [p for p in (prev_sealed or []) if (p.get("consecutive_days") or 0) >= 2]
    high_survive = None
    if high_prev:
        codes = {p["code"] for p in high_prev}
        high_survive = sum(1 for s in sealed if s["code"] in codes) / len(codes) * 100

    # 情绪定位（感知信号，非触发条件——核心框架 §4.1）
    height_broken = promo is not None and promo < 30 \
        and prev_max is not None and max_board <= prev_max - 2 \
        and seal_rate >= 60
    if height_broken:
        mood, mood_note = "低位修复（梯队断层）", (
            f"封板率 {seal_rate:.0f}% 承接尚可，但高度 {prev_max}→{max_board} 板断层、"
            f"晋级率 {promo:.0f}% 偏低——旧周期高位股出清、新周期尚未立起。首板/半路板多是修复日特征，"
            "此时新高标能否走出来是核心观察，仓位按试错管理")
    elif seal_rate >= 75 and n_sealed >= 80:
        mood, mood_note = "一致亢奋", "封板率与涨停数双高，情绪处于一致期；此时反而要警惕一致后的分歧日"
    elif seal_rate >= 65:
        mood, mood_note = "偏强", "承接占优，赚钱效应正向反馈"
    elif seal_rate >= 50:
        mood, mood_note = "分歧均衡", "多空对峙，结构分化主导——按方向和个股形态区别对待"
    elif seal_rate >= 35:
        mood, mood_note = "退潮警示", "封板率偏低，亏钱效应扩散，高位股是风险源"
    else:
        mood, mood_note = "冰点/退潮", "封板率极低，情绪出清期；观察是否出现地量与反核失败"

    # 方向聚类（概念标签 = 候选方向线索，非归因结论）
    clusters = {}
    for s in stocks:
        for c in s["concepts"]:
            clusters.setdefault(c, []).append(s)
    cluster_rows = []
    for name, members in clusters.items():
        ms = [m for m in members if m["sealed_final"]]
        mf = [m for m in members if not m["sealed_final"]]
        if len(members) < 2:
            continue
        cluster_rows.append({
            "name": name, "total": len(members), "sealed": len(ms), "fried": len(mf),
            "max_consec": max((m["consec"] for m in ms), default=0),
            "members": sorted(members, key=lambda x: (-x["consec"], -(x["amount"] or 0))),
            "rate": len(ms) / len(members) * 100,
        })
    cluster_rows.sort(key=lambda r: (-r["max_consec"], -r["sealed"], -r["total"]))

    return {
        "n_sealed": n_sealed, "n_fried": n_fried, "seal_rate": seal_rate,
        "max_board": max_board, "top_stocks": top_stocks,
        "promo": promo, "prev_max": prev_max, "prev_date": prev_date,
        "high_survive": high_survive, "mood": mood, "mood_note": mood_note,
        "clusters": cluster_rows,
        "market": market, "recent": recent, "prev_sealed": prev_sealed,
    }


def build_narrative(stocks, agg):
    """叙事链：竞价 → 首波 → 分歧 → 修复 → 尾盘 → 收盘结构 → 资金选择。"""
    sealed = [s for s in stocks if s["sealed_final"]]
    fried = [s for s in stocks if not s["sealed_final"]]
    chain = []

    # 1. 竞价
    with_gap = [s for s in stocks if s["open_gap"] is not None]
    lianban = [s for s in with_gap if s["consec"] >= 1 or not s["sealed_final"]]
    top_open = sorted(with_gap, key=lambda s: -s["open_gap"])[:5]
    if top_open:
        def open_label(s):
            if not s["sealed_final"]:
                return f"炸板前{s['consec']}板" if s["consec"] >= 1 else "触板"
            return f"{s['consec']}板" if s["consec"] >= 2 else "首板"
        parts = "、".join(
            f"{s['name']}({open_label(s)} {fmt_pct(s['open_gap'])})"
            for s in top_open[:3])
        weak = [s for s in top_open if s["open_gap"] < 2]
        chain.append({
            "tag": "竞价 09:25", "text":
            f"隔夜认知分布：竞价高开最强的是 {parts}。"
            + (f" 高开阵营中 {len(weak)} 只仅小幅高开，一致性一般。" if weak else " 高开梯队整体力度充足。")})
    low_open = [s for s in with_gap if s["open_gap"] < 0]
    if low_open:
        chain.append({"tag": "竞价信号", "text":
                      f"{len(low_open)} 只触板股低开（{('、'.join(s['name'] for s in low_open[:3]))}…），"
                      "隔夜存在分歧或利空消化，这类票当日的板都只能按分歧板对待——低开走出来的板洗盘充分，"
                      "但隔夜溢价要打折预期。"})

    # 2. 首波
    morning = [s for s in sealed if s["first_seal_idx"] is not None and s["first_seal_idx"] <= 30]
    if morning:
        morning.sort(key=lambda s: s["first_seal_idx"])
        first_names = "、".join(
            f"{s['name']}({idx_time(s['first_seal_idx'])},{'回封' if s['breaks'] else '一波'})"
            for s in morning[:4])
        no_seal_gap = [s for s in morning if s["open_gap"] is not None and s["open_gap"] < 2]
        chain.append({"tag": "首波 09:30-10:00", "text":
                      f"开盘首小时 {len(morning)} 只封板，抢筹顺序：{first_names}。"
                      f"{'其中 ' + str(len(no_seal_gap)) + ' 只是从平开/低开抢上来的半路板——分歧转一致的修复日特征。' if no_seal_gap else ''}"
                      "最早被资金锁死的就是当日情绪的先手方向。"})

    # 3. 分歧（炸板时间分布）
    if fried:
        by_when = {"早盘": [], "午前": [], "午后": [], "尾盘": []}
        for s in fried:
            fb = s["first_break"]
            if fb is None:
                continue
            hh = int(fb[:2])
            k = "早盘" if hh < 10 else ("午前" if hh < 12 else ("午后" if hh < 14 else "尾盘"))
            by_when[k].append(s)
        parts = []
        for k, arr in by_when.items():
            if arr:
                parts.append(f"{k}{len(arr)}只({'、'.join(s['name'] for s in arr[:2])})")
        if parts:
            hi_fried = [s for s in fried if s["consec"] >= 1]
            extra = f" 其中{'、'.join(s['name'] for s in hi_fried[:3])}是连板后的断板——高位分歧信号，盯明日能否反包。" if hi_fried else ""
            chain.append({"tag": "分歧时段", "text":
                          f"全天炸板 {len(fried)} 只，开板时间分布：{'，'.join(parts)}。"
                          "早盘炸板多=隔夜分歧被市场否定；午后/尾盘炸板多=承接衰竭。{x}".replace("{x}", extra)})

    # 4. 修复（烂板回封/换手回封）
    huanshou = [s for s in sealed if s.get("pattern_key") in ("huanshou", "lanban")]
    if huanshou:
        huanshou.sort(key=lambda s: -(s["amount"] or 0))
        chain.append({"tag": "修复结构", "text":
                      f"{len(huanshou)} 只经历开板后回封（{'、'.join(s['name'] for s in huanshou[:4])}…），"
                      "分歧后被资金重新收走——这是当日承接力最直接的证据。"})

    # 5. 尾盘
    late_seal = [s for s in sealed if s["first_seal_idx"] is not None and s["first_seal_idx"] >= 180]
    late_fried = [s for s in fried if s["last_break"] and int(s["last_break"][:2]) >= 14]
    if late_seal or late_fried:
        t = []
        if late_seal:
            t.append(f"尾盘新增封板 {len(late_seal)} 只（{'、'.join(s['name'] for s in late_seal[:3])}）")
        if late_fried:
            t.append(f"尾盘炸板 {len(late_fried)} 只（{'、'.join(s['name'] for s in late_fried[:3])}）")
        chain.append({"tag": "尾盘 14:00+", "text":
                      "；".join(t) + "。尾盘动作反映大资金对隔夜的最终态度：偷袭板次日按弱预期，尾盘被砸开的板次日按分歧对待。"})

    # 6. 收盘结构
    a = agg
    trend_h = ""
    if a["prev_max"] is not None:
        d = a["max_board"] - a["prev_max"]
        trend_h = f"高度 {'↑' if d>0 else ('↓' if d<0 else '→')}（昨 {a['prev_max']} 板）"
    promo_s = f"晋级率 {a['promo']:.0f}%" if a["promo"] is not None else "晋级率 -"
    top_name = a["top_stocks"][0]["name"] + f"（{a['max_board']}板）" if a["top_stocks"] else "-"
    chain.append({"tag": "收盘结构", "text":
                  f"涨停 {a['n_sealed']} / 炸板 {a['n_fried']}，封板率 {a['seal_rate']:.0f}%；"
                  f"最高 {top_name}，{trend_h}；{promo_s}。情绪定位：{a['mood']}——{a['mood_note']}。"})

    # 7. 资金选择（方向）
    if a["clusters"]:
        c = a["clusters"][0]
        runner = a["clusters"][1] if len(a["clusters"]) > 1 else None
        txt = (f"当日合力最强的候选方向：{c['name']}（{c['sealed']}板/{c['fried']}炸，"
               f"最高 {c['max_consec']} 板，核心 {c['members'][0]['name']}）")
        if runner:
            txt += f"；次强：{runner['name']}（{runner['sealed']}板/{runner['fried']}炸）"
        txt += "。注意：概念标签是归因线索而非结论，按核心框架 §4.2 仍需追问每只票的实际催化。"
        chain.append({"tag": "资金选择", "text": txt})
    return chain


def build_anchors(stocks, agg):
    """明日观察锚点：空间锚 / 反包锚 / 情绪锚 / 方向锚 / 竞价锚。"""
    anchors = []
    sealed = [s for s in stocks if s["sealed_final"]]
    fried = [s for s in stocks if not s["sealed_final"]]

    if agg["top_stocks"]:
        t = agg["top_stocks"][0]
        nxt = round_price(t["close"] * (1 + t["pct_limit"]))
        anchors.append({
            "title": "空间锚", "icon": "🚀",
            "body": f"{t['name']}（{t['consec']}板，{t.get('pattern_label','')}）明日冲击 {t['consec']+1} 板，"
                    f"晋级价 {nxt:.2f}。晋级成功=空间打开、梯队重估；断板=高度受压，全梯队降级处理。",
            "watch": t["name"]})
        others = [s for s in agg["top_stocks"][1:3]]
        if others:
            anchors.append({
                "title": "梯队锚", "icon": "🪜",
                "body": "、".join(f"{s['name']}（{s['consec']}板）" for s in others) +
                        " 明日晋级与否决定梯队厚度；中位板集体断板=退潮确认，即使高标独走也只是妖股行情。",
                "watch": others[0]["name"]})

    hi_fried = sorted([s for s in fried if s["consec"] >= 1], key=lambda s: -(s["amount"] or 0))[:2]
    if hi_fried:
        names = "、".join(f"{s['name']}（昨{s['consec']}板今炸，收 {s['close']:.2f}）" for s in hi_fried)
        anchors.append({
            "title": "反包锚", "icon": "⚡",
            "body": f"{names}：明日竞价与反包力度是分歧定性关键——放量反包=洗盘确认（空间延续），"
                    "低开阴跌=高位资金撤退，退潮传导开始。",
            "watch": hi_fried[0]["name"]})

    anchors.append({
        "title": "情绪锚", "icon": "🌡️",
        "body": f"封板率：今日 {agg['seal_rate']:.0f}%。明日 ≥{max(60, int(agg['seal_rate']//10*10)+10)}% = 修复/亢奋确认；"
                f"<50% = 分歧转退潮。涨停家数：今日 {agg['n_sealed']}，"
                f"{'≥80 家情绪健康' if agg['n_sealed'] < 80 else '维持 80+ 即亢奋延续'}。"
                + (f"高位股存活率今日 {agg['high_survive']:.0f}%，明日继续盯。" if agg["high_survive"] is not None else ""),
        "watch": None})

    if agg["clusters"]:
        c = agg["clusters"][0]
        anchors.append({
            "title": "方向锚", "icon": "🧭",
            "body": f"{c['name']} 方向今日 {c['sealed']}板{c['fried']}炸（封板率 {c['rate']:.0f}%）。"
                    f"明日看两件事：核心 {c['members'][0]['name']} 的溢价，和跟风是否继续成片——"
                    "龙头溢价+跟风成片=方向确认；龙头独走跟风死=只剩妖股逻辑。",
            "watch": c["members"][0]["name"]})

    gaobiao = agg["top_stocks"][0] if agg["top_stocks"] else None
    if gaobiao:
        anchors.append({
            "title": "竞价锚", "icon": "🎯",
            "body": f"明日 09:25 竞价：高标 {gaobiao['name']} 高开 >5% = 情绪惯性充足（可按分歧转一致预案）；"
                    "平开（±1%）= 中性，等开盘半小时定方向；低开 >3% = 隔夜利空/情绪转弱，全天防守。",
            "watch": gaobiao["name"]})
    return anchors


# ----------------------------------------------------------------------------
# HTML 渲染
# ----------------------------------------------------------------------------

CSS = """
:root{--bg:#0d1117;--card:#161b22;--line:#30363d;--txt:#e6edf3;--dim:#8b949e;
--red:#f85149;--gold:#d29922;--green:#3fb950;--amber:#e3b341;--purple:#bc8cff;--blue:#58a6ff}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--txt);font:14px/1.6 -apple-system,'PingFang SC','Microsoft YaHei',sans-serif;padding:0 0 60px}
.wrap{max-width:1280px;margin:0 auto;padding:0 20px}
header{padding:26px 0 14px;border-bottom:1px solid var(--line);margin-bottom:18px}
h1{font-size:22px;font-weight:700}
h1 small{color:var(--dim);font-size:13px;font-weight:400;margin-left:12px}
nav{position:sticky;top:0;background:rgba(13,17,23,.94);backdrop-filter:blur(6px);border-bottom:1px solid var(--line);z-index:9;padding:8px 0}
nav .wrap{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
nav a{color:var(--blue);text-decoration:none;font-size:13px;padding:3px 10px;border:1px solid var(--line);border-radius:14px}
nav a:hover{background:#1f6feb33}
.filters button{background:var(--card);color:var(--dim);border:1px solid var(--line);border-radius:14px;padding:3px 12px;font-size:13px;cursor:pointer}
.filters button.on{color:#fff;background:#1f6feb;border-color:#1f6feb}
section{margin:26px 0}
h2{font-size:17px;margin-bottom:12px;padding-left:10px;border-left:3px solid var(--blue)}
h2 small{color:var(--dim);font-weight:400;font-size:12px;margin-left:8px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 14px}
.kpi .v{font-size:20px;font-weight:700}
.kpi .l{color:var(--dim);font-size:12px}
.kpi .s{font-size:12px;color:#9aa4b2}
.up{color:var(--red)}.dn{color:var(--green)}.gold{color:var(--gold)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:8px;overflow:hidden;font-size:13px}
th,td{padding:7px 10px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}
th{color:var(--dim);font-weight:500;background:#1c2129}
tr:last-child td{border-bottom:none}
.chain{display:flex;flex-direction:column;gap:10px}
.step{display:flex;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:12px 16px}
.step .tag{flex:0 0 128px;color:var(--gold);font-weight:600;font-size:13px;padding-top:1px}
.step .txt{flex:1;color:var(--txt);max-width:1000px}
.tl-head,.tl-row{display:grid;grid-template-columns:178px 1fr 62px 96px;gap:10px;align-items:center}
.tl-head{color:var(--dim);font-size:12px;padding:0 12px 6px}
.tl-row{padding:5px 12px;border-radius:6px;background:var(--card);border:1px solid var(--line);margin-bottom:5px;cursor:pointer}
.tl-row:hover{border-color:var(--blue)}
.tl-name{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tl-name b{font-size:12px;color:var(--dim);font-weight:400;margin-left:5px}
.bar{position:relative;height:14px;background:#21262d;border-radius:3px;overflow:hidden}
.seg{position:absolute;top:0;bottom:0}
.seg.seal{background:var(--red)}.seg.unseal{background:#7c3a3a}.seg.pre{background:#2d333b}
.dot{position:absolute;top:-1px;width:2px;height:16px;background:#fff}
.tl-t{font-size:12px;color:var(--dim);text-align:right}
.badge{display:inline-block;font-size:11px;padding:1px 7px;border-radius:10px;margin-left:4px;vertical-align:1px}
.b-gold{background:#d2992233;color:var(--gold)}.b-red{background:#f8514933;color:var(--red)}
.b-green{background:#3fb95033;color:var(--green)}.b-amber{background:#e3b34133;color:var(--amber)}
.b-purple{background:#bc8cff33;color:var(--purple)}.b-grey{background:#8b949e33;color:var(--dim)}
.b-blue{background:#58a6ff33;color:var(--blue)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(396px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:13px 16px}
.card:hover{border-color:var(--blue)}
.card .hd{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.card .nm{font-size:16px;font-weight:700}
.card .cd{color:var(--dim);font-size:12px}
.mrow{display:flex;gap:14px;flex-wrap:wrap;margin:8px 0;color:var(--dim);font-size:12px}
.mrow b{color:var(--txt);font-weight:600}
.card .read{font-size:12.5px;color:#c9d1d9;background:#1c2129;border-radius:6px;padding:8px 10px;margin-top:8px}
.card .tom{font-size:12px;color:var(--blue);margin-top:6px}
.grp-title{margin:18px 0 10px;font-size:15px;color:var(--gold)}
.anchors{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:12px}
.anchor{background:linear-gradient(160deg,#1a2130,var(--card));border:1px solid var(--line);border-radius:8px;padding:14px 16px}
.anchor .t{font-weight:700;margin-bottom:6px}
.anchor .b{font-size:13px;color:#c9d1d9}
footer{margin-top:34px;padding-top:14px;border-top:1px solid var(--line);color:var(--dim);font-size:12px}
footer code{background:#21262d;padding:1px 6px;border-radius:4px}
.spark{display:inline-flex;align-items:flex-end;gap:3px;height:34px;margin-left:10px;vertical-align:-8px}
.spark i{width:9px;background:#f8514966;display:inline-block;border-radius:1px;position:relative}
.spark i.f{background:#8b949e66}
.spark em{position:absolute;bottom:-16px;left:50%;transform:translateX(-50%);font-size:9px;color:var(--dim);font-style:normal;white-space:nowrap}
@media(max-width:900px){.tl-head,.tl-row{grid-template-columns:110px 1fr 52px}.tl-badge{display:none}}
"""

JS = """
function flt(g,btn){
  document.querySelectorAll('.filters button').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  document.querySelectorAll('[data-grp]').forEach(el=>{
    el.style.display=(g==='all'||el.dataset.grp===g)?'':'none';
  });
}
"""


def seg_style(start_idx, end_idx, color):
    left = start_idx / MINUTES_PER_DAY * 100
    width = (end_idx - start_idx) / MINUTES_PER_DAY * 100
    return (f'<div class="seg {color}" style="left:{left:.2f}%;width:{width:.2f}%"></div>')


def timeline_bar(a):
    """个股时间轴条：封住=红，开板未封区=暗红，触板前=深灰。"""
    n = MINUTES_PER_DAY
    flags = a.get("_flags")
    if flags is None:
        return '<div class="bar"></div>'
    html = ['<div class="bar">']
    i = 0
    touched = a["first_seal_idx"] is not None
    if not touched:
        # 瞬时触板：日线触板但分钟未封，只画全灰+触板标记无法定位，退化为整条暗红
        html.append('<div class="seg unseal" style="left:0;width:100%"></div>')
    else:
        while i < n:
            if flags[i]:
                j = i
                while j < n and flags[j]:
                    j += 1
                html.append(seg_style(i, j, "seal"))
                i = j
            else:
                j = i
                while j < n and not flags[j]:
                    j += 1
                color = "unseal" if i > a["first_seal_idx"] else "pre"
                html.append(seg_style(i, j, color))
                i = j
    html.append("</div>")
    return "".join(html)


def render_html(d, stocks, agg, chain, anchors, coverage):
    iso_d = iso(d)
    m = agg["market"]
    a = agg

    # ---- KPI ----
    prev_m = a["recent"][-2][1] if len(a["recent"]) >= 2 else None
    def cmp_chip(cur, prev, fmt):
        if prev is None:
            return ""
        diff = cur - prev
        cls = "up" if diff > 0 else ("dn" if diff < 0 else "")
        arrow = "↑" if diff > 0 else ("↓" if diff < 0 else "→")
        return f'<div class="s">昨 {fmt(prev)} <span class="{cls}">{arrow}</span></div>'

    kpis = f"""
    <div class="kpis">
      <div class="kpi"><div class="v up">{a['n_sealed']}</div><div class="l">涨停（收盘封住）</div>{cmp_chip(a['n_sealed'], prev_m['limit_up_count'] if prev_m else None, lambda x:str(x))}</div>
      <div class="kpi"><div class="v" style="color:var(--amber)">{a['n_fried']}</div><div class="l">炸板（触板未封）</div></div>
      <div class="kpi"><div class="v">{'%.0f%%' % a['seal_rate']}</div><div class="l">封板率</div><div class="s">涨停/(涨停+炸板)</div></div>
      <div class="kpi"><div class="v gold">{a['max_board']}板</div><div class="l">最高高度</div><div class="s">{'昨 %d 板' % a['prev_max'] if a['prev_max'] is not None else '-'}</div></div>
      <div class="kpi"><div class="v">{'%.0f%%' % a['promo'] if a['promo'] is not None else '-'}</div><div class="l">晋级率</div><div class="s">昨涨停→今仍涨停</div></div>
      <div class="kpi"><div class="v">{fmt_amount(m['total_amount'])}</div><div class="l">全市场成交</div>{cmp_chip(m['total_amount'], prev_m['total_amount'] if prev_m else None, fmt_amount)}</div>
      <div class="kpi"><div class="v"><span class="up">{m['up_count']}</span>/<span class="dn">{m['down_count']}</span></div><div class="l">涨/跌家数</div></div>
      <div class="kpi"><div class="v" style="color:var(--purple)">{e(a['mood'])}</div><div class="l">情绪定位（感知信号）</div></div>
    </div>"""

    # 近5日涨停数 sparkline
    spark = ""
    if len(a["recent"]) >= 2:
        mx = max(x[1]["limit_up_count"] for x in a["recent"]) or 1
        bars = []
        for ds, mm in a["recent"]:
            h = mm["limit_up_count"] / mx * 34
            bars.append(f'<i style="height:{h:.0f}px" title="{iso(ds)} 涨停{mm["limit_up_count"]} 炸板-" ><em>{mm["limit_up_count"]}</em></i>')
        spark = f'<span class="spark">{"".join(bars)}</span>'

    # ---- 叙事链 ----
    chain_html = "".join(
        f'<div class="step"><div class="tag">{e(c["tag"])}</div><div class="txt">{e(c["text"])}</div></div>'
        for c in chain)

    # ---- 时间轴 ----
    lianban = sorted([s for s in stocks if s["sealed_final"] and s["consec"] >= 2],
                     key=lambda s: (-s["consec"], s["first_seal_idx"] if s["first_seal_idx"] is not None else 999))
    shouban = sorted([s for s in stocks if s["sealed_final"] and s["consec"] < 2],
                     key=lambda s: s["first_seal_idx"] if s["first_seal_idx"] is not None else 999)
    fried = sorted([s for s in stocks if not s["sealed_final"]],
                   key=lambda s: (-(s["consec"]), s["first_seal_idx"] if s["first_seal_idx"] is not None else 999))

    def tl_row(s, grp):
        t = s["first_seal"] if s["first_seal"] else ("未封" if not s["ever_sealed"] else "-")
        lb = f'<span class="badge {s["badge_cls"]}">{s["pattern_label"]}</span>'
        extra = f'<span class="badge b-gold">{s["consec"]}板</span>' if s["sealed_final"] and s["consec"] >= 2 else (
            f'<span class="badge b-red">昨{s["consec"]}板今炸</span>' if not s["sealed_final"] and s["consec"] >= 1 else "")
        return (f'<div class="tl-row" data-grp="{grp}" onclick="location.hash=\'s-{s["code"]}\'">'
                f'<div class="tl-name">{e(s["name"])}<b>{s["code"]}</b>{lb}{extra}</div>'
                f'<div>{timeline_bar(s)}</div>'
                f'<div class="tl-t">{t}</div>'
                f'<div class="tl-badge">{fmt_amount(s["amount"])}</div></div>')

    tl = ['<div class="tl-head"><div>个股（点击跳转卡片）</div><div>09:31 ——— 11:30/13:01 ——— 15:00　<span style="color:var(--red)">■</span>封住 <span style="color:#7c3a3a">■</span>开板 <span style="color:#2d333b">■</span>触板前</div><div>首封</div><div class="tl-badge">成交</div></div>']
    tl.append('<div class="grp-title">连板梯队（≥2板）</div>')
    tl.extend(tl_row(s, "lianban") for s in lianban)
    tl.append('<div class="grp-title">首板</div>')
    tl.extend(tl_row(s, "shouban") for s in shouban)
    tl.append('<div class="grp-title">炸板</div>')
    tl.extend(tl_row(s, "fried") for s in fried)
    timeline_html = "".join(tl)

    # ---- 个股卡片 ----
    def card(s, grp):
        tomorrow = ""
        if s in [t for t in a["top_stocks"]]:
            tomorrow = f'<div class="tom">🎯 明日空间锚：{s["consec"]+1}板晋级价 {round_price(s["close"]*(1+s["pct_limit"])):.2f}</div>'
        elif not s["sealed_final"] and s["consec"] >= 1:
            tomorrow = f'<div class="tom">⚡ 明日反包锚：反包价即明日涨停价 {round_price(s["close"]*(1+s["pct_limit"])):.2f}；反包=洗盘确认，低开阴跌=退潮传导</div>'
        metrics = [
            ("竞价", fmt_pct(s["open_gap"])),
            ("首封", s["first_seal"] or ("未封" if not s["ever_sealed"] else "-")),
            ("开板", f"{s['breaks']}次" + (f"（首{s['first_break']}）" if s["first_break"] else "")),
            ("封住", f"{s['seal_span_pct']:.0f}%天" if s["sealed_final"] else "-"),
            ("成交", fmt_amount(s["amount"])),
            ("换手", f"{s['turnover']:.1f}%" if s["turnover"] else "-"),
            ("首分钟量", f"{s['m1_vol_pct']:.0f}%" if s["m1_vol_pct"] is not None else "-"),
        ]
        mrow = "".join(f'<span>{k} <b>{v}</b></span>' for k, v in metrics)
        consec_badge = (f'<span class="badge b-gold">{s["consec"]}板</span>' if s["sealed_final"] and s["consec"] >= 2
                        else (f'<span class="badge b-red">昨{s["consec"]}板→炸</span>' if not s["sealed_final"] and s["consec"] >= 1 else ""))
        concepts = " · ".join(s["concepts"][:3]) or s["industry"]
        return f"""
        <div class="card" id="s-{s['code']}" data-grp="{grp}">
          <div class="hd"><span class="nm">{e(s['name'])}</span><span class="cd">{s['code']} · {e(concepts)}</span>
            <span class="badge {s['badge_cls']}">{s['pattern_label']}</span>{consec_badge}</div>
          <div class="mrow">{mrow}</div>
          <div>{timeline_bar(s)}</div>
          <div class="read">{e(s['pattern_read'])}</div>
          {tomorrow}
        </div>"""

    cards = ['<div class="grp-title" data-grp="lianban">连板梯队</div>']
    cards.extend(card(s, "lianban") for s in lianban)
    cards.append('<div class="grp-title" data-grp="shouban">首板</div>')
    cards.extend(card(s, "shouban") for s in shouban)
    cards.append('<div class="grp-title" data-grp="fried">炸板</div>')
    cards.extend(card(s, "fried") for s in fried)
    cards_html = "".join(cards)

    # ---- 方向聚类 ----
    cluster_rows = []
    for c in a["clusters"][:14]:
        members = "、".join(
            f"{m['name']}({m['consec'] if m['sealed_final'] else '炸'})" for m in c["members"][:6])
        rate_cls = "up" if c["rate"] >= 65 else ("dn" if c["rate"] < 40 else "")
        cluster_rows.append(
            f"<tr><td>{e(c['name'])}</td><td>{c['total']}</td><td class='up'>{c['sealed']}</td>"
            f"<td>{c['fried']}</td><td class='{rate_cls}'>{c['rate']:.0f}%</td><td class='gold'>{c['max_consec']}</td>"
            f"<td style='white-space:normal'>{e(members)}</td></tr>")
    clusters_html = ("<table><tr><th>候选方向（概念标签）</th><th>触板</th><th>封住</th><th>炸板</th>"
                     "<th>封板率</th><th>最高板</th><th>成员</th></tr>" + "".join(cluster_rows) + "</table>"
                     if cluster_rows else "<p class='dim'>无</p>")

    # ---- 锚点 ----
    anchors_html = "".join(
        f'<div class="anchor"><div class="t">{an["icon"]} {an["title"]}</div><div class="b">{e(an["body"])}</div></div>'
        for an in anchors)

    # ---- 覆盖与口径 ----
    cov_html = (f"触板股 {coverage['total']} 只；分钟链路 {coverage['ok']} 只成功、"
                f"{coverage['fail']} 只失败（{e('、'.join(coverage['fail_names']) or '无')}）；"
                f"日K竞价缺口 {coverage['daily_ok']} 只有数据。")

    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>涨停全链路 {iso_d}</title><style>{CSS}</style></head>
<body>
<header><div class="wrap"><h1>涨停全链路复盘 <small>{iso_d} · 生成于 {time.strftime('%Y-%m-%d %H:%M')}</small></h1></div></header>
<nav><div class="wrap">
  <a href="#mood">情绪</a><a href="#chain">叙事链</a><a href="#timeline">时间轴</a>
  <a href="#cards">个股</a><a href="#direction">方向</a><a href="#anchor">明日锚点</a>
  <span class="filters" style="margin-left:auto">
    <button class="on" onclick="flt('all',this)">全部</button>
    <button onclick="flt('lianban',this)">连板</button>
    <button onclick="flt('shouban',this)">首板</button>
    <button onclick="flt('fried',this)">炸板</button>
  </span>
</div></nav>
<div class="wrap">
<section id="mood"><h2>市场情绪<small>感知信号，非触发条件（核心框架 §4.1）</small></h2>
{kpis}
<div style="margin-top:12px;color:var(--dim);font-size:12.5px">近{len(a['recent'])}个交易日涨停家数：{spark}
<span style="margin-left:26px">{e(a['mood_note'])}</span></div>
</section>
<section id="chain"><h2>当日叙事链<small>竞价 → 首波 → 分歧 → 修复 → 收盘 → 资金选择</small></h2>
<div class="chain">{chain_html}</div></section>
<section id="timeline"><h2>全市场触板时间轴<small>红=封住 · 暗红=开板 · 灰=触板前</small></h2>{timeline_html}</section>
<section id="cards"><h2>个股链路卡片<small>竞价/首封/开板/回封 与形态解读</small></h2><div class="cards">{cards_html}</div></section>
<section id="direction"><h2>方向合力聚类<small>概念标签=归因线索，不是结论（核心框架 §4.4）</small></h2>{clusters_html}</section>
<section id="anchor"><h2>明日预期与锚点<small>观察清单，不是买卖指令</small></h2><div class="anchors">{anchors_html}</div></section>
<footer>
  <p>覆盖：{cov_html}</p>
  <p>口径：封板/开板按<strong>分钟收盘价=涨停价</strong>近似判定（分钟内瞬时触板可能漏计，卡片已标注）；
  收盘涨停/炸板/连板数来自日K派生，100% 精确；晋级率=昨涨停∩今涨停/昨涨停（停牌等异常未剔除）。</p>
  <p>数据：astock（query limit/market/kline + fetch minute）· 生成：<code>python3 skills/trading-system/scripts/op_limit_chain.py {d}</code></p>
</footer>
</div>
<script>{JS}</script>
</body></html>"""


# ----------------------------------------------------------------------------
# 主流程
# ----------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description="涨停全链路复盘 HTML")
    ap.add_argument("date", nargs="?", help="YYYYMMDD，默认最近交易日")
    ap.add_argument("--open", action="store_true", help="生成后用浏览器打开")
    ap.add_argument("--refresh", action="store_true", help="忽略分钟缓存重拉")
    args = ap.parse_args()

    d = resolve_date(args.date)
    print(f"[1/5] 日期 {iso(d)}：加载涨停/炸板清单 …")
    sealed_raw, fried_raw = load_limit_lists(d)
    print(f"      涨停 {len(sealed_raw)} 只，炸板 {len(fried_raw)} 只")

    print("[2/5] 加载市场全景与近几日情绪序列 …")
    recent = load_recent_trading_days(d)
    market = recent[-1][1] if recent else run_astock(["query", "market", d, "--json"], as_json=True)
    prev_sealed, prev_date = load_prev_sealed(d, recent)
    print(f"      近 {len(recent)} 个交易日；前一交易日 {iso(prev_date) if prev_date else '-'} 涨停 {len(prev_sealed)} 只")

    stocks = []
    for s in sealed_raw:
        stocks.append((s, True))
    for s in fried_raw:
        stocks.append((s, False))

    print(f"[3/5] 逐股采集日K（竞价缺口）…")
    daily_map = {}
    for s, _ in stocks:
        try:
            daily_map[s["code"]] = load_daily_kline(s["code"], d)
        except RuntimeError:
            daily_map[s["code"]] = None

    print(f"[4/5] 逐股采集分钟链路（TDX 直连，带缓存）…")
    coverage = {"total": len(stocks), "ok": 0, "fail": 0, "fail_names": [], "daily_ok": 0}
    analyzed = []
    t0 = time.time()
    for i, (s, is_sealed) in enumerate(stocks, 1):
        code = s["code"]
        try:
            minutes = load_minutes(code, d, refresh=args.refresh)
        except RuntimeError:
            minutes = []
        a = analyze_stock(s, daily_map.get(code), minutes, is_sealed)
        a["_flags"] = None
        if minutes:
            a["_flags"] = [abs(p - s["limit_price"]) <= 0.005 for _, p, _ in minutes]
            coverage["ok"] += 1
        else:
            coverage["fail"] += 1
            coverage["fail_names"].append(s["name"])
        if a["open_gap"] is not None:
            coverage["daily_ok"] += 1
        key, label, badge, read, _score = classify(a)
        a["pattern_key"], a["pattern_label"], a["badge_cls"], a["pattern_read"] = key, label, badge, read
        analyzed.append(a)
        if i % 20 == 0:
            print(f"      {i}/{len(stocks)} … {time.time()-t0:.0f}s")

    print("[5/5] 聚合分析与 HTML 渲染 …")
    agg = aggregate(analyzed, market, recent, prev_sealed, prev_date)
    chain = build_narrative(analyzed, agg)
    anchors = build_anchors(analyzed, agg)

    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    out_file = REPORT_DIR / f"{iso(d)}.html"
    out_file.write_text(render_html(d, analyzed, agg, chain, anchors, coverage), encoding="utf-8")
    print(f"完成: {out_file}")
    print(f"摘要: 涨停{agg['n_sealed']} 炸板{agg['n_fried']} 封板率{agg['seal_rate']:.0f}% "
          f"最高{agg['max_board']}板 情绪={agg['mood']}")
    if args.open:
        subprocess.run(["open", str(out_file)])


if __name__ == "__main__":
    main()
