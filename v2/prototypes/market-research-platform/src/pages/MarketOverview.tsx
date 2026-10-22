import { useMemo, useState } from 'react'
import { ArrowRight, Braces, ChevronRight, Clock3, Database, Flame, Layers3, Table2, TrendingDown, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import Sparkline from '../components/Sparkline'
import SortableHeader, { type SortDirection } from '../components/SortableHeader'
import { useMarketSnapshot } from '../components/useMarketSnapshot'
import type { SectorQuote } from '../data/market'

type SectorType = 'industry' | 'concept' | 'region'
type SectorSort = 'name' | 'change' | 'amountValue' | 'up' | 'limit'
type ViewMode = 'table' | 'json'

const sectorTypes: Array<{ key: SectorType; label: string }> = [
  { key: 'industry', label: '行业' },
  { key: 'concept', label: '概念' },
  { key: 'region', label: '地域' },
]

export default function MarketOverview() {
  const { breadth, breadthSummary, clock, conceptSectors, indices, limitStocks, limitSummary, progress, regionSectors, sectors } = useMarketSnapshot()
  const [sectorType, setSectorType] = useState<SectorType>('industry')
  const [sectorSort, setSectorSort] = useState<SectorSort>('change')
  const [sectorSortDirection, setSectorSortDirection] = useState<SortDirection>('desc')
  const [viewMode, setViewMode] = useState<ViewMode>('table')
  const maxBreadth = Math.max(...breadth.map(item => item.value))

  const currentSectors: SectorQuote[] = sectorType === 'concept' ? conceptSectors : sectorType === 'region' ? regionSectors : sectors
  const rankedSectors = useMemo(() => [...currentSectors].sort((a, b) => {
    const comparison = sectorSort === 'name' ? a.name.localeCompare(b.name, 'zh-CN') : a[sectorSort] - b[sectorSort]
    return sectorSortDirection === 'asc' ? comparison : -comparison
  }), [currentSectors, sectorSort, sectorSortDirection])
  const topLimits = [...limitStocks].filter(item => item.status === '涨停').sort((a, b) => a.time.localeCompare(b.time)).slice(0, 4)
  const marketAmount = `${(1.11 * Math.max(.04, progress)).toFixed(2)}万亿`
  const breadthRatio = breadthSummary.down ? breadthSummary.up / breadthSummary.down : 0
  const medianChange = ((breadthSummary.positiveRatio - 50) / 24).toFixed(2)
  const sortSectorBy = (key: SectorSort) => {
    if (key === sectorSort) setSectorSortDirection(value => value === 'asc' ? 'desc' : 'asc')
    else { setSectorSort(key); setSectorSortDirection(key === 'name' ? 'asc' : 'desc') }
  }

  return (
    <div className="terminal-page market-terminal market-explorer-page">
      <header className="context-bar">
        <div className="context-bar__title"><strong>市场看盘</strong><span>指数 → 板块排名 → 成分股 → 个股</span></div>
        <div className="context-bar__meta"><Clock3 size={13} />数据截止 {clock.snapshot}<i /><Database size={13} />TDX + astock 派生</div>
        <div className="context-bar__actions"><span className={`asof-badge ${clock.mode === 'history' ? 'is-history' : ''}`}>{clock.mode === 'live' ? '演示快照' : '回放时点 · 已截断'}</span></div>
      </header>

      <section className="index-entry-grid" aria-label="核心指数">
        {indices.map(index => <Link to={`/index/${index.code}`} key={index.code} className="index-entry-card">
          <header><span><strong>{index.name}</strong><small>{index.code}</small></span><ChevronRight size={15} /></header>
          <div><b>{index.price.toFixed(2)}</b><em className={index.change >= 0 ? 'quote-up' : 'quote-down'}>{index.change >= 0 ? '+' : ''}{index.change.toFixed(2)}%</em><Sparkline values={index.spark} positive={index.change >= 0} width={86} height={30} /></div>
          <footer><span>成交 {index.amount}</span><span><i className="quote-up">{index.up}</i> / <i className="quote-down">{index.down}</i></span></footer>
        </Link>)}
      </section>

      <div className="market-ranking-grid">
        <section className="terminal-module sector-ranking-module">
          <header className="ranking-toolbar">
            <div><span className="module-kicker">SECTOR RANKING</span><h1>市场板块排名</h1></div>
            <div className="ranking-toolbar__controls">
              <div className="terminal-segmented">{sectorTypes.map(item => <button key={item.key} className={sectorType === item.key ? 'is-active' : ''} onClick={() => setSectorType(item.key)}>{item.label}</button>)}</div>
              <div className="terminal-segmented view-switch"><button className={viewMode === 'table' ? 'is-active' : ''} onClick={() => setViewMode('table')} title="表格视图" aria-label="表格视图"><Table2 size={13} /></button><button className={viewMode === 'json' ? 'is-active' : ''} onClick={() => setViewMode('json')} title="JSON 视图" aria-label="JSON 视图"><Braces size={13} /></button></div>
            </div>
          </header>
          {viewMode === 'table' ? <div className="terminal-table-wrap"><table className="terminal-table sector-ranking-table"><thead><tr><th className="t-num">#</th><th aria-sort={sectorSort === 'name' ? `${sectorSortDirection}ending` : 'none'}><SortableHeader label={`${sectorTypes.find(item => item.key === sectorType)?.label}板块`} active={sectorSort === 'name'} direction={sectorSortDirection} onClick={() => sortSectorBy('name')} /></th><th className="t-num" aria-sort={sectorSort === 'change' ? `${sectorSortDirection}ending` : 'none'}><SortableHeader label="涨跌幅" active={sectorSort === 'change'} direction={sectorSortDirection} onClick={() => sortSectorBy('change')} /></th><th className="t-num" aria-sort={sectorSort === 'amountValue' ? `${sectorSortDirection}ending` : 'none'}><SortableHeader label="成交额" active={sectorSort === 'amountValue'} direction={sectorSortDirection} onClick={() => sortSectorBy('amountValue')} /></th><th className="t-num" aria-sort={sectorSort === 'up' ? `${sectorSortDirection}ending` : 'none'}><SortableHeader label="上涨 / 下跌" active={sectorSort === 'up'} direction={sectorSortDirection} onClick={() => sortSectorBy('up')} /></th><th className="t-num" aria-sort={sectorSort === 'limit' ? `${sectorSortDirection}ending` : 'none'}><SortableHeader label="涨停" active={sectorSort === 'limit'} direction={sectorSortDirection} onClick={() => sortSectorBy('limit')} /></th><th>领涨股</th><th /></tr></thead><tbody>{rankedSectors.map((sector, index) => <tr key={sector.code}><td className="t-num t-muted">{String(index + 1).padStart(2, '0')}</td><td><Link className="terminal-symbol" to={`/sector/${encodeURIComponent(sector.name)}`}><strong>{sector.name}</strong><small>{sector.code}</small></Link></td><td className={`t-num ${sector.change >= 0 ? 'quote-up' : 'quote-down'}`}><strong>{sector.change >= 0 ? '+' : ''}{sector.change.toFixed(2)}%</strong></td><td className="t-num">{sector.amount}</td><td className="t-num"><b className="quote-up">{sector.up}</b> / <b className="quote-down">{sector.down}</b></td><td className="t-num">{sector.limit}</td><td>{sector.leader}</td><td className="t-center"><Link to={`/sector/${encodeURIComponent(sector.name)}`} title={`查看 ${sector.name}`}><ChevronRight size={15} /></Link></td></tr>)}</tbody></table></div> : <pre className="data-json-view">{JSON.stringify({ as_of: clock.snapshot, type: sectorType, sort: sectorSort, direction: sectorSortDirection, rows: rankedSectors }, null, 2)}</pre>}
          <footer className="table-footer"><span>点击板块进入成分股排名</span><span>排名截止 {clock.mode === 'live' ? '15:00:03' : clock.time}</span></footer>
        </section>

        <aside className="terminal-module compact-breadth-module">
          <header className="module-header"><div><span className="module-kicker">MARKET BREADTH</span><h2>全市场涨跌分布</h2></div><strong className={breadthSummary.positiveRatio >= 50 ? 'quote-up' : 'quote-down'}>{breadthSummary.positiveRatio.toFixed(1)}%</strong></header>
          <div className="compact-breadth-kpis"><div><TrendingUp size={14} /><span>上涨</span><strong className="quote-up">{breadthSummary.up.toLocaleString('zh-CN')}</strong></div><div><TrendingDown size={14} /><span>下跌</span><strong className="quote-down">{breadthSummary.down.toLocaleString('zh-CN')}</strong></div><div><span>平盘</span><strong>{breadthSummary.flat.toLocaleString('zh-CN')}</strong></div></div>
          <div className="compact-histogram">{breadth.map((item, index) => <div key={item.label}><span>{item.value}</span><i className={index < 5 ? 'is-down' : 'is-up'} style={{ height: `${Math.max(7, item.value / maxBreadth * 100)}%` }} /><small>{item.label}</small></div>)}</div>
          <dl className="breadth-detail-list"><div><dt>成交额</dt><dd>{marketAmount}</dd></div><div><dt>涨跌比</dt><dd>{breadthRatio.toFixed(2)}</dd></div><div><dt>中位数</dt><dd className={Number(medianChange) >= 0 ? 'quote-up' : 'quote-down'}>{Number(medianChange) >= 0 ? '+' : ''}{medianChange}%</dd></div><div><dt>新高 / 新低</dt><dd>{Math.round(87 * progress)} / {Math.round(31 * progress)}</dd></div></dl>
        </aside>
      </div>

      <div className="market-limit-grid">
        <section className="terminal-module market-limit-preview">
          <header className="module-header"><div><span className="module-kicker">LIMIT UP</span><h2>涨停快照概览</h2></div><Link to="/limits">进入涨停中心 <ArrowRight size={13} /></Link></header>
          <div className="limit-preview-kpis"><div><span>涨停</span><strong className="quote-up">{limitSummary.up}</strong></div><div><span>炸板</span><strong>{limitSummary.broken}</strong></div><div><span>跌停</span><strong className="quote-down">{limitSummary.down}</strong></div><div><span>封板率</span><strong>{limitSummary.sealRate}%</strong></div><div><span>最高板</span><strong>{limitSummary.highestStreak || '-'}{limitSummary.highestStreak ? '板' : ''}</strong></div></div>
          <div className="limit-preview-list">{topLimits.map(stock => <Link to={`/stock/${stock.code}`} key={stock.code}><time>{stock.time}</time><span><strong>{stock.name}</strong><small>{stock.reason} · {stock.streak}板</small></span><b className="quote-up">+{stock.change.toFixed(2)}%</b><em>封单 {stock.seal}</em></Link>)}</div>
        </section>

        <section className="terminal-module limit-sector-share">
          <header className="module-header"><div><span className="module-kicker">LIMIT DISTRIBUTION</span><h2>涨停板块分布</h2></div><Layers3 size={16} /></header>
          <div className="limit-share-bars">{limitSummary.distribution.map(item => <Link to={item.name === '其他' ? '/limits' : `/sector/${encodeURIComponent(item.name)}`} key={item.name}><span>{item.name}</span><i><b style={{ width: `${item.ratio}%` }} /></i><strong>{item.count}只</strong><em>{item.ratio}%</em><ChevronRight size={13} /></Link>)}</div>
          <footer className="limit-share-note"><Flame size={14} /><span>分布按当前快照中的涨停记录动态聚合，不读取未来事件。</span></footer>
        </section>
      </div>

      <section className="market-data-footnote"><Database size={14} /><span>当前为可回放样本；正式实现中指数与个股读取 TDX，板块读取 TDX 文件，宽度与涨停统计由 astock 按同一 as-of 派生。</span><Link to="/data">查看数据契约 <ChevronRight size={13} /></Link></section>
    </div>
  )
}
