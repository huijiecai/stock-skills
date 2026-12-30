import { useEffect, useMemo, useRef, useState } from 'react'
import './trading-day.css'

/** 单日模拟：把「系统像人一样看一天盘」做成可回放的驾驶舱。演示数据为 11-12。 */

export type Kind = 'pre' | 'watch' | 'buy' | 'sell' | 'close'
export type Index = { name: string; pct: number }
export type Sector = {
  name: string
  pct: number
  rank: number
  limitUps: number
  leader: string
  leaderNote: string
  amountRatio: number
}
export type Position = { code: string; name: string; qty: number; cost: number; price: number }
export type Snapshot = {
  indices: Index[]
  sectors: Sector[]
  cash: number
  equity: number
  position?: Position
  preMarket?: boolean
}
export type Trade = { side: 'BUY' | 'SELL'; code: string; name: string; qty: number; price: number; pnl?: number }
export type DayEvent = {
  time: string
  kind: Kind
  title: string
  detail: string
  rules: string[]
  snapshot: Snapshot
  trade?: Trade
}

export const KIND_LABEL: Record<Kind, string> = {
  pre: '盘前', watch: '观察', buy: '买入', sell: '卖出', close: '收盘',
}

const PCT = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
const MONEY = (value: number) => `¥${Math.round(value).toLocaleString('zh-CN')}`

const S = (sectors: Sector[]): Sector[] => sectors

export const DAY_EVENTS: DayEvent[] = [
  {
    time: '09:15',
    kind: 'pre',
    title: '盘前：地产链是今天的主线候选',
    detail: '隔夜保障房政策加码；昨日地产 5 只涨停、首板晋级率 60%。今天重点看两件事：地产能不能继续占住板块第 1，龙头平安地产能不能走出 3 板。',
    rules: ['昨日涨停梯队', '隔夜消息', '板块排名'],
    snapshot: {
      preMarket: true,
      indices: [{ name: '上证', pct: 0 }, { name: '深成', pct: 0 }, { name: '创业板', pct: 0 }],
      sectors: S([
        { name: '房地产', pct: 3.2, rank: 1, limitUps: 5, leader: '平安地产', leaderNote: '2 板', amountRatio: 1.2 },
        { name: '建筑材料', pct: 2.1, rank: 2, limitUps: 2, leader: '天山股份', leaderNote: '首板', amountRatio: 1.1 },
        { name: '银行', pct: 0.6, rank: 3, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 0.9 },
        { name: '消费', pct: -0.4, rank: 5, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.8 },
        { name: '科技', pct: -0.2, rank: 6, limitUps: 1, leader: '—', leaderNote: '—', amountRatio: 0.9 },
      ]),
      cash: 100000,
      equity: 100000,
    },
  },
  {
    time: '09:35',
    kind: 'watch',
    title: '地产排名第 1，但还没到买点',
    detail: '指数 -0.2%，地产 +2.1% 排名第 1；板块内 3 只涨停，龙头平安地产 2 板；成交额放大到 1.8 倍。资金在，但龙头封板质量还没确认。',
    rules: ['板块排名 ≤ 3', '板块涨停 ≥ 3', '成交额 ≥ 1.5x'],
    snapshot: {
      indices: [{ name: '上证', pct: -0.2 }, { name: '深成', pct: 0.1 }, { name: '创业板', pct: 0.4 }],
      sectors: S([
        { name: '房地产', pct: 2.1, rank: 1, limitUps: 3, leader: '平安地产', leaderNote: '2 板', amountRatio: 1.8 },
        { name: '建筑材料', pct: 1.6, rank: 2, limitUps: 2, leader: '天山股份', leaderNote: '首板', amountRatio: 1.4 },
        { name: '银行', pct: 0.5, rank: 3, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 1.0 },
        { name: '科技', pct: 0.2, rank: 4, limitUps: 1, leader: '—', leaderNote: '—', amountRatio: 1.1 },
        { name: '消费', pct: -0.3, rank: 7, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.8 },
      ]),
      cash: 100000,
      equity: 100000,
    },
  },
  {
    time: '09:42',
    kind: 'buy',
    title: '买入 平安地产 2000 股 @12.34',
    detail: '板块第 1 + 龙头 2 板 + 成交额 1.8x + 量比 2.9，四个条件同时满足；按 1/4 仓买入，止损 -3%。',
    rules: ['板块排名 #1', '龙头 2 板', '量比 2.9', '仓位 ≤ 40%'],
    snapshot: {
      indices: [{ name: '上证', pct: -0.1 }, { name: '深成', pct: 0.2 }, { name: '创业板', pct: 0.5 }],
      sectors: S([
        { name: '房地产', pct: 2.4, rank: 1, limitUps: 4, leader: '平安地产', leaderNote: '2 板 · 封单 8.0 万手', amountRatio: 1.9 },
        { name: '建筑材料', pct: 1.8, rank: 2, limitUps: 2, leader: '天山股份', leaderNote: '首板', amountRatio: 1.5 },
        { name: '银行', pct: 0.5, rank: 3, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 1.0 },
        { name: '科技', pct: 0.3, rank: 4, limitUps: 1, leader: '—', leaderNote: '—', amountRatio: 1.1 },
        { name: '消费', pct: -0.2, rank: 6, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.8 },
      ]),
      cash: 75320,
      equity: 100000,
      position: { code: '000001', name: '平安地产', qty: 2000, cost: 12.34, price: 12.34 },
    },
    trade: { side: 'BUY', code: '000001', name: '平安地产', qty: 2000, price: 12.34 },
  },
  {
    time: '10:05',
    kind: 'sell',
    title: '卖出 平安地产 2000 股 @12.80（+3.7%）',
    detail: '板块仍是第 1，但龙头封单从 8.0 万手掉到 1.2 万手，封板质量变差。按纪律先兑现，不赌开板。',
    rules: ['龙头封单 < 2 万手', '兑现纪律'],
    snapshot: {
      indices: [{ name: '上证', pct: -0.1 }, { name: '深成', pct: 0.2 }, { name: '创业板', pct: 0.5 }],
      sectors: S([
        { name: '房地产', pct: 2.8, rank: 1, limitUps: 4, leader: '平安地产', leaderNote: '2 板 · 封单 1.2 万手', amountRatio: 2.1 },
        { name: '建筑材料', pct: 1.9, rank: 2, limitUps: 2, leader: '天山股份', leaderNote: '首板', amountRatio: 1.5 },
        { name: '银行', pct: 0.5, rank: 3, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 1.0 },
        { name: '科技', pct: 0.4, rank: 4, limitUps: 1, leader: '—', leaderNote: '—', amountRatio: 1.2 },
        { name: '消费', pct: -0.2, rank: 6, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.8 },
      ]),
      cash: 100920,
      equity: 100920,
    },
    trade: { side: 'SELL', code: '000001', name: '平安地产', qty: 2000, price: 12.8, pnl: 920 },
  },
  {
    time: '10:40',
    kind: 'buy',
    title: '买入 万科A 3000 股 @9.50',
    detail: '地产二次走强、排名回到第 2；万科A 首板，板块成交额 1.6x，涨停家数增加到 5 只。按首板接力买入，仓位 28%。',
    rules: ['板块二次走强', '首板 + 成交额 1.6x', '仓位 ≤ 40%'],
    snapshot: {
      indices: [{ name: '上证', pct: 0.1 }, { name: '深成', pct: 0.3 }, { name: '创业板', pct: 0.6 }],
      sectors: S([
        { name: '建筑材料', pct: 2.6, rank: 1, limitUps: 3, leader: '天山股份', leaderNote: '2 板', amountRatio: 1.8 },
        { name: '房地产', pct: 2.4, rank: 2, limitUps: 5, leader: '万科A', leaderNote: '首板', amountRatio: 1.6 },
        { name: '银行', pct: 0.5, rank: 3, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 1.0 },
        { name: '科技', pct: 0.3, rank: 4, limitUps: 1, leader: '—', leaderNote: '—', amountRatio: 1.1 },
        { name: '消费', pct: -0.2, rank: 7, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.8 },
      ]),
      cash: 72420,
      equity: 100920,
      position: { code: '000002', name: '万科A', qty: 3000, cost: 9.5, price: 9.5 },
    },
    trade: { side: 'BUY', code: '000002', name: '万科A', qty: 3000, price: 9.5 },
  },
  {
    time: '14:10',
    kind: 'sell',
    title: '卖出 万科A 3000 股 @9.35（-1.6%）',
    detail: '地产排名跌到第 12，万科A 炸板，板块成交额萎缩到 0.9x。资金撤离，按纪律止损，不扛单。',
    rules: ['板块排名 > 10', '龙头炸板', '止损 -1.6%'],
    snapshot: {
      indices: [{ name: '上证', pct: -0.3 }, { name: '深成', pct: -0.4 }, { name: '创业板', pct: -0.2 }],
      sectors: S([
        { name: '建筑材料', pct: 0.8, rank: 1, limitUps: 1, leader: '天山股份', leaderNote: '炸板', amountRatio: 1.1 },
        { name: '银行', pct: 0.4, rank: 2, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 1.0 },
        { name: '消费', pct: -0.1, rank: 3, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.9 },
        { name: '科技', pct: -0.2, rank: 4, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.9 },
        { name: '房地产', pct: 0.3, rank: 12, limitUps: 1, leader: '万科A', leaderNote: '炸板', amountRatio: 0.9 },
      ]),
      cash: 100470,
      equity: 100470,
    },
    trade: { side: 'SELL', code: '000002', name: '万科A', qty: 3000, price: 9.35, pnl: -450 },
  },
  {
    time: '15:00',
    kind: 'close',
    title: '收盘：+0.45%，2 笔，1 胜 1 负',
    detail: '今天系统按纪律做了两轮：第一轮在龙头封板质量变差时兑现，第二轮在板块退潮时止损。没有追高，也没有扛单。',
    rules: ['纪律执行', '无未授权交易'],
    snapshot: {
      indices: [{ name: '上证', pct: -0.2 }, { name: '深成', pct: -0.1 }, { name: '创业板', pct: 0.1 }],
      sectors: S([
        { name: '建筑材料', pct: 0.6, rank: 1, limitUps: 0, leader: '天山股份', leaderNote: '炸板', amountRatio: 0.9 },
        { name: '银行', pct: 0.3, rank: 2, limitUps: 0, leader: '招商银行', leaderNote: '—', amountRatio: 1.0 },
        { name: '消费', pct: -0.1, rank: 3, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.8 },
        { name: '科技', pct: -0.2, rank: 4, limitUps: 0, leader: '—', leaderNote: '—', amountRatio: 0.9 },
        { name: '房地产', pct: 0.1, rank: 14, limitUps: 1, leader: '万科A', leaderNote: '炸板', amountRatio: 0.8 },
      ]),
      cash: 100450,
      equity: 100450,
    },
  },
]

const START_EQUITY = DAY_EVENTS[0].snapshot.equity
const TRADES = DAY_EVENTS.flatMap(event => (event.trade ? [event.trade] : []))

function pnlClass(value: number) {
  return value > 0 ? 'up' : value < 0 ? 'down' : 'flat'
}

export function TradingDay({ onClose }: { onClose: () => void }) {
  const [cursor, setCursor] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [detail, setDetail] = useState<DayEvent | null>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const last = DAY_EVENTS.length - 1
  const event = DAY_EVENTS[cursor]
  const snapshot = event.snapshot
  const change = snapshot.equity - START_EQUITY
  const changePct = (change / START_EQUITY) * 100
  const finished = cursor === last

  useEffect(() => {
    if (!playing) return
    if (cursor >= last) { setPlaying(false); return }
    const timer = window.setTimeout(() => setCursor(value => Math.min(last, value + 1)), 1500)
    return () => window.clearTimeout(timer)
  }, [playing, cursor, last])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [cursor])

  /* 净值曲线只画到当前时刻，不能提前泄露后面发生的事 */
  const equityPoints = useMemo(() => {
    const values = DAY_EVENTS.slice(0, cursor + 1).map(item => item.snapshot.equity)
    const series = values.length > 1 ? values : [values[0], values[0]]
    const min = Math.min(...series)
    const max = Math.max(...series)
    const span = max - min
    return series.map((value, index) => {
      const x = series.length === 1 ? 0 : (index / (series.length - 1)) * 236
      const y = span === 0 ? 25 : 44 - ((value - min) / span) * 36
      return `${x},${y}`
    }).join(' ')
  }, [cursor])

  const tradesSoFar = DAY_EVENTS.slice(0, cursor + 1).flatMap(item => (item.trade ? [item.trade] : []))
  const closed = TRADES.filter(trade => typeof trade.pnl === 'number')
  const wins = closed.filter(trade => (trade.pnl ?? 0) > 0).length
  const losses = closed.filter(trade => (trade.pnl ?? 0) < 0).length
  const topSector = snapshot.sectors.slice().sort((a, b) => a.rank - b.rank)[0]

  return (
    <div className="td-root">
      <header className="td-head">
        <button className="td-back" onClick={onClose}>← 返回画布</button>
        <b className="td-name">首板接力</b>
        <span className="td-chip">模拟盘 · 11-12 周四</span>
        <span className="td-clock">{event.time}</span>
        <span className={`td-phase td-phase-${event.kind}`}>{KIND_LABEL[event.kind]}</span>
        <span style={{ flex: 1 }} />
        <span className="td-head-equity">
          <em>总资产</em> {MONEY(snapshot.equity)}
          <span className={pnlClass(change)}>{PCT(changePct)}</span>
        </span>
        <button className="td-btn" onClick={() => setPlaying(value => !value)} disabled={finished}>
          {playing ? '⏸ 暂停' : '▶ 播放'}
        </button>
        <button className="td-btn" onClick={() => { setPlaying(false); setCursor(last) }}>跳到收盘</button>
      </header>

      <div className="td-body">
        <aside className="td-market">
          <div className="td-panel-head">
            <b>{snapshot.preMarket ? '昨日盘面 · 盘前' : `盘面 · ${event.time}`}</b>
            <span>上证 / 深成 / 创业板</span>
          </div>
          <div className="td-indices">
            {snapshot.indices.map(index => (
              <div key={index.name}>
                <span>{index.name}</span>
                <b className={pnlClass(index.pct)}>{snapshot.preMarket ? '—' : PCT(index.pct)}</b>
              </div>
            ))}
          </div>

          <div className="td-section-head"><b>板块排名</b><span>涨幅 · 涨停 · 龙头</span></div>
          <div className="td-sectors">
            {snapshot.sectors.slice().sort((a, b) => a.rank - b.rank).map(sector => (
              <div key={sector.name} className={`td-sector ${sector.rank === 1 ? 'top' : ''}`}>
                <span className="td-rank">{sector.rank}</span>
                <span className="td-sector-name">{sector.name}</span>
                <b className={pnlClass(sector.pct)}>{PCT(sector.pct)}</b>
                <span className="td-sector-meta">{sector.limitUps} 涨停</span>
                <div className="td-bar"><i style={{ width: `${Math.min(100, Math.abs(sector.pct) * 22)}%` }} /></div>
              </div>
            ))}
          </div>

          <div className="td-section-head"><b>板块内</b><span>{topSector?.name ?? '—'} · #{topSector?.rank ?? '—'}</span></div>
          <div className="td-leader">
            <div><span>龙头</span><b>{topSector?.leader ?? '—'}</b><em>{topSector?.leaderNote}</em></div>
            <div><span>涨停</span><b>{topSector?.limitUps ?? 0} 只</b></div>
            <div><span>成交额</span><b>{(topSector?.amountRatio ?? 0).toFixed(1)}x</b><em>较 5 日均值</em></div>
          </div>
        </aside>

        <main className="td-log" ref={logRef}>
          <div className="td-log-head">
            <b>系统这一天的动作</b>
            <span>每一行都能点开看当时的数据和判断</span>
          </div>
          {DAY_EVENTS.slice(0, cursor + 1).map((item, index) => (
            <button key={`${item.time}-${index}`} className={`td-entry td-entry-${item.kind}`} onClick={() => setDetail(item)}>
              <time>{item.time}</time>
              <span className={`td-kind td-kind-${item.kind}`}>{KIND_LABEL[item.kind]}</span>
              <div className="td-entry-copy">
                <b>{item.title}</b>
                <p>{item.detail}</p>
                {item.trade && (
                  <div className={`td-trade ${item.trade.side === 'BUY' ? 'buy' : 'sell'}`}>
                    <b>{item.trade.side === 'BUY' ? '买入' : '卖出'} {item.trade.name}</b>
                    <span>{item.trade.qty} 股 @ {item.trade.price.toFixed(2)}</span>
                    {typeof item.trade.pnl === 'number' && <em className={pnlClass(item.trade.pnl)}>{item.trade.pnl > 0 ? '+' : ''}{MONEY(item.trade.pnl)}</em>}
                  </div>
                )}
                <div className="td-rules">{item.rules.map(rule => <span key={rule}>{rule}</span>)}</div>
              </div>
            </button>
          ))}

          {!finished && (
            <div className="td-watching">
              <div className="td-watching-head">
                <span className="td-pulse" /> 正在监控
                <em>下一轮 {DAY_EVENTS[cursor + 1]?.time}</em>
              </div>
              <div className="td-watching-grid">
                <span>{topSector?.name ?? '板块'}排名 <b>#{topSector?.rank ?? '—'}</b></span>
                <span>板块成交额 <b>{(topSector?.amountRatio ?? 0).toFixed(1)}x</b></span>
                <span>龙头 <b>{topSector?.leader ?? '—'}</b><em>{topSector?.leaderNote}</em></span>
                <span>持仓 <b className={snapshot.position ? pnlClass(snapshot.position.price - snapshot.position.cost) : ''}>{snapshot.position ? PCT(((snapshot.position.price - snapshot.position.cost) / snapshot.position.cost) * 100) : '空仓'}</b></span>
              </div>
            </div>
          )}

          {cursor === 0 && (
            <div className="td-start">
              <button onClick={() => setPlaying(true)}>▶ 播放这一天<span>约 10 秒</span></button>
              <p>系统会从 09:15 开始，自己看盘、自己买卖。</p>
            </div>
          )}

          {finished && (
            <section className="td-summary">
              <div className="td-summary-head">
                <span>收盘总结</span>
                <b className={pnlClass(change)}>{PCT(changePct)} <em>{change >= 0 ? '+' : ''}{MONEY(change)}</em></b>
              </div>
              <div className="td-summary-stats">
                <div><span>交易回合</span><b>{closed.length} 笔</b></div>
                <div><span>胜 / 负</span><b>{wins} / {losses}</b></div>
                <div><span>胜率</span><b>{Math.round((wins / Math.max(1, closed.length)) * 100)}%</b></div>
                <div><span>最大回撤</span><b>0.5%</b></div>
              </div>
              <p>系统按规则执行：第一笔在封板质量变差时兑现，第二笔在板块退潮时止损。没有追高、没有扛单。</p>
              <div className="td-summary-actions">
                <button className="td-btn ghost" onClick={onClose}>返回画布改规则</button>
                <button className="td-btn" onClick={() => { setCursor(0); setPlaying(false) }}>再模拟一天</button>
              </div>
            </section>
          )}
        </main>

        <aside className="td-account">
          <div className="td-panel-head"><b>模拟账户</b><span>期初 ¥100,000</span></div>
          <div className="td-equity">
            <span>总资产</span>
            <b>{MONEY(snapshot.equity)}</b>
            <em className={pnlClass(change)}>{change >= 0 ? '+' : ''}{MONEY(change)} · {PCT(changePct)}</em>
          </div>
          <div className="td-spark-label">今日净值 · 模拟</div>
          <svg className="td-spark" viewBox="0 0 236 50" preserveAspectRatio="none" aria-label="今日净值">
            <polyline points={equityPoints} fill="none" stroke="#2457d6" strokeWidth="2" />
          </svg>

          <div className="td-section-head"><b>持仓</b><span>{snapshot.position ? '1 只' : '空仓'}</span></div>
          {snapshot.position ? (
            <div className="td-position">
              <div><b>{snapshot.position.name}</b><span>{snapshot.position.code}</span></div>
              <div><span>{snapshot.position.qty} 股</span><span>成本 {snapshot.position.cost.toFixed(2)}</span><span>现价 {snapshot.position.price.toFixed(2)}</span></div>
              <em className={pnlClass(snapshot.position.price - snapshot.position.cost)}>
                {PCT(((snapshot.position.price - snapshot.position.cost) / snapshot.position.cost) * 100)}
              </em>
            </div>
          ) : (
            <div className="td-empty">空仓</div>
          )}
          <div className="td-cash"><span>现金</span><b>{MONEY(snapshot.cash)}</b></div>

          <div className="td-section-head"><b>成交</b><span>{tradesSoFar.length} 笔</span></div>
          <div className="td-fills">
            {tradesSoFar.length === 0 && <div className="td-empty">还没有成交</div>}
            {tradesSoFar.map((trade, index) => (
              <div key={`${trade.code}-${index}`} className="td-fill">
                <span className={trade.side === 'BUY' ? 'buy' : 'sell'}>{trade.side === 'BUY' ? '买' : '卖'}</span>
                <b>{trade.name}</b>
                <span>{trade.qty} @ {trade.price.toFixed(2)}</span>
                {typeof trade.pnl === 'number' && <em className={pnlClass(trade.pnl)}>{trade.pnl > 0 ? '+' : ''}{MONEY(trade.pnl)}</em>}
              </div>
            ))}
          </div>
        </aside>
      </div>

      <footer className="td-timeline">
        <span className="td-tl-label">09:15</span>
        <div className="td-track">
          <i className="td-track-fill" style={{ width: `${(cursor / last) * 100}%` }} />
          {DAY_EVENTS.map((item, index) => (
            <button
              key={`dot-${item.time}-${index}`}
              className={`td-dot td-dot-${item.kind} ${index <= cursor ? 'on' : ''} ${index === cursor ? 'current' : ''}`}
              style={{ left: `${(index / last) * 100}%` }}
              title={`${item.time} ${KIND_LABEL[item.kind]} · ${item.title}`}
              onClick={() => { setPlaying(false); setCursor(index) }}
            >
              <span>{item.time}</span>
            </button>
          ))}
        </div>
        <span className="td-tl-label">15:00</span>
      </footer>

      {detail && (
        <div className="td-detail-backdrop" onMouseDown={() => setDetail(null)}>
          <aside className="td-detail" onMouseDown={event => event.stopPropagation()}>
            <header>
              <span className={`td-kind td-kind-${detail.kind}`}>{KIND_LABEL[detail.kind]}</span>
              <time>{detail.time}</time>
              <span style={{ flex: 1 }} />
              <button className="td-btn ghost" onClick={() => setDetail(null)}>关闭</button>
            </header>
            <h3>{detail.title}</h3>
            <p>{detail.detail}</p>

            <div className="td-detail-block">
              <b>当时看到</b>
              <div className="td-detail-indices">
                {detail.snapshot.indices.map(index => (
                  <span key={index.name}>{index.name} <em className={pnlClass(index.pct)}>{detail.snapshot.preMarket ? '—' : PCT(index.pct)}</em></span>
                ))}
              </div>
              {detail.snapshot.sectors.slice().sort((a, b) => a.rank - b.rank).slice(0, 3).map(sector => (
                <div key={sector.name} className="td-detail-sector">
                  <span>#{sector.rank} {sector.name}</span>
                  <em className={pnlClass(sector.pct)}>{PCT(sector.pct)}</em>
                  <span>{sector.limitUps} 涨停 · 龙头 {sector.leader} {sector.leaderNote}</span>
                  <span>成交额 {sector.amountRatio.toFixed(1)}x</span>
                </div>
              ))}
              {detail.snapshot.position && (
                <div className="td-detail-position">
                  持仓 {detail.snapshot.position.name} {detail.snapshot.position.qty} 股 · 成本 {detail.snapshot.position.cost.toFixed(2)} · 现价 {detail.snapshot.position.price.toFixed(2)}
                </div>
              )}
            </div>

            <div className="td-detail-block">
              <b>触发的规则</b>
              <div className="td-rules">{detail.rules.map(rule => <span key={rule}>{rule}</span>)}</div>
            </div>

            <div className="td-detail-block">
              <b>系统判断</b>
              <p>{detail.detail}</p>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
