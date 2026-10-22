import { useRef, useState } from 'react'
import { Bell, Building2, Check, ChevronDown, Database, Info, Link2, ListPlus, Maximize2, Star } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import PriceChart from '../components/PriceChart'
import { type ResearchRecord, type ResearchStatus, useResearchStore } from '../components/ResearchStoreContext'
import { orderBookForQuote, transactionsForQuote, useMarketSnapshot } from '../components/useMarketSnapshot'
import { quoteFromLimitStock, type Quote } from '../data/market'

const chartTabs = ['分时', '日K', '周K', '月K']
const detailTabs = ['研究记录', '资金概览', '财务指标', '公司资料', '权息事件']
const statuses: ResearchStatus[] = ['待验证', '跟踪中', '已确认', '已失效']
const emptyRecord: ResearchRecord = { status: '待验证', thesis: '', evidence: '', invalidation: '', nextReview: '', updatedAt: '尚未保存' }

export default function StockPage() {
  const { code } = useParams()
  const { clock, limitStocks, progress, quotes, snapshotDate } = useMarketSnapshot()
  const { addStock, groups, records, removeStockEverywhere, updateRecord } = useResearchStore()
  const [chartTab, setChartTab] = useState('分时')
  const [detailTab, setDetailTab] = useState('研究记录')
  const [reminderEnabled, setReminderEnabled] = useState(false)
  const [copied, setCopied] = useState(false)
  const chartRef = useRef<HTMLElement>(null)
  const storedQuote = quotes.find(item => item.code === code)
  const limitQuote = limitStocks.find(item => item.code === code)
  const quote: Quote | undefined = storedQuote ?? (limitQuote ? quoteFromLimitStock(limitQuote) : undefined)

  if (!quote) return <div className="terminal-page"><div className="terminal-empty"><strong>未找到证券</strong><span>该证券不在当前时点的演示样本中。</span><Link to="/">返回市场看盘</Link></div></div>

  const quoteClass = quote.change >= 0 ? 'quote-up' : 'quote-down'
  const orderBook = orderBookForQuote(quote)
  const transactions = transactionsForQuote(quote, progress)
  const record = records[quote.code] ?? emptyRecord
  const followed = Object.values(groups).some(codes => codes.includes(quote.code))
  const events = [
    { date: '2026-06-18', title: '2025 年度分红实施', detail: '每 10 股派发现金红利 5.00 元（含税）' },
    { date: '2025-06-20', title: '2024 年度分红实施', detail: '每 10 股派发现金红利 4.50 元（含税）' },
  ].filter(item => item.date <= snapshotDate)
  const capital = {
    net: 2.48 * progress,
    extraLarge: 1.62 * progress,
    large: .86 * progress,
    medium: -.41 * progress,
    small: -.73 * progress,
  }

  const toggleFollow = () => followed ? removeStockEverywhere(quote.code) : addStock('核心观察', quote.code)
  const copyLink = async () => {
    await navigator.clipboard?.writeText(window.location.href)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1400)
  }
  const update = (patch: Partial<ResearchRecord>) => updateRecord(quote.code, patch)
  const openFullscreen = () => chartRef.current?.requestFullscreen?.()

  return (
    <div className="terminal-page stock-terminal">
      <header className="stock-quote-bar">
        <div className="stock-quote-identity"><span>沪A</span><div><strong>{quote.name}</strong><small>{quote.code} · {quote.sector}</small></div></div>
        <div className="stock-quote-price"><strong className={quoteClass}>{quote.price.toFixed(2)}</strong><span className={quoteClass}>{quote.change >= 0 ? '+' : ''}{quote.changeValue.toFixed(2)}　{quote.change >= 0 ? '+' : ''}{quote.change.toFixed(2)}%</span></div>
        <dl className="stock-quote-metrics"><div><dt>今开</dt><dd>{quote.open.toFixed(2)}</dd></div><div><dt>最高</dt><dd className="quote-up">{quote.high.toFixed(2)}</dd></div><div><dt>最低</dt><dd className="quote-down">{quote.low.toFixed(2)}</dd></div><div><dt>成交额</dt><dd>{quote.amount}</dd></div><div><dt>换手</dt><dd>{quote.turnover.toFixed(2)}%</dd></div><div><dt>市盈率</dt><dd>{quote.pe}</dd></div></dl>
        <div className="stock-quote-actions">
          <span className={`asof-badge ${clock.mode === 'history' ? 'is-history' : ''}`}>{clock.mode === 'live' ? '演示快照' : `回放 · ${clock.date} ${clock.time}`}</span>
          <button className="terminal-icon-button" title="复制页面链接" aria-label="复制页面链接" onClick={copyLink}>{copied ? <Check size={15} /> : <Link2 size={15} />}</button>
          <button className={reminderEnabled ? 'terminal-text-button is-active' : 'terminal-text-button'} onClick={() => setReminderEnabled(value => !value)}><Bell size={14} />{reminderEnabled ? '已提醒' : '提醒'}</button>
          <button className={followed ? 'terminal-primary-button is-followed' : 'terminal-primary-button'} onClick={toggleFollow}>{followed ? <Star size={14} fill="currentColor" /> : <ListPlus size={14} />}{followed ? '已观察' : '加观察'}</button>
        </div>
      </header>

      <div className="stock-terminal-workspace">
        <section className="terminal-module stock-chart-module" ref={chartRef}>
          <header className="stock-chart-toolbar">
            <div className="terminal-segmented">{chartTabs.map(tab => <button className={chartTab === tab ? 'is-active' : ''} key={tab} onClick={() => setChartTab(tab)}>{tab}</button>)}</div>
            <div className="chart-tools"><span className="chart-adjustment">前复权 <ChevronDown size={11} /></span><button onClick={openFullscreen} title="全屏图表" aria-label="全屏图表"><Maximize2 size={14} /></button></div>
          </header>
          <div className="stock-ohlc"><span>{clock.snapshot}</span><span>开 <b>{quote.open.toFixed(2)}</b></span><span>高 <b className="quote-up">{quote.high.toFixed(2)}</b></span><span>低 <b className="quote-down">{quote.low.toFixed(2)}</b></span><span>收 <b className={quoteClass}>{quote.price.toFixed(2)}</b></span><span>量 <b>{quote.volume}</b></span></div>
          <PriceChart height={430} mode={chartTab} price={quote.price} symbol={quote.name} asOfDate={snapshotDate} progress={progress} />
          <footer className="chart-source"><span><i />TDX 契约 · 前复权</span><span>{clock.mode === 'history' ? '样本已按时点截断' : '滚轮缩放 · 拖拽平移'}</span><span>数据截止 {clock.mode === 'live' ? '15:00:03' : clock.time}</span></footer>
        </section>

        <aside className="terminal-module microstructure-module">
          <header className="module-header"><div><span className="module-kicker">ORDER BOOK</span><h2>五档盘口</h2></div><span>委比 <b className="quote-up">+18.24%</b></span></header>
          <div className="terminal-orderbook">{orderBook.map((item, index) => <div key={item.side} className={index === 5 ? 'has-divider' : ''}><span>{item.side}</span><strong className={item.side.startsWith('卖') ? 'quote-up' : 'quote-down'}>{item.price.toFixed(2)}</strong><em>{item.volume}</em><i style={{ width: `${Math.min(100, item.volume / 32)}%` }} /></div>)}</div>
          <header className="micro-subhead"><strong>最近成交</strong><span>手</span></header>
          <div className="terminal-transactions">{transactions.map((row, index) => <div key={`${row.time}-${index}`}><span>{row.time}</span><strong className={row.side === '买盘' ? 'quote-up' : 'quote-down'}>{row.price.toFixed(2)}</strong><em>{row.volume}</em></div>)}</div>
          <footer className="order-flow"><div><span>主动买</span><strong className="quote-up">52.4%</strong></div><i><b /></i><div><span>主动卖</span><strong className="quote-down">47.6%</strong></div></footer>
        </aside>
      </div>

      <section className="terminal-module stock-research-module">
        <header className="research-tabs">{detailTabs.map(tab => <button key={tab} className={detailTab === tab ? 'is-active' : ''} onClick={() => setDetailTab(tab)}>{tab}</button>)}</header>
        {detailTab === '研究记录' && <div className="research-notebook">
          <aside className="research-notebook__status">
            <span className="module-kicker">RESEARCH STATE</span>
            <strong>{record.status}</strong>
            <div className="research-status-options">{statuses.map(status => <button key={status} className={record.status === status ? 'is-active' : ''} onClick={() => update({ status })}>{status}</button>)}</div>
            <label>下次复核<input type="date" value={record.nextReview} onChange={event => update({ nextReview: event.target.value })} /></label>
            <small>自动保存 · {record.updatedAt}</small>
          </aside>
          <div className="research-notebook__fields">
            <label><span>核心判断</span><textarea value={record.thesis} onChange={event => update({ thesis: event.target.value })} placeholder="这只股票为什么值得继续研究？" /></label>
            <label><span>当前证据</span><textarea value={record.evidence} onChange={event => update({ evidence: event.target.value })} placeholder="记录价格、板块、事件或基本面证据。" /></label>
            <label><span>失效条件</span><textarea value={record.invalidation} onChange={event => update({ invalidation: event.target.value })} placeholder="什么情况出现时，这个判断不再成立？" /></label>
          </div>
        </div>}
        {detailTab === '资金概览' && <div className="capital-terminal-view">
          <div className="capital-net"><span>主力净流入</span><strong className={capital.net >= 0 ? 'quote-up' : 'quote-down'}>{capital.net >= 0 ? '+' : ''}{capital.net.toFixed(2)}亿</strong><small>随快照进度聚合</small></div>
          <div className="capital-flow-bars"><div><span>超大单</span><i><b style={{ width: '72%' }} /></i><strong className="quote-up">+{capital.extraLarge.toFixed(2)}亿</strong></div><div><span>大单</span><i><b style={{ width: '58%' }} /></i><strong className="quote-up">+{capital.large.toFixed(2)}亿</strong></div><div className="is-out"><span>中单</span><i><b style={{ width: '34%' }} /></i><strong className="quote-down">{capital.medium.toFixed(2)}亿</strong></div><div className="is-out"><span>小单</span><i><b style={{ width: '51%' }} /></i><strong className="quote-down">{capital.small.toFixed(2)}亿</strong></div></div>
          <dl><div><dt>近5日净流入</dt><dd className="quote-up">8.17亿</dd></div><div><dt>北向持股</dt><dd>4.81%</dd></div><div><dt>两融余额</dt><dd>18.62亿</dd></div><div><dt>量比</dt><dd>{(1.28 * Math.max(.2, progress)).toFixed(2)}</dd></div></dl>
        </div>}
        {detailTab === '财务指标' && <div className="financial-terminal-grid"><div><span>每股收益</span><strong>2.86</strong><em>同比 +31.2%</em></div><div><span>营业收入</span><strong>137.4亿</strong><em>同比 +24.8%</em></div><div><span>净利润</span><strong>28.6亿</strong><em>同比 +36.1%</em></div><div><span>净资产收益率</span><strong>19.42%</strong><em>行业前 12%</em></div><div><span>毛利率</span><strong>31.82%</strong><em>同比 +2.1pct</em></div><div><span>资产负债率</span><strong>42.15%</strong><em>最近披露</em></div></div>}
        {detailTab === '公司资料' && <div className="company-terminal-view"><Building2 size={22} /><div><strong>{quote.name}股份有限公司</strong><p>主要从事核心产品的研发、生产和销售，业务覆盖国内外主要产业链客户。</p><span>所属行业：{quote.sector}</span><span>上市市场：沪深 A 股</span><span>数据来源：TDX F10 契约样本</span></div></div>}
        {detailTab === '权息事件' && <div className="event-terminal-list">{events.map(item => <div key={item.date}><time>{item.date}</time><i /><p><strong>{item.title}</strong><span>{item.detail}</span></p></div>)}</div>}
      </section>

      <section className="stock-data-note"><Info size={14} /><span>当前为统一时点的演示样本；盘口、成交、资金与机会事件均截止到 {clock.snapshot}。</span><Link to={`/sector/${encodeURIComponent(quote.sector)}`}>所属板块</Link><Link to="/data"><Database size={13} />数据契约</Link></section>
    </div>
  )
}
