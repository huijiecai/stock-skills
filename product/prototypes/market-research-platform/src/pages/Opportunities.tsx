import { useMemo, useState } from 'react'
import { ArrowDown, Braces, Download, Filter, Layers3, Radio, ShieldAlert, Table2, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import SortableHeader, { type SortDirection } from '../components/SortableHeader'
import { useMarketSnapshot } from '../components/useMarketSnapshot'

const tabs = ['涨停', '跌停', '连板', '炸板', '异动', '全部'] as const
type LimitSort = 'name' | 'price' | 'change' | 'time' | 'lastTime' | 'openCount' | 'amountValue' | 'sealValue' | 'turnover' | 'streak'

export default function Opportunities() {
  const { clock, limitStocks, limitSummary, snapshotDate } = useMarketSnapshot()
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>('涨停')
  const [mainBoardOnly, setMainBoardOnly] = useState(false)
  const [sortKey, setSortKey] = useState<LimitSort>('time')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [view, setView] = useState<'table' | 'json'>('table')
  const counts = useMemo(() => ({
    涨停: limitStocks.filter(item => item.status === '涨停').length,
    跌停: limitStocks.filter(item => item.status === '跌停').length,
    连板: limitStocks.filter(item => item.status === '涨停' && item.streak >= 2).length,
    炸板: limitStocks.filter(item => item.status === '炸板').length,
    异动: limitStocks.filter(item => item.status === '异动').length,
    全部: limitStocks.length,
  }), [limitStocks])
  const ladderRows = useMemo(() => [5, 4, 3, 2, 1].map(streak => {
    const rows = limitStocks.filter(item => item.status === '涨停' && item.streak === streak)
    const reasons = rows.reduce<Record<string, number>>((result, item) => ({ ...result, [item.reason]: (result[item.reason] ?? 0) + 1 }), {})
    return {
      level: streak === 1 ? '首板' : `${streak}板`,
      count: rows.length,
      stocks: rows.slice(0, 3).map(item => item.name),
      theme: Object.entries(reasons).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '-',
    }
  }).filter(item => item.count), [limitStocks])
  const brokenRows = limitStocks.filter(item => item.status === '炸板').slice(-2).reverse()
  const filtered = useMemo(() => {
    let rows = activeTab === '全部' ? limitStocks : activeTab === '连板' ? limitStocks.filter(item => item.status === '涨停' && item.streak >= 2) : limitStocks.filter(item => item.status === activeTab)
    if (mainBoardOnly) rows = rows.filter(item => /^(000|001|002|003|600|601|603|605)/.test(item.code))
    return [...rows].sort((a, b) => {
      const comparison = sortKey === 'name' || sortKey === 'time' || sortKey === 'lastTime' ? a[sortKey].localeCompare(b[sortKey], 'zh-CN') : a[sortKey] - b[sortKey]
      return sortDirection === 'asc' ? comparison : -comparison
    })
  }, [activeTab, mainBoardOnly, sortDirection, sortKey])
  const sortBy = (key: LimitSort) => {
    if (key === sortKey) setSortDirection(value => value === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDirection(key === 'name' || key === 'time' || key === 'lastTime' ? 'asc' : 'desc') }
  }

  const exportRows = () => {
    const header = '代码,名称,价格,涨跌幅,首次涨停,最后涨停,开板次数,连板,题材,成交额,封单额,换手率,状态\n'
    const csv = header + filtered.map(item => [item.code, item.name, item.price, item.change, item.time, item.lastTime, item.openCount, item.streak, item.reason, item.amount, item.seal, item.turnover, item.status].join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `astock-limit-pool-${snapshotDate}-${activeTab}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="terminal-page limits-terminal">
      <header className="context-bar">
        <div className="context-bar__title"><strong>机会池</strong><span>从板块集中度定位强势方向，再按封板质量筛选标的</span></div>
        <div className={`asof-badge ${clock.mode === 'history' ? 'is-history' : ''}`}><i />数据截止 <b>{clock.snapshot}</b></div>
        <div className="context-bar__actions"><button className={mainBoardOnly ? 'terminal-text-button is-active' : 'terminal-text-button'} onClick={() => setMainBoardOnly(value => !value)}><Filter size={13} />仅主板</button><button className="terminal-primary-button" onClick={exportRows}><Download size={14} />导出</button></div>
      </header>

      <section className="limit-kpi-strip">
        <div><span>涨停</span><strong className="quote-up">{counts.涨停}</strong><small>当前快照</small></div>
        <div><span>连板</span><strong>{counts.连板}</strong><small>最高 {limitSummary.highestStreak || '-'} 板</small></div>
        <div><span>炸板</span><strong>{counts.炸板}</strong><small>当前已触发</small></div>
        <div><span>跌停</span><strong className="quote-down">{counts.跌停}</strong><small>当前快照</small></div>
        <div><span>封板率</span><strong>{limitSummary.sealRate}%</strong><small>涨停 / 涨停+炸板</small></div>
        <div><span>时点</span><strong>{clock.mode === 'live' ? '收盘' : clock.time}</strong><small>{snapshotDate}</small></div>
      </section>

      <section className="limit-intelligence-grid">
        <article className="terminal-module ladder-board">
          <header className="module-header"><div><span className="module-kicker">HEIGHT MAP</span><h1>连板高度</h1></div><span>{counts.连板} 只连板</span></header>
          <div className="ladder-board__rows">
            {ladderRows.map((row, index) => <div key={row.level} className="ladder-board__row">
              <div className="ladder-board__level"><strong>{row.level}</strong><span>{row.count}只</span></div>
              <i style={{ width: `${100 - index * 13}%` }} />
              <div className="ladder-board__stocks">{row.stocks.map(name => <span key={name}>{name}</span>)}</div>
              <em>{row.theme}</em>
            </div>)}
          </div>
        </article>

        <article className="terminal-module theme-concentration">
          <header className="module-header"><div><span className="module-kicker">CONCENTRATION</span><h2>涨停板块占比</h2></div><Layers3 size={16} /></header>
          <div className="theme-bars">
            {limitSummary.distribution.map(item => <Link to={item.name === '其他' ? '/limits' : `/sector/${encodeURIComponent(item.name)}`} key={item.name}><span>{item.name}</span><i><b style={{ width: `${item.ratio}%` }} /></i><strong>{item.count}只</strong><em>{item.ratio}%</em></Link>)}
          </div>
          <footer><Radio size={14} /><span>占比根据当前时点涨停记录重新聚合。</span></footer>
        </article>

        <article className="terminal-module failure-monitor">
          <header className="module-header"><div><span className="module-kicker">BOARD BREAK</span><h2>炸板监控</h2></div><ShieldAlert size={16} /></header>
          <div className="failure-stats"><div><span>已触发</span><strong>{counts.炸板}</strong></div><div><span>未回封</span><strong className="quote-down">{brokenRows.length}</strong></div><div><span>平均开板</span><strong>{brokenRows.length ? (brokenRows.reduce((total, item) => total + item.openCount, 0) / brokenRows.length).toFixed(1) : '0.0'}次</strong></div></div>
          <div className="failure-events">{brokenRows.map(item => <div key={item.code}><time>{item.lastTime}</time><i /><p><strong>{item.name}</strong><span>开板 {item.openCount} 次 · {item.reason}</span></p><b className={item.change >= 0 ? 'quote-up' : 'quote-down'}>{item.change >= 0 ? '+' : ''}{item.change.toFixed(2)}%</b></div>)}</div>
        </article>
      </section>

      <section className="terminal-module limit-pool-module">
        <header className="pool-toolbar">
          <div><span className="module-kicker">LIMIT POOL</span><h2>当日明细</h2></div>
          <div className="limit-pool-controls">
            <div className="terminal-segmented">{tabs.map(tab => <button key={tab} className={activeTab === tab ? 'is-active' : ''} onClick={() => setActiveTab(tab)}>{tab}<small>{counts[tab]}</small></button>)}</div>
            <div className="view-switch"><button className={view === 'table' ? 'is-active' : ''} onClick={() => setView('table')} title="表格视图"><Table2 size={14} /></button><button className={view === 'json' ? 'is-active' : ''} onClick={() => setView('json')} title="JSON 视图"><Braces size={14} /></button></div>
          </div>
        </header>
        {view === 'table' ? <div className="terminal-table-wrap limit-pool-scroll">
          <table className="terminal-table limit-terminal-table limit-terminal-table--full">
            <thead><tr><th className="t-num">#</th><th><SortableHeader label="标的" active={sortKey === 'name'} direction={sortDirection} onClick={() => sortBy('name')} /></th><th className="t-num"><SortableHeader label="现价" active={sortKey === 'price'} direction={sortDirection} onClick={() => sortBy('price')} /></th><th className="t-num"><SortableHeader label="涨跌幅" active={sortKey === 'change'} direction={sortDirection} onClick={() => sortBy('change')} /></th><th className="t-num"><SortableHeader label="首次触发" active={sortKey === 'time'} direction={sortDirection} onClick={() => sortBy('time')} /></th><th className="t-num"><SortableHeader label="最后触发" active={sortKey === 'lastTime'} direction={sortDirection} onClick={() => sortBy('lastTime')} /></th><th className="t-num"><SortableHeader label="开板" active={sortKey === 'openCount'} direction={sortDirection} onClick={() => sortBy('openCount')} /></th><th className="t-num"><SortableHeader label="连板" active={sortKey === 'streak'} direction={sortDirection} onClick={() => sortBy('streak')} /></th><th>题材</th><th className="t-num"><SortableHeader label="成交额" active={sortKey === 'amountValue'} direction={sortDirection} onClick={() => sortBy('amountValue')} /></th><th className="t-num"><SortableHeader label="封单额" active={sortKey === 'sealValue'} direction={sortDirection} onClick={() => sortBy('sealValue')} /></th><th className="t-num"><SortableHeader label="换手率" active={sortKey === 'turnover'} direction={sortDirection} onClick={() => sortBy('turnover')} /></th><th className="t-center">状态</th></tr></thead>
            <tbody>{filtered.map((stock, index) => <tr key={stock.code}>
              <td className="t-num t-muted">{String(index + 1).padStart(2, '0')}</td>
              <td><Link className="terminal-symbol" to={`/stock/${stock.code}`}><strong>{stock.name}</strong><small>{stock.code}</small></Link></td>
              <td className="t-num">{stock.price.toFixed(2)}</td><td className={`t-num ${stock.change >= 0 ? 'quote-up' : 'quote-down'}`}>{stock.change >= 0 ? '+' : ''}{stock.change.toFixed(2)}%</td>
              <td className="t-num">{stock.time}</td><td className="t-num">{stock.lastTime}</td><td className="t-num">{stock.openCount}</td><td className="t-num"><b>{stock.streak ? `${stock.streak}板` : '-'}</b></td>
              <td><Link className="topic-text" to={`/sector/${stock.reason}`}>{stock.reason}</Link></td><td className="t-num">{stock.amount}</td><td className="t-num">{stock.seal}</td><td className="t-num">{stock.turnover.toFixed(2)}%</td>
              <td className="t-center"><span className={`terminal-status ${stock.status === '涨停' ? 'is-up' : stock.status === '跌停' ? 'is-down' : stock.status === '炸板' ? 'is-warn' : ''}`}>{stock.status}</span></td>
            </tr>)}</tbody>
          </table>
          {!filtered.length && <div className="terminal-empty"><ArrowDown size={22} /><strong>当前筛选没有记录</strong><span>切换分类或关闭“仅主板”。</span></div>}
        </div> : <pre className="data-json-view">{JSON.stringify({ as_of: clock.snapshot, mode: clock.mode, sort: sortKey, direction: sortDirection, rows: filtered }, null, 2)}</pre>}
        <footer className="table-footer"><span><Zap size={12} />已加载 {filtered.length} / {counts[activeTab]} 条 · 演示快照</span><span>涨停、炸板和连板按统一 as-of 派生</span></footer>
      </section>
    </div>
  )
}
