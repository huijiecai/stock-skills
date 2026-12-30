import React from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import "./case.css";
// Historical observations from trading-system-lab/case-03.md. Never interpolate missing quotes.
const frames = [
  [
    "10/22 收盘",
    8,
    "−1.27%",
    "建立预案",
    "早盘有 21 只红盘，收盘仅剩 8 只。低空经济组为 4/25。机器人相对抗跌，内部却在收缩。",
    "保留进攻与避险两种解释。明天若指数回升，检查同一组股票的红盘数和中位数能否一起改善。",
  ],
  [
    "10/23 09:35",
    3,
    null,
    "记录弱势",
    "上证 −1.19%，大业 −4%。昨日 7 只首板中 4 只红盘。",
    "分开观察旧组和新增首板。少数股票抗跌不足以确认方向修复。",
  ],
  [
    "10/23 10:30",
    8,
    "−2.89%",
    "等待回升",
    "上证 −2.03%，大业 +4.41%。个股逆势走强。",
    "保留这份快照。指数回升时，比较核心与同伴是否同步走强。",
  ],
  [
    "10/23 11:30",
    8,
    "−3.20%",
    "继续等待",
    "上证回升到 −1.20%，大业升至 +5.93%。原组红盘数没有增加，涨跌幅中位数反而下降。",
    "只有核心走强。尚未观察到群体修复，不把这次指数回升当成买点。",
  ],
  [
    "10/23 13:30",
    18,
    "+0.81%",
    "修复证据增强",
    "上证 −0.30%。昨日 7 只首板全部红盘，低空仅 3/25 红盘。大业在 13:10 首次分钟收在涨停价。",
    "原组广度和中位数同步改善。方向通过这一轮复核，但缺少可成交证据，不能按此前的涨停价补记买入。",
  ],
  [
    "10/23 收盘",
    24,
    "+6.00%",
    "收盘复盘",
    "低空组 11/25 红盘，中位数 −0.17%。两组重叠 3 只。",
    "下午的群体响应支持修复假设。上午等待有当时的依据。两组并不独立，单个案例也无法证明交易收益。",
  ],
];
export default function CaseReplay({ step = 0, onStep, test, version, title }) {
  const [when, n, median, status, fact, reason] = frames[step];
  return (
    <section className="work historic">
      <div className="flex wrap">
        <small>案例回放　/　2026 年 10 月 22–23 日</small>
        <span />
        <button onClick={() => onStep(0)} disabled={!step}>
          <RotateCcw />
          重新开始
        </button>
      </div>
      <h2>机器人分歧后，谁在跟随核心走强？</h2>
      <p>
        按节点交易方法重读历史截面。判断为预写示例，不执行当前草稿、不模拟成交。
      </p>
      <div className="caseGrid">
        <div className="box">
          <div className="flex wrap">
            <b>{when}</b>
            <span />
            <em>{status}</em>
          </div>
          <div className="caseStats">
            <div>
              <small>原组红盘</small>
              <strong>{n} / 28</strong>
            </div>
            <div>
              <small>涨跌幅中位数</small>
              <strong>{median ?? "未记录"}</strong>
            </div>
          </div>
          <h3>当时可见的事实</h3>
          <p>{fact}</p>
          <h3>如何判断</h3>
          <p>{reason}</p>
          <div className="flex wrap">
            <button disabled={!step} onClick={() => onStep(step - 1)}>
              上一时点
            </button>
            <span />
            <small>
              {step + 1} / {frames.length}
            </small>
            <button
              className="primary"
              disabled={step === frames.length - 1}
              onClick={() => onStep(step + 1)}
            >
              {step === frames.length - 1 ? "已到收盘" : "下一时点"}
              <ArrowRight />
            </button>
          </div>
        </div>
        <div className="box">
          <h3>固定组红盘家数</h3>
          <p>
            固定观察 10 月 16–21 日曾涨停的 28
            只人形机器人股，避免每天换成当日赢家。
          </p>
          {frames.slice(0, step + 1).map(([label, count], i) => (
            <button
              key={label}
              className={"barRow " + (i === step ? "selected" : "")}
              onClick={() => onStep(i)}
            >
              {label}
              <span>
                <i style={{ width: (count / 28) * 100 + "%" }} />
              </span>
              {count}
            </button>
          ))}
        </div>
      </div>
      <details open>
        <summary>这段回放检查什么？</summary>
        <p>
          先观察指数和核心，再核对固定组红盘数与中位数。两者一起改善才增加修复判断的依据。个股是否能买，还要单独验证价格、成交和风险。这里没有下单、持仓或卖出记录。
        </p>
        <small>
          资料取自
          trading-system-lab/case-03.md。仅展示记录中的时点，不补造分钟行情。
        </small>
      </details>
      {test && (
        <button className="caseLink" onClick={test}>
          切换到合成规则测试 · {title} v{version}
          <ArrowRight />
        </button>
      )}
    </section>
  );
}
