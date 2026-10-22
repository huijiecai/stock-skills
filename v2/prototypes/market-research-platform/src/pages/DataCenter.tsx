import { useMemo, useState } from 'react'
import { Check, CheckCircle2, ChevronRight, Clipboard, Clock3, Database, FileArchive, Search, Server } from 'lucide-react'
import { useMarketClock } from '../components/MarketClockContext'
import { dataCatalog } from '../data/market'

const groups = ['全部', '行情', '标的', '板块', '公司', '财务', '派生']
const fieldMap: Record<string, string[]> = {
  quote: ['market', 'code', 'name', 'price', 'change', 'volume', 'amount'],
  kline: ['datetime', 'open', 'high', 'low', 'close', 'volume', 'amount'],
  minute: ['time', 'price', 'avg_price', 'volume', 'amount'],
  orderbook: ['bid_price', 'bid_volume', 'ask_price', 'ask_volume'],
  block: ['type', 'code', 'name', 'member_count'],
  'limit-pool': ['code', 'name', 'status', 'first_time', 'last_time', 'open_count', 'streak', 'reason', 'amount', 'seal_amount', 'turnover', 'as_of'],
}

function fieldType(field: string) {
  if (field.includes('time') || field === 'datetime' || field === 'updated_at') return 'datetime'
  if (['market', 'code', 'name', 'type', 'status', 'reason'].includes(field)) return 'string'
  return 'number'
}

export default function DataCenter() {
  const clock = useMarketClock()
  const [group, setGroup] = useState('全部')
  const [query, setQuery] = useState('')
  const [selectedKey, setSelectedKey] = useState('quote')
  const [copied, setCopied] = useState(false)
  const rows = useMemo(() => dataCatalog.filter(item => (group === '全部' || item.group === group) && `${item.name}${item.scope}${item.key}`.toLowerCase().includes(query.toLowerCase())), [group, query])
  const selected = dataCatalog.find(item => item.key === selectedKey) ?? dataCatalog[0]
  const fields = fieldMap[selected.key] ?? ['code', 'name', 'value', 'updated_at']
  const command = `astock fetch ${selected.key} --limit 20 --json`

  const copyCommand = async () => {
    await navigator.clipboard?.writeText(command)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div className="terminal-page data-terminal">
      <header className="context-bar">
        <div className="context-bar__title"><strong>数据目录</strong><span>人和 AI 共用的数据能力、字段与 CLI 契约</span></div>
        <div className="data-health"><CheckCircle2 size={14} />11 / 11 契约已建模 <i />样本 {clock.snapshot}</div>
        <div className="context-bar__actions"><span className="asof-badge">原型阶段 · 尚未直连</span></div>
      </header>

      <section className="data-status-strip">
        <div><Server size={15} /><span>来源契约</span><strong>3 类</strong><small>直连 / 文件 / 派生</small></div>
        <div><Database size={15} /><span>行情覆盖</span><strong>待接入</strong><small>目标：沪深京证券</small></div>
        <div><FileArchive size={15} /><span>板块定义</span><strong>已建模</strong><small>行业 / 概念 / 地域</small></div>
        <div><Clock3 size={15} /><span>时点语义</span><strong>as-of</strong><small>统一截断约束</small></div>
      </section>

      <div className="data-workspace">
        <section className="terminal-module catalog-module">
          <header className="catalog-toolbar-terminal">
            <div className="catalog-search-terminal"><Search size={14} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索数据集、标识或范围" aria-label="搜索数据集" /></div>
            <div className="catalog-tabs">{groups.map(item => <button key={item} onClick={() => setGroup(item)} className={group === item ? 'is-active' : ''}>{item}</button>)}</div>
          </header>
          <div className="terminal-table-wrap">
            <table className="terminal-table catalog-terminal-table">
              <thead><tr><th>数据集</th><th>标识</th><th>覆盖范围</th><th>来源</th><th>更新</th><th>规模</th><th>状态</th><th /></tr></thead>
              <tbody>{rows.map(item => <tr key={item.key} className={selected.key === item.key ? 'is-selected' : ''} onClick={() => setSelectedKey(item.key)}>
                <td><span className="dataset-name"><i>{item.group}</i><strong>{item.name}</strong></span></td>
                <td><code>{item.key}</code></td><td>{item.scope}</td><td><span className={`source-type ${item.mode === '本地计算' ? 'is-derived' : item.mode === 'TDX 文件' ? 'is-file' : ''}`}>{item.mode}</span></td>
                <td>{item.freshness}</td><td className="t-muted">{item.sample}</td><td><span className="dataset-ready is-modeled"><i />已建模</span></td><td><ChevronRight size={14} /></td>
              </tr>)}</tbody>
            </table>
            {!rows.length && <div className="terminal-empty"><Search size={22} /><strong>没有匹配的数据集</strong><span>换一个关键词或分类。</span></div>}
          </div>
          <footer className="table-footer"><span>共 {rows.length} 个数据集</span><span>Table 为默认输出 · 支持 --json</span></footer>
        </section>

        <aside className="terminal-module dataset-inspector">
          <header className="module-header"><div><span className="module-kicker">DATASET</span><h1>{selected.name}</h1></div><span className="dataset-ready is-modeled"><i />已建模</span></header>
          <div className="dataset-id"><code>{selected.key}</code><span>{selected.mode}</span></div>
          <p className="dataset-description">{selected.scope}。这里定义正式实现的字段与 CLI 形态；当前命令仅用于评审契约，尚未代表数据源已经接通。</p>
          <section className="dataset-section"><header><strong>字段预览</strong><span>{fields.length} 个核心字段</span></header><div className="field-list">{fields.map(field => <div key={field}><code>{field}</code><span>{fieldType(field)}</span></div>)}</div></section>
          <section className="dataset-section"><header><strong>CLI 调用</strong><span>JSON</span></header><div className="command-preview"><code>{command}</code><button onClick={copyCommand} title="复制命令" aria-label="复制命令">{copied ? <Check size={14} /> : <Clipboard size={14} />}</button></div></section>
          <dl className="dataset-facts"><div><dt>新鲜度</dt><dd>{selected.freshness}</dd></div><div><dt>覆盖</dt><dd>{selected.sample}</dd></div><div><dt>默认格式</dt><dd>Table</dd></div><div><dt>脚本格式</dt><dd>JSON / NDJSON</dd></div></dl>
        </aside>
      </div>

      <section className="data-boundary"><strong>数据边界</strong><p>标准 TDX 免费数据不包含完整历史逐笔、完整历史分时和 Level-2 深度行情。当前页面使用可回放样本验证交互；正式实现时，涨跌停、炸板、连板天梯与市场宽度由 astock 根据同一行情快照派生。</p></section>
    </div>
  )
}
