import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Eye, FileText, Flame, Layers3, Radio, Star, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import PriceChart from '../components/PriceChart'
import { useResearchStore } from '../components/ResearchStoreContext'
import Sparkline from '../components/Sparkline'
import { useMarketSnapshot } from '../components/useMarketSnapshot'

const periods = ['分时', '日K', '周K', '月K']

export default function Workbench() {
  const { breadth, breadthSummary, clock, indices, limitStocks, progress, quotes, sectors, snapshotDate } = useMarketSnapshot()
  const { groups, records } = useResearchStore()
  const [selectedCode, setSelectedCode] = useState('002463')
  const [period, setPeriod] = useState('日K')
  const [group, setGroup] = useState('核心观察')
  const selected = quotes.find(item => item.code === selectedCode) ?? quotes[0]
  const list = useMemo(() => quotes.filter(item => (groups[group] ?? []).includes(item.code)), [group, groups, quotes])
  const maxBreadth = Math.max(...breadth.map(item => item.value))
  const latestOpportunity = limitStocks.at(-1)

  return (
    <div className="workbench">
      <section className="market-tape" aria-label="主要指数">
        <div className="market-tape__title"><Radio size={13} /><span>沪深京</span><i>{clock.mode === 'live' ? 'DEMO SNAPSHOT' : clock.time}</i></div>
        <div className="market-tape__items">
          {indices.map(index => <div className="tape-quote" key={index.code}><span>{index.name}</span><strong>{index.price.toFixed(2)}</strong><b className={index.change >= 0 ? 'quote-up' : 'quote-down'}>{index.change >= 0 ? '+' : ''}{index.change.toFixed(2)}%</b><Sparkline values={index.spark} positive={index.change >= 0} width={48} height={20} /></div>)}
        </div>
      </section>

      <div className="workbench-grid">
        <aside className="watch-pane">
          <header className="pane-header">
            <label className="group-switch"><Star size={14} fill="currentColor" /><select value={group} onChange={event => setGroup(event.target.value)}>{Object.keys(groups).map(name => <option key={name}>{name}</option>)}</select><ChevronDown size={13} /></label>
            <Link to="/watchlist" title="管理观察池"><Eye size={15} /></Link>
          </header>
          <div className="watch-columns"><span>名称</span><span>最新</span><span>涨幅</span></div>
          <div className="terminal-watchlist">
            {list.map(item => <button key={item.code} className={item.code === selected.code ? 'terminal-stock is-active' : 'terminal-stock'} onClick={() => setSelectedCode(item.code)}>
              <span className="terminal-stock__name"><strong>{item.name}</strong><small>{item.code} · {item.sector}</small></span>
              <span className="terminal-stock__price"><strong>{item.price.toFixed(2)}</strong><Sparkline values={item.spark} positive={item.change >= 0} width={38} height={16} /></span>
              <b className={item.change >= 0 ? 'quote-up' : 'quote-down'}>{item.change >= 0 ? '+' : ''}{item.change.toFixed(2)}%</b>
            </button>)}
          </div>
          <footer className="watch-pane__footer"><Link to="/watchlist"><Eye size={13} /> 管理全部自选 <ChevronRight size={13} /></Link></footer>
        </aside>

        <section className="chart-workspace">
          <header className="instrument-head">
            <div className="instrument-identity"><span className="market-badge">沪A</span><div><h1>{selected.name}</h1><p>{selected.code} · {selected.sector}</p></div></div>
            <div className="instrument-price"><strong className={selected.change >= 0 ? 'quote-up' : 'quote-down'}>{selected.price.toFixed(2)}</strong><span className={selected.change >= 0 ? 'quote-up' : 'quote-down'}>{selected.change >= 0 ? '+' : ''}{selected.changeValue.toFixed(2)}　{selected.change >= 0 ? '+' : ''}{selected.change.toFixed(2)}%</span></div>
            <dl className="instrument-stats"><div><dt>今开</dt><dd>{selected.open.toFixed(2)}</dd></div><div><dt>最高</dt><dd className="quote-up">{selected.high.toFixed(2)}</dd></div><div><dt>最低</dt><dd className="quote-down">{selected.low.toFixed(2)}</dd></div><div><dt>成交额</dt><dd>{selected.amount}</dd></div><div><dt>换手</dt><dd>{selected.turnover.toFixed(2)}%</dd></div></dl>
          </header>
          <div className="instrument-tools">
            <div className="period-tabs">{periods.map(item => <button key={item} className={period === item ? 'is-active' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div>
            <span className="chart-adjustment">前复权</span>
          </div>
          <div className="instrument-ohlc"><span>{clock.snapshot}</span><span>开 <b>{selected.open.toFixed(2)}</b></span><span>高 <b className="quote-up">{selected.high.toFixed(2)}</b></span><span>低 <b className="quote-down">{selected.low.toFixed(2)}</b></span><span>收 <b>{selected.price.toFixed(2)}</b></span><span>量 <b>{selected.volume}</b></span></div>
          <PriceChart height={388} mode={period} price={selected.price} symbol={selected.name} asOfDate={snapshotDate} progress={progress} />
          <footer className="chart-status"><span><i /> TDX 契约 · 前复权</span><span><FileText size={11} />{records[selected.code]?.status ?? '待验证'}</span><Link to={`/stock/${selected.code}`}>打开研究记录 <ChevronRight size={12} /></Link></footer>
        </section>

        <aside className="radar-pane">
          <header className="pane-header"><div><Zap size={14} /><strong>市场雷达</strong></div><span className="radar-live"><i /> {clock.mode === 'live' ? 'SNAPSHOT' : 'REPLAY'}</span></header>
          <section className="pulse-module"><div className="pulse-module__top"><div><span>市场温度</span><strong>{Math.round(breadthSummary.positiveRatio)}</strong><small>/100</small></div><b>{breadthSummary.positiveRatio >= 60 ? '偏热' : breadthSummary.positiveRatio >= 45 ? '均衡' : '偏冷'}</b></div><div className="pulse-track"><i style={{ width: `${breadthSummary.positiveRatio}%` }} /></div><p>依据当前时点上涨家数占比计算</p></section>
          <section className="radar-breadth"><header><span>涨跌分布</span><b><i className="quote-up">{breadthSummary.up.toLocaleString('zh-CN')}</i> / <i className="quote-down">{breadthSummary.down.toLocaleString('zh-CN')}</i></b></header><div className="micro-breadth">{breadth.map((item, index) => <i key={item.label} className={index < 5 ? 'is-down' : 'is-up'} style={{ height: `${Math.max(10, item.value / maxBreadth * 100)}%` }} title={`${item.label}: ${item.value}`} />)}</div></section>
          <section className="sector-radar"><header><div><Layers3 size={14} /><span>板块动能</span></div><Link to="/market">全部 <ChevronRight size={12} /></Link></header>{sectors.slice(0, 5).map((sector, index) => <Link to={`/sector/${encodeURIComponent(sector.name)}`} key={sector.name}><em>{String(index + 1).padStart(2, '0')}</em><span><strong>{sector.name}</strong><small>{sector.leader}</small></span><b className={sector.change >= 0 ? 'quote-up' : 'quote-down'}>{sector.change >= 0 ? '+' : ''}{sector.change.toFixed(2)}%</b></Link>)}</section>
          {latestOpportunity && <section className="radar-alert"><Flame size={15} /><div><strong>{latestOpportunity.reason}出现异动</strong><span>{latestOpportunity.name} · {latestOpportunity.status}</span></div><time>{latestOpportunity.lastTime}</time></section>}
        </aside>
      </div>

      <section className="opportunity-dock">
        <header><div><Zap size={14} /><strong>盘面异动</strong><span>最近触发</span></div><Link to="/opportunities">打开机会中心 <ChevronRight size={12} /></Link></header>
        <div className="dock-items">{limitStocks.slice(0, 4).map(item => <Link to={`/stock/${item.code}`} key={item.code}><span className={`dock-status ${item.status === '炸板' ? 'is-warn' : ''}`}>{item.status}</span><strong>{item.name}</strong><small>{item.reason}</small><b className="quote-up">+{item.change.toFixed(2)}%</b><time>{item.time}</time></Link>)}</div>
      </section>
    </div>
  )
}
