#!/usr/bin/env python3
"""生成 docs/timeline/index.html：单文件看板（时间线 + 题材热力 + 载体生命周期）。"""
import json, csv

summary = json.load(open("docs/timeline/data/summary.json"))
days = [s["date"][5:] for s in summary]

# ---------- 修正版时间线（与 review md 一致） ----------
TL = [
 ("10-16", "慈文/百洋 5板断板，新华传媒4板、新华文轩3板", "旧载体崩塌 + 低空批量启动", "低空经济20首板；飞行汽车15、无人机15", "启动", "add", "低空真正的启动日，原稿从10-19才开始"),
 ("10-19", "新华传媒断板(+2.8%)、新华文轩跌停", "文字辈让位，资金分两路", "低空二波：9只二板里7只是低空链；机器人9首板", "分歧", "fix", "低空不是独苗"),
 ("10-20", "文字辈继续分歧", "机器人接棒", "机器人10首板 + 福莱2板秒板 + 大业3板一字(未开板)", "确认", "fix", "大业未开板"),
 ("10-21", "大业/东安/海洋王 3只4板全一字", "无新切", "机器人首板萎缩到3只", "分歧", "ok", ""),
 ("10-22", "跌停57家；东安动力跌停", "恐慌日找抗跌", "机器人7首板修复；海洋王一字开→炸→回封", "分歧", "fix", "不是地天板"),
 ("10-23", "龙头回封", "共振修复", "人形机器17首板 + 9只2板；大业6板、福莱反包", "主升", "ok", "全月最干净的一次确认"),
 ("10-26", "大业6板一字开板炸掉、海洋王断板", "龙头双断板，向同属性扩散", "机器人首板17→5；东方海洋/光洋首板(羊字辈萌芽)", "分歧", "fix", "是分歧不是延续"),
 ("10-27", "机器人中位晋级", "同属性发酵", "多伦/襄阳/赛福天4板；光洋/阳光乳业/大西洋2板", "分歧", "fix", "大西洋是2板、海洋王仅炸板"),
 ("10-28", "涨停坍缩到8家、首板1只、炸板率63.6%", "无切，只剩活口", "襄阳5板、光洋3板；百洋跌停开板拉回平盘", "坍缩", "fail", "坍缩日不是强化日"),
 ("10-29", "襄阳断板(+6.47%)", "低切商业航天", "商业航天9首板(上海沪工首板)", "启动", "fix", "有扩散，不是独苗"),
 ("10-30", "跌停89家", "商业航天一日游→回羊字辈", "上海沪工一字2板但板块首板归零；阳光照明/盛洋一字2板", "证伪", "ok", "措辞应为“次日无梯队”"),
 ("11-02", "羊字辈延续", "题材高低切", "AIGC 33 / 短剧26 / IP经济30 首板；127家涨停", "确认", "ok", ""),
 ("11-03", "跌停23、炸板率51%", "首板断档，不是证伪", "AI应用6只2板晋级；锂电6首板", "分歧", "fix", "中位晋级也算扩散"),
 ("11-04", "放量1.95万亿；昨涨停中位-1.99%", "增量杀抱团", "芯片20/存储19/光伏15/黄金13 首板；闽发3板", "切换", "ok", "全月最强判断"),
 ("11-05", "跌停0、量能2.03万亿", "高低切完成", "光伏14首板 + 永臻/鲁阳3板 + 闽发4板一字", "确认", "ok", ""),
 ("11-06", "涨停83→31", "杀跌，找抗跌", "日出东方、大东方首板(东字辈)", "启动", "ok", ""),
 ("11-09", "跌停2家", "抗跌转确认", "东字辈2只一字+4只换手2板；商业航天11首板(二波)", "确认", "fix", "商业航天不是证伪"),
 ("11-10", "多线并行", "未切", "人形机器16首板、AIGC14；东字辈4只3板；闽发7板", "确认", "fix", "闽发是7连"),
 ("11-11", "闽发断板(+0.33%)", "光伏证伪", "CPO11/芯片12首板修复；东字辈4板", "证伪", "ok", ""),
 ("11-12", "炸板率58.2%", "高位分歧", "大东方/日出东方5板；文投停牌；东方海洋一字炸板回封", "退潮", "fix", "文投不是断板是停牌"),
 ("11-13", "跌停40、昨涨停中位-4.64%", "退潮深化", "北纬3板节点票；日出东方午盘+5.5%", "退潮", "fix", "不存在“文投反包”"),
 ("11-16", "跌停71、涨停30", "高位退潮，低位传媒避险", "凯撒/金逸2板、北纬4板；九阳开涨停→炸", "退潮", "fix", "文投是复牌+19.11%，非二连"),
 ("11-17", "跌停79", "筹码整理，试新方向", "光刻机9首板(联合化学/国林/佳先/江化微/西陇/永新/格林达/盛剑/海立) + 华东重机3板一字；九阳地天", "启动", "fix", "这是B1候选，不是独苗"),
 ("11-18", "跌停79→46收敛，但仍多于涨停39", "退潮末段，资金试算力", "东数西算15/算力租赁15/数据中心10首板；光刻机9首板仅1只晋级，华东重机4板一字", "切换", "fix", "光刻机扩散失败(1/9)，算力是下一候选"),
 ("11-19", "跌停46→76再度恶化，涨停25、炸板率52.8%", "退潮二次杀跌，算力一日游证伪", "光刻机6首板+盛剑科技3板（换核心：华东重机5板炸）；半导体链约12只涨停；九阳地天(51亿)、真视通3板", "退潮", "fail", "算力证伪；光刻机换核心复活"),
 ("11-20", "普跌：5193家下跌、中位-5.08%（全窗口最差），跌停69", "恐慌杀跌，资金回老票抱团", "盛剑科技4板（一字开→炸→回封，6.7亿）、真视通4板；半导体6首板只活中京电子(PCB 2板)；东方海洋/大东方/冰山冷热(30.6亿)老票反抽", "退潮", "fail", "方向未确认：身位独走、扩散第三次失败"),
 ("11-23", "冰点修复：涨停145、跌停8、炸板率17.1%、昨涨停中位+9.99%", "恐慌结束，机器人二次启动", "人形机器43首板（拓普27.6亿、绿的谐波26.4亿、埃斯顿、奥比中光、斯菱智驱）+减速器14；CPO新易盛205.6亿涨停；盛剑/真视通5板", "启动", "add", "全窗口最强扩散，冰点修复"),
 ("11-24", "涨停54、跌停仅4，但炸板率64%（全窗口最高）", "一致转分歧，高位断板", "机器人9只2板晋级（亿嘉和/柯力/安培龙/宁波东力）、克来机电3板；中京电子4板一字；盛剑-3.7、真视通-0.4（5板断板）", "确认", "ok", "机器人43→9，确认但分歧"),
 ("11-25", "普跌再杀：中位-3.78%、跌停49、昨涨停中位-4.44%", "退潮，资金切医药消费（防御）", "创新药10首板（桂林三金/新华制药/康芝/双鹭）+肝炎8+预制菜8+医美6；机器人高位未死：中京电子5板(41.9亿)、克来4板一字、九阳3板", "退潮", "fix", "医药是避险不是主线，等次日2板"),
 ("11-26", "跌停49→12、涨停64、炸板率39.6%、昨涨停中位转正+3.47%", "退潮后弱修复，资金回算力/工业互联", "东数西算10+工业互联10+5G 9+数据中心8首板；克来机电5板（机器人独苗，13.1亿）；中京电子+7.9断板；医药一日游（创新药归零）", "修复", "add", "弱修复：算力批量，等次日2板"),
 ("11-27", "全面主升：涨停425、跌停2、炸板率15.0%、中位+6.90%、量1.97万亿", "弱修复直接跳主升，算力/半导体全线", "东数西算79首板(x19.8)、5G 73、存储67、芯片63；中际旭创+20%(334亿)、新易盛+20%(269亿)、寒武纪+18.7%；克来机电6板（机器人独苗）", "主升", "add", "历史级普涨（1442只涨超9.8%），明日只做回封"),
 ("11-30", "主升延续：涨停216、跌停0、炸板率19.4%、量2.29万亿、昨涨停中位+8.76%", "主升第二波，主线从算力切到机器人/高端装备", "人形机器17首板(x5.7)、高端装备15、新型工业14、工业母机10；2板晋级约130只；算力龙头滞涨(中际+3.1%、新易盛+6.0%)；全筑5板一字、克来6板断板", "主升", "fix", "主升内部换手：追算力高位不如做机器人扩散"),
 ("12-01", "主升转分歧：涨停216→57、跌停0→18、炸板率56.5%、昨涨停中位+8.76%→-0.30%", "算力龙头补跌，资金切稀土/有色", "稀土永磁9首板(x9)：北方稀土37.9亿、中国稀土23.9亿、金力永磁+14.6%；光迅科技3板(61.4亿)；中际-7.0%、新易盛-8.1%；克来机电-9.99%", "分歧", "fail", "主升结束，稀土等次日2板"),
 ("12-02", "科技反包：涨停81、跌停4、炸板率38.6%、首板70", "算力/信创全面回锅，稀土一日游", "东数西算25首板(x6.2)、智慧城市22、5G 20、卫星导航17；拓维信息5板(90.1亿)、证通电子6板、光迅4板；中际-0.04%、新易盛+0.48%；北方稀土-0.31%", "主升", "add", "弱主升（81对80刚好过线）：科技反包，等核心回封"),
 ("12-03", "高位全断：高度6→3、证通-5.8%、中京-10%、克来-10%；涨停91、首板79", "高低切：高位杀，低位批量起", "信息安全16首板(x8)：常山北明64.4亿、国盾量子+20%、科大国创+20%；区块链14、锂电13、芯片13；光迅+6.8%未封、拓维+0.6%（5板断）", "分歧", "fix", "高低切：信息安全是候选，等次日2板"),
 ("12-04", "冰点：涨停91→37、跌停14→71、中位-4.32%、昨涨停中位-5.71%", "高低切失败，全面杀跌", "信息安全16首板次日大面（仅27只首板、无≥8只题材）；常山北明+8.2%(120.9亿)逆势；中际-9.1%、新易盛-8.2%、克来-10%", "冰点", "fail", "冰点：空仓，等B3"),
 ("12-07", "退潮：涨停49、跌停50、中位-1.61%、昨涨停中位转正+2.75%", "弱反抽，算力继续杀", "华映科技/格尔软件4板（高度3→4）；电科网安涨停(29.9亿)、深圳华强43.6亿；常山北明-1.9%(77.2亿)；中际-6.9%、新易盛-8.1%、国盾量子-17.1%", "退潮", "fail", "退潮：空仓，等跌停<20"),
 ("12-08", "修复：涨停109、跌停8、炸板率22.1%、中位+3.42%、首板96", "退潮后强修复，老题材集体回锅", "商业航天18首板(x6.0)、低空16(x5.3)、人形机器15(x5.0)、消费电子15、军工14；电科网安4板；2板9只", "修复", "add", "B3修复：商业航天/低空领涨，等次日2板"),
 ("12-09", "修复次日分化：涨停109→51、中位+3.42%→-1.41%、昨涨停中位-0.60%", "缩量，量子/信息安全接力", "量子科技9首板(x9.0)+电科网安5板(40.9亿)、信息安全9；中国长城52.7亿、神州信息28亿；商业航天18→2、低空16→4（一日游）；中际-3.0%、新易盛-4.2%", "混沌", "fix", "环境不够：量子是候选，等次日2板"),
 ("12-10", "缩量整理：涨停51→60、跌停3、中位+1.28%、无≥8首板题材", "混沌，量子/信息安全退潮", "电科网安5板断(+3.95%)、中国长城-1.8%、常山北明+0.6%(107.6亿)；低空7首板反抽；西安饮食4板", "混沌", "fail", "无主线：空仓观察"),
 ("12-11", "混沌延续：涨停57、跌停8、中位+0.18%、首板43", "无切，消费独苗", "西安饮食5板(1.4亿缩量)；常山北明-6.2%(124.3亿放量下跌)、拓维跌停；电科网安+5.0%；无≥8首板题材", "混沌", "fail", "无方向：空仓等"),
]

# ---------- 题材热力 ----------
rows = list(csv.DictReader(open("docs/timeline/data/theme_matrix.csv")))
themes = []
seen = []
for r in rows:
    if r["theme"] not in seen:
        seen.append(r["theme"])
for t in seen:
    vals = [int(next(r["fb"] for r in rows if r["theme"] == t and r["date"][5:] == d)) for d in days]
    if max(vals) >= 10:
        themes.append({"name": t, "v": vals})

panel = [{"d": s["date"][5:], "zt": s["n_zt"], "dt": s["n_dt"], "fb": s["n_fb"],
          "h": s["max_streak"], "amt": s["amount_yi"], "med": s["prev_zt_med"]} for s in summary]

def env_svg(panel, days):
    W, H, base = 1180, 150, 78
    slot = W / len(panel)
    bw = slot * 0.62
    mxz = max(p["zt"] for p in panel) or 1
    mxd = max(p["dt"] for p in panel) or 1
    out = [f'<svg viewBox="0 0 {W} {H}" width="100%" height="150" preserveAspectRatio="none">']
    out.append(f'<line x1="0" y1="{base}" x2="{W}" y2="{base}" stroke="#2a3244" stroke-width="1"/>')
    for i, p in enumerate(panel):
        x = i * slot + (slot - bw) / 2
        hz = max(2, p["zt"] / mxz * 62)
        hd = max(2, p["dt"] / mxd * 62)
        out.append(f'<rect x="{x:.1f}" y="{base - hz:.1f}" width="{bw:.1f}" height="{hz:.1f}" fill="#ff4d4f" rx="1.5"/>')
        out.append(f'<rect x="{x:.1f}" y="{base:.1f}" width="{bw:.1f}" height="{hd:.1f}" fill="#3ecf8e" rx="1.5"/>')
        if i % 4 == 0:
            anchor = "end" if i > len(panel) - 4 else "middle"
            out.append(f'<text x="{x + bw/2:.1f}" y="{base + 74:.1f}" fill="#8b95a8" font-size="10" text-anchor="{anchor}">{p["d"]}</text>')
    out.append(f'<text x="0" y="14" fill="#8b95a8" font-size="11">涨停最高 {mxz}</text>')
    out.append(f'<text x="{W}" y="14" fill="#8b95a8" font-size="11" text-anchor="end">下方绿柱=跌停，上方红柱=涨停，每列一个交易日</text>')
    out.append('</svg>')
    return "".join(out)


LIFE = [
 ("文字辈/传媒(一)", "10-09", "10-12", "10-16", "10-19 新华传媒断板", "5板 慈文/百洋", "6日"),
 ("低空经济", "10-16", "10-16", "10-16", "10-22 东安跌停", "4板 东安动力", "4日"),
 ("机器人/人形", "10-16", "10-23", "10-23", "11-12 高位分歧", "6板 大业股份", "18日"),
 ("羊字辈(名字辈)", "10-26", "10-30", "11-02", "11-04 指数放量抽血", "4板 光洋/东方海洋", "6日"),
 ("商业航天", "10-29", "—", "11-09(二波)", "10-30 一日游", "2板 上海沪工", "脉冲2次"),
 ("AI应用/短剧", "11-02", "—", "11-02", "11-03 首板断档", "5板 浙文影业", "1日"),
 ("光伏", "11-04", "11-05", "11-05", "11-11 闽发断板", "7板 闽发铝业", "5日"),
 ("东字辈", "11-06", "11-09", "11-10", "11-13 大东方跌停", "5板 大东方/日出", "5日"),
 ("传媒短剧(避险)", "11-13", "—", "11-16", "11-17 文投跌停", "4板 北纬科技", "3日"),
 ("光刻机/半导体材料", "11-17", "11-19 换核心", "11-23 盛剑5板", "11-24 断板", "5板 盛剑科技", "6日"),
 ("算力/东数西算", "11-18", "—", "11-18", "11-19 一日游(1/15晋级)", "3板 真视通", "2日"),
 ("机器人（二波）", "11-23", "11-24（9只2板）", "11-25 中京5板", "—（扩散已断）", "5板 中京电子", "3日+"),
 ("医药/消费（防御）", "11-25", "—", "11-25", "11-26 医药一日游", "—（首板10）", "1日"),
 ("算力/半导体（主升）", "11-26", "11-27（79只首板）", "11-27", "12-01 龙头补跌", "6板 克来机电", "4日"),
 ("机器人/高端装备（三波）", "11-30", "待验证", "11-30", "12-01 克来跌停", "5板 全筑股份", "2日"),
 ("稀土/有色", "12-01", "—", "12-01", "12-02 稀土熄火", "—（首板9）", "1日"),
 ("算力/信创（二波）", "12-02", "—", "12-02", "12-03 证通6板断", "6板 证通电子", "1日"),
 ("信息安全/信创", "12-03", "—", "12-03", "12-04 首板次日大面", "—（首板16）", "1日"),
 ("商业航天/低空（回锅）", "12-08", "—", "12-08", "12-09 首板18→2", "4板 电科网安", "1日"),
 ("量子/信息安全", "12-09", "—", "12-09", "12-10 电科5板断", "5板 电科网安", "1日"),
]

html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>节点复盘看板 · 2026-10-16 → 11-17</title>
<style>
:root{{
  --bg:#0b0e14; --panel:#11151f; --panel2:#151a26; --line:#232a3a;
  --txt:#d8dee9; --dim:#8b95a8; --acc:#5aa9ff; --ok:#3ecf8e; --warn:#f2b544; --bad:#ff5d5d;
  --up:#ff4d4f; --down:#3ecf8e;
}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--txt);
  font:14px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}}
.wrap{{max-width:1240px;margin:0 auto;padding:36px 22px 80px}}
h1{{font-size:26px;margin:0 0 6px;letter-spacing:.5px}}
h2{{font-size:16px;margin:48px 0 14px;color:var(--dim);font-weight:600;letter-spacing:1px}}
h2::before{{content:"";display:inline-block;width:3px;height:14px;background:var(--acc);
  margin-right:9px;vertical-align:-2px;border-radius:2px}}
.sub{{color:var(--dim);font-size:13px}}
.kpis{{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:26px 0 8px}}
.kpi{{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}}
.kpi b{{display:block;font-size:22px;color:#fff;font-weight:600}}
.kpi span{{color:var(--dim);font-size:12px}}
.cards{{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}}
.card{{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--bad);
  border-radius:8px;padding:13px 15px}}
.card .t{{font-weight:600;color:#fff;margin-bottom:5px}}
.card .m{{color:var(--dim);font-size:12.5px;line-height:1.6}}
.card .m em{{color:var(--warn);font-style:normal}}

/* timeline */
.tl{{border:1px solid var(--line);border-radius:10px;overflow:hidden}}
.row{{display:grid;grid-template-columns:76px 1.05fr 1.05fr 1.6fr 74px;gap:0;
  border-top:1px solid var(--line);background:var(--panel)}}
.row:first-child{{border-top:0}}
.row>div{{padding:11px 13px;font-size:13px;border-left:1px solid rgba(255,255,255,.04)}}
.row>div:first-child{{border-left:0;font-variant-numeric:tabular-nums;color:#fff;font-weight:600}}
.row:nth-child(even){{background:var(--panel2)}}
.row .old{{color:#c3cad8}}
.row .new{{color:#e8edf6}}
.row .tag{{display:inline-block;padding:1px 8px;border-radius:99px;font-size:11.5px;
  border:1px solid;white-space:nowrap}}
.t-启动{{color:#7fd1ff;border-color:#2b5c7d;background:#0f2130}}
.t-确认{{color:var(--ok);border-color:#1f5c43;background:#0f231b}}
.t-主升{{color:#ffd166;border-color:#6b5320;background:#241c0a}}
.t-切换{{color:#c9a7ff;border-color:#4b3a6e;background:#1a1428}}
.t-分歧{{color:var(--warn);border-color:#5d4a1f;background:#221b0c}}
.t-证伪{{color:var(--bad);border-color:#6a2a2a;background:#240f0f}}
.t-退潮{{color:#ff9f6e;border-color:#6b3a22;background:#241309}}
.t-坍缩{{color:#ff7b7b;border-color:#7a2626;background:#2a0f0f}}
.flag{{font-size:11px;color:var(--dim);margin-top:3px}}
.flag.fix{{color:var(--warn)}} .flag.fail{{color:var(--bad)}} .flag.add{{color:var(--acc)}}

/* heatmap */
.hm{{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--panel)}}
table{{border-collapse:collapse;width:100%;font-size:12px}}
th,td{{padding:6px 4px;text-align:center;white-space:nowrap}}
th.d{{color:var(--dim);font-weight:500;font-size:11px}}
td.name,th.name{{text-align:left;padding-left:12px;color:#c8d0de;position:sticky;left:0;
  background:var(--panel);z-index:2;min-width:104px;font-size:11.5px}}
tr:nth-child(even) td.name{{background:var(--panel2)}}
td.c{{border-radius:3px;font-variant-numeric:tabular-nums;color:#fff;min-width:30px}}
td.c.z{{color:#3a4254}}
.legend{{display:flex;gap:14px;align-items:center;color:var(--dim);font-size:12px;margin-top:10px}}
.sw{{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:5px}}

/* env bars */
.env{{display:grid;grid-template-columns:repeat(29,1fr);gap:2px;align-items:end;height:70px;margin-top:8px}}
.env i{{display:block;border-radius:2px 2px 0 0}}
.env .up{{background:var(--up)}} .env .dn{{background:var(--down)}}

/* life */
.life td{{padding:8px 10px;font-size:12.5px}}
.life th{{padding:8px 10px;color:var(--dim);font-weight:500;font-size:12px;border-bottom:1px solid var(--line)}}
.life tr:nth-child(even){{background:var(--panel2)}}
.life td.s1{{color:var(--acc)}} .life td.s2{{color:var(--ok)}} .life td.s3{{color:var(--bad)}}

.note{{color:var(--dim);font-size:12px;margin-top:14px;line-height:1.8}}
.note b{{color:#c8d0de}}
.vfy{{display:grid;grid-template-columns:1.05fr .95fr;gap:14px;margin-top:6px}}
.vbox{{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px 10px}}
.vbig{{font-size:46px;font-weight:700;color:var(--warn);line-height:1.1;padding:14px 4px 0}}
.vbig span{{font-size:15px;color:var(--dim);font-weight:400;margin-left:8px}}
.vlist{{list-style:none;padding:0 4px;margin:8px 0 10px}}
.vlist li{{font-size:12.5px;color:#c3cad8;padding:4px 0;border-top:1px dashed rgba(255,255,255,.06)}}
.vlist li b{{color:#fff}}
.vt td{{padding:6px 10px;font-size:12.5px;text-align:left}}
.vt tr:nth-child(even){{background:var(--panel2)}}
.vt .neg{{color:var(--down)}} .vt .pos{{color:var(--up)}}
@media(max-width:860px){{
  .row{{grid-template-columns:60px 1fr;}}
  .row>div:nth-child(3),.row>div:nth-child(4){{grid-column:2}}
  .row>div{{border-left:0}}
  .kpis{{grid-template-columns:repeat(2,1fr)}}
}}
</style>
</head>
<body>
<div class="wrap">
  <h1>节点复盘看板</h1>
  <div class="sub">2026-10-16 → 12-11 · 高低切 / 扩散 / 证伪 &nbsp;|&nbsp; 数据：astock 全市场日线重算（5,400+ 只）</div>

  <div class="kpis">
    <div class="kpi"><b>41</b><span>交易日（你写了 22 天 + 19 天验证）</span></div>
    <div class="kpi"><b>15</b><span>处需要修正（含 5 处方向性）</span></div>
    <div class="kpi"><b>9.0×</b><span>11-17 光刻机首板 lift</span></div>
    <div class="kpi"><b>5</b><span>处方向性错误（不是细节）</span></div>
  </div>

  <h2>五处修正 + 一条新规律</h2>
  <div class="cards">
    <div class="card"><div class="t">① 光刻机：9→1→6→0，方向始终没立住</div>
      <div class="m">11-17 <em>9 只首板</em>（不是独苗）→ 11-18 只剩 <em>1/9</em> → 11-19 换核心复活（盛剑 3 板 + 6 只新首板）→ 11-20 <em>6 只全灭</em>，只剩盛剑 4 板独走。<em>载体在，方向不在。</em></div></div>
    <div class="card"><div class="t">② 10-19 低空也不是独苗</div>
      <div class="m">低空的启动日是 <em>10-16（20 只首板）</em>；10-19 二板只有 9 只，低空链占 <em>7 只</em>（万丰奥威、东安、京城、保隆、文灿、长春一东、海洋王）。原稿把启动日漏了，把梯队说成独苗。</div></div>
    <div class="card"><div class="t">③ 文投控股是停牌，不是断板</div>
      <div class="m">11-12、11-13 <em>停牌无成交</em>；11-16 复牌首日 <em>+19.11%</em>（39.6 亿，无涨跌幅），11-17 跌停。原稿“断板→反包→二连”连续错三天。</div></div>
    <div class="card"><div class="t">④ 10-28 是涨停坍缩日</div>
      <div class="m">当天涨停仅 <em>8 家</em>、首板 <em>1 只</em>、炸板率 63.6%，前一日 46 家。不是“机器人延续 / 羊字辈强化”，而是只剩襄阳 5 板、光洋 3 板两个活口。</div></div>
    <div class="card"><div class="t">⑤ 新规律：冰点修复是赔率最高的一格</div>
      <div class="m">11-20 中位 −5.08%、跌停 69、5,193 家下跌 → 11-23 涨停 145、机器人 <em>43 只首板</em>、昨涨停中位 +9.99% → 11-24 <em>9 只 2 板</em>晋级。三天，从恐慌到确认；前提是恐慌日敢空仓等。</div></div>
    <div class="card"><div class="t">⑥ 首板断档 ≠ 方向证伪</div>
      <div class="m">11-03 AI 应用首板 0，但 <em>6 只 2 板晋级</em>（文投/浙文/龙版/大晟/奥飞/电魂），11-04 继续 3 板。证伪要“首板断档 + 中位核按钮 + 核心断板不修复”三件事同时发生。</div></div>
  </div>

  <h2>时间线：旧载体 → 切 → 新方向与扩散</h2>
  <div class="tl">
    <div class="row" style="background:#0e1320;color:var(--dim);font-size:12px">
      <div>日期</div><div>旧载体状态</div><div>高低切动作</div><div>新方向 / 扩散由谁带来</div><div>判定</div>
    </div>
"""

for d, old, sw, new, tag, flag, note in TL:
    html += f"""    <div class="row">
      <div>{d}</div>
      <div class="old">{old}</div>
      <div>{sw}</div>
      <div class="new">{new}{f'<div class="flag {flag}">{note}</div>' if note else ''}</div>
      <div><span class="tag t-{tag}">{tag}</span></div>
    </div>
"""

html += """  </div>
  <div class="note"><b>读法：</b>“判定”是我按数据重判的结果——<span style="color:#7fd1ff">启动</span>（身位+批量首板首次同现）、<span style="color:#3ecf8e">确认</span>（次日仍有 2 板晋级）、<span style="color:#ffd166">主升</span>、<span style="color:#f2b544">分歧</span>、<span style="color:#ff5d5d">证伪</span>、<span style="color:#ff9f6e">退潮</span>。黄色小字是与原稿的差异点。</div>

  <h2>验证：光刻机 9→1→6→0，机器人 43→9</h2>
  <div class="vfy">
    <div class="vbox">
      <table class="vt" style="width:100%">
        <tr><td style="color:var(--dim)">11-17 首板（光刻机/半导体材料）</td><td style="color:var(--dim)">11-18</td></tr>
        <tr><td>盛剑科技</td><td class="pos"><b>2 板（一字 22.90）</b></td></tr>
        <tr><td>联合化学</td><td class="pos">+13.3%（未封板）</td></tr>
        <tr><td>海立股份</td><td class="pos">+4.6%</td></tr>
        <tr><td>江化微</td><td class="neg">−0.5%</td></tr>
        <tr><td>西陇科学</td><td class="neg">−1.0%</td></tr>
        <tr><td>国林科技</td><td class="neg">−5.2%</td></tr>
        <tr><td>格林达</td><td class="neg">−5.3%</td></tr>
        <tr><td>东方嘉盛</td><td class="neg">−5.4%</td></tr>
        <tr><td>永新光学</td><td class="neg">−9.8%</td></tr>
      </table>
    </div>
    <div class="vbox">
      <div class="vbig">1 / 9<span>光刻机 · 11-18 晋级率 11%</span></div>
      <ul class="vlist">
        <li><b>11-19 换核心复活：</b>盛剑科技 3 板、华东 5 板炸、板块再出 6 只新首板。</li>
        <li><b>11-20 又全灭：</b>那 6 只首板 <b>0 晋级</b>（海立 −8.4、江化微 −7.7、兴欣 −8.1），只剩盛剑 4 板独走。<b>载体在，方向不在。</b></li>
        <li><b>算力才是真一日游：</b>11-18 十五只首板 → 11-19 只活 1 只（1/15 = 7%）。</li>
        <li><b>对照：机器人 43 → 9（21%）</b>，是本窗口最高晋级率；冰点修复之后的第一波扩散，质量明显更高。</li>
        <li><b>换核心三信号：</b>老核心断板 + 新核心晋级 + 板块新首板 ≥5。三条同时出现 = 载体没死；但 11-20 证明：<b>换核心只保证不死，不保证能做大</b>。</li>
        <li><b>买点结论：</b>看到批量首板才追＝最后一棒；确认要等次日 2 板。</li>
      </ul>
    </div>
  </div>

  <h2>题材扩散热力：首板数 × 日期</h2>
  <div class="hm"><table id="hm"><thead><tr><th class="name">题材</th>"""

for d in days:
    html += f'<th class="d">{d[3:]}</th>'
html += "</tr></thead><tbody></tbody></table></div>"
html += """<div class="legend"><span><i class="sw" style="background:#1b2230"></i>0</span>
<span><i class="sw" style="background:#2b4a6b"></i>3</span>
<span><i class="sw" style="background:#3f6fa8"></i>8</span>
<span><i class="sw" style="background:#6a9fe0"></i>15</span>
<span><i class="sw" style="background:#a8ccff"></i>25+</span>
<span style="margin-left:auto">纵向看“扩散有没有来”，横向看“扩散撑了几天”</span></div>

<h2>环境：涨停 / 跌停家数</h2>
<div class="envsvg">{env_svg(panel, days)}</div>
<div class="note">关键读数：跌停 <b>79</b>（11-17）→ 46（11-18）→ 76（11-19）→ 69（11-20）→ <b style="color:#3ecf8e">8</b>（11-23）→ <b>4</b>（11-24）；涨停 37 → 39 → 25 → 28 → <b>145</b> → 54。<b>11-20 是冰点，11-23 是修复</b>（机器人 43 首板），<b>11-24 转分歧</b>（炸板率 64%，跌停仅 4 家），<b style="color:#ff5d5d">11-25 退潮</b>（跌停 49、中位 −3.78%），<b style="color:#3ecf8e">11-26 弱修复</b>（跌停 12、昨涨停中位 +3.47%），<b style="color:#ffd166">11-27 主升</b>（涨停 425、中位 +6.90%），<b style="color:#ffd166">11-30 主升延续但换手</b>（涨停 216、跌停 0、量 2.29 万亿），<b style="color:#ff5d5d">12-01 主升结束</b>（涨停 57、跌停 18、算力龙头 −7~−8%），<b style="color:#3ecf8e">12-02 科技反包</b>（涨停 81、跌停 4、首板 70），<b style="color:#ff9f6e">12-03 高低切</b>（高度 6→3、首板 79），<b style="color:#ff5d5d">12-04 冰点</b>（跌停 71、中位 −4.32%），<b style="color:#ff9f6e">12-07 退潮</b>（跌停 50 > 涨停 49），<b style="color:#3ecf8e">12-08 修复</b>（涨停 109、跌停 8），<b style="color:#f2b544">12-09 分化</b>（涨停 51），<b>12-10/12-11 混沌</b>（连续两天无 ≥8 首板题材，涨停 57–60）。</div>

<h2>换一个视角：载体生命周期</h2>
<div class="hm" style="padding:4px 6px">
<table class="life"><thead><tr>
<th class="name">载体</th><th>启动</th><th>确认</th><th>高潮</th><th>死亡</th><th>最高板</th><th>存活</th>
</tr></thead><tbody>
"""

for name, s1, s2, s3, s4, s5, s6 in LIFE:
    html += f'<tr><td class="name">{name}</td><td class="s1">{s1}</td><td class="s2">{s2}</td><td>{s3}</td><td class="s3">{s4}</td><td>{s5}</td><td>{s6}</td></tr>\n'

html += """</tbody></table></div>
<div class="note"><b>两条规律：</b>① 活过 5 天的载体都有“身位 + 2 板梯队”（机器人、光伏、东字辈）；只有首板没有 2 板的（商业航天、AI 应用第一波）全部一日游或脉冲。② 名字辈存活期永远 ≤ 6 天，死法都是指数放量（11-04）或核心断板（11-13），不是故事讲完。</div>

<h2>数据口径与存疑</h2>
<div class="note">
<b>口径：</b>涨停=收盘≥涨停价；主板10%、ST 5%、创业板/科创板20%、北交所30%；首板=当日涨停且前一日未涨停；新股上市6日内剔除。<br>
<b>校准：</b>11-16 本表涨停30/跌停71，与 11-16 复盘（TDX 33/70）误差 ≤3 家；11-09~11-13 逐日误差 ≤5 家。11-17 于 11-18 重新同步（涨停 35→37、跌停 75→79）；11-18 于 11-19 二次同步（涨停 38→39、首板 30→31）；11-19 于 17:35 补齐；11-20 于 15:36 补齐；11-23 由定时同步补齐；11-24 于 19:35 补齐；11-25 由定时同步补齐；11-26 于 17:23 并行补齐；11-27 于 15:20 并行补齐；11-30 于 21:12、12-01 于 18:25、12-02 于 18:59、12-03 于 15:34 并行补齐；12-04 定时同步；12-07 先走 TDX 批量接口（5,199 只/5 分钟）再补齐到 5,532 只；12-08、12-09、12-10/11 同法（一次 fetch 取两天，再补北交所）。<br>
<b>存疑：</b>10-28 有 3 只主板股收盘价高于涨停价（+11.4%~+13.4%），已剔除，当日真实涨停约 11 家；10-27 成交 8,059 亿异常低（约为前后日一半），未用于量能判断；文投 11-16 +19.11% 判为停牌复牌首日（无涨跌幅），不计入连板。<br>
<b>声明：</b>盘面复盘与方法论校准，不构成投资建议。
</div>
</div>

<script>
const THEMES = __THEMES__;
const PANEL = __PANEL__;
const DAYS = __DAYS__;

function heat(v){{
  if(!v) return "#1b2230";
  if(v>=25) return "#a8ccff";
  if(v>=15) return "#6a9fe0";
  if(v>=8)  return "#3f6fa8";
  if(v>=3)  return "#2b4a6b";
  return "#22303f";
}}
const tb=document.querySelector("#hm tbody");
THEMES.forEach(t=>{{
  const tr=document.createElement("tr");
  const td0=document.createElement("td"); td0.className="name"; td0.textContent=t.name;
  tr.appendChild(td0);
  t.v.forEach((v,i)=>{{
    const td=document.createElement("td");
    td.className="c"+(v?"":" z");
    td.style.background=heat(v);
    td.textContent=v? v : "·";
    td.title=DAYS[i]+" · "+t.name+" 首板 "+v;
    tr.appendChild(td);
  }});
  tb.appendChild(tr);
}});

</script>
</body>
</html>
"""

html = html.replace("{env_svg(panel, days)}", env_svg(panel, days))
html = html.replace("__THEMES__", json.dumps(themes, ensure_ascii=False))
html = html.replace("__PANEL__", json.dumps(panel, ensure_ascii=False))
html = html.replace("__DAYS__", json.dumps(days, ensure_ascii=False))
open("docs/timeline/index.html", "w").write(html)
print("written", len(html))
