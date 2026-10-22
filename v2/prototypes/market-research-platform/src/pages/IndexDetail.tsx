import { useState } from 'react'
import { ArrowLeft, Braces, ChevronRight, Clock3, Database, Table2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import PriceChart from '../components/PriceChart'
import SortableHeader, { type SortDirection } from '../components/SortableHeader'
import { useMarketSnapshot } from '../components/useMarketSnapshot'

const periods = ['分时', '日K', '周K', '月K']
type ContributionSort = 'name' | 'change' | 'amountValue' | 'up' | 'limit'

export default function IndexDetail() {
  const { code } = useParams()
  const { breadth, clock, indices, progress, sectors } = useMarketSnapshot()
  const index = indices.find(item => item.code === code)
  const [period, setPeriod] = useState('分时')
  const [view, setView] = useState<'table' | 'json'>('table')
  const [sortKey, setSortKey] = useState<ContributionSort>('change')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const indexSectorNames: Record<string, string[]> = {
    '399001': ['PCB', '光模块', '机器人', '动力电池', '半导体设备', '白酒'],
    '399006': ['光模块', 'AI芯片', '机器人', '动力电池', '半导体设备'],
    '000688': ['AI芯片', '半导体设备', '光模块', 'PCB'],
  }
  const relevantSectors = indexSectorNames[code ?? ''] ? sectors.filter(item => indexSectorNames[code ?? ''].includes(item.name)) : sectors
  const ranked = [...relevantSectors].sort((a, b) => {
    const comparison = sortKey === 'name' ? a.name.localeCompare(b.name, 'zh-CN') : a[sortKey] - b[sortKey]
    return sortDirection === 'asc' ? comparison : -comparison
  })
  const sortBy = (key: ContributionSort) => {
    if (key === sortKey) setSortDirection(value => value === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDirection(key === 'name' ? 'asc' : 'desc') }
  }
  if (!index) return <div className="terminal-page"><div className="terminal-empty"><strong>未找到指数</strong><span>该指数不在当前演示样本中。</span><Link to="/">返回市场看盘</Link></div></div>
  const breadthTotal = breadth.reduce((total, item) => total + item.value, 0)
  const indexBreadth = breadth.map(item => ({ ...item, value: Math.round(item.value / breadthTotal * (index.up + index.down)) }))
  const maxBreadth = Math.max(...indexBreadth.map(item => item.value))

  return (
    <div className="terminal-page index-detail-page">
      <header className="detail-breadcrumb"><Link to="/"><ArrowLeft size={14} />市场看盘</Link><ChevronRight size={13} /><span>指数详情</span></header>

      <section className="entity-quote-header">
        <div className="entity-identity"><span className="entity-kind">指数</span><div><h1>{index.name}</h1><small>{index.code} · 沪深市场</small></div></div>
        <div className="entity-price"><strong className={index.change >= 0 ? 'quote-up' : 'quote-down'}>{index.price.toFixed(2)}</strong><span className={index.change >= 0 ? 'quote-up' : 'quote-down'}>{index.change >= 0 ? '+' : ''}{(index.price * index.change / 100).toFixed(2)}　{index.change >= 0 ? '+' : ''}{index.change.toFixed(2)}%</span></div>
        <dl className="entity-metrics"><div><dt>成交额</dt><dd>{index.amount}</dd></div><div><dt>上涨</dt><dd className="quote-up">{index.up}</dd></div><div><dt>下跌</dt><dd className="quote-down">{index.down}</dd></div><div><dt>涨跌比</dt><dd>{(index.up / index.down).toFixed(2)}</dd></div><div><dt>数据截止</dt><dd>{clock.mode === 'live' ? '15:00:03' : clock.time}</dd></div></dl>
        <span className={`asof-badge ${clock.mode === 'history' ? 'is-history' : ''}`}><Clock3 size={12} />{clock.mode === 'live' ? '演示快照' : `回放 · ${clock.date}`}</span>
      </section>

      <div className="index-analysis-grid">
        <section className="terminal-module index-chart-module">
          <header className="stock-chart-toolbar"><div className="terminal-segmented">{periods.map(item => <button key={item} className={period === item ? 'is-active' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div><div className="chart-data-origin"><Database size={13} />TDX 标准行情</div></header>
          <div className="stock-ohlc"><span>{clock.snapshot}</span><span>数据范围 <b>{clock.mode === 'live' ? '完整演示日' : `截至 ${clock.time}`}</b></span><span>成交额 <b>{index.amount}</b></span><span>时点截断 <b className="quote-down">已启用</b></span></div>
          <PriceChart height={400} mode={period} price={index.price} symbol={index.name} asOfDate={clock.mode === 'history' ? clock.date : undefined} progress={clock.progress} />
          <footer className="chart-source"><span><i />原始数据 · TDX</span><span>{clock.mode === 'history' ? '按模拟时钟截断' : '最新快照'}</span><span>Table / JSON 契约一致</span></footer>
        </section>

        <aside className="terminal-module index-breadth-module">
          <header className="module-header"><div><span className="module-kicker">INDEX BREADTH</span><h2>成分涨跌分布</h2></div><span>{index.up + index.down} 只</span></header>
          <div className="index-breadth-summary"><div><span>上涨</span><strong className="quote-up">{index.up}</strong></div><div><span>下跌</span><strong className="quote-down">{index.down}</strong></div></div>
          <div className="mini-distribution">{indexBreadth.map((item, i) => <div key={item.label}><i className={i < 5 ? 'is-down' : 'is-up'} style={{ height: `${Math.max(7, item.value / maxBreadth * 100)}%` }} /><span>{item.label}</span></div>)}</div>
          <dl className="index-facts"><div><dt>中位数涨幅</dt><dd className={index.change >= 0 ? 'quote-up' : 'quote-down'}>{index.change >= 0 ? '+' : ''}{(index.change * .58).toFixed(2)}%</dd></div><div><dt>涨停 / 跌停</dt><dd>{Math.round(index.up * .025 * progress)} / {Math.round(index.down * .01 * progress)}</dd></div><div><dt>百日新高</dt><dd>{Math.round(index.up * .06 * progress)}</dd></div><div><dt>百日新低</dt><dd>{Math.round(index.down * .035 * progress)}</dd></div></dl>
        </aside>
      </div>

      <section className="terminal-module index-sector-module">
        <header className="pool-toolbar"><div><span className="module-kicker">CONTRIBUTION</span><h2>板块贡献排名</h2></div><div className="terminal-segmented"><button className={view === 'table' ? 'is-active' : ''} onClick={() => setView('table')}><Table2 size={12} />表格</button><button className={view === 'json' ? 'is-active' : ''} onClick={() => setView('json')}><Braces size={12} />JSON</button></div></header>
        {view === 'table' ? <div className="terminal-table-wrap"><table className="terminal-table index-sector-table"><thead><tr><th className="t-num">排名</th><th><SortableHeader label="板块" active={sortKey === 'name'} direction={sortDirection} onClick={() => sortBy('name')} /></th><th className="t-num"><SortableHeader label="涨跌幅" active={sortKey === 'change'} direction={sortDirection} onClick={() => sortBy('change')} /></th><th className="t-num"><SortableHeader label="成交额" active={sortKey === 'amountValue'} direction={sortDirection} onClick={() => sortBy('amountValue')} /></th><th className="t-num"><SortableHeader label="上涨 / 下跌" active={sortKey === 'up'} direction={sortDirection} onClick={() => sortBy('up')} /></th><th className="t-num"><SortableHeader label="涨停" active={sortKey === 'limit'} direction={sortDirection} onClick={() => sortBy('limit')} /></th><th>领涨股</th><th /></tr></thead><tbody>{ranked.map((sector, idx) => <tr key={sector.code}><td className="t-num t-muted">{String(idx + 1).padStart(2, '0')}</td><td><Link className="terminal-symbol" to={`/sector/${encodeURIComponent(sector.name)}`}><strong>{sector.name}</strong><small>{sector.code}</small></Link></td><td className={`t-num ${sector.change >= 0 ? 'quote-up' : 'quote-down'}`}>{sector.change >= 0 ? '+' : ''}{sector.change.toFixed(2)}%</td><td className="t-num">{sector.amount}</td><td className="t-num"><b className="quote-up">{sector.up}</b> / <b className="quote-down">{sector.down}</b></td><td className="t-num">{sector.limit}</td><td>{sector.leader}</td><td className="t-center"><Link to={`/sector/${encodeURIComponent(sector.name)}`}><ChevronRight size={14} /></Link></td></tr>)}</tbody></table></div> : <pre className="data-json-view">{JSON.stringify({ as_of: clock.snapshot, index: index.code, sort: sortKey, direction: sortDirection, sectors: ranked }, null, 2)}</pre>}
      </section>
    </div>
  )
}
