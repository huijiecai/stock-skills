import { useMemo, useState } from 'react'
import { ArrowLeft, Braces, ChevronRight, Clock3, Database, Table2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import PriceChart from '../components/PriceChart'
import Sparkline from '../components/Sparkline'
import SortableHeader, { type SortDirection } from '../components/SortableHeader'
import { sectorIndexValue, useMarketSnapshot } from '../components/useMarketSnapshot'
import { quoteFromLimitStock } from '../data/market'

type MemberSort = 'name' | 'price' | 'change' | 'amount' | 'turnover' | 'speed' | 'amplitude'
const periods = ['分时', '日K', '周K', '月K']
const sectorAliases: Record<string, string[]> = {
  光模块: ['光模块', '光通信'],
  CPO: ['光模块', '光通信'],
  英伟达概念: ['AI算力', 'AI芯片'],
  AI服务器: ['AI算力'],
  先进封装: ['半导体设备', 'AI芯片'],
  人形机器人: ['机器人'],
  中特估: ['银行'],
  白酒概念: ['白酒'],
  锂电池: ['动力电池'],
}

export default function SectorDetail() {
  const { name = '' } = useParams()
  const sectorName = decodeURIComponent(name)
  const { clock, conceptSectors, limitStocks, progress, quotes, regionSectors, sectors } = useMarketSnapshot()
  const allSectors = [...sectors, ...conceptSectors, ...regionSectors]
  const knownSector = allSectors.find(item => item.name === sectorName)
  const derivedRows = limitStocks.filter(item => item.reason === sectorName)
  const derivedAmount = derivedRows.reduce((total, item) => total + item.amountValue, 0)
  const sector = knownSector ?? {
    code: 'ASTOCK',
    name: sectorName || '未知板块',
    change: derivedRows.length ? derivedRows.reduce((total, item) => total + item.change, 0) / derivedRows.length : 0,
    amount: derivedRows.length ? `${derivedAmount.toFixed(1)}亿` : '-',
    amountValue: derivedAmount,
    weight: 0,
    leader: [...derivedRows].sort((a, b) => b.change - a.change)[0]?.name ?? '-',
    up: derivedRows.filter(item => item.change > 0).length,
    down: derivedRows.filter(item => item.change < 0).length,
    limit: derivedRows.filter(item => item.status === '涨停').length,
  }
  const sectorType = !knownSector ? '派生' : conceptSectors.some(item => item.name === sector.name) ? '概念' : regionSectors.some(item => item.name === sector.name) ? '地域' : '行业'
  const [period, setPeriod] = useState('分时')
  const [sortKey, setSortKey] = useState<MemberSort>('change')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')
  const [view, setView] = useState<'table' | 'json'>('table')

  const memberUniverse = useMemo(() => {
    if (sectorType === '地域') return quotes.filter(item => item.region === sector.name.replace('板块', ''))
    const aliases = sectorAliases[sector.name] ?? [sector.name]
    const direct = quotes.filter(item => aliases.includes(item.sector))
    const fromPool = limitStocks.filter(item => aliases.includes(item.reason)).map(quoteFromLimitStock)
    return [...new Map([...direct, ...fromPool].map(item => [item.code, item])).values()]
  }, [sector.name, sectorType])

  const members = useMemo(() => [...memberUniverse].sort((a, b) => {
    let comparison: number
    if (sortKey === 'name') comparison = a.name.localeCompare(b.name, 'zh-CN')
    else if (sortKey === 'amount') comparison = Number.parseFloat(a.amount) - Number.parseFloat(b.amount)
    else if (sortKey === 'amplitude') comparison = (a.high - a.low) / a.preClose - (b.high - b.low) / b.preClose
    else comparison = a[sortKey] - b[sortKey]
    return sortDirection === 'asc' ? comparison : -comparison
  }), [memberUniverse, sortDirection, sortKey])
  const sortMembersBy = (key: MemberSort) => {
    if (key === sortKey) setSortDirection(value => value === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDirection(key === 'name' ? 'asc' : 'desc') }
  }
  const sectorValue = sectorIndexValue(sector)
  const sectorPreClose = sectorValue / (1 + sector.change / 100)
  const sectorOpen = sectorPreClose * (1 + sector.change * .22 / 100)
  const sectorHigh = Math.max(sectorOpen, sectorValue) * (1 + Math.abs(sector.change) * .0016)
  const sectorLow = Math.min(sectorOpen, sectorValue) * (1 - Math.abs(sector.change) * .0012)
  const memberTotal = sector.up + sector.down

  return (
    <div className="terminal-page sector-detail-page">
      <header className="detail-breadcrumb"><Link to="/"><ArrowLeft size={14} />市场看盘</Link><ChevronRight size={13} /><span>{sectorType}排名</span><ChevronRight size={13} /><strong>{sector.name}</strong></header>

      <section className="entity-quote-header sector-quote-header">
        <div className="entity-identity"><span className="entity-kind">{sectorType}</span><div><h1>{sector.name}</h1><small>{sector.code} · 当前载入 {members.length} 只成分股</small></div></div>
        <div className="entity-price"><strong className={sector.change >= 0 ? 'quote-up' : 'quote-down'}>{sector.change >= 0 ? '+' : ''}{sector.change.toFixed(2)}%</strong><span>板块指数 {sectorValue.toFixed(2)}　{sector.change >= 0 ? '+' : ''}{(sectorValue - sectorPreClose).toFixed(2)}</span></div>
        <dl className="entity-metrics"><div><dt>成交额</dt><dd>{sector.amount}</dd></div><div><dt>上涨 / 下跌</dt><dd><b className="quote-up">{sector.up}</b> / <b className="quote-down">{sector.down}</b></dd></div><div><dt>涨停</dt><dd>{sector.limit}</dd></div><div><dt>领涨股</dt><dd>{sector.leader}</dd></div><div><dt>数据截止</dt><dd>{clock.mode === 'live' ? '15:00:03' : clock.time}</dd></div></dl>
        <span className={`asof-badge ${clock.mode === 'history' ? 'is-history' : ''}`}><Clock3 size={12} />{clock.mode === 'live' ? '演示快照' : `回放 · ${clock.date}`}</span>
      </section>

      <div className="sector-overview-grid">
        <section className="terminal-module sector-chart-module">
          <header className="stock-chart-toolbar"><div className="terminal-segmented">{periods.map(item => <button key={item} className={period === item ? 'is-active' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div><div className="chart-data-origin"><Database size={13} />板块指数 · TDX 文件映射</div></header>
          <div className="stock-ohlc"><span>{clock.snapshot}</span><span>开 <b>{sectorOpen.toFixed(2)}</b></span><span>高 <b className="quote-up">{sectorHigh.toFixed(2)}</b></span><span>低 <b className="quote-down">{sectorLow.toFixed(2)}</b></span><span>涨停 <b>{sector.limit}</b></span></div>
          <PriceChart height={320} mode={period} price={sectorValue} symbol={`${sector.name}板块`} asOfDate={clock.mode === 'history' ? clock.date : undefined} progress={progress} />
          <footer className="chart-source"><span><i />板块定义 · TDX 文件契约</span><span>行情 · TDX 标准协议契约</span><span>{clock.mode === 'history' ? '按回放时点截断' : '演示日聚合'}</span></footer>
        </section>

        <aside className="terminal-module sector-leader-module">
          <header className="module-header"><div><span className="module-kicker">LEADERS</span><h2>领涨与成交核心</h2></div><span>{clock.mode === 'live' ? '快照' : clock.time}</span></header>
          <div className="sector-leader-list">{members.slice(0, 5).map((quote, index) => <Link to={`/stock/${quote.code}`} key={quote.code}><em>{String(index + 1).padStart(2, '0')}</em><span><strong>{quote.name}</strong><small>{quote.code} · {quote.sector}</small></span><b className={quote.change >= 0 ? 'quote-up' : 'quote-down'}>{quote.change >= 0 ? '+' : ''}{quote.change.toFixed(2)}%</b><Sparkline values={quote.spark} positive={quote.change >= 0} width={54} height={20} /></Link>)}</div>
          <div className="sector-structure"><div><span>上涨占比</span><strong>{memberTotal ? Math.round(sector.up / memberTotal * 100) : 0}%</strong></div><i><b style={{ width: `${memberTotal ? sector.up / memberTotal * 100 : 0}%` }} /></i><p>涨幅中位数 <b className={sector.change >= 0 ? 'quote-up' : 'quote-down'}>{sector.change >= 0 ? '+' : ''}{(sector.change * .62).toFixed(2)}%</b> · 成交进度 <b>{Math.round(progress * 100)}%</b></p></div>
        </aside>
      </div>

      <section className="terminal-module constituent-module">
        <header className="pool-toolbar">
          <div><span className="module-kicker">CONSTITUENTS</span><h2>{sector.name}成分股排名</h2></div>
          <div className="constituent-tools">
            <div className="terminal-segmented"><button className={view === 'table' ? 'is-active' : ''} onClick={() => setView('table')}><Table2 size={12} />表格</button><button className={view === 'json' ? 'is-active' : ''} onClick={() => setView('json')}><Braces size={12} />JSON</button></div>
          </div>
        </header>
        {view === 'table' ? <div className="terminal-table-wrap"><table className="terminal-table constituent-table"><thead><tr><th className="t-num">排名</th><th><SortableHeader label="标的" active={sortKey === 'name'} direction={sortDirection} onClick={() => sortMembersBy('name')} /></th><th className="t-num"><SortableHeader label="最新" active={sortKey === 'price'} direction={sortDirection} onClick={() => sortMembersBy('price')} /></th><th className="t-num"><SortableHeader label="涨跌幅" active={sortKey === 'change'} direction={sortDirection} onClick={() => sortMembersBy('change')} /></th><th className="t-num"><SortableHeader label="涨速" active={sortKey === 'speed'} direction={sortDirection} onClick={() => sortMembersBy('speed')} /></th><th className="t-num"><SortableHeader label="成交额" active={sortKey === 'amount'} direction={sortDirection} onClick={() => sortMembersBy('amount')} /></th><th className="t-num"><SortableHeader label="换手率" active={sortKey === 'turnover'} direction={sortDirection} onClick={() => sortMembersBy('turnover')} /></th><th className="t-num"><SortableHeader label="振幅" active={sortKey === 'amplitude'} direction={sortDirection} onClick={() => sortMembersBy('amplitude')} /></th><th>日内走势</th><th /></tr></thead><tbody>{members.map((quote, index) => <tr key={quote.code}><td className="t-num t-muted">{String(index + 1).padStart(2, '0')}</td><td><Link className="terminal-symbol" to={`/stock/${quote.code}`}><strong>{quote.name}</strong><small>{quote.code} · {quote.sector}</small></Link></td><td className="t-num"><strong>{quote.price.toFixed(2)}</strong></td><td className={`t-num ${quote.change >= 0 ? 'quote-up' : 'quote-down'}`}>{quote.change >= 0 ? '+' : ''}{quote.change.toFixed(2)}%</td><td className={`t-num ${quote.speed >= 0 ? 'quote-up' : 'quote-down'}`}>{quote.speed >= 0 ? '+' : ''}{quote.speed.toFixed(2)}%</td><td className="t-num">{quote.amount}</td><td className="t-num">{quote.turnover.toFixed(2)}%</td><td className="t-num">{((quote.high - quote.low) / quote.preClose * 100).toFixed(2)}%</td><td><Sparkline values={quote.spark} positive={quote.change >= 0} width={78} height={24} /></td><td className="t-center"><Link to={`/stock/${quote.code}`}><ChevronRight size={14} /></Link></td></tr>)}</tbody></table>{!members.length && <div className="terminal-empty"><strong>当前样本暂无成分数据</strong><span>接入真实板块成分接口后按相同字段契约展示。</span></div>}</div> : <pre className="data-json-view">{JSON.stringify({ as_of: clock.snapshot, sector: { code: sector.code, name: sector.name, type: sectorType }, sort: sortKey, direction: sortDirection, members }, null, 2)}</pre>}
        <footer className="table-footer"><span>排序与 JSON 使用同一份截止时点数据</span><span>原始行情 + astock 板块映射</span></footer>
      </section>
    </div>
  )
}
