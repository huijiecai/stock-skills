import { useEffect, useMemo, useState } from 'react'
import { DAY_EVENTS, KIND_LABEL } from './TradingDay'
import './run-workspace.css'

/** 运行工作区：运行列表 + 一键运行 + 自定义试跑 + 运行控制台（演示数据 11-12）。 */

const START_EQUITY = DAY_EVENTS[0].snapshot.equity
const PCT = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
const MONEY = (value: number) => `¥${Math.round(value).toLocaleString('zh-CN')}`

const RUNS = [
  { id: 'r1', type: '单日', date: '11-12', status: '成功', result: '+0.45% · 2 笔', source: '手动' },
  { id: 'r2', type: '区间', date: '10-14 ~ 11-12', status: '成功', result: '+6.8% · 38 笔', source: '手动' },
  { id: 'r3', type: '重跑', date: '11-09 · v3 vs v4', status: '对比中', result: '—', source: '从运行发起' },
  { id: 'r4', type: '模拟盘', date: '11-13 · 第 6 天', status: '运行中', result: '+1.84%', source: '计划' },
  { id: 'r5', type: '单步', date: '11-12 盘前', status: '成功', result: '文档 1 份', source: '手动' },
]

export function RunWorkspace({ onClose }: { onClose: () => void }) {
  const [view, setView] = useState<'list' | 'console'>('list')
  const [customOpen, setCustomOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [cursor, setCursor] = useState(3)
  const [playing, setPlaying] = useState(false)

  const event = DAY_EVENTS[cursor]
  const change = event.snapshot.equity - START_EQUITY

  useEffect(() => {
    if (!playing) return
    if (cursor >= DAY_EVENTS.length - 1) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => setCursor(value => Math.min(DAY_EVENTS.length - 1, value + 1)), 1400)
    return () => window.clearTimeout(timer)
  }, [playing, cursor])

  const openConsole = (at = 3) => {
    setCursor(at)
    setPlaying(false)
    setView('console')
  }

  const topSector = useMemo(
    () => [...event.snapshot.sectors].sort((a, b) => a.rank - b.rank)[0],
    [event],
  )

  const trades = DAY_EVENTS.slice(0, cursor + 1).flatMap(item => (item.trade ? [item.trade] : []))

  if (view === 'list') {
    return (
      <div className="rw-root">
        <header className="rw-head">
          <button className="rw-back" onClick={onClose}>← 返回画布</button>
          <b className="rw-title">首板接力</b>
          <span className="rw-chip">运行</span>
          <span style={{ flex: 1 }} />
          <span className="rw-chip blue">全部</span>
          <span className="rw-chip">单日</span>
          <span className="rw-chip">区间</span>
          <span className="rw-chip">模拟盘</span>
          <span className="rw-chip">重跑</span>
          <button className="rw-btn ghost">部署</button>
        </header>

        <main className="rw-list">
          <div className="rw-list-head">
            <div>
              <h2>运行</h2>
              <p>单步、单日、区间、模拟盘、重跑，都在这里。常用一键，例外再填表。</p>
            </div>
          </div>

          <div className="rw-quick">
            <button className="rw-btn dark" onClick={() => openConsole(3)}>▶ 跑今天</button>
            <span className="rw-summary">今天 11-12 · 全流程 · 草稿 r8 · 沙盒 <u>调整</u></span>
            <span style={{ flex: 1 }} />
            <button className="rw-btn ghost" onClick={() => openConsole(2)}>▶ 只跑「盘中执行」 ▾</button>
            <button className="rw-btn ghost" onClick={() => openConsole(3)}>↻ 再跑上次</button>
            <button className="rw-btn ghost" onClick={() => setCustomOpen(true)}>自定义…</button>
          </div>
          <p className="rw-note">「盘中执行」是这套系统里的步骤名，不是平台内置概念；下拉可以换成它的其他步骤。</p>

          <div className="rw-table-wrap">
            <table className="rw-table">
              <thead>
                <tr><th>类型</th><th>时间</th><th>状态</th><th>结果</th><th>来源</th><th /></tr>
              </thead>
              <tbody>
                {RUNS.map(run => (
                  <tr key={run.id} onClick={() => openConsole(run.type === '单日' ? 3 : 2)}>
                    <td><span className={`rw-type rw-type-${run.type}`}>{run.type}</span></td>
                    <td className="rw-mono">{run.date}</td>
                    <td>{run.status}</td>
                    <td className={run.result.startsWith('+') ? 'rw-up' : ''}>{run.result}</td>
                    <td>{run.source}</td>
                    <td className="rw-open">打开 →</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </main>

        {customOpen && (
          <CustomSheet
            onClose={() => setCustomOpen(false)}
            onStart={() => { setCustomOpen(false); openConsole(2) }}
          />
        )}
      </div>
    )
  }

  return (
    <div className="rw-root">
      <header className="rw-head">
        <button className="rw-back" onClick={() => setView('list')}>← 运行列表</button>
        <b className="rw-title">RUN-1112 · 单日模拟</b>
        <span className="rw-chip blue">11-12</span>
        <span className="rw-chip">{event.time}</span>
        <span style={{ flex: 1 }} />
        <button className="rw-btn ghost" onClick={() => setPlaying(value => !value)}>
          {playing ? '⏸ 暂停' : '▶ 播放'}
        </button>
        <button className="rw-btn ghost">接管</button>
        <button className="rw-btn ghost">停止</button>
      </header>

      <div className="rw-console">
        <aside className="rw-rail">
          <div className="rw-rail-head">运行时间线</div>
          <div className="rw-rail-group">盘前</div>
          {DAY_EVENTS.slice(0, 1).map(item => (
            <RailStep key={item.time} item={item} active={item.time === event.time} onClick={() => { setPlaying(false); setCursor(0) }} />
          ))}
          <div className="rw-rail-group">盘中 · 循环</div>
          {DAY_EVENTS.slice(1, 6).map(item => (
            <RailStep key={item.time} item={item} active={item.time === event.time} onClick={() => { setPlaying(false); setCursor(DAY_EVENTS.indexOf(item)) }} />
          ))}
          <div className="rw-rail-group">盘后</div>
          {DAY_EVENTS.slice(6).map(item => (
            <RailStep key={item.time} item={item} active={item.time === event.time} onClick={() => { setPlaying(false); setCursor(6) }} />
          ))}
        </aside>

        <main className="rw-main">
          <div className="rw-main-head">决策流 · 选中 {event.time}</div>
          <article className="rw-decision">
            <div className="rw-decision-head">
              <span className={`rw-kind rw-kind-${event.kind}`}>{KIND_LABEL[event.kind]}</span>
              <b>{event.time} {event.title}</b>
              <span className="rw-chip green">{event.trade ? '已成交' : '已记录'}</span>
            </div>
            <div className="rw-dblock">
              <b>当时看到</b>
              <p>{event.snapshot.indices.map(index => `${index.name} ${event.snapshot.preMarket ? '—' : PCT(index.pct)}`).join(' · ')}</p>
              <p>{topSector.name} #{topSector.rank} {PCT(topSector.pct)} · {topSector.limitUps} 涨停 · 龙头 {topSector.leader} {topSector.leaderNote}</p>
              <p>{event.snapshot.position ? `持仓 ${event.snapshot.position.name} ${event.snapshot.position.qty} 股 · 现价 ${event.snapshot.position.price.toFixed(2)}` : '持仓 空仓'}</p>
            </div>
            <div className="rw-dblock">
              <b>判断</b>
              <p>{event.detail}</p>
            </div>
            <div className="rw-dblock">
              <b>动作</b>
              <p>{event.trade ? `${event.trade.side === 'BUY' ? '买入' : '卖出'} ${event.trade.name} ${event.trade.qty} 股 @ ${event.trade.price.toFixed(2)}` : '无交易'}</p>
            </div>
            <div className="rw-dblock">
              <b>证据</b>
              <div className="rw-rules">{event.rules.map(rule => <span key={rule}>{rule}</span>)}</div>
            </div>
            <div className="rw-dblock">
              <b>人工确认</b>
              <p>{event.kind === 'buy' || event.kind === 'sell' ? '你已确认 · 10:05:12' : '不需要'}</p>
            </div>
            <div className="rw-actions">
              <button className="rw-btn ghost" onClick={() => setCompareOpen(true)}>基于新策略重跑</button>
              <button className="rw-btn ghost">存为案例</button>
            </div>
          </article>
        </main>

        <aside className="rw-account">
          <div className="rw-rail-head">账户</div>
          <div className="rw-equity">
            <span>总资产</span>
            <b>{MONEY(event.snapshot.equity)}</b>
            <em className={change >= 0 ? 'rw-up' : 'rw-down'}>{change >= 0 ? '+' : ''}{MONEY(change)} · {PCT((change / START_EQUITY) * 100)}</em>
          </div>
          <div className="rw-kv"><span>现金</span><b>{MONEY(event.snapshot.cash)}</b></div>
          <div className="rw-kv"><span>持仓</span><b>{event.snapshot.position ? '1 只' : '空仓'}</b></div>
          <div className="rw-kv"><span>成交</span><b>{trades.length} 笔</b></div>
          <div className="rw-fills">
            {trades.map((trade, index) => (
              <div key={`${trade.code}-${index}`} className="rw-fill">
                <span className={trade.side === 'BUY' ? 'rw-buy' : 'rw-sell'}>{trade.side === 'BUY' ? '买' : '卖'}</span>
                <b>{trade.name}</b>
                <span>{trade.qty} @ {trade.price.toFixed(2)}</span>
                {typeof trade.pnl === 'number' && <em className={trade.pnl >= 0 ? 'rw-up' : 'rw-down'}>{trade.pnl > 0 ? '+' : ''}{MONEY(trade.pnl)}</em>}
              </div>
            ))}
          </div>
        </aside>
      </div>

      <footer className="rw-timeline">
        <span className="rw-mono">09:15</span>
        <div className="rw-track">
          <i style={{ width: `${(cursor / (DAY_EVENTS.length - 1)) * 100}%` }} />
          {DAY_EVENTS.map((item, index) => (
            <button
              key={item.time}
              className={`rw-dot ${index <= cursor ? 'on' : ''} ${index === cursor ? 'current' : ''}`}
              style={{ left: `${(index / (DAY_EVENTS.length - 1)) * 100}%` }}
              title={`${item.time} ${item.title}`}
              onClick={() => { setPlaying(false); setCursor(index) }}
            />
          ))}
        </div>
        <span className="rw-mono">15:00</span>
        <span className="rw-chip">下一触发 {DAY_EVENTS[Math.min(cursor + 1, DAY_EVENTS.length - 1)].time}</span>
      </footer>

      {compareOpen && <CompareSheet onClose={() => setCompareOpen(false)} />}
    </div>
  )
}

function RailStep({ item, active, onClick }: { item: typeof DAY_EVENTS[number]; active: boolean; onClick: () => void }) {
  return (
    <button className={`rw-step ${active ? 'on' : ''}`} onClick={onClick}>
      <span className={`rw-dot-status rw-dot-${item.kind}`} />
      <span className="rw-step-copy">
        <b>{item.time} {item.title}</b>
        <small>{KIND_LABEL[item.kind]}{item.trade ? ` · ${item.trade.side === 'BUY' ? '买入' : '卖出'} ${item.trade.name}` : ''}</small>
      </span>
    </button>
  )
}

function CustomSheet({ onClose, onStart }: { onClose: () => void; onStart: () => void }) {
  return (
    <div className="rw-backdrop" onMouseDown={onClose}>
      <div className="rw-sheet" onMouseDown={event => event.stopPropagation()}>
        <header className="rw-sheet-head">
          <div><h3>新建试跑</h3><p>首板接力 · 回放历史</p></div>
          <span style={{ flex: 1 }} />
          <button className="rw-btn ghost" onClick={onClose}>✕</button>
        </header>
        <div className="rw-sheet-body">
          <div className="rw-field">
            <div className="rw-field-label">日期</div>
            <div className="rw-row"><span className="rw-chip blue">2026-11-12 周四</span><span className="rw-seg" style={{ marginLeft: 'auto' }}><span className="on">单日</span><span>一段</span></span></div>
          </div>
          <div className="rw-field">
            <div className="rw-field-label">跑哪些步骤</div>
            <div className="rw-step-select">
              <div className="rw-step-row"><span className="rw-check" /><div className="rw-step-copy"><b>盘前定方向</b><small>08:30 · 一次</small></div></div>
              <div className="rw-step-row on"><span className="rw-check on">✓</span><div className="rw-step-copy"><b>盘中执行</b><small>09:15–15:00 · 循环</small></div><span className="rw-seg inline"><span className="on">完整窗口 48 轮</span><span>只跑一轮 10:20</span></span></div>
              <div className="rw-step-row"><span className="rw-check" /><div className="rw-step-copy"><b>盘后复盘</b><small>15:05 · 一次</small></div></div>
            </div>
            <div className="rw-warn">⚠ 盘中执行需要 @盘前分析：在「输入来源」里选一份</div>
          </div>
          <div className="rw-field">
            <div className="rw-field-label">输入来源</div>
            <span className="rw-seg"><span className="on">复用当天上游</span><span>重新生成</span><span>历史运行</span></span>
            <div className="rw-muted">复用：盘前文档 08:35 · 板块表 10:00 <u>换一份</u></div>
          </div>
          <div className="rw-grid3">
            <div className="rw-field"><div className="rw-field-label">版本</div><span className="rw-chip">草稿 r8 · 2 处未发布 ▾</span></div>
            <div className="rw-field"><div className="rw-field-label">账户</div><span className="rw-seg"><span className="on">沙盒</span><span>模拟盘</span><span className="off">实盘</span></span></div>
            <div className="rw-field"><div className="rw-field-label">节奏</div><span className="rw-seg"><span className="on">快速</span><span>真实</span><span>逐步</span></span></div>
          </div>
        </div>
        <footer className="rw-sheet-foot">
          <div className="rw-summary"><b>将运行</b> 11-12 · 盘中执行 · 复用上游 · 草稿 r8 · 沙盒</div>
          <span style={{ flex: 1 }} />
          <button className="rw-btn ghost" onClick={onClose}>取消</button>
          <button className="rw-btn" onClick={onStart}>开始运行</button>
        </footer>
      </div>
    </div>
  )
}

function CompareSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="rw-backdrop" onMouseDown={onClose}>
      <div className="rw-sheet compare" onMouseDown={event => event.stopPropagation()}>
        <header className="rw-sheet-head">
          <div><h3>重跑 · 11-09 · v3 vs v4</h3><p>同一冻结输入，只换策略</p></div>
          <span style={{ flex: 1 }} />
          <button className="rw-btn ghost" onClick={onClose}>✕</button>
        </header>
        <div className="rw-sheet-body">
          <div className="rw-compare">
            <div className="rw-compare-card">
              <div className="rw-field-label">旧 · v3</div>
              <b>14:10 才卖</b>
              <p>板块跌出前 10 后仍持有 1 轮，-1.8%。</p>
            </div>
            <div className="rw-compare-card new">
              <div className="rw-field-label">新 · v4</div>
              <b>10:05 卖出</b>
              <p>板块跌出前 8 即触发，+3.7%。</p>
            </div>
          </div>
          <div className="rw-reuse">
            <div><b>复用</b> 盘前文档 A · 板块表 B</div>
            <div><b>重跑</b> 盘中 v4 · 人工确认</div>
          </div>
          <p className="rw-muted">同输入，差异只可能来自策略。可存为案例，再跑一个月。</p>
        </div>
        <footer className="rw-sheet-foot">
          <span style={{ flex: 1 }} />
          <button className="rw-btn ghost" onClick={onClose}>关闭</button>
          <button className="rw-btn">存为案例</button>
        </footer>
      </div>
    </div>
  )
}
