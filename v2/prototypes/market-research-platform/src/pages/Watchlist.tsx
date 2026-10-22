import { useMemo, useState } from 'react'
import { FileText, Plus, Search, Star, Trash2, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useResearchStore } from '../components/ResearchStoreContext'
import SortableHeader from '../components/SortableHeader'
import Sparkline from '../components/Sparkline'
import { useMarketSnapshot } from '../components/useMarketSnapshot'

type SortKey = 'name' | 'price' | 'change' | 'turnover' | 'amount'

export default function Watchlist() {
  const { clock, quotes } = useMarketSnapshot()
  const { addStock: addStockToGroup, createGroup: createStoredGroup, groups, records, removeStock: removeStockFromGroup } = useResearchStore()
  const [activeGroup, setActiveGroup] = useState('核心观察')
  const [selectedCode, setSelectedCode] = useState('002463')
  const [sortKey, setSortKey] = useState<SortKey>('change')
  const [descending, setDescending] = useState(true)
  const [newGroupOpen, setNewGroupOpen] = useState(false)
  const [addStockOpen, setAddStockOpen] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [search, setSearch] = useState('')

  const groupQuotes = useMemo(() => {
    const rows = quotes.filter(quote => (groups[activeGroup] ?? []).includes(quote.code))
    return [...rows].sort((a, b) => {
      const direction = descending ? -1 : 1
      if (sortKey === 'name') return a.name.localeCompare(b.name, 'zh-CN') * direction
      const av = sortKey === 'amount' ? Number.parseFloat(a.amount) : a[sortKey]
      const bv = sortKey === 'amount' ? Number.parseFloat(b.amount) : b[sortKey]
      return (Number(av) - Number(bv)) * direction
    })
  }, [activeGroup, descending, groups, quotes, sortKey])

  const selected = groupQuotes.find(quote => quote.code === selectedCode) ?? groupQuotes[0]
  const addCandidates = quotes.filter(quote => `${quote.code}${quote.name}${quote.sector}`.includes(search) && !(groups[activeGroup] ?? []).includes(quote.code))

  const sort = (key: SortKey) => {
    if (sortKey === key) setDescending(value => !value)
    else { setSortKey(key); setDescending(true) }
  }
  const removeStock = (code: string) => removeStockFromGroup(activeGroup, code)
  const addStock = (code: string) => {
    addStockToGroup(activeGroup, code)
    setSelectedCode(code)
    setAddStockOpen(false)
    setSearch('')
  }
  const createGroup = () => {
    const name = newGroupName.trim()
    if (!createStoredGroup(name)) return
    setActiveGroup(name)
    setNewGroupName('')
    setNewGroupOpen(false)
  }

  return (
    <div className="terminal-page watchlist-terminal">
      <header className="context-bar">
        <div className="context-bar__title"><strong>观察池</strong><span>按策略、实验或市场主题组织候选标的</span></div>
        <div className="watch-groups" aria-label="观察分组">
          {Object.entries(groups).map(([name, codes]) => <button key={name} className={activeGroup === name ? 'is-active' : ''} onClick={() => setActiveGroup(name)}>{name}<small>{codes.length}</small></button>)}
          <button className="watch-groups__add" onClick={() => setNewGroupOpen(true)} title="新建分组" aria-label="新建分组"><Plus size={13} /></button>
        </div>
        <div className="context-bar__actions">
          <span className={`asof-badge ${clock.mode === 'history' ? 'is-history' : ''}`}>截止 {clock.snapshot}</span>
          <button className="terminal-primary-button" onClick={() => setAddStockOpen(true)}><Plus size={14} />添加标的</button>
        </div>
      </header>

      <div className="watch-workspace">
        <section className="terminal-module watch-grid-module">
          <header className="module-header watch-table-head">
            <div><span className="module-kicker">WATCHLIST</span><h1>{activeGroup}</h1></div>
            <div><span>{groupQuotes.length} 只标的</span></div>
          </header>
          {groupQuotes.length ? <div className="terminal-table-wrap">
            <table className="terminal-table watch-terminal-table">
              <thead><tr>
                <th><SortableHeader label="标的" active={sortKey === 'name'} direction={descending ? 'desc' : 'asc'} onClick={() => sort('name')} /></th>
                <th className="t-num"><SortableHeader label="最新" active={sortKey === 'price'} direction={descending ? 'desc' : 'asc'} onClick={() => sort('price')} /></th>
                <th className="t-num"><SortableHeader label="涨跌幅" active={sortKey === 'change'} direction={descending ? 'desc' : 'asc'} onClick={() => sort('change')} /></th>
                <th className="t-center">日内走势</th><th className="t-num">涨速</th><th>研究状态</th>
                <th className="t-num"><SortableHeader label="换手" active={sortKey === 'turnover'} direction={descending ? 'desc' : 'asc'} onClick={() => sort('turnover')} /></th>
                <th className="t-num"><SortableHeader label="成交额" active={sortKey === 'amount'} direction={descending ? 'desc' : 'asc'} onClick={() => sort('amount')} /></th><th className="t-num">市盈率</th><th />
              </tr></thead>
              <tbody>{groupQuotes.map(quote => <tr key={quote.code} className={selected?.code === quote.code ? 'is-selected' : ''} onClick={() => setSelectedCode(quote.code)}>
                <td><span className="terminal-symbol"><strong>{quote.name}</strong><small>{quote.code} · {quote.sector}</small></span></td>
                <td className="t-num"><strong>{quote.price.toFixed(2)}</strong></td>
                <td className={`t-num ${quote.change >= 0 ? 'quote-up' : 'quote-down'}`}>{quote.change >= 0 ? '+' : ''}{quote.change.toFixed(2)}%</td>
                <td className="t-center"><Sparkline values={quote.spark} positive={quote.change >= 0} width={86} height={26} /></td>
                <td className={`t-num ${quote.speed >= 0 ? 'quote-up' : 'quote-down'}`}>{quote.speed >= 0 ? '+' : ''}{quote.speed.toFixed(2)}%</td><td><span className={`research-state-chip is-${records[quote.code]?.status ?? '待验证'}`}>{records[quote.code]?.status ?? '待验证'}</span></td>
                <td className="t-num">{quote.turnover.toFixed(2)}%</td><td className="t-num">{quote.amount}</td><td className="t-num">{quote.pe}</td>
                <td className="t-center"><button className="terminal-row-action" title="移出分组" aria-label={`移出 ${quote.name}`} onClick={event => { event.stopPropagation(); removeStock(quote.code) }}><Trash2 size={13} /></button></td>
              </tr>)}</tbody>
            </table>
          </div> : <div className="terminal-empty"><Star size={23} /><strong>分组中还没有标的</strong><span>添加股票后即可开始比较。</span><button className="terminal-primary-button" onClick={() => setAddStockOpen(true)}><Plus size={14} />添加标的</button></div>}
          <footer className="table-footer"><span>点击行可联动右侧行情</span><span>排序：{sortKey} {descending ? '↓' : '↑'}</span></footer>
        </section>

        {selected ? <aside className="terminal-module linked-inspector">
          <header className="module-header"><div><span className="module-kicker">LINKED RESEARCH</span><h2>{selected.name}</h2></div><span className={`research-state-chip is-${records[selected.code]?.status ?? '待验证'}`}>{records[selected.code]?.status ?? '待验证'}</span></header>
          <div className="linked-quote-head"><span>{selected.code} · {selected.sector}</span><strong className={selected.change >= 0 ? 'quote-up' : 'quote-down'}>{selected.price.toFixed(2)}</strong><b className={selected.change >= 0 ? 'quote-up' : 'quote-down'}>{selected.change >= 0 ? '+' : ''}{selected.changeValue.toFixed(2)}　{selected.change >= 0 ? '+' : ''}{selected.change.toFixed(2)}%</b></div>
          <div className="linked-spark"><Sparkline values={selected.spark} positive={selected.change >= 0} width={360} height={112} /></div>
          <dl className="linked-metrics">
            <div><dt>今开</dt><dd>{selected.open.toFixed(2)}</dd></div><div><dt>最高</dt><dd className="quote-up">{selected.high.toFixed(2)}</dd></div>
            <div><dt>最低</dt><dd className="quote-down">{selected.low.toFixed(2)}</dd></div><div><dt>昨收</dt><dd>{selected.preClose.toFixed(2)}</dd></div>
            <div><dt>换手率</dt><dd>{selected.turnover.toFixed(2)}%</dd></div><div><dt>成交额</dt><dd>{selected.amount}</dd></div>
          </dl>
          <div className="linked-signal"><FileText size={14} /><div><strong>{records[selected.code]?.thesis ? '已有研究判断' : '等待研究判断'}</strong><span>{records[selected.code]?.thesis || '进入个股页补充核心判断、当前证据和失效条件。'}</span></div></div>
          <Link to={`/stock/${selected.code}`} className="terminal-primary-button linked-open">进入研究记录</Link>
        </aside> : <aside className="terminal-module linked-inspector"><div className="terminal-empty"><Star size={22} /><strong>选择一个研究标的</strong><span>先向当前分组添加股票。</span></div></aside>}
      </div>

      {newGroupOpen && <div className="terminal-dialog-backdrop" onMouseDown={event => event.target === event.currentTarget && setNewGroupOpen(false)}><section className="terminal-dialog" role="dialog" aria-modal="true" aria-label="新建观察分组"><header><div><strong>新建观察分组</strong><span>按策略、行业或验证周期组织标的</span></div><button className="terminal-icon-button" onClick={() => setNewGroupOpen(false)} aria-label="关闭"><X size={16} /></button></header><label>分组名称<input autoFocus value={newGroupName} onChange={event => setNewGroupName(event.target.value)} onKeyDown={event => event.key === 'Enter' && createGroup()} placeholder="例如：事件驱动" maxLength={12} /></label><footer><button className="terminal-text-button" onClick={() => setNewGroupOpen(false)}>取消</button><button className="terminal-primary-button" onClick={createGroup} disabled={!newGroupName.trim()}>创建分组</button></footer></section></div>}

      {addStockOpen && <div className="terminal-dialog-backdrop" onMouseDown={event => event.target === event.currentTarget && setAddStockOpen(false)}><section className="terminal-dialog terminal-dialog--search" role="dialog" aria-modal="true" aria-label="添加自选"><header><div><strong>添加到「{activeGroup}」</strong><span>按代码、名称或板块搜索</span></div><button className="terminal-icon-button" onClick={() => setAddStockOpen(false)} aria-label="关闭"><X size={16} /></button></header><div className="terminal-dialog__search"><Search size={15} /><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索证券" /></div><div className="terminal-candidates">{addCandidates.map(quote => <button key={quote.code} onClick={() => addStock(quote.code)}><span><strong>{quote.name}</strong><small>{quote.code} · {quote.sector}</small></span><b className={quote.change >= 0 ? 'quote-up' : 'quote-down'}>{quote.change >= 0 ? '+' : ''}{quote.change.toFixed(2)}%</b><Plus size={14} /></button>)}{!addCandidates.length && <div className="terminal-empty">没有可添加的结果</div>}</div></section></div>}
    </div>
  )
}
